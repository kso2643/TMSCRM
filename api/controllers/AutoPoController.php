<?php
/**
 * Auto purchase orders (v11.79) — "what to buy" list that turns into vendor POs.
 *
 * Lines come from three places:
 *   AUTO    found by itself: customers' regular items that are low — key customers' regular moving
 *           items with stock below the low-stock limit (Supplied master) and customers' regular items
 *           short of what they usually take (Stock reminders & regular items). Checked when the page
 *           opens (at most every 3 hours), by "Check low stock now", and every morning with the alert.
 *   MANUAL  added by hand
 *   UPLOAD  from the Excel template
 * Every line can be edited (qty, price, vendor, TMS/APJ, note) or deleted. A deleted AUTO line is
 * kept as "removed" so the same item for the same customer is not suggested again for 30 days.
 * "Raise PO" groups the ticked lines by vendor (and TMS / APJ) and makes one purchase order per
 * vendor (Vendors → Purchase orders, same format, PDF); the PO can then be e-mailed with its PDF.
 * While a raised PO is not received / cancelled, that item is not suggested again for the customer.
 *
 *   GET    /api/auto-po?status=OPEN|RAISED|DISMISSED|ALL   lines + vendors + counts
 *   POST   /api/auto-po/scan                                look for low items now
 *   POST   /api/auto-po                                     add a line by hand
 *   PUT    /api/auto-po/:id                                 edit a line
 *   DELETE /api/auto-po/:id                                 delete (AUTO → removed)
 *   POST   /api/auto-po/delete { ids }                      delete several
 *   GET    /api/auto-po/template                            Excel template
 *   POST   /api/auto-po/upload  multipart file, mode=check|save
 *   POST   /api/auto-po/raise { ids, gstPercent, requiredBy, notes }   → one PO per vendor
 *   POST   /api/purchase-orders/:id/mail { to, cc, subject, text }      (PurchaseOrderController::mail)
 */
class AutoPoController
{
    private const RESCAN_HOURS = 3;
    private const DISMISS_DAYS = 30;

    public static function ensure(): void
    {
        PurchaseOrderController::ensure();
        ensure_schema(['AutoPoLine' => ['create' => "CREATE TABLE IF NOT EXISTS `AutoPoLine` (
  `id` VARCHAR(30) NOT NULL, `source` VARCHAR(8) NOT NULL DEFAULT 'MANUAL', `autoKey` VARCHAR(200) NULL,
  `itemCode` VARCHAR(120) NULL, `description` VARCHAR(500) NULL, `brand` VARCHAR(100) NULL,
  `customerId` VARCHAR(30) NULL, `customerName` VARCHAR(160) NULL,
  `quantity` DECIMAL(14,2) NOT NULL DEFAULT 0, `unit` VARCHAR(20) NULL, `unitPrice` DECIMAL(14,2) NULL, `discount` DECIMAL(6,2) NULL,
  `vendorId` VARCHAR(30) NULL, `vendorName` VARCHAR(160) NULL, `company` VARCHAR(5) NOT NULL DEFAULT 'TMS',
  `stockNow` DECIMAL(14,2) NULL, `reason` VARCHAR(255) NULL, `note` VARCHAR(500) NULL,
  `status` VARCHAR(10) NOT NULL DEFAULT 'OPEN', `poId` VARCHAR(30) NULL, `poNumber` VARCHAR(40) NULL, `raisedAt` DATETIME NULL,
  `createdById` VARCHAR(30) NULL, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`), KEY `AutoPoLine_status` (`status`), KEY `AutoPoLine_key` (`autoKey`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"]], 'Auto purchase orders');
    }

    public function __construct() { self::ensure(); }

    private static function guard(): array
    {
        $a = authenticate();
        if (!is_admin_tier($a['role']) && $a['role'] !== 'ACCOUNTS') sendError('Auto PO is for Manager / Admin / Accounts / Super Admin.', 403);
        return $a;
    }

    private static function num($v): ?float
    {
        $v = trim(str_replace([',', '₹'], '', (string) $v));
        return $v === '' || !is_numeric($v) ? null : (float) $v;
    }
    private static function str($v, int $max): ?string { $v = trim((string) $v); return $v === '' ? null : mb_substr($v, 0, $max); }
    private static function key(?string $customerId, ?string $customerName, string $code): string
    {
        return mb_substr(($customerId ?: 'N:' . mb_strtolower((string) $customerName)) . '|' . stock_code_key($code), 0, 200);
    }

    /** Best vendor + price for each item code: vendor price list (cheapest), else the last PO, else a vendor of that brand. */
    public static function vendorFor(array $codes, array $brands = []): array
    {
        $out = [];
        $codes = array_values(array_unique(array_filter(array_map(fn($c) => strtoupper(trim((string) $c)), $codes))));
        if ($codes) {
            $in = implode(',', array_fill(0, count($codes), '?'));
            try {
                $s = db()->prepare("SELECT UPPER(vi.itemCode) AS code, vi.price, vi.discount, vi.netPrice, v.id AS vendorId, v.name AS vendorName FROM `VendorItem` vi JOIN `Vendor` v ON v.id=vi.vendorId
                                    WHERE v.isActive=1 AND UPPER(vi.itemCode) IN ($in) ORDER BY COALESCE(vi.netPrice, vi.price) IS NULL, COALESCE(vi.netPrice, vi.price)");
                $s->execute($codes);
                foreach ($s->fetchAll() as $r) if (!isset($out[$r['code']])) $out[$r['code']] = ['vendorId' => $r['vendorId'], 'vendorName' => $r['vendorName'],
                    'unitPrice' => $r['price'] !== null ? (float) $r['price'] : ($r['netPrice'] !== null ? (float) $r['netPrice'] : null), 'discount' => $r['discount'] !== null ? (float) $r['discount'] : null, 'from' => 'price list'];
            } catch (Throwable $e) {}
            $left = array_values(array_filter($codes, fn($c) => !isset($out[$c])));
            if ($left) {
                $in = implode(',', array_fill(0, count($left), '?'));
                $s = db()->prepare("SELECT UPPER(i.itemCode) AS code, i.unitPrice, i.discount, p.vendorId, p.vendorName FROM `PurchaseOrderItem` i JOIN `PurchaseOrder` p ON p.id=i.poId
                                    WHERE UPPER(i.itemCode) IN ($in) AND p.status<>'CANCELLED' ORDER BY p.poDate DESC, p.createdAt DESC");
                $s->execute($left);
                foreach ($s->fetchAll() as $r) if (!isset($out[$r['code']])) $out[$r['code']] = ['vendorId' => $r['vendorId'], 'vendorName' => $r['vendorName'],
                    'unitPrice' => $r['unitPrice'] !== null ? (float) $r['unitPrice'] : null, 'discount' => $r['discount'] !== null ? (float) $r['discount'] : null, 'from' => 'last PO'];
            }
        }
        foreach ($brands as $code => $brand) {
            $code = strtoupper(trim((string) $code));
            if ($code === '' || isset($out[$code]) || !$brand) continue;
            try {
                $s = db()->prepare("SELECT id, name FROM `Vendor` WHERE isActive=1 AND brands LIKE ? ORDER BY name LIMIT 1"); $s->execute(['%' . $brand . '%']);
                if ($v = $s->fetch()) $out[$code] = ['vendorId' => $v['id'], 'vendorName' => $v['name'], 'unitPrice' => null, 'discount' => null, 'from' => 'brand'];
            } catch (Throwable $e) {}
        }
        return $out;
    }

    /** Low regular items now: [autoKey => line] (not saved). */
    public static function detect(): array
    {
        $found = [];
        $add = function (array $l) use (&$found) {
            $k = self::key($l['customerId'], $l['customerName'], $l['itemCode']);
            if (isset($found[$k])) { $found[$k]['quantity'] = max($found[$k]['quantity'], $l['quantity']); $found[$k]['reason'] .= ' · ' . $l['reason']; return; }
            $found[$k] = $l + ['autoKey' => $k];
        };
        // key customers' regular moving items below the low-stock limit (Supplied master)
        if (class_exists('SupplyController')) {
            try {
                new SupplyController();
                $lim = SupplyController::lowLimit();
                foreach (SupplyController::keyLowList() as $x) {
                    if (trim((string) $x['itemCode']) === '') continue;
                    $stock = (float) $x['stock'];
                    $q = max($lim - $stock, (float) $x['perMonth'] * 2, 1);
                    $add(['itemCode' => $x['itemCode'], 'description' => $x['productName'], 'brand' => $x['brand'], 'unit' => $x['unit'] ?: 'Nos',
                          'customerId' => $x['customerId'], 'customerName' => $x['customerName'], 'stockNow' => $stock, 'quantity' => ceil($q),
                          'reason' => '⭐ key customer · stock ' . rtrim(rtrim(number_format($stock, 2, '.', ''), '0'), '.') . ' below ' . rtrim(rtrim(number_format($lim, 2, '.', ''), '0'), '.') . ' · uses ~' . rtrim(rtrim(number_format((float) $x['perMonth'], 2, '.', ''), '0'), '.') . '/month']);
                }
            } catch (Throwable $e) { error_log('auto-po key low: ' . $e->getMessage()); }
        }
        // customers' regular items short of what they usually take (Stock reminders & regular items)
        if (class_exists('RegularItemController')) {
            try {
                foreach (RegularItemController::restockList(45) as $x) {
                    $q = (float) ($x['shortBy'] ?: ($x['usualQty'] ?: ($x['keepQty'] ?: 0)));
                    if ($q <= 0) continue;
                    $st = $x['stock']['free'] ?? null;
                    $add(['itemCode' => $x['itemCode'], 'description' => $x['productName'], 'brand' => $x['brand'], 'unit' => 'Nos',
                          'customerId' => $x['customerId'], 'customerName' => $x['customerName'], 'stockNow' => $st !== null ? (float) $st : null, 'quantity' => ceil($q),
                          'reason' => 'regular item ' . strtolower(str_replace('_', ' ', $x['status'])) . ($x['dueInDays'] !== null ? ' · next order in ' . $x['dueInDays'] . ' d' : '')]);
                }
            } catch (Throwable $e) { error_log('auto-po restock: ' . $e->getMessage()); }
        }
        return $found;
    }

    /** Save newly found low items as AUTO lines; skip ones already open, raised on a PO still pending, or removed lately. */
    public static function scan(?string $userId = null): int
    {
        self::ensure();
        $found = self::detect();
        try { db()->prepare("INSERT INTO `AppSetting` (k,v,updatedById,updatedAt) VALUES ('auto-po-scan',?,?,?) ON DUPLICATE KEY UPDATE v=VALUES(v), updatedAt=VALUES(updatedAt)")->execute([now_sql(), $userId, now_sql()]); } catch (Throwable $e) {}
        if (!$found) return 0;
        $busy = [];
        $s = db()->prepare("SELECT l.autoKey FROM `AutoPoLine` l LEFT JOIN `PurchaseOrder` p ON p.id=l.poId
            WHERE l.autoKey IS NOT NULL AND (l.status='OPEN' OR (l.status='RAISED' AND (p.id IS NULL OR p.status NOT IN ('RECEIVED','CANCELLED'))) OR (l.status='DISMISSED' AND l.updatedAt>?))");
        $s->execute([date('Y-m-d H:i:s', strtotime('-' . self::DISMISS_DAYS . ' days'))]);
        foreach ($s->fetchAll(PDO::FETCH_COLUMN) as $k) $busy[$k] = 1;
        $new = array_filter($found, fn($l) => !isset($busy[$l['autoKey']]));
        if (!$new) return 0;
        $brands = []; foreach ($new as $l) $brands[$l['itemCode']] = $l['brand'];
        $ven = self::vendorFor(array_column($new, 'itemCode'), $brands);
        $ins = db()->prepare('INSERT INTO `AutoPoLine` (id,source,autoKey,itemCode,description,brand,customerId,customerName,quantity,unit,unitPrice,discount,vendorId,vendorName,company,stockNow,reason,status,createdById,createdAt,updatedAt)
                              VALUES (?,\'AUTO\',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,\'OPEN\',?,?,?)');
        foreach ($new as $l) {
            $v = $ven[strtoupper($l['itemCode'])] ?? null;
            $ins->execute([gen_id(), $l['autoKey'], $l['itemCode'], mb_substr((string) $l['description'], 0, 500), $l['brand'] ?: null, $l['customerId'] ?: null, mb_substr((string) $l['customerName'], 0, 160),
                $l['quantity'], $l['unit'] ?: 'Nos', $v['unitPrice'] ?? null, $v['discount'] ?? null, $v['vendorId'] ?? null, $v['vendorName'] ?? null, 'TMS',
                $l['stockNow'], mb_substr($l['reason'], 0, 255), $userId, now_sql(), now_sql()]);
        }
        return count($new);
    }

    private static function lines(string $status): array
    {
        $w = $status === 'ALL' ? '1=1' : 'l.status=?';
        $s = db()->prepare("SELECT l.*, p.status AS poStatus, u.name AS createdByName FROM `AutoPoLine` l LEFT JOIN `PurchaseOrder` p ON p.id=l.poId LEFT JOIN `User` u ON u.id=l.createdById
                            WHERE $w ORDER BY l.status='OPEN' DESC, l.vendorName IS NULL, l.vendorName, l.createdAt DESC LIMIT 2000");
        $s->execute($status === 'ALL' ? [] : [$status]);
        return array_map(function ($r) {
            foreach (['quantity', 'unitPrice', 'discount', 'stockNow'] as $k) $r[$k] = $r[$k] !== null ? (float) $r[$k] : null;
            return $r;
        }, $s->fetchAll());
    }

    // GET /api/auto-po?status=
    public function index(): void
    {
        $a = self::guard();
        $last = null;
        try { $q = db()->prepare("SELECT v FROM `AppSetting` WHERE k='auto-po-scan'"); $q->execute(); $last = $q->fetchColumn() ?: null; } catch (Throwable $e) {}
        $added = 0;
        if (qp('scan') !== '0' && (!$last || strtotime($last) < time() - self::RESCAN_HOURS * 3600)) { $added = self::scan($a['id']); $last = now_sql(); }
        $st = strtoupper((string) qp('status', 'OPEN'));
        if (!in_array($st, ['OPEN', 'RAISED', 'DISMISSED', 'ALL'], true)) $st = 'OPEN';
        $counts = [];
        foreach (db()->query("SELECT status, COUNT(*) n FROM `AutoPoLine` GROUP BY status")->fetchAll() as $r) $counts[$r['status']] = (int) $r['n'];
        $vendors = [];
        try { $vendors = db()->query('SELECT id, name, email, phone, brands FROM `Vendor` WHERE isActive=1 ORDER BY name')->fetchAll(); } catch (Throwable $e) {}
        sendSuccess(['lines' => self::lines($st), 'counts' => $counts, 'vendors' => $vendors, 'lastScan' => $last, 'added' => $added, 'driver' => Mailer::driver()]);
    }

    // POST /api/auto-po/scan
    public function scanNow(): void
    {
        $a = self::guard();
        $n = self::scan($a['id']);
        log_activity($a['id'], 'AUTO_PO_SCAN', 'AutoPoLine', '', ['added' => $n]);
        sendSuccess(['added' => $n, 'lines' => self::lines('OPEN')], $n ? $n . ' low item' . ($n === 1 ? '' : 's') . ' added to the list' : 'No new low items — the list is up to date');
    }

    /** Body → line fields (shared by add / edit / upload). */
    private static function clean(array $b, bool $partial = false): array
    {
        $f = [];
        $has = fn($k) => !$partial || array_key_exists($k, $b);
        if ($has('itemCode')) $f['itemCode'] = self::str($b['itemCode'] ?? '', 120) !== null ? strtoupper(self::str($b['itemCode'], 120)) : null;
        if ($has('description')) $f['description'] = self::str($b['description'] ?? '', 500);
        if ($has('brand')) $f['brand'] = self::str($b['brand'] ?? '', 100);
        if ($has('quantity')) {
            $q = self::num($b['quantity'] ?? '');
            if ($q === null || $q <= 0) sendError('Enter the quantity to order.', 400);
            $f['quantity'] = $q;
        }
        if ($has('unit')) $f['unit'] = self::str($b['unit'] ?? '', 20) ?: 'Nos';
        if ($has('unitPrice')) { $p = self::num($b['unitPrice'] ?? ''); if ($p !== null && $p < 0) sendError('The price cannot be below 0.', 400); $f['unitPrice'] = $p; }
        if ($has('discount')) { $d = self::num($b['discount'] ?? ''); if ($d !== null && ($d < 0 || $d > 100)) sendError('Discount must be 0–100 %.', 400); $f['discount'] = $d; }
        if ($has('note')) $f['note'] = self::str($b['note'] ?? '', 500);
        if ($has('company')) $f['company'] = in_array($c = strtoupper((string) ($b['company'] ?? 'TMS')), ['TMS', 'APJ'], true) ? $c : 'TMS';
        if ($has('vendorId') || $has('vendorName')) {
            $vid = trim((string) ($b['vendorId'] ?? ''));
            if ($vid !== '') {
                $s = db()->prepare('SELECT id, name FROM `Vendor` WHERE id=?'); $s->execute([$vid]); $v = $s->fetch();
                if (!$v) sendError('Vendor not found.', 404);
                $f['vendorId'] = $v['id']; $f['vendorName'] = $v['name'];
            } else { $f['vendorId'] = null; $f['vendorName'] = self::str($b['vendorName'] ?? '', 160); }
        }
        if ($has('customerId') || $has('customerName')) {
            $cid = trim((string) ($b['customerId'] ?? ''));
            if ($cid !== '') {
                $s = db()->prepare('SELECT id, companyName FROM `Customer` WHERE id=?'); $s->execute([$cid]); $c = $s->fetch();
                if (!$c) sendError('Customer not found.', 404);
                $f['customerId'] = $c['id']; $f['customerName'] = $c['companyName'];
            } else { $f['customerId'] = null; $f['customerName'] = self::str($b['customerName'] ?? '', 160); }
        }
        if (!$partial && !$f['itemCode'] && !$f['description']) sendError('Enter the item code or description.', 400);
        return $f;
    }

    private static function one(string $id): array
    {
        $s = db()->prepare('SELECT * FROM `AutoPoLine` WHERE id=?'); $s->execute([$id]);
        $r = $s->fetch();
        if (!$r) sendError('Line not found.', 404);
        return $r;
    }

    // POST /api/auto-po
    public function create(): void
    {
        $a = self::guard();
        $f = self::clean(request_body());
        if (empty($f['vendorId']) && empty($f['vendorName']) && $f['itemCode']) {   // suggest the vendor / price like the auto lines
            $v = self::vendorFor([$f['itemCode']], [$f['itemCode'] => $f['brand']])[$f['itemCode']] ?? null;
            if ($v) { $f['vendorId'] = $v['vendorId']; $f['vendorName'] = $v['vendorName']; if ($f['unitPrice'] === null) $f['unitPrice'] = $v['unitPrice']; }
        }
        $id = self::insert($f, 'MANUAL', $a['id']);
        log_activity($a['id'], 'AUTO_PO_LINE_ADDED', 'AutoPoLine', $id, ['item' => $f['itemCode'] ?: $f['description']]);
        sendSuccess(['line' => self::one($id)], 'Added ' . ($f['itemCode'] ?: $f['description']), 201);
    }

    private static function insert(array $f, string $source, string $uid): string
    {
        $id = gen_id();
        $row = $f + ['id' => $id, 'source' => $source, 'status' => 'OPEN', 'createdById' => $uid, 'createdAt' => now_sql(), 'updatedAt' => now_sql()];
        if (!empty($row['itemCode']) && empty($row['description'])) {
            try { $s = db()->prepare('SELECT COALESCE(NULLIF(description,\'\'), itemName) FROM `Stock` WHERE itemCode=? LIMIT 1'); $s->execute([$row['itemCode']]); $row['description'] = $s->fetchColumn() ?: $row['itemCode']; } catch (Throwable $e) {}
        }
        db()->prepare('INSERT INTO `AutoPoLine` (' . implode(',', array_map(fn($k) => "`$k`", array_keys($row))) . ') VALUES (' . implode(',', array_fill(0, count($row), '?')) . ')')->execute(array_values($row));
        return $id;
    }

    // PUT /api/auto-po/:id
    public function update(string $id): void
    {
        $a = self::guard();
        $l = self::one($id);
        if ($l['status'] !== 'OPEN') sendError('This line is already on PO ' . ($l['poNumber'] ?: '') . ' — change the PO instead.', 409);
        $f = self::clean(request_body(), true);
        if (!$f) sendError('Nothing to change.', 400);
        $f['updatedAt'] = now_sql();
        db()->prepare('UPDATE `AutoPoLine` SET ' . implode(',', array_map(fn($k) => "`$k`=?", array_keys($f))) . ' WHERE id=?')->execute(array_merge(array_values($f), [$id]));
        sendSuccess(['line' => self::one($id)], 'Saved');
    }

    // DELETE /api/auto-po/:id    POST /api/auto-po/delete { ids }
    public function delete(string $id): void { $a = self::guard(); $n = self::remove([$id], $a); sendSuccess(['deleted' => $n], $n ? 'Deleted' : 'Nothing deleted'); }
    public function deleteMany(): void
    {
        $a = self::guard();
        $ids = array_slice(array_values(array_filter(array_map('strval', (array) (request_body()['ids'] ?? [])))), 0, 1000);
        if (!$ids) sendError('Tick the lines to delete.', 400);
        $n = self::remove($ids, $a);
        sendSuccess(['deleted' => $n], $n . ' line' . ($n === 1 ? '' : 's') . ' deleted');
    }
    private static function remove(array $ids, array $a): int
    {
        $n = 0;
        foreach ($ids as $id) {
            $s = db()->prepare('SELECT * FROM `AutoPoLine` WHERE id=?'); $s->execute([$id]); $l = $s->fetch();
            if (!$l || $l['status'] === 'RAISED') continue;
            if ($l['source'] === 'AUTO') db()->prepare("UPDATE `AutoPoLine` SET status='DISMISSED', updatedAt=? WHERE id=?")->execute([now_sql(), $id]);   // not suggested again for 30 days
            else db()->prepare('DELETE FROM `AutoPoLine` WHERE id=?')->execute([$id]);
            $n++;
        }
        if ($n) log_activity($a['id'], 'AUTO_PO_LINES_DELETED', 'AutoPoLine', '', ['count' => $n]);
        return $n;
    }

    // POST /api/auto-po/:id/restore — a removed AUTO line back on the list
    public function restore(string $id): void
    {
        self::guard();
        $l = self::one($id);
        if ($l['status'] !== 'DISMISSED') sendError('Only removed lines can be put back.', 400);
        db()->prepare("UPDATE `AutoPoLine` SET status='OPEN', updatedAt=? WHERE id=?")->execute([now_sql(), $id]);
        sendSuccess(['line' => self::one($id)], 'Back on the list');
    }

    private const COLS = ['Item code', 'Description', 'Brand', 'Qty', 'Unit', 'Unit price', 'Discount %', 'Vendor', 'Customer', 'TMS / APJ', 'Note'];

    // GET /api/auto-po/template
    public function template(): void
    {
        self::guard();
        $wb = new StyledXlsxWriter();
        $sh = $wb->addSheet('Items to order');
        $wb->setWidths($sh, [20, 40, 14, 8, 8, 12, 11, 28, 28, 10, 30]);
        $wb->addRow($sh, self::COLS, 'header', 22);
        $wb->addRow($sh, ['APKT1604PDR', 'Insert APKT 1604 PDR (example — delete this row)', 'Taegutec', 50, 'Nos', 310, '', 'Vendor name as on the Vendors page', 'Customer name (optional)', 'TMS', '']);
        $wb->freeze($sh, 1);
        $h = $wb->addSheet('How to fill');
        $wb->setWidths($h, [110]);
        foreach (['One row per item to order. Item code or Description is needed, and Qty.',
                  'Vendor: the vendor name as on the Vendors page (a new name is kept as typed). Left blank → the vendor from the price list / last PO is filled in.',
                  'TMS / APJ: which of our companies orders it (blank = TMS). Unit price and Discount % are optional.',
                  'Upload on Vendors → Auto PO → Upload Excel. You see every row before it is added; then tick the rows and press Raise PO.'] as $t) $wb->addRow($h, [$t]);
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="auto-po-template.xlsx"');
        echo $wb->output(); exit;
    }

    // POST /api/auto-po/upload  multipart file, mode=check|save
    public function upload(): void
    {
        $a = self::guard();
        if (empty($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) sendError('Choose the Excel file (.xlsx or .csv).', 400);
        $tmp = $_FILES['file']['tmp_name']; $name = (string) ($_FILES['file']['name'] ?? '');
        if (preg_match('/\.csv$/i', $name)) { $rows = []; if (($fh = fopen($tmp, 'r')) !== false) { while (($r = fgetcsv($fh)) !== false) $rows[] = $r; fclose($fh); } $sheets = [['name' => 'CSV', 'rows' => $rows]]; }
        else { try { $sheets = XlsxReader::readAllSheets($tmp); } catch (\Exception $e) { sendError('Could not read the file: ' . $e->getMessage(), 400); } }
        $norm = fn($h) => preg_replace('/[^a-z]/', '', mb_strtolower((string) $h));
        $map = ['itemcode' => 'itemCode', 'code' => 'itemCode', 'partno' => 'itemCode', 'description' => 'description', 'itemname' => 'description', 'productname' => 'description', 'item' => 'description',
                'brand' => 'brand', 'make' => 'brand', 'qty' => 'quantity', 'quantity' => 'quantity', 'orderqty' => 'quantity', 'unit' => 'unit', 'uom' => 'unit',
                'unitprice' => 'unitPrice', 'price' => 'unitPrice', 'rate' => 'unitPrice', 'discount' => 'discount', 'disc' => 'discount', 'vendor' => 'vendorName', 'supplier' => 'vendorName', 'vendorname' => 'vendorName',
                'customer' => 'customerName', 'customername' => 'customerName', 'tmsapj' => 'company', 'company' => 'company', 'firm' => 'company', 'note' => 'note', 'notes' => 'note', 'remarks' => 'note'];
        $vendors = []; foreach (db()->query('SELECT id, name FROM `Vendor` WHERE isActive=1')->fetchAll() as $v) $vendors[mb_strtolower(trim($v['name']))] = $v;
        $custs = []; foreach (db()->query('SELECT id, companyName FROM `Customer`')->fetchAll() as $c) $custs[mb_strtolower(trim($c['companyName']))] = $c;
        $out = []; $ok = 0; $bad = 0;
        foreach ($sheets as $sh) {
            $hdr = null; $cols = [];
            foreach (array_slice($sh['rows'], 0, 15, true) as $i => $row) {
                $c = [];
                foreach ((array) $row as $k => $v) { $h = $norm($v); if (isset($map[$h]) && !in_array($map[$h], $c, true)) $c[$k] = $map[$h]; }
                if (in_array('quantity', $c, true) && (in_array('itemCode', $c, true) || in_array('description', $c, true))) { $hdr = $i; $cols = $c; break; }
            }
            if ($hdr === null) continue;
            foreach (array_slice($sh['rows'], $hdr + 1, null, true) as $i => $row) {
                $r = []; foreach ($cols as $k => $f) $r[$f] = trim((string) ($row[$k] ?? ''));
                if (!array_filter($r, fn($v) => $v !== '')) continue;
                if (preg_match('/\(example/i', $r['description'] ?? '')) continue;
                $p = [];
                $q = self::num($r['quantity'] ?? '');
                if (($r['itemCode'] ?? '') === '' && ($r['description'] ?? '') === '') $p[] = 'no item code or description';
                if ($q === null || $q <= 0) $p[] = 'no quantity';
                $pr = self::num($r['unitPrice'] ?? ''); if (($r['unitPrice'] ?? '') !== '' && $pr === null) $p[] = 'price is not a number';
                $vn = $r['vendorName'] ?? ''; $v = $vn !== '' ? ($vendors[mb_strtolower($vn)] ?? null) : null;
                $cn = $r['customerName'] ?? ''; $cu = $cn !== '' ? ($custs[mb_strtolower($cn)] ?? null) : null;
                $line = ['row' => $i + 1, 'sheet' => $sh['name'], 'itemCode' => strtoupper($r['itemCode'] ?? ''), 'description' => $r['description'] ?? '', 'brand' => $r['brand'] ?? '',
                         'quantity' => $q, 'unit' => ($r['unit'] ?? '') ?: 'Nos', 'unitPrice' => $pr, 'discount' => self::num($r['discount'] ?? ''),
                         'vendorId' => $v['id'] ?? null, 'vendorName' => $v['name'] ?? ($vn ?: null), 'vendorNew' => $vn !== '' && !$v,
                         'customerId' => $cu['id'] ?? null, 'customerName' => $cu['companyName'] ?? ($cn ?: null),
                         'company' => strtoupper($r['company'] ?? '') === 'APJ' ? 'APJ' : 'TMS', 'note' => $r['note'] ?? '', 'problems' => $p];
                if ($p) $bad++; else $ok++;
                $out[] = $line;
            }
        }
        if (!$out) sendError('No rows found — the sheet needs an "Item code" or "Description" column and a "Qty" column (use the template).', 400);
        if (($_POST['mode'] ?? 'check') !== 'save') sendSuccess(['rows' => $out, 'ok' => $ok, 'bad' => $bad]);
        $added = 0;
        $need = []; foreach ($out as $l) if (!$l['problems'] && !$l['vendorName'] && $l['itemCode']) $need[$l['itemCode']] = $l['brand'];
        $ven = $need ? self::vendorFor(array_keys($need), $need) : [];
        foreach ($out as $l) {
            if ($l['problems']) continue;
            if (!$l['vendorName'] && isset($ven[$l['itemCode']])) { $l['vendorId'] = $ven[$l['itemCode']]['vendorId']; $l['vendorName'] = $ven[$l['itemCode']]['vendorName']; if ($l['unitPrice'] === null) $l['unitPrice'] = $ven[$l['itemCode']]['unitPrice']; }
            self::insert(['itemCode' => $l['itemCode'] ?: null, 'description' => mb_substr($l['description'], 0, 500) ?: null, 'brand' => $l['brand'] ?: null, 'quantity' => $l['quantity'], 'unit' => $l['unit'],
                'unitPrice' => $l['unitPrice'], 'discount' => $l['discount'], 'vendorId' => $l['vendorId'], 'vendorName' => $l['vendorName'] ? mb_substr($l['vendorName'], 0, 160) : null,
                'customerId' => $l['customerId'], 'customerName' => $l['customerName'] ? mb_substr($l['customerName'], 0, 160) : null, 'company' => $l['company'], 'note' => mb_substr($l['note'], 0, 500) ?: null], 'UPLOAD', $a['id']);
            $added++;
        }
        log_activity($a['id'], 'AUTO_PO_UPLOAD', 'AutoPoLine', '', ['added' => $added, 'skipped' => $bad]);
        sendSuccess(['added' => $added, 'skipped' => $bad], $added . ' item' . ($added === 1 ? '' : 's') . ' added' . ($bad ? ' · ' . $bad . ' row' . ($bad === 1 ? '' : 's') . ' with problems skipped' : ''));
    }

    // POST /api/auto-po/raise { ids, gstPercent, requiredBy, notes, paymentTerms, deliveryTerms }
    public function raise(): void
    {
        $a = self::guard();
        $b = request_body();
        $ids = array_slice(array_values(array_unique(array_filter(array_map('strval', (array) ($b['ids'] ?? []))))), 0, 500);
        if (!$ids) sendError('Tick the items to put on the PO.', 400);
        $in = implode(',', array_fill(0, count($ids), '?'));
        $s = db()->prepare("SELECT * FROM `AutoPoLine` WHERE id IN ($in) AND status='OPEN' ORDER BY createdAt"); $s->execute($ids);
        $lines = $s->fetchAll();
        if (!$lines) sendError('These items are already on a PO.', 409);
        $noVendor = array_filter($lines, fn($l) => !$l['vendorId'] && !$l['vendorName']);
        if ($noVendor) sendError('Choose the vendor for: ' . implode(', ', array_slice(array_map(fn($l) => $l['itemCode'] ?: $l['description'], $noVendor), 0, 5)) . (count($noVendor) > 5 ? '…' : ''), 400);
        $groups = [];
        foreach ($lines as $l) $groups[($l['vendorId'] ?: 'N:' . mb_strtolower($l['vendorName'])) . '|' . $l['company']][] = $l;
        $po = new PurchaseOrderController();
        $made = [];
        foreach ($groups as $g) {
            $f = $g[0];
            $custs = array_values(array_unique(array_filter(array_column($g, 'customerName'))));
            $body = ['company' => $f['company'], 'vendorId' => $f['vendorId'], 'vendorName' => $f['vendorName'], 'poDate' => date('Y-m-d'),
                     'requiredBy' => $b['requiredBy'] ?? null, 'gstPercent' => $b['gstPercent'] ?? null, 'notes' => $b['notes'] ?? null,
                     'paymentTerms' => $b['paymentTerms'] ?? null, 'deliveryTerms' => $b['deliveryTerms'] ?? null,
                     'subject' => 'Purchase order' . ($custs ? ' — for ' . implode(', ', array_slice($custs, 0, 3)) . (count($custs) > 3 ? '…' : '') : ''),
                     'customerId' => count($custs) === 1 ? $f['customerId'] : null, 'customerName' => count($custs) === 1 ? $custs[0] : null,
                     'items' => array_map(fn($l) => ['itemCode' => $l['itemCode'], 'description' => $l['description'] ?: $l['itemCode'], 'brand' => $l['brand'], 'quantity' => (float) $l['quantity'], 'unit' => $l['unit'],
                         'unitPrice' => $l['unitPrice'], 'discount' => $l['discount'], 'customerName' => $l['customerName']], $g)];
            $rec = $po->createRecord($body, $a);
            $up = db()->prepare("UPDATE `AutoPoLine` SET status='RAISED', poId=?, poNumber=?, raisedAt=?, updatedAt=? WHERE id=?");
            foreach ($g as $l) $up->execute([$rec['id'], $rec['poNumber'], now_sql(), now_sql(), $l['id']]);
            $made[] = ['id' => $rec['id'], 'poNumber' => $rec['poNumber'], 'company' => $rec['company'], 'vendorName' => $rec['vendorName'], 'vendorEmail' => $rec['vendorEmail'] ?? null,
                       'totalAmount' => (float) $rec['totalAmount'], 'items' => count($g),
                       'lines' => array_map(fn($l) => ['itemCode' => $l['itemCode'], 'description' => $l['description'], 'brand' => $l['brand'], 'quantity' => (float) $l['quantity'], 'unit' => $l['unit'], 'unitPrice' => $l['unitPrice'] !== null ? (float) $l['unitPrice'] : null], $g)];
        }
        log_activity($a['id'], 'AUTO_PO_RAISED', 'PurchaseOrder', implode(',', array_column($made, 'id')), ['pos' => array_column($made, 'poNumber'), 'lines' => count($lines)]);
        sendSuccess(['pos' => $made, 'driver' => Mailer::driver()], count($made) . ' purchase order' . (count($made) === 1 ? '' : 's') . ' raised: ' . implode(', ', array_column($made, 'poNumber')), 201);
    }

    /** For the morning alert: open lines to order (after a fresh check). */
    public static function openCount(): array
    {
        self::ensure();
        self::scan(null);
        $r = db()->query("SELECT COUNT(*) n, COUNT(DISTINCT COALESCE(vendorName,'?')) v, SUM(source='AUTO') auto FROM `AutoPoLine` WHERE status='OPEN'")->fetch();
        $top = db()->query("SELECT itemCode, customerName FROM `AutoPoLine` WHERE status='OPEN' ORDER BY source='AUTO' DESC, createdAt DESC LIMIT 3")->fetchAll();
        return ['n' => (int) $r['n'], 'vendors' => (int) $r['v'], 'auto' => (int) $r['auto'], 'top' => $top];
    }
}
