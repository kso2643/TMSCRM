<?php
/**
 * Supplied master (v11.66) — Orders → "📦 Supplied master": what was supplied to which customer, and when.
 *
 * One list made of:
 *   • order items marked supplied on the Orders page (supplied date, qty supplied, rate, invoice no.), and
 *   • old supplies uploaded from the Excel template (Orders → Supplied master → ⬆ Upload Excel;
 *     the upload is the generic one in BulkImportController, page "supplied").
 *
 *   GET    /api/supplied?from&to&customer&q&firm&engineerId&source   lines + totals + by customer / by item
 *   GET    /api/supplied/export?…                                      the same as Excel
 *   DELETE /api/supplied/:id                                           an uploaded line (Admin / Super Admin)
 */
class SupplyController
{
    public static function schema(): array
    {
        return ['SupplyRecord' => ['create' => "CREATE TABLE IF NOT EXISTS `SupplyRecord` (
  `id` VARCHAR(30) NOT NULL, `supplyDate` DATE NOT NULL, `customerId` VARCHAR(30) NULL, `customerName` VARCHAR(255) NOT NULL,
  `itemCode` VARCHAR(100) NULL, `productName` VARCHAR(255) NOT NULL, `brand` VARCHAR(100) NULL, `category` VARCHAR(100) NULL,
  `quantity` DECIMAL(14,2) NOT NULL DEFAULT 0, `unit` VARCHAR(20) NULL, `unitPrice` DECIMAL(14,2) NULL, `value` DECIMAL(16,2) NULL,
  `invoiceNo` VARCHAR(80) NULL, `dcNo` VARCHAR(80) NULL, `poNumber` VARCHAR(80) NULL, `firm` VARCHAR(5) NULL, `engineerId` VARCHAR(30) NULL,
  `notes` TEXT NULL, `createdById` VARCHAR(30) NULL, `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`), KEY `SupplyRecord_date_idx` (`supplyDate`), KEY `SupplyRecord_cust_idx` (`customerName`), KEY `SupplyRecord_code_idx` (`itemCode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci", 'columns' => []],
                'Customer' => ['create' => '', 'columns' => ['isKey' => 'TINYINT(1) NOT NULL DEFAULT 0']]];   // v11.76: key customer
    }

    public function __construct() { ensure_schema(self::schema(), 'Supplied master'); }

    private static function seesAll(array $a): bool { return is_admin_tier($a['role']) || $a['role'] === 'ACCOUNTS'; }

    /** every supplied line (orders + uploaded), filtered */
    private static function lines(array $a): array
    {
        $from = qp('from') ?: null; $to = qp('to') ?: null;
        $firm = in_array(strtoupper((string) qp('firm', '')), ['TMS', 'APJ'], true) ? strtoupper(qp('firm')) : null;
        $eng = qp('engineerId') ?: null;
        if (!self::seesAll($a)) $eng = $a['id'];   // engineers: their own customers' supplies
        $src = strtoupper((string) qp('source', ''));
        $out = [];
        if ($src !== 'UPLOAD') {
            $w = ['(i.supplied=1 OR i.suppliedQty>0)']; $p = [];   // v11.76: partly supplied lines too (their supplied qty)
            $d = 'COALESCE(DATE(i.suppliedAt), o.deliveredDate, o.orderDate)';
            if ($from) { $w[] = "$d>=?"; $p[] = $from; }
            if ($to) { $w[] = "$d<=?"; $p[] = $to; }
            if ($firm) { $w[] = "COALESCE(o.firm,'TMS')=?"; $p[] = $firm; }
            if ($eng) { $w[] = '(o.engineerId=? OR c.createdById=?)'; $p[] = $eng; $p[] = $eng; }
            try {
                $s = db()->prepare("SELECT i.id, $d AS supplyDate, o.customerId, c.companyName AS customerName, i.itemCode, i.productName, i.brand, i.category,
                        CASE WHEN i.supplied=1 THEN i.quantity ELSE i.suppliedQty END AS quantity, IF(i.supplied=1,0,1) AS partly, i.unit, i.unitPrice, o.orderNo, o.poNumber, COALESCE(o.firm,'TMS') AS firm, o.engineerId, u.name AS engineerName, o.id AS orderId,
                        (SELECT GROUP_CONCAT(DISTINCT x.invoiceNo SEPARATOR ', ') FROM `OrderInvoice` x WHERE x.orderId=o.id AND x.invoiceNo IS NOT NULL) AS invoiceNo
                    FROM `CustomerOrderItem` i JOIN `CustomerOrder` o ON o.id=i.orderId LEFT JOIN `Customer` c ON c.id=o.customerId LEFT JOIN `User` u ON u.id=o.engineerId
                    WHERE " . implode(' AND ', $w));
                $s->execute($p);
                foreach ($s->fetchAll() as $r) {
                    $q = (float) $r['quantity']; $up = $r['unitPrice'] !== null ? (float) $r['unitPrice'] : null;
                    $out[] = ['id' => $r['id'], 'source' => 'ORDER', 'supplyDate' => $r['supplyDate'], 'customerId' => $r['customerId'], 'customerName' => $r['customerName'] ?: '—',
                        'itemCode' => $r['itemCode'], 'productName' => $r['productName'], 'brand' => $r['brand'], 'category' => $r['category'], 'quantity' => $q, 'unit' => $r['unit'] ?: 'PCS',
                        'unitPrice' => $up, 'value' => $up !== null ? round($q * $up, 2) : null, 'invoiceNo' => $r['invoiceNo'], 'dcNo' => null, 'orderNo' => $r['orderNo'], 'orderId' => $r['orderId'],
                        'poNumber' => $r['poNumber'], 'firm' => $r['firm'], 'engineerName' => $r['engineerName'], 'notes' => !empty($r['partly']) ? 'Partly supplied' : null];
                }
            } catch (PDOException $e) { /* orders not set up yet */ }
        }
        if ($src !== 'ORDER') {
            $w = ['1=1']; $p = [];
            if ($from) { $w[] = 's.supplyDate>=?'; $p[] = $from; }
            if ($to) { $w[] = 's.supplyDate<=?'; $p[] = $to; }
            if ($firm) { $w[] = "COALESCE(s.firm,'TMS')=?"; $p[] = $firm; }
            if ($eng) { $w[] = '(s.engineerId=? OR c.createdById=? OR (s.engineerId IS NULL AND s.createdById=?))'; array_push($p, $eng, $eng, $eng); }
            $s = db()->prepare('SELECT s.*, u.name AS engineerName FROM `SupplyRecord` s LEFT JOIN `Customer` c ON c.id=s.customerId LEFT JOIN `User` u ON u.id=s.engineerId WHERE ' . implode(' AND ', $w));
            $s->execute($p);
            foreach ($s->fetchAll() as $r) {
                $out[] = ['id' => $r['id'], 'source' => 'UPLOAD', 'supplyDate' => $r['supplyDate'], 'customerId' => $r['customerId'], 'customerName' => $r['customerName'],
                    'itemCode' => $r['itemCode'], 'productName' => $r['productName'], 'brand' => $r['brand'], 'category' => $r['category'], 'quantity' => (float) $r['quantity'], 'unit' => $r['unit'] ?: 'PCS',
                    'unitPrice' => $r['unitPrice'] !== null ? (float) $r['unitPrice'] : null, 'value' => $r['value'] !== null ? (float) $r['value'] : null, 'invoiceNo' => $r['invoiceNo'], 'dcNo' => $r['dcNo'],
                    'orderNo' => null, 'orderId' => null, 'poNumber' => $r['poNumber'], 'firm' => $r['firm'] ?: 'TMS', 'engineerName' => $r['engineerName'], 'notes' => $r['notes']];
            }
        }
        // customer / item search
        $cq = mb_strtolower(trim((string) qp('customer', ''))); $q = mb_strtolower(trim((string) qp('q', '')));
        if ($cq !== '' || $q !== '') $out = array_values(array_filter($out, function ($l) use ($cq, $q) {
            if ($cq !== '' && mb_strpos(mb_strtolower((string) $l['customerName']), $cq) === false) return false;
            if ($q !== '' && mb_strpos(mb_strtolower(implode(' ', [$l['itemCode'], $l['productName'], $l['brand'], $l['category'], $l['invoiceNo'], $l['orderNo'], $l['poNumber'], $l['dcNo']])), $q) === false) return false;
            return true;
        }));
        usort($out, fn($x, $y) => [$y['supplyDate'], $x['customerName']] <=> [$x['supplyDate'], $y['customerName']]);
        return $out;
    }

    public function index(): void
    {
        $a = authenticate();
        $lines = self::lines($a);
        $byC = []; $byI = [];
        foreach ($lines as $l) {
            $k = mb_strtolower($l['customerName']);
            $byC[$k] = $byC[$k] ?? ['customerName' => $l['customerName'], 'customerId' => $l['customerId'], 'lines' => 0, 'value' => 0.0, 'last' => null, 'items' => []];
            $byC[$k]['lines']++; $byC[$k]['value'] += (float) $l['value']; $byC[$k]['items'][mb_strtolower((string) ($l['itemCode'] ?: $l['productName']))] = 1;
            if (!$byC[$k]['last'] || $l['supplyDate'] > $byC[$k]['last']) $byC[$k]['last'] = $l['supplyDate'];
            $ik = mb_strtolower((string) ($l['itemCode'] ?: $l['productName']));
            $byI[$ik] = $byI[$ik] ?? ['itemCode' => $l['itemCode'], 'productName' => $l['productName'], 'brand' => $l['brand'], 'quantity' => 0.0, 'value' => 0.0, 'customers' => [], 'last' => null];
            $byI[$ik]['quantity'] += $l['quantity']; $byI[$ik]['value'] += (float) $l['value']; $byI[$ik]['customers'][$k] = 1;
            if (!$byI[$ik]['last'] || $l['supplyDate'] > $byI[$ik]['last']) $byI[$ik]['last'] = $l['supplyDate'];
        }
        $byC = array_map(function ($c) { $c['items'] = count($c['items']); $c['value'] = round($c['value'], 2); return $c; }, array_values($byC));
        $byI = array_map(function ($i) { $i['customers'] = count($i['customers']); $i['value'] = round($i['value'], 2); return $i; }, array_values($byI));
        usort($byC, fn($x, $y) => $y['value'] <=> $x['value']);
        usort($byI, fn($x, $y) => $y['value'] <=> $x['value']);
        $limit = 1500;
        sendSuccess(['lines' => array_slice($lines, 0, $limit), 'more' => max(0, count($lines) - $limit), 'byCustomer' => $byC, 'byItem' => array_slice($byI, 0, 500),
            'totals' => ['lines' => count($lines), 'value' => round(array_sum(array_map(fn($l) => (float) $l['value'], $lines)), 2), 'customers' => count($byC), 'items' => count($byI),
                'fromOrders' => count(array_filter($lines, fn($l) => $l['source'] === 'ORDER')), 'uploaded' => count(array_filter($lines, fn($l) => $l['source'] === 'UPLOAD'))],
            'canDelete' => in_array($a['role'], ['SUPER_ADMIN', 'ADMIN'], true), 'seesAll' => self::seesAll($a)]);
    }

    public function export(): void
    {
        $a = authenticate();
        $lines = self::lines($a);
        $w = new XlsxWriter('Supplied master');
        $w->addRow(['Supplied date', 'Customer', 'Item code', 'Product', 'Brand', 'Category', 'Qty', 'Unit', 'Rate', 'Value', 'Invoice no.', 'DC no.', 'Order no.', 'PO no.', 'Company', 'Engineer', 'From', 'Notes']);
        foreach ($lines as $l) $w->addRow([$l['supplyDate'] ? date('d-m-Y', strtotime($l['supplyDate'])) : '', $l['customerName'], $l['itemCode'] ?? '', $l['productName'], $l['brand'] ?? '', $l['category'] ?? '',
            $l['quantity'], $l['unit'], $l['unitPrice'] ?? '', $l['value'] ?? '', $l['invoiceNo'] ?? '', $l['dcNo'] ?? '', $l['orderNo'] ?? '', $l['poNumber'] ?? '', $l['firm'], $l['engineerName'] ?? '',
            $l['source'] === 'ORDER' ? 'Orders page' : 'Uploaded', $l['notes'] ?? '']);
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="supplied-master-' . date('Y-m-d') . '.xlsx"');
        echo $w->output(); exit;
    }

    /* ── v11.76: regular moving items + key customers + low stock limit ── */
    private const LOW_DEFAULT = 50;
    public static function lowLimit(): float
    {
        try { $s = db()->prepare("SELECT v FROM `AppSetting` WHERE k='key-low-stock'"); $s->execute(); $v = $s->fetchColumn(); if (is_numeric($v)) return max(0, (float) $v); } catch (Throwable $e) {}
        return self::LOW_DEFAULT;
    }

    /**
     * Items supplied to the same customer again and again: in 3+ different months of the last
     * 12 months (orders and uploaded old data). Each with how much, how often, stock now, key customer.
     */
    public static function regularMoving(array $a, int $minMonths = 3): array
    {
        $_GET['from'] = date('Y-m-d', strtotime('-12 months')); unset($_GET['to'], $_GET['q'], $_GET['customer'], $_GET['source']);
        $lines = self::lines($a);
        $g = [];
        foreach ($lines as $l) {
            $code = trim((string) $l['itemCode']);
            $ik = $code !== '' ? stock_code_key($code) : 'N:' . stock_name_key($l['productName']);
            $ck = $l['customerId'] ?: 'N:' . mb_strtolower($l['customerName']);
            $x = &$g[$ck . '|' . $ik];
            $x = $x ?? ['customerId' => $l['customerId'], 'customerName' => $l['customerName'], 'itemCode' => $code, 'productName' => $l['productName'], 'brand' => $l['brand'], 'unit' => $l['unit'],
                        'months' => [], 'times' => 0, 'qty' => 0.0, 'value' => 0.0, 'last' => null, 'first' => null];
            $x['months'][substr((string) $l['supplyDate'], 0, 7)] = 1; $x['times']++; $x['qty'] += (float) $l['quantity']; $x['value'] += (float) $l['value'];
            if (!$x['last'] || $l['supplyDate'] > $x['last']) $x['last'] = $l['supplyDate'];
            if (!$x['first'] || $l['supplyDate'] < $x['first']) $x['first'] = $l['supplyDate'];
            unset($x);
        }
        $out = array_values(array_filter($g, fn($x) => count($x['months']) >= $minMonths));
        // stock now (code written any way), key customers, already on the regular list
        $stock = [];
        $stockCode = [];
        foreach (db()->query('SELECT itemCode, availableStock FROM `Stock` WHERE isActive=1')->fetchAll() as $r) { $stock[stock_code_key($r['itemCode'])] = (float) $r['availableStock']; $stockCode[stock_code_key($r['itemCode'])] = $r['itemCode']; }
        $key = [];
        try { foreach (db()->query('SELECT id FROM `Customer` WHERE isKey=1')->fetchAll(PDO::FETCH_COLUMN) as $id) $key[$id] = 1; } catch (Throwable $e) {}
        $reg = [];
        try { RegularItemController::ensure(); foreach (db()->query('SELECT customerId, itemCode FROM `CustomerRegularItem` WHERE hidden=0')->fetchAll() as $r) $reg[$r['customerId'] . '|' . stock_code_key($r['itemCode'])] = 1; } catch (Throwable $e) {}
        $lim = self::lowLimit();
        foreach ($out as &$x) {
            $n = count($x['months']);
            $x['monthsCount'] = $n; unset($x['months']);
            $x['qty'] = round($x['qty'], 2); $x['value'] = round($x['value'], 2);
            $x['perMonth'] = round($x['qty'] / 12, 2);
            $k = stock_code_key($x['itemCode']);
            if ($x['itemCode'] !== '' && isset($stockCode[$k])) $x['itemCode'] = $stockCode[$k];   // the code as it is on the Stock page
            $x['stock'] = $x['itemCode'] !== '' && isset($stock[$k]) ? $stock[$k] : null;
            $x['isKey'] = !empty($key[$x['customerId']]);
            $x['onRegularList'] = !empty($reg[$x['customerId'] . '|' . $k]);
            $x['low'] = $x['stock'] === null ? null : $x['stock'] < $lim;
        }
        unset($x);
        usort($out, fn($p, $q) => [!$p['isKey'], !($p['low'] ?? false), -$p['monthsCount'], $p['customerName']] <=> [!$q['isKey'], !($q['low'] ?? false), -$q['monthsCount'], $q['customerName']]);
        return $out;
    }

    // GET /api/supplied/regular?keyOnly=1
    public function regular(): void
    {
        $a = authenticate();
        $list = self::regularMoving($a);
        if (qp('keyOnly') === '1') $list = array_values(array_filter($list, fn($x) => $x['isKey']));
        sendSuccess(['items' => $list, 'lowLimit' => self::lowLimit(), 'canEdit' => in_array($a['role'], ['SUPER_ADMIN', 'ADMIN'], true),
                     'counts' => ['items' => count($list), 'key' => count(array_filter($list, fn($x) => $x['isKey'])), 'keyLow' => count(array_filter($list, fn($x) => $x['isKey'] && $x['low']))]]);
    }

    // POST /api/supplied/key-customer { customerId, isKey }
    public function keyCustomer(): void
    {
        $a = authenticate();
        if (!in_array($a['role'], ['SUPER_ADMIN', 'ADMIN'], true)) sendError('Only Admin / Super Admin can mark key customers.', 403);
        $b = request_body();
        $s = db()->prepare('UPDATE `Customer` SET isKey=? WHERE id=?'); $s->execute([!empty($b['isKey']) ? 1 : 0, (string) ($b['customerId'] ?? '')]);
        $n = db()->prepare('SELECT companyName FROM `Customer` WHERE id=?'); $n->execute([(string) ($b['customerId'] ?? '')]); $name = $n->fetchColumn();
        if (!$name) sendError('Customer not found.', 404);
        log_activity($a['id'], 'KEY_CUSTOMER', 'Customer', (string) $b['customerId'], ['isKey' => !empty($b['isKey'])]);
        sendSuccess([], $name . (!empty($b['isKey']) ? ' is now a ⭐ key customer' : ' is no longer a key customer'));
    }

    // POST /api/supplied/low-limit { limit }
    public function setLowLimit(): void
    {
        $a = authenticate();
        if (!in_array($a['role'], ['SUPER_ADMIN', 'ADMIN'], true)) sendError('Only Admin / Super Admin can change this.', 403);
        $v = request_body()['limit'] ?? null;
        if (!is_numeric($v) || $v < 0) sendError('Enter a number.', 400);
        db()->prepare("INSERT INTO `AppSetting` (k,v,updatedById,updatedAt) VALUES ('key-low-stock',?,?,?) ON DUPLICATE KEY UPDATE v=VALUES(v), updatedById=VALUES(updatedById), updatedAt=VALUES(updatedAt)")
            ->execute([(string) (float) $v, $a['id'], now_sql()]);
        sendSuccess(['lowLimit' => (float) $v], 'Low-stock alert below ' . (float) $v);
    }

    /** For the daily alert: key customers' regular moving items with stock below the limit. */
    public static function keyLowList(): array
    {
        try { return array_values(array_filter(self::regularMoving(['role' => 'SUPER_ADMIN', 'id' => '']), fn($x) => $x['isKey'] && $x['low'])); }
        catch (Throwable $e) { error_log('keyLowList: ' . $e->getMessage()); return []; }
    }

    public function delete(string $id): void
    {
        $a = authenticate();
        if (!in_array($a['role'], ['SUPER_ADMIN', 'ADMIN'], true)) sendError('Only Admin / Super Admin can remove uploaded lines.', 403);
        $s = db()->prepare('DELETE FROM `SupplyRecord` WHERE id=?'); $s->execute([$id]);
        if (!$s->rowCount()) sendError('Not found — lines from the Orders page are changed there.', 404);
        log_activity($a['id'], 'SUPPLY_DELETED', 'SupplyRecord', $id, []);
        sendSuccess(['deleted' => true], 'Removed');
    }
}
