<?php
/**
 * Customer Orders — verbal commitments and purchase orders, with delivery
 * tracking. One row (CustomerOrder) per order, with one or more product
 * lines (CustomerOrderItem, mirrors QuotationItem's snapshot-on-the-row
 * shape so an order stays readable even if the Product catalog changes
 * later).
 *
 *   orderType='PO'     → a document is attached (see the document*
 *                        endpoints below).
 *   orderType='VERBAL' → verbalDetails holds what was agreed instead.
 *
 * Every authenticated user can see the full order list (same visibility
 * model as Meetings/Appointments). Creating one self-assigns engineerId
 * unless the caller is admin-tier and explicitly names someone else —
 * these are meant to be self-reported by the engineer who took the order.
 * Editing/deleting requires being the creator or admin-tier.
 */
class OrderController
{
    private const ORDER_TYPES = ['VERBAL', 'PO'];
    private const DELIVERY_STATUSES = ['PENDING', 'DELIVERED', 'PARTIALLY_DELIVERED', 'NOT_DELIVERED'];
    /** Delivery statuses that must carry a reason (stored in notDeliveredReason). */
    private const STATUSES_NEEDING_REASON = ['PARTIALLY_DELIVERED', 'NOT_DELIVERED'];
    /** Has the company ordered this from its own supplier yet? Set by admin-tier only. */
    private const PROCUREMENT_STATUSES = ['NOT_ORDERED', 'ORDERED'];
    /** Has the price / proforma invoice been confirmed with the customer? */
    private const PROFORMA_STATUSES = ['NOT_CONFIRMED', 'CONFIRMED'];

    /** extension => expected real MIME type, checked against the file's actual bytes via finfo. */
    private const ALLOWED_EXTENSIONS = [
        'pdf'  => 'application/pdf',
        'jpg'  => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png'  => 'image/png',
    ];
    private const MAX_FILE_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB

    /** TMS-ORD-yymm-nnnn-XX / APJ-ORD-… (each company counts on its own; ORD-… with no company):
     *  month of $when, next sequence that month, engineer's initials. */
    private static function nextOrderNo(?string $engineerId, ?string $when = null, ?string $firm = null): string
    {
        $prefix = (in_array($firm, ['TMS', 'APJ'], true) ? $firm . '-' : '') . 'ORD-' . date('ym', $when ? strtotime($when) : time()) . '-';
        $s = db()->prepare('SELECT orderNo FROM `CustomerOrder` WHERE orderNo LIKE ?');
        $s->execute([$prefix . '%']);
        $max = 0;
        foreach ($s->fetchAll(PDO::FETCH_COLUMN) as $no) $max = max($max, (int) substr($no, strlen($prefix), 4));
        return $prefix . str_pad((string) ($max + 1), 4, '0', STR_PAD_LEFT) . '-' . user_initials($engineerId);
    }

    /** Orders saved before order numbers existed get one, oldest first, by the month they were created. */
    private static function backfillNumbers(): void
    {
        try {
            $n = (int) db()->query('SELECT COUNT(*) FROM `CustomerOrder` WHERE orderNo IS NULL')->fetchColumn();
            if (!$n) return;
            $rows = db()->query('SELECT id, engineerId, createdAt, firm FROM `CustomerOrder` WHERE orderNo IS NULL ORDER BY createdAt, id')->fetchAll();
            $u = db()->prepare('UPDATE `CustomerOrder` SET orderNo=? WHERE id=? AND orderNo IS NULL');
            foreach ($rows as $r) $u->execute([self::nextOrderNo($r['engineerId'], $r['createdAt'], $r['firm'] ?? null), $r['id']]);
        } catch (Throwable $e) { error_log('Order numbers backfill: ' . $e->getMessage()); }
    }

    // GET /api/orders/next-number?firm=TMS|APJ — the number the next order will get (shown in the form)
    public function nextNumber(): void
    {
        $auth = authenticate();
        $firm = strtoupper((string) qp('firm', ''));
        $eng = trim((string) qp('engineerId', '')) ?: $auth['id'];
        sendSuccess(['orderNo' => self::nextOrderNo($eng, null, in_array($firm, ['TMS', 'APJ'], true) ? $firm : null)]);
    }

    public function __construct()
    {
        // Safety net for "Internal server error" on /api/orders when one of the
        // orders migrations hasn't been run on the live DB — see SchemaGuard.php.
        ensure_schema(self::schema(), 'migration_orders_all.sql');
        self::backfillNumbers();
        // Invoices raised against the order (one or more — part supplies get their own invoice)
        ensure_schema(['OrderInvoice' => ['create' => "CREATE TABLE IF NOT EXISTS `OrderInvoice` (
  `id` VARCHAR(30) NOT NULL, `orderId` VARCHAR(30) NOT NULL, `invoiceNo` VARCHAR(80) NOT NULL, `invoiceDate` DATE NULL,
  `amount` DECIMAL(14,2) NULL, `note` VARCHAR(500) NULL, `fileName` VARCHAR(255) NULL, `storedName` VARCHAR(80) NULL, `size` INT NULL,
  `createdById` VARCHAR(30) NULL, `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`), KEY `OrderInvoice_order` (`orderId`), KEY `OrderInvoice_no` (`invoiceNo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci", 'columns' => [
            'taxable' => 'DECIMAL(14,2) NULL', 'gstPercent' => 'DECIMAL(5,2) NULL', 'gstAmount' => 'DECIMAL(14,2) NULL']]], 'Order invoices');

        // One-time catch-up for orders that reached Delivered/Partially
        // delivered before autoMarkProcured() existed, so they don't keep
        // showing "Not ordered" next to "Delivered" forever. Matches
        // nothing once existing orders are fixed, so this is a cheap
        // no-op on every request after the first.
        db()->exec(
            "UPDATE `CustomerOrder` SET procurementStatus='ORDERED'
             WHERE procurementStatus='NOT_ORDERED' AND deliveryStatus IN ('DELIVERED','PARTIALLY_DELIVERED')"
        );
        // Same catch-up, now at the line level: any item already ticked
        // supplied before per-item procurement tracking existed.
        db()->exec(
            "UPDATE `CustomerOrderItem` SET procurementStatus='ORDERED'
             WHERE procurementStatus='NOT_ORDERED' AND supplied=1"
        );
    }

    /** Full current shape of the two orders tables — kept in sync with database/migration_orders_all.sql. */
    public static function schema(): array
    {
        $orderCols = "
  `id`                     VARCHAR(30)   NOT NULL,
  `customerId`             VARCHAR(30)   NOT NULL,
  `engineerId`             VARCHAR(30)   NOT NULL,
  `orderType`              VARCHAR(10)   NOT NULL DEFAULT 'VERBAL',
  `poDocumentOriginalName` VARCHAR(255)      NULL,
  `poDocumentStoredName`   VARCHAR(255)      NULL,
  `poDocumentMime`         VARCHAR(100)      NULL,
  `poDocumentSize`         INT               NULL,
  `verbalDetails`          TEXT              NULL,
  `orderDate`              DATE          NOT NULL,
  `deliveryStatus`         VARCHAR(20)   NOT NULL DEFAULT 'PENDING',
  `notDeliveredReason`     TEXT              NULL,
  `deliveredDate`          DATE              NULL,
  `notes`                  TEXT              NULL,
  `expectedDeliveryDate`   DATE              NULL,
  `procurementStatus`      VARCHAR(20)   NOT NULL DEFAULT 'NOT_ORDERED',
  `proformaStatus`         VARCHAR(20)   NOT NULL DEFAULT 'NOT_CONFIRMED',
  `createdAt`              DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt`              DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `CustomerOrder_customerId_idx` (`customerId`),
  KEY `CustomerOrder_engineerId_idx` (`engineerId`),
  KEY `CustomerOrder_orderDate_idx` (`orderDate`),
  KEY `CustomerOrder_deliveryStatus_idx` (`deliveryStatus`)";
        $orderFks = ",
  CONSTRAINT `CustomerOrder_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `CustomerOrder_engineerId_fkey` FOREIGN KEY (`engineerId`) REFERENCES `User` (`id`)     ON DELETE RESTRICT ON UPDATE CASCADE";

        $itemCols = "
  `id`          VARCHAR(30)   NOT NULL,
  `orderId`     VARCHAR(30)   NOT NULL,
  `productId`   VARCHAR(30)       NULL,
  `itemCode`    VARCHAR(100)  NOT NULL,
  `productName` VARCHAR(255)  NOT NULL,
  `unit`        VARCHAR(20)       NULL,
  `category`    VARCHAR(100)      NULL,
  `brand`       VARCHAR(100)      NULL,
  `quantity`    DECIMAL(14,2) NOT NULL,
  `supplied`    TINYINT(1)    NOT NULL DEFAULT 0,
  `suppliedAt`  DATETIME          NULL,
  `procurementStatus`    VARCHAR(20) NOT NULL DEFAULT 'NOT_ORDERED',
  `expectedDeliveryDate` DATE        NULL,
  `createdAt`   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `CustomerOrderItem_orderId_idx` (`orderId`),
  KEY `CustomerOrderItem_productId_idx` (`productId`)";
        $itemFks = ",
  CONSTRAINT `CustomerOrderItem_orderId_fkey`   FOREIGN KEY (`orderId`)   REFERENCES `CustomerOrder` (`id`) ON DELETE CASCADE  ON UPDATE CASCADE,
  CONSTRAINT `CustomerOrderItem_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product` (`id`)       ON DELETE SET NULL ON UPDATE CASCADE";

        $tail = ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
        return [
            'CustomerOrder' => [
                'create'   => "CREATE TABLE IF NOT EXISTS `CustomerOrder` ($orderCols$orderFks\n$tail",
                'fallback' => "CREATE TABLE IF NOT EXISTS `CustomerOrder` ($orderCols\n$tail",
                // Every column the table should have, not just the ones added
                // after the original CREATE TABLE — a half-pasted migration can
                // leave ANY of these missing, not only the newest ones. Columns
                // that have no sensible retrofit default (customerId, orderDate,
                // ...) go in as NULL-able here even though the fresh-create path
                // above makes them NOT NULL — the app always supplies them on
                // insert either way, and a repair that can fail on existing rows
                // isn't a safety net.
                'columns'  => [
                    'customerId'             => 'VARCHAR(30) NULL',
                    'engineerId'             => 'VARCHAR(30) NULL',
                    'orderType'              => "VARCHAR(10) NOT NULL DEFAULT 'VERBAL'",
                    'firm'                   => 'VARCHAR(5) NULL',   // our company the order is for: TMS / APJ
                    // ORD-yymm-nnnn-XX — like the price request numbers (XX = engineer's initials)
                    'orderNo'                => 'VARCHAR(24) NULL',
                    'poDocumentOriginalName' => 'VARCHAR(255) NULL',
                    'poDocumentStoredName'   => 'VARCHAR(255) NULL',
                    'poDocumentMime'         => 'VARCHAR(100) NULL',
                    'poDocumentSize'         => 'INT NULL',
                    'verbalDetails'          => 'TEXT NULL',
                    'orderDate'              => 'DATE NULL',
                    'deliveryStatus'         => "VARCHAR(20) NOT NULL DEFAULT 'PENDING'",
                    'notDeliveredReason'     => 'TEXT NULL',
                    'deliveredDate'          => 'DATE NULL',
                    'notes'                  => 'TEXT NULL',
                    'expectedDeliveryDate'   => 'DATE NULL',
                    'procurementStatus'      => "VARCHAR(20) NOT NULL DEFAULT 'NOT_ORDERED'",
                    'proformaStatus'         => "VARCHAR(20) NOT NULL DEFAULT 'NOT_CONFIRMED'",
                    // order value in ₹ (optional) — for the sales report by engineer
                    'orderValue'             => 'DECIMAL(14,2) NULL',
                    // customer's PO number (read from the PO PDF or typed)
                    'poNumber'               => 'VARCHAR(80) NULL',
                    // v11.67: uploaded from Excel (old orders) — their supplied lines never move stock
                    'importedAt'             => 'DATETIME NULL',
                    'createdAt'              => 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
                    'updatedAt'              => 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
                ],
                // Seen on at least one live DB: a leftover `userId` column +
                // FK from an earlier/abandoned version of this table, never
                // part of this app's schema. Harmless if NULL-able, but if
                // it's NOT NULL with a default that matches no real user
                // (e.g. DEFAULT ''), it silently breaks every single insert
                // with a 1452 FK violation, since this app never sets it.
                'drop_columns' => [
                    'userId' => 'CustomerOrder_userId_fkey',
                    'orderNumber' => 'CustomerOrder_orderNumber_key',
                ],
            ],
            'CustomerOrderItem' => [
                'create'   => "CREATE TABLE IF NOT EXISTS `CustomerOrderItem` ($itemCols$itemFks\n$tail",
                'fallback' => "CREATE TABLE IF NOT EXISTS `CustomerOrderItem` ($itemCols\n$tail",
                'columns'  => [
                    'orderId'     => 'VARCHAR(30) NULL',
                    'productId'   => 'VARCHAR(30) NULL',
                    'itemCode'    => 'VARCHAR(100) NULL',
                    'productName' => 'VARCHAR(255) NULL',
                    'unit'        => 'VARCHAR(20) NULL',
                    'category'    => 'VARCHAR(100) NULL',
                    'brand'       => 'VARCHAR(100) NULL',
                    'quantity'    => 'DECIMAL(14,2) NULL',
                    'supplied'    => 'TINYINT(1) NOT NULL DEFAULT 0',
                    'suppliedAt'  => 'DATETIME NULL',
                    'procurementStatus'    => "VARCHAR(20) NOT NULL DEFAULT 'NOT_ORDERED'",
                    'expectedDeliveryDate' => 'DATE NULL',
                    // the day WE ordered this line from our supplier (each product has its own)
                    'orderedOn'   => 'DATE NULL',
                    'createdAt'   => 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
                    // quantity supplied so far (partial supply); NULL on old lines = all or nothing by "supplied"
                    'suppliedQty' => 'DECIMAL(14,2) NULL',
                    // price per unit on the customer's PO (optional)
                    'unitPrice'   => 'DECIMAL(14,2) NULL',
                    // the quotation the price came from (v11.90 — picked on the order form)
                    'quotationNo' => 'VARCHAR(60) NULL',
                    // a typed-in item not in Products: PENDING until a Manager / Admin / Super Admin confirms the code,
                    // then it is added to Products and Stock (CONFIRMED)
                    'reviewStatus' => 'VARCHAR(10) NULL', 'reviewedById' => 'VARCHAR(30) NULL', 'reviewedAt' => 'DATETIME NULL',
                ],
            ],
        ];
    }

    /**
     * POST /api/orders/po-match { text, codes[] } — helps the order form after a PO PDF is read
     * in the browser: which customer's name appears on the PO, and which item codes are in Products.
     */
    public function poMatch(): void
    {
        authenticate();
        $b = request_body();
        $norm = function (string $t): string {
            $t = mb_strtolower($t);
            $t = preg_replace('/\b(private|pvt|limited|ltd|llp|inc|co|company|india|the|and|m\/s|ms)\b\.?/u', ' ', $t);
            return trim(preg_replace('/[^a-z0-9]+/u', ' ', $t));
        };
        $text = ' ' . $norm(mb_substr((string) ($b['text'] ?? ''), 0, 200000)) . ' ';
        $best = null; $bestLen = 0;
        foreach (db()->query('SELECT id, companyName FROM `Customer`')->fetchAll() as $c) {
            $n = $norm((string) $c['companyName']);
            if (mb_strlen($n) < 4) continue;
            if (str_contains($text, ' ' . $n . ' ') && mb_strlen($n) > $bestLen) { $best = $c; $bestLen = mb_strlen($n); }
        }
        // our own companies are on every PO as the supplier — never pick them as the customer
        if ($best && preg_match('/\b(apj|tms)\b/i', $best['companyName']) && preg_match('/tech|tool|machine/i', $best['companyName'])) $best = null;
        $codes = array_slice(array_values(array_unique(array_filter(array_map(fn($x) => strtoupper(trim((string) $x)), (array) ($b['codes'] ?? []))))), 0, 300);
        $products = [];
        if ($codes) {
            $in = implode(',', array_fill(0, count($codes), '?'));
            $q = db()->prepare("SELECT id, itemCode, productName, unit, brand, category FROM `Product` WHERE UPPER(itemCode) IN ($in)");
            $q->execute($codes);
            foreach ($q->fetchAll() as $p) $products[strtoupper($p['itemCode'])] = $p;
        }
        sendSuccess(['customer' => $best, 'products' => (object) $products]);
    }

    /** Optional order value (₹) from the body → number or null. */
    public static function orderValue(array $b): ?float
    {
        $v = str_replace([',', '₹', ' '], '', (string) ($b['orderValue'] ?? ''));
        if ($v === '') return null;
        if (!is_numeric($v) || (float) $v < 0) sendError('Enter the order value as a number.', 400);
        return round((float) $v, 2);
    }

    private function storageDir(): string
    {
        $dir = UPLOADS_PATH . '/orders';
        if (!is_dir($dir)) mkdir($dir, 0755, true);
        return $dir;
    }

    private function fetchRow(string $id): ?array
    {
        $s = db()->prepare(
            'SELECT o.*, c.companyName, c.contactPerson, c.contactNumber,
                    u.name AS engineerName, u.role AS engineerRole
             FROM `CustomerOrder` o
             LEFT JOIN `Customer` c ON c.id = o.customerId
             LEFT JOIN `User` u ON u.id = o.engineerId
             WHERE o.id=? LIMIT 1'
        );
        $s->execute([$id]);
        return $s->fetch() ?: null;
    }

    private function fetchItems(string $orderId): array
    {
        $s = db()->prepare('SELECT * FROM `CustomerOrderItem` WHERE orderId=? ORDER BY createdAt ASC');
        $s->execute([$orderId]);
        return $s->fetchAll();
    }

    private function shape(array $row, ?array $items = null): array
    {
        return [
            'id'                 => $row['id'],
            'customer'           => [
                'id' => $row['customerId'], 'companyName' => $row['companyName'],
                'contactPerson' => $row['contactPerson'], 'contactNumber' => $row['contactNumber'],
            ],
            'engineer'           => ['id' => $row['engineerId'], 'name' => $row['engineerName'], 'role' => $row['engineerRole']],
            'orderType'          => $row['orderType'],
            'firm'               => $row['firm'] ?? null,
            'orderNo'            => $row['orderNo'] ?? null,
            'poDocument'         => $row['poDocumentStoredName'] ? [
                'originalName' => $row['poDocumentOriginalName'],
                'mime'         => $row['poDocumentMime'],
                'size'         => (int) $row['poDocumentSize'],
                'url'          => "/api/orders/{$row['id']}/document",
            ] : null,
            'verbalDetails'      => $row['verbalDetails'],
            'orderDate'          => $row['orderDate'],
            'deliveryStatus'     => $row['deliveryStatus'],
            'notDeliveredReason' => $row['notDeliveredReason'],
            'deliveredDate'      => $row['deliveredDate'],
            'procurementStatus'  => $row['procurementStatus'],
            'expectedDeliveryDate' => $row['expectedDeliveryDate'],
            'proformaStatus'     => $row['proformaStatus'],
            'notes'              => $row['notes'],
            'orderValue'         => isset($row['orderValue']) && $row['orderValue'] !== null ? (float) $row['orderValue'] : null,
            'poNumber'           => $row['poNumber'] ?? null,
            'items'              => $items !== null ? array_map(fn($i) => [
                'id' => $i['id'], 'productId' => $i['productId'], 'itemCode' => $i['itemCode'],
                'productName' => $i['productName'], 'unit' => $i['unit'], 'category' => $i['category'],
                'brand' => $i['brand'], 'quantity' => (float) $i['quantity'],
                'unitPrice' => isset($i['unitPrice']) && $i['unitPrice'] !== null ? (float) $i['unitPrice'] : null,
                'supplied' => (bool) $i['supplied'], 'suppliedAt' => $i['suppliedAt'],
                'suppliedQty' => self::suppliedQty($i), 'pendingQty' => max(0, round((float) $i['quantity'] - self::suppliedQty($i), 2)),
                'stock' => $i['_stock'] ?? null,
                'procurementStatus' => $i['procurementStatus'], 'expectedDeliveryDate' => $i['expectedDeliveryDate'],
                'orderedOn' => $i['orderedOn'] ?? null,
                'reviewStatus' => $i['reviewStatus'] ?? null,
            ], $items) : null,
            'invoices'           => $items !== null ? $this->invoicesOf($row['id']) : null,
            'createdAt'          => $row['createdAt'],
            'updatedAt'          => $row['updatedAt'],
        ];
    }

    // ── invoices ─────────────────────────────────────────────────────────
    private function invoicesOf(string $orderId): array
    {
        $s = db()->prepare('SELECT i.*, u.name AS byName FROM `OrderInvoice` i LEFT JOIN `User` u ON u.id=i.createdById WHERE i.orderId=? ORDER BY COALESCE(i.invoiceDate, DATE(i.createdAt)), i.createdAt');
        $s->execute([$orderId]);
        return array_map(fn($r) => ['id' => $r['id'], 'invoiceNo' => $r['invoiceNo'], 'invoiceDate' => $r['invoiceDate'],
            'amount' => $r['amount'] !== null ? (float) $r['amount'] : null, 'note' => $r['note'],
            'taxable' => isset($r['taxable']) && $r['taxable'] !== null ? (float) $r['taxable'] : null, 'gstPercent' => isset($r['gstPercent']) && $r['gstPercent'] !== null ? (float) $r['gstPercent'] : null,
            'gstAmount' => isset($r['gstAmount']) && $r['gstAmount'] !== null ? (float) $r['gstAmount'] : null, 'fileName' => $r['fileName'],
            'hasFile' => (bool) $r['storedName'], 'size' => (int) $r['size'], 'by' => $r['byName'], 'createdAt' => $r['createdAt']], $s->fetchAll());
    }

    private function canInvoice(array $auth, array $row): bool
    {
        return $this->canEdit($auth, $row) || $auth['role'] === 'ACCOUNTS';
    }

    // POST /api/orders/:id/invoices   multipart: invoiceNo*, invoiceDate, amount, note, file (PDF / photo)
    public function addInvoice(string $id): void
    {
        $auth = authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        if (!$this->canInvoice($auth, $row)) sendError('Only the engineer, an admin or accounts can add invoices to this order.', 403);
        $b = request_body();
        $no = mb_substr(trim((string) ($b['invoiceNo'] ?? '')), 0, 80);
        if ($no === '') sendError('Enter the invoice number.', 400);
        $date = to_date_only((string) ($b['invoiceDate'] ?? '')) ?: null;
        $amt = str_replace([',', '₹', ' '], '', (string) ($b['amount'] ?? ''));
        if ($amt !== '' && (!is_numeric($amt) || (float) $amt < 0)) sendError('Enter the invoice amount as a number.', 400);
        // v11.53: amount before tax / GST (read from the invoice PDF or typed); "amount" is the invoice total with tax
        $numOr = function ($k, $what) use ($b) {
            $v = str_replace([',', '₹', ' ', '%'], '', (string) ($b[$k] ?? ''));
            if ($v === '') return null;
            if (!is_numeric($v) || (float) $v < 0) sendError("Enter the $what as a number.", 400);
            return round((float) $v, 2);
        };
        $taxable = $numOr('taxable', 'amount before tax'); $gstAmt = $numOr('gstAmount', 'GST amount'); $gstPct = $numOr('gstPercent', 'GST %');
        if ($amt === '' && $taxable !== null) $amt = (string) round($taxable + ($gstAmt ?? ($gstPct !== null ? $taxable * $gstPct / 100 : 0)), 2);
        if ($taxable === null && $amt !== '' && $gstAmt !== null) $taxable = round((float) $amt - $gstAmt, 2);
        if ($taxable === null && $amt !== '' && $gstPct !== null) { $taxable = round((float) $amt / (1 + $gstPct / 100), 2); $gstAmt = round((float) $amt - $taxable, 2); }
        if ($taxable !== null && $gstAmt === null && $gstPct !== null) $gstAmt = round($taxable * $gstPct / 100, 2);
        if ($taxable !== null && $gstAmt === null && $amt !== '' && (float) $amt >= $taxable) $gstAmt = round((float) $amt - $taxable, 2);
        if ($taxable !== null && $amt !== '' && $taxable > (float) $amt + 0.01) sendError('The amount before tax is more than the invoice total — check the two amounts.', 400);
        if ($gstPct === null && $taxable && $gstAmt) foreach ([5, 12, 18, 28] as $r) if (abs($gstAmt / $taxable * 100 - $r) < 0.6) $gstPct = (float) $r;
        $dup = db()->prepare('SELECT COUNT(*) FROM `OrderInvoice` WHERE orderId=? AND invoiceNo=?'); $dup->execute([$id, $no]);
        if ((int) $dup->fetchColumn()) sendError("Invoice $no is already on this order.", 409);
        $fileName = $stored = null; $size = null;
        $f = $_FILES['file'] ?? null;
        if ($f && $f['error'] === UPLOAD_ERR_OK) {
            if ($f['size'] <= 0 || $f['size'] > 15 * 1024 * 1024) sendError('The invoice file must be under 15 MB.', 400);
            $ext = strtolower(pathinfo((string) $f['name'], PATHINFO_EXTENSION));
            if (!in_array($ext, ['pdf', 'jpg', 'jpeg', 'png', 'webp'], true)) sendError('Upload the invoice as a PDF or photo.', 400);
            $dir = $this->storageDir() . '/invoices';
            if (!is_dir($dir) && !@mkdir($dir, 0755, true)) sendError('Could not save the invoice on the server.', 500);
            $stored = gen_id() . '.' . $ext;
            if (!move_uploaded_file($f['tmp_name'], "$dir/$stored") && !rename($f['tmp_name'], "$dir/$stored")) sendError('Could not save the invoice on the server.', 500);
            $fileName = mb_substr(preg_replace('/[^\w.\- ()]+/u', '_', (string) $f['name']), 0, 255); $size = (int) $f['size'];
        }
        $iid = gen_id();
        db()->prepare('INSERT INTO `OrderInvoice` (id,orderId,invoiceNo,invoiceDate,amount,taxable,gstPercent,gstAmount,note,fileName,storedName,size,createdById,createdAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$iid, $id, $no, $date, $amt === '' ? null : round((float) $amt, 2), $taxable, $gstPct, $gstAmt, mb_substr(trim((string) ($b['note'] ?? '')), 0, 500) ?: null, $fileName, $stored, $size, $auth['id'], now_sql()]);
        log_activity($auth['id'], 'ORDER_INVOICE_ADDED', 'CustomerOrder', $id, ['invoiceNo' => $no]);
        try { new AccountsController(); AccountsController::syncOrderInvoices($iid); } catch (Throwable $e) { error_log('accounts sync: ' . $e->getMessage()); }
        sendSuccess(['invoices' => $this->invoicesOf($id)], "Invoice $no added", 201);
    }

    // GET /api/orders/:id/invoices/:iid[?download=1]
    public function invoiceFile(string $id, string $iid): void
    {
        authenticate();
        $s = db()->prepare('SELECT * FROM `OrderInvoice` WHERE id=? AND orderId=?'); $s->execute([$iid, $id]);
        $r = $s->fetch();
        $path = $r && $r['storedName'] ? $this->storageDir() . '/invoices/' . basename($r['storedName']) : '';
        if (!$r || !is_file($path)) sendError('No invoice file.', 404);
        $ext = strtolower(pathinfo($r['storedName'], PATHINFO_EXTENSION));
        $types = ['pdf' => 'application/pdf', 'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'webp' => 'image/webp'];
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: ' . ($types[$ext] ?? 'application/octet-stream'));
        header('Content-Disposition: ' . (qp('download') ? 'attachment' : 'inline') . '; filename="' . str_replace('"', '', $r['fileName']) . '"');
        header('Content-Length: ' . filesize($path));
        readfile($path); exit;
    }

    // DELETE /api/orders/:id/invoices/:iid
    public function deleteInvoice(string $id, string $iid): void
    {
        $auth = authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        if (!$this->canInvoice($auth, $row)) sendError('Only the engineer, an admin or accounts can remove invoices.', 403);
        $s = db()->prepare('SELECT * FROM `OrderInvoice` WHERE id=? AND orderId=?'); $s->execute([$iid, $id]);
        $r = $s->fetch();
        if (!$r) sendError('Invoice not found.', 404);
        if ($r['storedName']) @unlink($this->storageDir() . '/invoices/' . basename($r['storedName']));
        db()->prepare('DELETE FROM `OrderInvoice` WHERE id=?')->execute([$iid]);
        try { new AccountsController(); AccountsController::orderInvoiceRemoved($iid); } catch (Throwable $e) { error_log('accounts sync: ' . $e->getMessage()); }
        log_activity($auth['id'], 'ORDER_INVOICE_REMOVED', 'CustomerOrder', $id, ['invoiceNo' => $r['invoiceNo']]);
        sendSuccess(['invoices' => $this->invoicesOf($id)], 'Invoice ' . $r['invoiceNo'] . ' removed');
    }

    /** v11.70: item name / code match - every word must appear ("apkt 1604" finds "Insert APKT 1604 PDTR"). */
    private static function itemMatch(string $al, string $q): array
    {
        $words = array_slice(array_values(array_filter(preg_split('/\s+/', trim($q)), fn($x) => $x !== '')), 0, 6);
        $w = []; $p = [];
        foreach ($words as $x) { $w[] = "($al.productName LIKE ? OR $al.itemCode LIKE ? OR $al.brand LIKE ?)"; array_push($p, "%$x%", "%$x%", "%$x%"); }
        return [$w ? implode(' AND ', $w) : '1=1', $p];
    }

    /** GET /api/orders/item-suggest?q= — items on orders that match what is typed (for the search box's suggestions). */
    public function itemSuggest(): void
    {
        authenticate();
        $q = trim((string) qp('q', ''));
        if (mb_strlen($q) < 2) sendSuccess(['items' => []]);
        [$iw, $ip] = self::itemMatch('i', $q);
        $s = db()->prepare("SELECT MAX(i.itemCode) AS itemCode, MAX(i.productName) AS productName, MAX(i.brand) AS brand, COUNT(DISTINCT i.orderId) AS orders,
                                   SUM(COALESCE(i.quantity,0)) AS qty, MAX(i.unit) AS unit, MAX(o.orderDate) AS lastAt
                            FROM `CustomerOrderItem` i JOIN `CustomerOrder` o ON o.id=i.orderId WHERE $iw
                            GROUP BY COALESCE(NULLIF(UPPER(i.itemCode),''), UPPER(i.productName)) ORDER BY orders DESC, lastAt DESC LIMIT 10");
        $s->execute($ip);
        sendSuccess(['items' => array_map(fn($r) => ['itemCode' => $r['itemCode'], 'productName' => $r['productName'], 'brand' => $r['brand'], 'orders' => (int) $r['orders'],
            'qty' => (float) $r['qty'], 'unit' => $r['unit'] ?: 'Nos', 'lastAt' => $r['lastAt']], $s->fetchAll())]);
    }

    /**
     * GET /api/orders/item-summary?item=... (+ the list's filters) — for the items that match:
     * total ordered / supplied / pending / value, the matching products, the top customers and the
     * month-by-month movement (ordered, supplied, stock in / out).
     */
    public function itemSummary(): void
    {
        authenticate();
        $q = trim((string) qp('item', ''));
        if (mb_strlen($q) < 2) sendError('Type at least 2 letters of the item name or code.', 400);
        [$iw, $ip] = self::itemMatch('i', $q);
        $where = [$iw]; $params = $ip;
        if (qp('from')) { $where[] = 'o.orderDate>=?'; $params[] = to_date_only(qp('from')); }
        if (qp('to'))   { $where[] = 'o.orderDate<=?'; $params[] = to_date_only(qp('to')); }
        if (qp('engineerId')) { $where[] = 'o.engineerId=?'; $params[] = qp('engineerId'); }
        if (qp('customerId')) { $where[] = 'o.customerId=?'; $params[] = qp('customerId'); }
        if (in_array($f = strtoupper((string) qp('firm', '')), ['TMS', 'APJ'], true)) { $where[] = 'o.firm=?'; $params[] = $f; }
        if (qp('brand')) { $where[] = 'i.brand=?'; $params[] = qp('brand'); }
        $w = 'WHERE ' . implode(' AND ', $where);
        $sup = 'CASE WHEN i.supplied=1 THEN i.quantity ELSE COALESCE(i.suppliedQty,0) END';
        $base = "FROM `CustomerOrderItem` i JOIN `CustomerOrder` o ON o.id=i.orderId LEFT JOIN `Customer` c ON c.id=o.customerId $w";
        $run = function (string $sql) use ($params) { $s = db()->prepare($sql); $s->execute($params); return $s->fetchAll(); };
        $num = fn($v) => round((float) $v, 2);

        $t = $run("SELECT COUNT(*) nLines, COUNT(DISTINCT o.id) orders, COUNT(DISTINCT o.customerId) customers, SUM(i.quantity) qty, SUM($sup) supplied,
                          SUM(i.quantity*COALESCE(i.unitPrice,0)) value, SUM(i.unitPrice IS NULL) noPrice, MIN(o.orderDate) firstAt, MAX(o.orderDate) lastAt $base")[0];
        $byUnit = array_map(fn($r) => ['unit' => $r['unit'] ?: 'Nos', 'qty' => $num($r['qty']), 'supplied' => $num($r['supplied']), 'pending' => max(0, $num($r['qty'] - $r['supplied']))],
            $run("SELECT COALESCE(NULLIF(i.unit,''),'Nos') unit, SUM(i.quantity) qty, SUM($sup) supplied $base GROUP BY COALESCE(NULLIF(i.unit,''),'Nos') ORDER BY qty DESC"));
        $products = array_map(fn($r) => ['itemCode' => $r['itemCode'], 'name' => $r['productName'], 'brand' => $r['brand'], 'unit' => $r['unit'] ?: 'Nos',
                'qty' => $num($r['qty']), 'supplied' => $num($r['supplied']), 'pending' => max(0, $num($r['qty'] - $r['supplied'])), 'value' => $num($r['value']),
                'orders' => (int) $r['orders'], 'avgRate' => $r['qty'] > 0 && $r['priced'] ? $num($r['value'] / $r['pricedQty']) : null, 'lastAt' => $r['lastAt'] ? substr($r['lastAt'], 0, 10) : null],
            $run("SELECT i.itemCode, MAX(i.productName) productName, MAX(i.brand) brand, MAX(i.unit) unit, SUM(i.quantity) qty, SUM($sup) supplied,
                         SUM(i.quantity*COALESCE(i.unitPrice,0)) value, SUM(i.unitPrice IS NOT NULL) priced, SUM(CASE WHEN i.unitPrice IS NOT NULL THEN i.quantity ELSE 0 END) pricedQty,
                         COUNT(DISTINCT o.id) orders, MAX(o.orderDate) lastAt
                  $base GROUP BY COALESCE(NULLIF(i.itemCode,''), i.productName) ORDER BY qty DESC LIMIT 25"));
        $customers = array_map(fn($r) => ['id' => $r['customerId'], 'name' => $r['companyName'], 'qty' => $num($r['qty']), 'value' => $num($r['value']), 'orders' => (int) $r['orders']],
            $run("SELECT o.customerId, MAX(c.companyName) companyName, SUM(i.quantity) qty, SUM(i.quantity*COALESCE(i.unitPrice,0)) value, COUNT(DISTINCT o.id) orders
                  $base GROUP BY o.customerId ORDER BY qty DESC LIMIT 10"));

        // the months: the chosen date range (at most 24 months), else the last 12
        $toM = qp('to') ? substr(to_date_only(qp('to')), 0, 7) : date('Y-m');
        $fromM = qp('from') ? substr(to_date_only(qp('from')), 0, 7) : date('Y-m', strtotime(date('Y-m-01') . ' -11 months'));
        if ($fromM > $toM) $fromM = $toM;
        $months = []; $m = $fromM;
        while ($m <= $toM && count($months) < 24) { $months[$m] = ['month' => $m, 'orderedQty' => 0, 'orderedValue' => 0, 'orders' => 0, 'suppliedQty' => 0, 'stockIn' => 0, 'stockOut' => 0]; $m = date('Y-m', strtotime("$m-01 +1 month")); }
        foreach ($run("SELECT DATE_FORMAT(o.orderDate,'%Y-%m') m, SUM(i.quantity) qty, SUM(i.quantity*COALESCE(i.unitPrice,0)) value, COUNT(DISTINCT o.id) orders $base GROUP BY m") as $r)
            if (isset($months[$r['m']])) { $months[$r['m']]['orderedQty'] = $num($r['qty']); $months[$r['m']]['orderedValue'] = $num($r['value']); $months[$r['m']]['orders'] = (int) $r['orders']; }
        foreach ($run("SELECT DATE_FORMAT(COALESCE(i.suppliedAt, o.deliveredDate, o.orderDate),'%Y-%m') m, SUM($sup) qty $base AND ($sup)>0 GROUP BY m") as $r)
            if (isset($months[$r['m']])) $months[$r['m']]['suppliedQty'] = $num($r['qty']);
        // stock in / out of the matching item codes (Products & Stock page)
        $codes = array_values(array_unique(array_filter(array_map(fn($r) => (string) $r['itemCode'], $products))));
        $stock = null;
        try {
            [$sw, $sp] = self::itemMatch('st', $q);
            $sw = str_replace(['st.productName', 'st.itemCode LIKE ? OR st.brand'], ['st.itemName', 'st.itemCode LIKE ? OR st.brand'], $sw);
            $cond = "($sw)" . ($codes ? ' OR st.itemCode IN (' . implode(',', array_fill(0, count($codes), '?')) . ')' : '');
            $cp = array_merge($sp, $codes);
            $s = db()->prepare("SELECT DATE_FORMAT(m.createdAt,'%Y-%m') mo, SUM(CASE WHEN m.qty>0 THEN m.qty ELSE 0 END) inQ, SUM(CASE WHEN m.qty<0 THEN -m.qty ELSE 0 END) outQ
                                FROM `StockMovement` m JOIN `Stock` st ON st.id=m.stockId WHERE $cond GROUP BY mo");
            $s->execute($cp);
            foreach ($s->fetchAll() as $r) if (isset($months[$r['mo']])) { $months[$r['mo']]['stockIn'] = $num($r['inQ']); $months[$r['mo']]['stockOut'] = $num($r['outQ']); }
            $s = db()->prepare("SELECT SUM(st.availableStock) FROM `Stock` st WHERE $cond"); $s->execute($cp);
            $v = $s->fetchColumn(); $stock = $v === null ? null : $num($v);
        } catch (Throwable $e) { /* no stock tables yet */ }

        sendSuccess([
            'item' => $q,
            'totals' => ['lines' => (int) $t['nLines'], 'orders' => (int) $t['orders'], 'customers' => (int) $t['customers'], 'qty' => $num($t['qty']), 'supplied' => $num($t['supplied']),
                         'pending' => max(0, $num($t['qty'] - $t['supplied'])), 'value' => $num($t['value']), 'linesWithoutPrice' => (int) $t['noPrice'],
                         'firstAt' => $t['firstAt'] ? substr($t['firstAt'], 0, 10) : null, 'lastAt' => $t['lastAt'] ? substr($t['lastAt'], 0, 10) : null, 'inStock' => $stock],
            'byUnit' => $byUnit, 'products' => $products, 'customers' => $customers, 'months' => array_values($months),
        ]);
    }

    /** Quantity supplied on a line (old lines only have the supplied tick). */
    private static function suppliedQty(array $i): float
    {
        if ($i['supplied']) return (float) $i['quantity'];
        return isset($i['suppliedQty']) && $i['suppliedQty'] !== null ? (float) $i['suppliedQty'] : 0.0;
    }

    /** Stock per item code: hand / local / state / total and what open orders still need. */
    public static function stockFor(array $codes): array
    {
        $out = [];
        $codes = array_values(array_unique(array_filter(array_map(fn($c) => strtoupper(trim((string) $c)), $codes), fn($c) => $c !== '' && $c !== 'MANUAL')));
        if (!$codes) return $out;
        try {
            StockLedger::ensure();
            $in = implode(',', array_fill(0, count($codes), '?'));
            $s = db()->prepare("SELECT id, itemCode, availableStock, minimumStock FROM `Stock` WHERE isActive=1 AND UPPER(itemCode) IN ($in)");
            $s->execute($codes);
            $rows = $s->fetchAll();
            $lv = StockLedger::levels(array_column($rows, 'id'));
            $res = StockLedger::reserved(array_column($rows, 'id'));
            foreach ($rows as $r) {
                $l = $lv[$r['id']] ?? ['HAND' => 0, 'LOCAL' => 0, 'local' => [], 'states' => []];
                $total = (float) $r['availableStock']; $on = (float) ($res[$r['id']] ?? 0);
                $out[strtoupper($r['itemCode'])] = ['hand' => (float) $l['HAND'], 'local' => (float) $l['LOCAL'], 'state' => (float) array_sum($l['states']),
                    'total' => $total, 'onOrder' => $on, 'free' => round($total - $on, 2), 'minimum' => (float) $r['minimumStock'],
                    'places' => array_merge(array_map(fn($c, $q) => ['place' => 'Local – ' . $c, 'qty' => $q], array_keys($l['local']), $l['local']),
                                            array_map(fn($st, $q) => ['place' => $st, 'qty' => $q], array_keys($l['states']), $l['states']))];
            }
        } catch (Throwable $e) { error_log('order stockFor: ' . $e->getMessage()); }
        return $out;
    }

    /** Items with their stock attached (for show / pdf). */
    private function itemsWithStock(string $orderId): array
    {
        $items = $this->fetchItems($orderId);
        $st = self::stockFor(array_column($items, 'itemCode'));
        foreach ($items as &$i) $i['_stock'] = $st[strtoupper((string) $i['itemCode'])] ?? null;
        unset($i);
        return $items;
    }

    // GET /api/orders/stock-check?codes=A,B — stock for item codes typed in the order form
    private const ITEM_COLS = ['Item Code', 'Product / Description *', 'Category', 'Brand', 'Quantity *', 'Unit', 'Price ₹/unit'];

    // GET /api/orders/items-template — Excel sheet to fill the order's items
    public function itemsTemplate(): void
    {
        authenticate();
        $wb = new StyledXlsxWriter();
        $sh = $wb->addSheet('Order items');
        $wb->setWidths($sh, [18, 40, 16, 16, 11, 9, 13]);
        $wb->addRow($sh, self::ITEM_COLS, 'header', 30);
        $wb->addRow($sh, ['CNMG120408-PM', 'CNMG 120408-PM 4325 turning insert', 'Inserts', 'Sandvik', 100, 'PCS', 450]);
        $wb->addRow($sh, ['', 'Solid carbide drill D8.5 x 5xD', 'Drills', 'YG-1', 10, 'PCS', '']);
        $wb->freeze($sh, 1);
        $bytes = $wb->output();
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="order-items-template.xlsx"');
        echo $bytes; exit;
    }

    // POST /api/orders/items-parse — multipart "file" (.xlsx / .csv) → items for the order form (nothing is saved).
    // Item codes found in Products fill the name, category, brand and unit.
    public function itemsParse(): void
    {
        authenticate();
        if (empty($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) sendError('Choose the filled Excel sheet (.xlsx or .csv).', 400);
        $f = $_FILES['file'];
        $ext = strtolower(pathinfo($f['name'], PATHINFO_EXTENSION));
        try {
            if ($ext === 'csv') {
                $rows = []; $fh = fopen($f['tmp_name'], 'r');
                while (($r = fgetcsv($fh)) !== false) $rows[] = $r;
                fclose($fh);
                if ($rows && isset($rows[0][0])) $rows[0][0] = preg_replace('/^\xEF\xBB\xBF/', '', (string) $rows[0][0]);
            } elseif ($ext === 'xlsx') $rows = XlsxReader::readFirstSheetRows($f['tmp_name']);
            else sendError('Upload the sheet as .xlsx (or .csv).', 400);
        } catch (Throwable $e) { sendError($e->getMessage(), 400); }
        $alias = ['itemCode' => '/item\s*code|^code|part\s*no|edp|cat(alog)?\.?\s*no/i', 'productName' => '/product|description|item\s*name|^item$/i', 'category' => '/categor/i',
                  'brand' => '/brand|make/i', 'quantity' => '/qty|quantity|nos/i', 'unit' => '/^unit|uom/i', 'unitPrice' => '/price|rate/i'];
        $hIdx = null; $map = [];
        foreach (array_slice($rows, 0, 10, true) as $i => $r) {
            $m = [];
            foreach ($r as $ci => $h) { $h = trim((string) $h); if ($h === '') continue; foreach ($alias as $k => $re) if (!isset($m[$k]) && preg_match($re, $h)) { $m[$k] = $ci; break; } }
            if (isset($m['quantity']) && (isset($m['productName']) || isset($m['itemCode']))) { $hIdx = $i; $map = $m; break; }
        }
        if ($hIdx === null) sendError('Could not find the heading row (Item Code / Product, Quantity …). Use the template.', 400);
        $num = function ($v) { $v = str_replace([',', '₹', ' '], '', (string) $v); return $v === '' || !is_numeric($v) ? null : (float) $v; };
        $find = db()->prepare('SELECT id, itemCode, productName, category, brand, unit FROM `Product` WHERE UPPER(itemCode)=? LIMIT 1');
        $items = []; $problems = [];
        foreach ($rows as $ri => $r) {
            if ($ri <= $hIdx) continue;
            $it = []; foreach ($map as $k => $ci) $it[$k] = trim((string) ($r[$ci] ?? ''));
            if (!array_filter($it, fn($v) => $v !== '')) continue;
            $code = strtoupper($it['itemCode'] ?? ''); $p = null;
            if ($code !== '') { try { $find->execute([$code]); $p = $find->fetch() ?: null; } catch (PDOException $e) {} }
            $q = $num($it['quantity'] ?? '');
            $line = ['productId' => $p['id'] ?? null, 'itemCode' => $p['itemCode'] ?? ($code ?: 'MANUAL'), 'productName' => ($it['productName'] ?? '') ?: ($p['productName'] ?? $code),
                     'category' => ($it['category'] ?? '') ?: ($p['category'] ?? null), 'brand' => ($it['brand'] ?? '') ?: ($p['brand'] ?? null), 'unit' => ($it['unit'] ?? '') ?: ($p['unit'] ?? null),
                     'quantity' => $q, 'unitPrice' => $num($it['unitPrice'] ?? ''), 'row' => $ri + 1];
            if (!$line['productName']) $problems[] = 'Row ' . ($ri + 1) . ': no product / description';
            if (!$q || $q <= 0) $problems[] = 'Row ' . ($ri + 1) . ': quantity missing';
            $items[] = $line;
        }
        if (!$items) sendError('No item rows found under the heading row.', 400);
        if (count($items) > 300) sendError('At most 300 items (the file has ' . count($items) . ').', 400);
        sendSuccess(['items' => $items, 'problems' => $problems], count($items) . ' item' . (count($items) === 1 ? '' : 's') . ' read from the file');
    }

    public function stockCheck(): void
    {
        authenticate();
        $codes = array_filter(array_map('trim', explode(',', (string) qp('codes', ''))));
        sendSuccess(['stock' => self::stockFor(array_slice($codes, 0, 100))]);
    }

    private function canEdit(array $auth, array $row): bool
    {
        return is_admin_tier($auth['role']) || $row['engineerId'] === $auth['id'];
    }

    /**
     * Parses + validates the `items` field, present as a JSON string
     * (multipart) or a native array (JSON body). Each line is either:
     *   - a catalog product: {productId, quantity}
     *   - a manual/ad-hoc line, for something not in the Products catalog
     *     yet: {productName, quantity, itemCode?, unit?, category?} with no
     *     productId. itemCode defaults to a short placeholder if left out,
     *     since the column doesn't allow empty — everything else is exactly
     *     what was typed, no catalog lookup involved.
     */
    private function parseItems($raw): array
    {
        if (is_string($raw)) {
            $decoded = json_decode($raw, true);
            $raw = is_array($decoded) ? $decoded : [];
        }
        if (!is_array($raw)) $raw = [];

        $items = [];
        foreach ($raw as $line) {
            $qty = is_numeric($line['quantity'] ?? null) ? (float) $line['quantity'] : 0;
            if ($qty <= 0) continue;
            $up = str_replace([',', '₹', ' '], '', (string) ($line['unitPrice'] ?? ''));
            $unitPrice = ($up !== '' && is_numeric($up) && (float) $up >= 0) ? round((float) $up, 2) : null;

            $productId = trim((string) ($line['productId'] ?? ''));
            if ($productId) {
                $p = db()->prepare('SELECT id,itemCode,productName,unit FROM `Product` WHERE id=? LIMIT 1');
                $p->execute([$productId]);
                $product = $p->fetch();
                if (!$product) sendError("Product not found: $productId", 404);

                $items[] = [
                    'productId' => $product['id'], 'itemCode' => $product['itemCode'],
                    'productName' => $product['productName'], 'unit' => $product['unit'],
                    'category' => trim((string) ($line['category'] ?? '')) ?: null,
                    'brand' => trim((string) ($line['brand'] ?? '')) ?: null, 'quantity' => $qty, 'unitPrice' => $unitPrice, 'quotationNo' => mb_substr(trim((string) ($line['quotationNo'] ?? '')), 0, 60) ?: null,
                ];
                continue;
            }

            // Manual line — not in the Products catalog.
            $productName = trim((string) ($line['productName'] ?? ''));
            if (!$productName) continue; // need at least a name to be a real line
            $items[] = [
                'productId' => null,
                'itemCode' => trim((string) ($line['itemCode'] ?? '')) ?: 'MANUAL',
                'productName' => $productName,
                'unit' => trim((string) ($line['unit'] ?? '')) ?: null,
                'category' => trim((string) ($line['category'] ?? '')) ?: null,
                'brand' => trim((string) ($line['brand'] ?? '')) ?: null,
                'quantity' => $qty, 'unitPrice' => $unitPrice, 'quotationNo' => mb_substr(trim((string) ($line['quotationNo'] ?? '')), 0, 60) ?: null,
            ];
        }
        return $items;
    }

    /** v11.90: every line needs its price (from the quotation or typed) — new orders and edits. */
    private static function requirePrices(array $items): void
    {
        $miss = array_values(array_filter($items, fn($i) => $i['unitPrice'] === null || (float) $i['unitPrice'] <= 0));
        if ($miss) {
            $names = array_map(fn($i) => $i['itemCode'] !== 'MANUAL' && $i['itemCode'] !== '' ? $i['itemCode'] : $i['productName'], array_slice($miss, 0, 5));
            sendError('Enter the price for every item — missing for ' . count($miss) . ' item' . (count($miss) === 1 ? '' : 's') . ': ' . implode(', ', $names) . (count($miss) > 5 ? ' …' : '') . '.', 400);
        }
    }

    /**
     * GET /api/orders/quoted-prices?customerId=&items=[{"key":"…","productId":"…","itemCode":"…"}]
     * v11.90: for each order line, the prices it was quoted at to this customer — newest first, with the quotation no.
     * Price = the net price after discount (what the customer was offered).
     */
    /**
     * GET /api/orders/quote-items?customerId=&q=  — v11.92: items in this customer's quotations whose code or name
     * matches, newest quote first (one line per item code), with the quoted net price and quotation no.
     */
    public function quoteItems(): void
    {
        authenticate();
        $cust = trim((string) qp('customerId', '')); $q = trim((string) qp('q', ''));
        if ($cust === '' || mb_strlen($q) < 2) sendSuccess(['items' => []]);
        $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';
        $s = db()->prepare("SELECT i.productId, i.itemCode, i.productName, i.description, i.unit, i.unitPrice, i.discount, i.netPrice,
                q.quotationNumber, DATE(COALESCE(q.quotationDate, q.createdAt)) AS d, q.supersededById
            FROM `QuotationItem` i JOIN `Quotation` q ON q.id=i.quotationId
            WHERE q.customerId=? AND (i.itemCode LIKE ? OR i.productName LIKE ? OR i.description LIKE ?)
            ORDER BY COALESCE(q.quotationDate, q.createdAt) DESC, q.createdAt DESC LIMIT 200");
        $s->execute([$cust, $like, $like, $like]);
        $out = []; $seen = [];
        foreach ($s->fetchAll() as $r) {
            $k = strtoupper(trim((string) $r['itemCode'])) ?: strtoupper(trim((string) $r['productName']));
            if ($k === '' || isset($seen[$k])) continue;
            $seen[$k] = 1;
            $net = (float) $r['netPrice'] > 0 ? (float) $r['netPrice'] : round((float) $r['unitPrice'] * (1 - (float) $r['discount'] / 100), 2);
            $out[] = ['productId' => $r['productId'], 'itemCode' => $r['itemCode'], 'productName' => $r['productName'] ?: $r['description'], 'unit' => $r['unit'],
                      'price' => $net, 'listPrice' => (float) $r['unitPrice'], 'discount' => (float) $r['discount'], 'quotationNo' => $r['quotationNumber'], 'date' => $r['d']];
            if (count($out) >= 10) break;
        }
        sendSuccess(['items' => $out]);
    }

    /**
     * GET /api/orders/item-quotes?codes=A,B[&customerId=] — v11.93: for the product search on the order form —
     * each item code's latest quotation (any customer, with the customer's name) and, when a customer is given,
     * the latest quotation to that customer.
     */
    public function itemQuotes(): void
    {
        authenticate();
        $cust = trim((string) qp('customerId', ''));
        $codes = array_slice(array_values(array_unique(array_filter(array_map(fn($c) => strtoupper(trim($c)), explode(',', (string) qp('codes', '')))))), 0, 30);
        $sql = "SELECT i.itemCode, i.unitPrice, i.discount, i.netPrice, q.quotationNumber, q.company, q.customerId, c.companyName,
                       DATE(COALESCE(q.quotationDate, q.createdAt)) AS d
                FROM `QuotationItem` i JOIN `Quotation` q ON q.id=i.quotationId LEFT JOIN `Customer` c ON c.id=q.customerId
                WHERE UPPER(TRIM(i.itemCode))=? %s ORDER BY COALESCE(q.quotationDate, q.createdAt) DESC, q.createdAt DESC LIMIT 1";
        $any = db()->prepare(sprintf($sql, ''));
        $mine = db()->prepare(sprintf($sql, 'AND q.customerId=?'));
        $cnt = db()->prepare("SELECT COUNT(DISTINCT q.id) FROM `QuotationItem` i JOIN `Quotation` q ON q.id=i.quotationId WHERE UPPER(TRIM(i.itemCode))=?");
        $shape = function ($r) {
            if (!$r) return null;
            $net = (float) $r['netPrice'] > 0 ? (float) $r['netPrice'] : round((float) $r['unitPrice'] * (1 - (float) $r['discount'] / 100), 2);
            return ['quotationNo' => $r['quotationNumber'], 'company' => $r['company'], 'customerId' => $r['customerId'], 'customer' => $r['companyName'],
                    'date' => $r['d'], 'price' => $net, 'listPrice' => (float) $r['unitPrice'], 'discount' => (float) $r['discount']];
        };
        $out = [];
        foreach ($codes as $code) {
            $any->execute([$code]); $a = $shape($any->fetch() ?: null);
            $m = null;
            if ($cust !== '') { $mine->execute([$code, $cust]); $m = $shape($mine->fetch() ?: null); }
            $cnt->execute([$code]);
            $out[$code] = ['last' => $a, 'mine' => $m, 'quotes' => (int) $cnt->fetchColumn()];
        }
        sendSuccess(['items' => (object) $out]);
    }

    public function quotedPrices(): void
    {
        authenticate();
        $cust = trim((string) qp('customerId', ''));
        $list = json_decode((string) qp('items', '[]'), true);
        if (!is_array($list)) $list = [];
        $out = [];
        if ($cust !== '' && $list) {
            $s = db()->prepare("SELECT q.quotationNumber, q.company, q.status, DATE(COALESCE(q.quotationDate, q.createdAt)) AS d, q.supersededById, i.unitPrice, i.discount, i.netPrice, i.quantity, i.unit
                FROM `QuotationItem` i JOIN `Quotation` q ON q.id=i.quotationId
                WHERE q.customerId=? AND ((? <> '' AND i.productId=?) OR (? <> '' AND UPPER(TRIM(i.itemCode))=?))
                ORDER BY COALESCE(q.quotationDate, q.createdAt) DESC, q.createdAt DESC LIMIT 8");
            foreach (array_slice($list, 0, 200) as $it) {
                $key = (string) ($it['key'] ?? ''); if ($key === '') continue;
                $pid = trim((string) ($it['productId'] ?? '')); $code = strtoupper(trim((string) ($it['itemCode'] ?? '')));
                if ($code === 'MANUAL') $code = '';
                if ($pid === '' && $code === '') { $out[$key] = []; continue; }
                $s->execute([$cust, $pid, $pid, $code, $code]);
                $out[$key] = array_map(function ($r) {
                    $net = (float) $r['netPrice'] > 0 ? (float) $r['netPrice'] : round((float) $r['unitPrice'] * (1 - (float) $r['discount'] / 100), 2);
                    return ['quotationNo' => $r['quotationNumber'], 'company' => $r['company'], 'date' => $r['d'], 'status' => $r['status'], 'revised' => !empty($r['supersededById']),
                            'price' => $net, 'listPrice' => (float) $r['unitPrice'], 'discount' => (float) $r['discount'], 'qty' => (float) $r['quantity'], 'unit' => $r['unit']];
                }, $s->fetchAll());
            }
        }
        sendSuccess(['prices' => (object) $out]);
    }

    private function replaceItems(string $orderId, array $items): void
    {
        // Editing an order rewrites its lines — carry each product's
        // "supplied" tick and per-item procurement tracking over, keyed by
        // productId, so an edit (e.g. a quantity change) doesn't silently
        // reset tracking someone already did on that line. Manual lines
        // (no productId) have no stable identity across an edit, so their
        // tracking always starts fresh — same limitation "supplied" already
        // had here before this.
        $prev = [];
        foreach ($this->fetchItems($orderId) as $old) {
            if (!$old['productId']) continue;
            $prev[$old['productId']] = [
                'supplied' => $old['supplied'], 'suppliedAt' => $old['suppliedAt'], 'suppliedQty' => $old['suppliedQty'] ?? null,
                'procurementStatus' => $old['procurementStatus'], 'expectedDeliveryDate' => $old['expectedDeliveryDate'],
                'orderedOn' => $old['orderedOn'] ?? null,
            ];
        }

        db()->prepare('DELETE FROM `CustomerOrderItem` WHERE orderId=?')->execute([$orderId]);
        $ins = db()->prepare(
            'INSERT INTO `CustomerOrderItem`
                (id,orderId,productId,itemCode,productName,unit,category,brand,quantity,supplied,suppliedAt,procurementStatus,expectedDeliveryDate,createdAt,suppliedQty,unitPrice,orderedOn,quotationNo)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
        );
        // typed-in items: an item code that is already in Products is linked at once; anything new waits for a
        // Manager / Admin / Super Admin to confirm the code before it goes into Products and Stock
        $find = db()->prepare('SELECT id, itemCode FROM `Product` WHERE UPPER(itemCode)=? LIMIT 1');
        $prevReview = [];
        foreach ($this->fetchItems($orderId) as $old) if (!$old['productId'] && ($old['reviewStatus'] ?? null) === 'PENDING') $prevReview[strtolower(trim((string) $old['productName']))] = true;
        $pendingNew = 0;
        foreach ($items as &$it) {
            $it['reviewStatus'] = null;
            if (!$it['productId']) {
                $code = strtoupper(trim((string) $it['itemCode']));
                if ($code !== '' && $code !== 'MANUAL') { $find->execute([$code]); if ($p = $find->fetch()) { $it['productId'] = $p['id']; $it['itemCode'] = $p['itemCode']; } }
                if (!$it['productId']) { $it['reviewStatus'] = 'PENDING'; if (empty($prevReview[strtolower(trim((string) $it['productName']))])) $pendingNew++; }
            }
        }
        unset($it);
        $this->lastPendingNew = $pendingNew;
        foreach ($items as $it) {
            $carry = $prev[$it['productId']] ?? null;
            $ins->execute([
                gen_id(), $orderId, $it['productId'], $it['itemCode'], $it['productName'], $it['unit'], $it['category'], $it['brand'], $it['quantity'],
                $carry && $carry['supplied'] ? 1 : 0, $carry && $carry['supplied'] ? $carry['suppliedAt'] : null,
                $carry ? $carry['procurementStatus'] : 'NOT_ORDERED', $carry ? $carry['expectedDeliveryDate'] : null,
                now_sql(),
                // a partly supplied line keeps what was already sent (never more than the new quantity)
                $carry && !$carry['supplied'] && $carry['suppliedQty'] !== null ? min((float) $carry['suppliedQty'], (float) $it['quantity']) : null,
                $it['unitPrice'] ?? null,
                $carry ? $carry['orderedOn'] : null,
                $it['quotationNo'] ?? null,
            ]);
        }
        if (in_array(true, array_map(fn($x) => $x['reviewStatus'] === 'PENDING', $items), true))
            db()->prepare("UPDATE `CustomerOrderItem` SET reviewStatus='PENDING' WHERE orderId=? AND productId IS NULL")->execute([$orderId]);
    }
    private int $lastPendingNew = 0;

    /** Tell Managers / Admins / Super Admin: new items on an order need their code confirmed. */
    private function noticePending(string $orderId, array $auth): void
    {
        if ($this->lastPendingNew < 1) return;
        try {
            ChangeNotice::ensure();
            $o = $this->fetchRow($orderId);
            $to = db()->prepare("SELECT id FROM `User` WHERE isActive=1 AND role IN ('SUPER_ADMIN','ADMIN','MANAGER') AND id<>?"); $to->execute([$auth['id']]);
            $n = $this->lastPendingNew;
            $title = mb_substr('🆕 ' . $n . ' new item' . ($n === 1 ? '' : 's') . ' on ' . ($o['orderNo'] ?? 'an order') . ' — confirm the code', 0, 255);
            $body = mb_substr(($o['companyName'] ?? '') . ' · typed in by ' . ($auth['name'] ?? '') . '. They go into Stock once the code is confirmed.', 0, 500);
            $ins = db()->prepare('INSERT INTO `ChangeNotice` (id,userId,byId,title,body,link,createdAt) VALUES (?,?,?,?,?,?,?)');
            foreach ($to->fetchAll(PDO::FETCH_COLUMN) as $u) $ins->execute([gen_id(), $u, $auth['id'], $title, $body, '/orders/#confirm-items', now_sql()]);
        } catch (Throwable $e) { error_log('Pending items notice: ' . $e->getMessage()); }
    }

    // GET /api/orders/pending-items — typed-in items waiting for their code to be confirmed (Manager and up)
    public function pendingItems(): void
    {
        $auth = authenticate();
        if (!is_admin_tier($auth['role'])) sendError('For Managers, Admins and the Super Admin.', 403);
        $s = db()->query("SELECT i.id, i.orderId, i.itemCode, i.productName, i.unit, i.category, i.brand, i.quantity, o.orderNo, o.firm, c.companyName, u.name AS engineerName, i.createdAt
            FROM `CustomerOrderItem` i JOIN `CustomerOrder` o ON o.id=i.orderId LEFT JOIN `Customer` c ON c.id=o.customerId LEFT JOIN `User` u ON u.id=o.engineerId
            WHERE i.reviewStatus='PENDING' AND i.productId IS NULL ORDER BY i.createdAt DESC LIMIT 200");
        sendSuccess(['items' => array_map(function ($r) { $r['quantity'] = (float) $r['quantity']; if ($r['itemCode'] === 'MANUAL') $r['itemCode'] = ''; return $r; }, $s->fetchAll())]);
    }

    // PATCH /api/orders/:id/items/:itemId/confirm  { itemCode, productName, brand?, category?, unit? }
    // The code is checked / corrected, then the item goes into Products and Stock and the order line is linked to it.
    public function confirmItem(string $orderId, string $itemId): void
    {
        $auth = authenticate();
        if (!is_admin_tier($auth['role'])) sendError('Only a Manager, Admin or the Super Admin can confirm new items.', 403);
        $s = db()->prepare('SELECT * FROM `CustomerOrderItem` WHERE id=? AND orderId=?'); $s->execute([$itemId, $orderId]);
        $it = $s->fetch();
        if (!$it) sendError('Order item not found.', 404);
        if ($it['productId']) sendError('This item is already in Products.', 400);
        $b = request_body();
        $code = strtoupper(trim((string) ($b['itemCode'] ?? $it['itemCode'] ?? '')));
        if ($code === 'MANUAL') $code = '';
        $name = trim((string) ($b['productName'] ?? $it['productName'] ?? ''));
        if ($name === '') sendError('Enter the product name.', 400);
        $brand = trim((string) ($b['brand'] ?? $it['brand'] ?? '')) ?: null;
        $cat = trim((string) ($b['category'] ?? $it['category'] ?? '')) ?: null;
        $unit = trim((string) ($b['unit'] ?? $it['unit'] ?? '')) ?: null;
        // v11.73: a description is needed; "add to Stock now" (Admins) adds it straight away — never a duplicate
        $desc = trim((string) ($b['description'] ?? ''));
        if ($desc === '') sendError('Write a short description of the item (what it is, size / grade).', 400);
        $toStock = !empty($b['addToStock']);
        if ($toStock) {
            if ((ROLE_LEVELS[$auth['role']] ?? 0) < ROLE_LEVELS['ADMIN']) sendError('Only an Admin can add items to Stock — untick "add to Stock now" and an Admin confirms it on the Stock page.', 403);
            $ex = db()->prepare('SELECT id FROM `Stock` WHERE itemCode=?'); $ex->execute([$code]);
            if (!$ex->fetch()) stock_refuse_duplicate($code, $name, $brand);
        }
        $on = db()->prepare('SELECT orderNo FROM `CustomerOrder` WHERE id=?'); $on->execute([$orderId]);
        $reg = product_register($code, $name, ['brand' => $brand, 'unit' => $unit, 'category' => $cat, 'description' => trim((string) ($b['description'] ?? '')) ?: null,
            'stock' => $toStock ? 'none' : 'queue', 'source' => 'ORDER', 'ref' => (string) $on->fetchColumn(), 'by' => $auth['id']]);
        if ($toStock && $reg['id']) {
            $ex = db()->prepare('SELECT id FROM `Stock` WHERE itemCode=?'); $ex->execute([$reg['itemCode']]);
            if (!$ex->fetch()) {
                $sid = stock_insert_confirmed(['itemCode' => $reg['itemCode'], 'itemName' => $name, 'brand' => $brand, 'description' => $desc], $auth['id'], 'ORDER');
                try { db()->prepare('UPDATE `Stock` SET productId=? WHERE id=?')->execute([$reg['id'], $sid]); } catch (Throwable $e) {}
            }
        }
        if (!$reg['id']) sendError('Could not add the item to Products.', 500);
        db()->prepare("UPDATE `CustomerOrderItem` SET productId=?, itemCode=?, productName=?, brand=?, category=?, unit=?, reviewStatus='CONFIRMED', reviewedById=?, reviewedAt=? WHERE id=?")
            ->execute([$reg['id'], $reg['itemCode'], mb_substr($name, 0, 255), $brand, $cat, $unit, $auth['id'], now_sql(), $itemId]);
        log_activity($auth['id'], 'ORDER_ITEM_CONFIRMED', 'CustomerOrder', $orderId, ['from' => $it['itemCode'] . ' ' . $it['productName'], 'to' => $reg['itemCode'] . ' ' . $name]);
        sendSuccess(['item' => ['id' => $itemId, 'productId' => $reg['id'], 'itemCode' => $reg['itemCode'], 'productName' => $name]], 'Confirmed — ' . $reg['itemCode'] . ' is in Products' . ($toStock ? ' and Stock' : ' · waiting on the Stock page for an Admin to add it to stock'));
    }

    /** Sets every line on the order to supplied (true) or not (false). */
    private function setAllItemsSupplied(string $orderId, bool $supplied): void
    {
        $sql = $supplied
            ? "UPDATE `CustomerOrderItem` SET supplied=1,suppliedAt=?,suppliedQty=quantity,
                 procurementStatus=IF(procurementStatus='NOT_ORDERED','ORDERED',procurementStatus) WHERE orderId=?"
            : 'UPDATE `CustomerOrderItem` SET supplied=0,suppliedAt=NULL,suppliedQty=NULL WHERE orderId=?';
        $params = $supplied ? [now_sql(), $orderId] : [$orderId];
        db()->prepare($sql)->execute($params);
    }

    /**
     * You can't supply something that was never procured — if any item is
     * being marked supplied and procurement is still sitting at the
     * NOT_ORDERED default, bring it in line automatically rather than
     * leave the order showing a contradiction (delivered, but "not
     * ordered"). Never overwrites a procurement status someone already
     * set deliberately, and never flips ORDERED back to NOT_ORDERED —
     * this only ever moves forward.
     */
    private function autoMarkProcured(string $orderId): void
    {
        db()->prepare("UPDATE `CustomerOrder` SET procurementStatus='ORDERED' WHERE id=? AND procurementStatus='NOT_ORDERED'")
            ->execute([$orderId]);
    }

    /** Validates + moves an uploaded PO file to storage. Returns [originalName, storedName, mime, size]. */
    private function handleUpload(): array
    {
        if (empty($_FILES['file']) || $_FILES['file']['error'] === UPLOAD_ERR_NO_FILE) {
            sendError('Please attach the purchase order document.', 400);
        }
        $file = $_FILES['file'];
        if ($file['error'] !== UPLOAD_ERR_OK) sendError('Upload failed (error code ' . $file['error'] . ').', 400);
        if (!is_uploaded_file($file['tmp_name'])) sendError('Invalid upload.', 400);
        if ($file['size'] <= 0 || $file['size'] > self::MAX_FILE_SIZE_BYTES) {
            $mb = self::MAX_FILE_SIZE_BYTES / (1024 * 1024);
            sendError("File must be between 1 byte and {$mb}MB.", 400);
        }
        $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
        if (!array_key_exists($ext, self::ALLOWED_EXTENSIONS)) {
            sendError('Only PDF, JPG, and PNG files are allowed.', 400);
        }
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $realMime = finfo_file($finfo, $file['tmp_name']);
        finfo_close($finfo);
        if ($realMime !== self::ALLOWED_EXTENSIONS[$ext]) {
            sendError('File content does not match a PDF, JPG, or PNG file.', 400);
        }

        $storedName = gen_id() . '.' . $ext;
        if (!move_uploaded_file($file['tmp_name'], $this->storageDir() . '/' . $storedName)) {
            sendError('Could not save the uploaded file.', 500);
        }
        return [basename($file['name']), $storedName, $realMime, (int) $file['size']];
    }

    private function deleteFileIfAny(array $row): void
    {
        if (!$row['poDocumentStoredName']) return;
        $path = $this->storageDir() . '/' . $row['poDocumentStoredName'];
        if (is_file($path)) @unlink($path);
    }

    // GET /api/orders/meta
    public function meta(): void
    {
        authenticate();
        sendSuccess([
            'orderTypes' => self::ORDER_TYPES,
            'deliveryStatuses' => self::DELIVERY_STATUSES,
            'procurementStatuses' => self::PROCUREMENT_STATUSES,
            'proformaStatuses' => self::PROFORMA_STATUSES,
        ]);
    }

    // GET /api/orders/engineers
    public function engineers(): void
    {
        authenticate();
        $s = db()->query(
            "SELECT id, name, role, department FROM `User` WHERE isActive=1
             ORDER BY (role='SALES_ENGINEER') DESC, name ASC"
        );
        sendSuccess(['engineers' => $s->fetchAll()]);
    }

    // GET /api/orders
    public function index(): void
    {
        authenticate();
        [$page, $limit, $offset] = paginate(20);

        $where = []; $params = [];
        if (qp('from')) { $where[] = 'o.orderDate>=?'; $params[] = to_date_only(qp('from')); }
        if (qp('to'))   { $where[] = 'o.orderDate<=?'; $params[] = to_date_only(qp('to')); }
        if (qp('engineerId'))     { $where[] = 'o.engineerId=?';     $params[] = qp('engineerId'); }
        if (qp('deliveryStatus') === 'OPEN') $where[] = "o.deliveryStatus IN ('PENDING','PARTIALLY_DELIVERED','NOT_DELIVERED')";   // v11.76: not fully supplied
        elseif (qp('deliveryStatus')) { $where[] = 'o.deliveryStatus=?'; $params[] = qp('deliveryStatus'); }
        if (qp('procurementStatus')) { $where[] = 'o.procurementStatus=?'; $params[] = qp('procurementStatus'); }
        if (qp('proformaStatus'))    { $where[] = 'o.proformaStatus=?';    $params[] = qp('proformaStatus'); }
        if (qp('orderType'))      { $where[] = 'o.orderType=?';      $params[] = qp('orderType'); }
        if (in_array($f = strtoupper((string) qp('firm', '')), ['TMS', 'APJ'], true)) { $where[] = 'o.firm=?'; $params[] = $f; }
        if (qp('customerId'))     { $where[] = 'o.customerId=?';     $params[] = qp('customerId'); }
        if (qp('brand'))          { $where[] = 'EXISTS (SELECT 1 FROM `CustomerOrderItem` bi WHERE bi.orderId=o.id AND bi.brand=?)'; $params[] = qp('brand'); }
        if (qp('search')) {
            $like = '%' . qp('search') . '%';
            // v11.70: the search box also finds orders by an item's name or code
            $where[] = '(c.companyName LIKE ? OR c.contactPerson LIKE ? OR o.orderNo LIKE ? OR o.poNumber LIKE ? OR EXISTS (SELECT 1 FROM `CustomerOrderItem` si WHERE si.orderId=o.id AND (si.productName LIKE ? OR si.itemCode LIKE ?)))';
            array_push($params, $like, $like, $like, $like, $like, $like);
        }
        if (trim((string) qp('item', '')) !== '') {
            [$iw, $ip] = self::itemMatch('ii', (string) qp('item'));
            $where[] = "EXISTS (SELECT 1 FROM `CustomerOrderItem` ii WHERE ii.orderId=o.id AND $iw)"; array_push($params, ...$ip);
        }
        $w = $where ? 'WHERE ' . implode(' AND ', $where) : '';

        $s = db()->prepare("SELECT COUNT(*) FROM `CustomerOrder` o LEFT JOIN `Customer` c ON c.id=o.customerId $w");
        $s->execute($params);
        $total = (int) $s->fetchColumn();

        $s2 = db()->prepare(
            "SELECT o.*, c.companyName, c.contactPerson, c.contactNumber, u.name AS engineerName, u.role AS engineerRole,
                    (SELECT GROUP_CONCAT(productName SEPARATOR ', ') FROM `CustomerOrderItem` WHERE orderId=o.id) AS productNames,
                    (SELECT GROUP_CONCAT(DISTINCT brand ORDER BY brand SEPARATOR '||') FROM `CustomerOrderItem` WHERE orderId=o.id AND brand IS NOT NULL AND brand<>'') AS brandNames,
                    (SELECT COUNT(*) FROM `CustomerOrderItem` WHERE orderId=o.id) AS itemCount,
                    (SELECT COUNT(*) FROM `CustomerOrderItem` WHERE orderId=o.id AND supplied=1) AS suppliedCount
             FROM `CustomerOrder` o
             LEFT JOIN `Customer` c ON c.id=o.customerId
             LEFT JOIN `User` u ON u.id=o.engineerId
             $w ORDER BY o.orderDate DESC, o.createdAt DESC LIMIT ? OFFSET ?"
        );
        $s2->execute(array_merge($params, [$limit, $offset]));
        $rows2 = $s2->fetchAll();
        $invNos = [];
        if ($rows2) {
            $ids = array_column($rows2, 'id');
            $iq = db()->prepare('SELECT orderId, invoiceNo FROM `OrderInvoice` WHERE orderId IN (' . implode(',', array_fill(0, count($ids), '?')) . ') ORDER BY createdAt');
            $iq->execute($ids);
            foreach ($iq->fetchAll() as $x) $invNos[$x['orderId']][] = $x['invoiceNo'];
        }
        $items = array_map(function ($r) use ($invNos) {
            $shaped = $this->shape($r);
            $shaped['productSummary'] = $r['productNames'];
            $shaped['brands'] = $r['brandNames'] ? explode('||', $r['brandNames']) : [];
            $shaped['itemCount'] = (int) $r['itemCount'];
            $shaped['suppliedCount'] = (int) $r['suppliedCount'];
            $shaped['invoiceNos'] = $invNos[$r['id']] ?? [];
            return $shaped;
        }, $rows2);
        // v11.78: searching by item → each order shows the items that matched
        $iq = trim((string) qp('item', '')); $sq = trim((string) qp('search', ''));
        if ($items && ($iq !== '' || $sq !== '')) {
            if ($iq !== '') [$mw, $mp] = self::itemMatch('mi', $iq);
            else { $mw = '(mi.productName LIKE ? OR mi.itemCode LIKE ?)'; $mp = ["%$sq%", "%$sq%"]; }
            $ids = array_column($items, 'id');
            $ms = db()->prepare("SELECT mi.orderId, mi.itemCode, mi.productName, mi.brand, mi.quantity, mi.unit, mi.supplied FROM `CustomerOrderItem` mi
                                 WHERE mi.orderId IN (" . implode(',', array_fill(0, count($ids), '?')) . ") AND $mw ORDER BY mi.createdAt");
            $ms->execute(array_merge($ids, $mp));
            $by = [];
            foreach ($ms->fetchAll() as $m) $by[$m['orderId']][] = ['itemCode' => $m['itemCode'], 'productName' => $m['productName'], 'brand' => $m['brand'],
                'quantity' => $m['quantity'] !== null ? (float) $m['quantity'] : null, 'unit' => $m['unit'], 'supplied' => !empty($m['supplied'])];
            foreach ($items as &$it) $it['matchedItems'] = $by[$it['id']] ?? [];
            unset($it);
        }

        sendPaginated($items, $total, $page, $limit, 'Orders fetched');
    }

    // GET /api/orders/:id
    public function show(string $id, int $statusCode = 200): void
    {
        authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        sendSuccess(['order' => $this->shape($row, $this->itemsWithStock($id))], 'Success', $statusCode);
    }

    // POST /api/orders  (multipart/form-data when orderType=PO, JSON otherwise)
    public function create(): void
    {
        $auth = authenticate();
        $b = request_body();

        $customerId = trim((string) ($b['customerId'] ?? ''));
        $orderType = strtoupper(trim((string) ($b['orderType'] ?? 'VERBAL')));
        if (!$customerId) sendError('Please choose a customer.', 400);
        if (!in_array($orderType, self::ORDER_TYPES, true)) {
            sendError('orderType must be one of: ' . implode(', ', self::ORDER_TYPES), 400);
        }

        $cs = db()->prepare('SELECT id,companyName FROM `Customer` WHERE id=? LIMIT 1');
        $cs->execute([$customerId]);
        $customer = $cs->fetch();
        if (!$customer) sendError('Customer not found.', 404);

        $items = $this->parseItems($b['items'] ?? []);
        if (!$items) sendError('Add at least one product to the order.', 400);
        self::requirePrices($items);
        $firm = strtoupper(trim((string) ($b['firm'] ?? '')));
        if (!in_array($firm, ['TMS', 'APJ'], true)) sendError('Choose TMS or APJ — which of our companies the order is for.', 400);

        $engineerId = $auth['id'];
        if (is_admin_tier($auth['role']) && !empty($b['engineerId'])) {
            $es = db()->prepare('SELECT id FROM `User` WHERE id=? AND isActive=1 LIMIT 1');
            $es->execute([$b['engineerId']]);
            if (!$es->fetch()) sendError('Selected engineer not found or inactive.', 404);
            $engineerId = $b['engineerId'];
        }

        $orderDate = to_date_only($b['orderDate'] ?? null) ?? (new DateTime('now'))->format('Y-m-d');

        $poOriginal = $poStored = $poMime = null; $poSize = null;
        $verbalDetails = null;
        if ($orderType === 'PO') {
            [$poOriginal, $poStored, $poMime, $poSize] = $this->handleUpload();
        } else {
            $verbalDetails = trim((string) ($b['verbalDetails'] ?? ''));
            if (!$verbalDetails) sendError('Please note what was verbally agreed.', 400);
        }

        $id = gen_id();
        db()->prepare(
            'INSERT INTO `CustomerOrder`
                (id,customerId,engineerId,orderType,poDocumentOriginalName,poDocumentStoredName,poDocumentMime,poDocumentSize,
                 verbalDetails,orderDate,deliveryStatus,notes,createdAt,updatedAt)
             VALUES (?,?,?,?,?,?,?,?,?,?,\'PENDING\',?,?,?)'
        )->execute([
            $id, $customerId, $engineerId, $orderType, $poOriginal, $poStored, $poMime, $poSize,
            $verbalDetails, $orderDate, bp_trim($b, 'notes'), now_sql(), now_sql(),
        ]);
        db()->prepare('UPDATE `CustomerOrder` SET firm=?, orderNo=? WHERE id=?')->execute([$firm, self::nextOrderNo($engineerId, null, $firm), $id]);
        if (($ov = self::orderValue($b)) !== null) db()->prepare('UPDATE `CustomerOrder` SET orderValue=? WHERE id=?')->execute([$ov, $id]);
        if (($pn = mb_substr(trim((string) ($b['poNumber'] ?? '')), 0, 80)) !== '') db()->prepare('UPDATE `CustomerOrder` SET poNumber=? WHERE id=?')->execute([$pn, $id]);
        $this->replaceItems($id, $items);
        $this->noticePending($id, $auth);

        StockLedger::syncOrder($id, $auth['id']); // supplied lines come out of stock (undo puts them back)
        log_activity($auth['id'], 'ORDER_CREATED', 'CustomerOrder', $id, ['customer' => $customer['companyName'], 'orderType' => $orderType]);
        $this->show($id, 201);
    }

    /**
     * v11.67: an order from the Excel upload (old / historical orders). No PO file; the order no. from the sheet is
     * kept when free; lines with a supplied date are marked supplied — and the order is marked imported, so its
     * supplied lines never take stock out (they were supplied long ago). Returns the new id.
     */
    public function insertImported(array $b, array $auth): string
    {
        $items = $this->parseItems($b['items'] ?? []);
        if (!$items) throw new RuntimeException('no item lines');
        $firm = in_array($b['firm'] ?? '', ['TMS', 'APJ'], true) ? $b['firm'] : 'TMS';
        $engineerId = $b['engineerId'] ?: $auth['id'];
        $orderDate = $b['orderDate'] ?: date('Y-m-d');
        $id = gen_id();
        db()->prepare('INSERT INTO `CustomerOrder` (id,customerId,engineerId,orderType,verbalDetails,orderDate,deliveryStatus,notes,createdAt,updatedAt) VALUES (?,?,?,\'VERBAL\',?,?,\'PENDING\',?,?,?)')
            ->execute([$id, $b['customerId'], $engineerId, $b['verbalDetails'] ?: 'Uploaded from Excel', $orderDate, $b['notes'] ?: null, now_sql(), now_sql()]);
        $no = trim((string) ($b['orderNo'] ?? ''));
        if ($no !== '') { $c = db()->prepare('SELECT 1 FROM `CustomerOrder` WHERE orderNo=?'); $c->execute([$no]); if ($c->fetch()) $no = ''; }
        db()->prepare('UPDATE `CustomerOrder` SET firm=?, orderNo=?, poNumber=?, importedAt=? WHERE id=?')
            ->execute([$firm, $no !== '' ? mb_substr($no, 0, 24) : self::nextOrderNo($engineerId, $orderDate, $firm), ($b['poNumber'] ?? '') ?: null, now_sql(), $id]);
        $this->replaceItems($id, $items);
        // supplied lines (date given in the sheet)
        $sup = $b['supplied'] ?? [];
        $rows = $this->fetchItems($id); $all = true; $last = null;
        foreach ($rows as $k => $r) {
            $d = $sup[$k] ?? null;
            if ($d) { db()->prepare('UPDATE `CustomerOrderItem` SET supplied=1, suppliedAt=?, suppliedQty=quantity WHERE id=?')->execute([$d . ' 10:00:00', $r['id']]); if (!$last || $d > $last) $last = $d; }
            else $all = false;
        }
        if ($rows && $all) db()->prepare("UPDATE `CustomerOrder` SET deliveryStatus='DELIVERED', deliveredDate=? WHERE id=?")->execute([$last, $id]);
        $ov = array_sum(array_map(fn($i) => (float) $i['quantity'] * (float) ($i['unitPrice'] ?? 0), $items));
        if ($ov > 0) db()->prepare('UPDATE `CustomerOrder` SET orderValue=? WHERE id=?')->execute([round($ov, 2), $id]);
        log_activity($auth['id'], 'ORDER_IMPORTED', 'CustomerOrder', $id, ['items' => count($items)]);
        return $id;
    }

    // PUT /api/orders/:id  (JSON only — see uploadDocument() for attaching/replacing the PO file)
    public function update(string $id): void
    {
        $auth = authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        if (!$this->canEdit($auth, $row)) sendError('Not authorized to edit this order.', 403);

        $b = request_body();
        $customerId = bp_has($b, 'customerId') ? trim((string) $b['customerId']) : $row['customerId'];
        if ($customerId !== $row['customerId']) {
            $cs = db()->prepare('SELECT id FROM `Customer` WHERE id=? LIMIT 1');
            $cs->execute([$customerId]);
            if (!$cs->fetch()) sendError('Customer not found.', 404);
        }

        $orderType = bp_has($b, 'orderType') ? strtoupper(trim((string) $b['orderType'])) : $row['orderType'];
        if (!in_array($orderType, self::ORDER_TYPES, true)) {
            sendError('orderType must be one of: ' . implode(', ', self::ORDER_TYPES), 400);
        }
        // Becoming PO happens only by attaching a document (POST .../document)
        // — a plain JSON PUT can't carry file bytes, so this path only ever
        // handles staying PO, staying VERBAL, or going PO -> VERBAL.
        if ($orderType === 'PO' && $row['orderType'] !== 'PO') {
            sendError('To make this a PO, upload the purchase order document instead.', 400);
        }

        $poOriginal = $row['poDocumentOriginalName']; $poStored = $row['poDocumentStoredName'];
        $poMime = $row['poDocumentMime']; $poSize = $row['poDocumentSize'];
        $verbalDetails = $row['verbalDetails'];

        if ($orderType === 'VERBAL') {
            $verbalDetails = bp_has($b, 'verbalDetails') ? trim((string) $b['verbalDetails']) : $verbalDetails;
            if (!$verbalDetails) sendError('Please note what was verbally agreed.', 400);
            if ($row['orderType'] === 'PO') {
                $this->deleteFileIfAny($row);
                $poOriginal = $poStored = $poMime = $poSize = null;
            }
        }
        // orderType === 'PO' here means it already was — file fields carry over untouched.

        $orderDate = bp_has($b, 'orderDate') ? (to_date_only($b['orderDate']) ?? $row['orderDate']) : $row['orderDate'];
        $notes = bp_has($b, 'notes') ? bp_trim($b, 'notes') : $row['notes'];

        db()->prepare(
            'UPDATE `CustomerOrder` SET customerId=?,orderType=?,poDocumentOriginalName=?,poDocumentStoredName=?,
             poDocumentMime=?,poDocumentSize=?,verbalDetails=?,orderDate=?,notes=?,updatedAt=? WHERE id=?'
        )->execute([$customerId, $orderType, $poOriginal, $poStored, $poMime, $poSize, $verbalDetails, $orderDate, $notes, now_sql(), $id]);
        if (bp_has($b, 'orderValue')) db()->prepare('UPDATE `CustomerOrder` SET orderValue=? WHERE id=?')->execute([self::orderValue($b), $id]);
        if (bp_has($b, 'firm')) {
            $firm = strtoupper(trim((string) $b['firm']));
            if (!in_array($firm, ['TMS', 'APJ'], true)) sendError('Choose TMS or APJ.', 400);
            db()->prepare('UPDATE `CustomerOrder` SET firm=? WHERE id=?')->execute([$firm, $id]);
            // the number follows the company: TMS-ORD-… / APJ-ORD-…
            if (!empty($row['orderNo']) && strpos($row['orderNo'], $firm . '-') !== 0)
                db()->prepare('UPDATE `CustomerOrder` SET orderNo=? WHERE id=?')->execute([self::nextOrderNo($row['engineerId'], null, $firm), $id]);
        }
        if (bp_has($b, 'poNumber')) db()->prepare('UPDATE `CustomerOrder` SET poNumber=? WHERE id=?')->execute([mb_substr(trim((string) $b['poNumber']), 0, 80) ?: null, $id]);

        if (bp_has($b, 'items')) {
            $items = $this->parseItems($b['items']);
            if (!$items) sendError('Add at least one product to the order.', 400);
            self::requirePrices($items);
            $this->replaceItems($id, $items);
            $this->noticePending($id, $auth);
        }

        StockLedger::syncOrder($id, $auth['id']); // supplied lines come out of stock (undo puts them back)
        log_activity($auth['id'], 'ORDER_UPDATED', 'CustomerOrder', $id, []);
        $this->show($id);
    }

    // POST /api/orders/:id/document  (multipart/form-data — attaches or replaces the PO
    // document and switches the order to PO type; PHP only populates $_FILES on POST,
    // which is why this is a separate endpoint rather than folded into the PUT above)
    public function uploadDocument(string $id): void
    {
        $auth = authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        if (!$this->canEdit($auth, $row)) sendError('Not authorized to edit this order.', 403);

        [$poOriginal, $poStored, $poMime, $poSize] = $this->handleUpload();
        $this->deleteFileIfAny($row);

        db()->prepare(
            "UPDATE `CustomerOrder` SET orderType='PO',poDocumentOriginalName=?,poDocumentStoredName=?,
             poDocumentMime=?,poDocumentSize=?,verbalDetails=NULL,updatedAt=? WHERE id=?"
        )->execute([$poOriginal, $poStored, $poMime, $poSize, now_sql(), $id]);

        log_activity($auth['id'], 'ORDER_DOCUMENT_ATTACHED', 'CustomerOrder', $id, []);
        $this->show($id);
    }

    // PATCH /api/orders/:id/delivery
    public function updateDelivery(string $id): void
    {
        $auth = authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        if (!$this->canEdit($auth, $row)) sendError('Not authorized to update this order.', 403);

        $b = request_body();
        $status = strtoupper(trim((string) ($b['deliveryStatus'] ?? '')));
        if (!in_array($status, self::DELIVERY_STATUSES, true)) {
            sendError('deliveryStatus must be one of: ' . implode(', ', self::DELIVERY_STATUSES), 400);
        }

        $reason = null; $deliveredDate = null;
        if (in_array($status, self::STATUSES_NEEDING_REASON, true)) {
            $reason = trim((string) ($b['notDeliveredReason'] ?? ''));
            if (!$reason) {
                sendError($status === 'PARTIALLY_DELIVERED'
                    ? 'Please give a reason why the order is only partially delivered.'
                    : 'Please give a reason for the non-delivery.', 400);
            }
        }
        if ($status === 'DELIVERED' || $status === 'PARTIALLY_DELIVERED') {
            $deliveredDate = to_date_only($b['deliveredDate'] ?? null) ?? (new DateTime('now'))->format('Y-m-d');
        }

        db()->prepare(
            'UPDATE `CustomerOrder` SET deliveryStatus=?,notDeliveredReason=?,deliveredDate=?,updatedAt=? WHERE id=?'
        )->execute([$status, $reason, $deliveredDate, now_sql(), $id]);

        // Keep the per-line supplied ticks consistent with the headline status.
        // PARTIALLY_DELIVERED leaves them as-is — use PATCH .../supply to pick lines.
        if ($status === 'DELIVERED') $this->setAllItemsSupplied($id, true);
        elseif ($status === 'PENDING' || $status === 'NOT_DELIVERED') $this->setAllItemsSupplied($id, false);
        if ($status === 'DELIVERED' || $status === 'PARTIALLY_DELIVERED') $this->autoMarkProcured($id);

        StockLedger::syncOrder($id, $auth['id']); // supplied lines come out of stock (undo puts them back)
        log_activity($auth['id'], 'ORDER_DELIVERY_UPDATED', 'CustomerOrder', $id, ['status' => $status]);
        $this->show($id);
    }

    // PATCH /api/orders/:id/supply — body { suppliedItemIds: [...], reason }
    // Ticks which product lines were actually supplied and derives the order's
    // delivery status from that: every line ticked → DELIVERED; some → PARTIALLY_DELIVERED;
    // none → NOT_DELIVERED. Anything short of complete needs a reason.
    public function updateSupply(string $id): void
    {
        $auth = authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        if (!$this->canEdit($auth, $row)) sendError('Not authorized to update this order.', 403);

        $b = request_body();
        $ids = $b['suppliedItemIds'] ?? [];
        if (is_string($ids)) { $d = json_decode($ids, true); $ids = is_array($d) ? $d : []; }
        if (!is_array($ids)) $ids = [];
        $ids = array_values(array_unique(array_map('strval', $ids)));
        // Partial supply: { quantities: { itemId: qty supplied so far } } — wins over suppliedItemIds.
        $qmap = $b['quantities'] ?? null;
        if (is_string($qmap)) { $d = json_decode($qmap, true); $qmap = is_array($d) ? $d : null; }

        $items = $this->fetchItems($id);
        if (!$items) sendError('This order has no product lines to supply.', 400);
        $known = array_column($items, 'id');
        foreach (array_merge($ids, is_array($qmap) ? array_map('strval', array_keys($qmap)) : []) as $itemId) {
            if (!in_array($itemId, $known, true)) sendError('One of the selected items does not belong to this order.', 400);
        }
        $want = [];
        foreach ($items as $it) {
            $q = (float) $it['quantity'];
            if (is_array($qmap) && array_key_exists($it['id'], $qmap)) {
                $v = $qmap[$it['id']];
                if ($v !== '' && $v !== null && !is_numeric($v)) sendError('Enter a number for the quantity supplied of ' . $it['itemCode'] . '.', 400);
                $v = round((float) $v, 2);
                if ($v < 0) sendError('Quantity supplied cannot be negative.', 400);
                if ($v > $q) sendError($it['itemCode'] . ': supplied ' . qtyfmt($v) . ' is more than ordered ' . qtyfmt($q) . '.', 400);
                $want[$it['id']] = $v;
            } elseif (is_array($qmap)) {
                $want[$it['id']] = self::suppliedQty($it);
            } else {
                $want[$it['id']] = in_array($it['id'], $ids, true) ? $q : 0.0;
            }
        }

        $total = count($items);
        $full = count(array_filter($items, fn($it) => $want[$it['id']] >= (float) $it['quantity']));
        $any = array_sum($want) > 0;
        $status = $full === $total ? 'DELIVERED' : ($any ? 'PARTIALLY_DELIVERED' : 'NOT_DELIVERED');
        $ticked = $full;
        $reason = null;
        if ($status !== 'DELIVERED') {
            $reason = trim((string) ($b['reason'] ?? ''));
            if (!$reason) {
                sendError($status === 'PARTIALLY_DELIVERED'
                    ? 'Not everything is supplied yet — please give a reason for the partial delivery.'
                    : 'Nothing is supplied — please give a reason for the non-delivery.', 400);
            }
        }
        // v11.76: the date each line was supplied (Supplied → date); not in the future, not before the order
        $dmap = $b['dates'] ?? null;
        if (is_string($dmap)) { $d = json_decode($dmap, true); $dmap = is_array($d) ? $d : null; }
        $lineDate = [];
        $orderDay = substr((string) $row['orderDate'], 0, 10);
        if (is_array($dmap)) foreach ($items as $it) {
            if (!isset($dmap[$it['id']]) || ($want[$it['id']] ?? 0) <= 0) continue;
            $dd = to_date_only($dmap[$it['id']]);
            if (!$dd) continue;
            if ($dd > date('Y-m-d')) sendError($it['itemCode'] . ': the supplied date cannot be in the future.', 400);
            if ($orderDay && $dd < $orderDay) sendError($it['itemCode'] . ': the supplied date is before the order date (' . date('j M Y', strtotime($orderDay)) . ').', 400);
            $lineDate[$it['id']] = $dd;
        }
        $deliveredDate = $status === 'NOT_DELIVERED' ? null
            : (to_date_only($b['deliveredDate'] ?? null) ?? ($lineDate ? max($lineDate) : (new DateTime('now'))->format('Y-m-d')));

        $now = now_sql();
        $upd = db()->prepare(
            "UPDATE `CustomerOrderItem` SET supplied=?,suppliedAt=?,suppliedQty=?,
                procurementStatus=IF(?=1 AND procurementStatus='NOT_ORDERED','ORDERED',procurementStatus)
             WHERE id=? AND orderId=?"
        );
        foreach ($items as $it) {
            $v = $want[$it['id']];
            $on = $v >= (float) $it['quantity'];
            // Keep the original timestamp for lines that already had something supplied.
            $at = $v > 0 ? (self::suppliedQty($it) > 0 && $it['suppliedAt'] ? $it['suppliedAt'] : $now) : null;
            if ($v > 0 && isset($lineDate[$it['id']])) $at = $lineDate[$it['id']] . (substr((string) $at, 0, 10) === $lineDate[$it['id']] ? substr((string) $at, 10) : ' 10:00:00');
            // A line can't be supplied without having been procured — bring its procurement status along.
            $upd->execute([$on ? 1 : 0, $at, $v > 0 ? $v : null, $v > 0 ? 1 : 0, $it['id'], $id]);
        }
        db()->prepare(
            'UPDATE `CustomerOrder` SET deliveryStatus=?,notDeliveredReason=?,deliveredDate=?,updatedAt=? WHERE id=?'
        )->execute([$status, $reason, $deliveredDate, $now, $id]);
        if ($any) $this->autoMarkProcured($id);

        StockLedger::syncOrder($id, $auth['id']); // supplied quantities come out of stock (undo puts them back)
        log_activity($auth['id'], 'ORDER_SUPPLY_UPDATED', 'CustomerOrder', $id, ['status' => $status, 'supplied' => $ticked, 'of' => $total, 'qty' => array_sum($want)]);
        $this->show($id);
    }

    // POST /api/orders/:id/items/delete  { itemIds: [...] } — v11.76: remove several lines from an order
    public function deleteItems(string $id): void
    {
        $auth = authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        if (!$this->canEdit($auth, $row)) sendError('Not authorized to change this order.', 403);
        $ids = array_values(array_unique(array_filter(array_map('strval', (array) (request_body()['itemIds'] ?? [])))));
        if (!$ids) sendError('Tick the items to delete.', 400);
        $items = $this->fetchItems($id);
        $known = array_column($items, 'id');
        foreach ($ids as $x) if (!in_array($x, $known, true)) sendError('One of the ticked items is not on this order.', 400);
        if (count($ids) >= count($items)) sendError('An order needs at least one item — to remove everything, delete the whole order.', 400);
        $gone = array_values(array_filter($items, fn($it) => in_array($it['id'], $ids, true)));
        $in = implode(',', array_fill(0, count($ids), '?'));
        db()->prepare("DELETE FROM `CustomerOrderItem` WHERE orderId=? AND id IN ($in)")->execute(array_merge([$id], $ids));
        // delivery status follows what is left
        $left = $this->fetchItems($id);
        $full = count(array_filter($left, fn($it) => self::suppliedQty($it) >= (float) $it['quantity']));
        $any = array_sum(array_map(fn($it) => self::suppliedQty($it), $left)) > 0;
        $status = $full === count($left) ? 'DELIVERED' : ($any ? 'PARTIALLY_DELIVERED' : ($row['deliveryStatus'] === 'NOT_DELIVERED' ? 'NOT_DELIVERED' : 'PENDING'));
        db()->prepare('UPDATE `CustomerOrder` SET deliveryStatus=?, updatedAt=? WHERE id=?')->execute([$status, now_sql(), $id]);
        StockLedger::syncOrder($id, $auth['id']);   // supplied quantities of removed lines go back into stock
        log_activity($auth['id'], 'ORDER_ITEMS_DELETED', 'CustomerOrder', $id, ['items' => array_map(fn($it) => ($it['itemCode'] ?: '') . ' ' . $it['productName'], $gone)]);
        $this->show($id);
    }

    /**
     * v11.76: every order line not fully supplied yet (pending or partly supplied), oldest first.
     * $engineerId limits it to one engineer's orders.
     */
    public static function pendingSupplyLines(?string $engineerId = null, int $limit = 500): array
    {
        $w = ["o.deliveryStatus IN ('PENDING','PARTIALLY_DELIVERED','NOT_DELIVERED')", 'i.supplied=0', 'o.importedAt IS NULL'];
        $p = [];
        if ($engineerId) { $w[] = 'o.engineerId=?'; $p[] = $engineerId; }
        try {
            $s = db()->prepare("SELECT i.id, i.itemCode, i.productName, i.quantity, COALESCE(i.suppliedQty,0) AS suppliedQty, i.unit, i.suppliedAt,
                                       o.id AS orderId, o.orderNo, o.orderDate, o.deliveryStatus, c.companyName, u.name AS engineerName
                                FROM `CustomerOrderItem` i JOIN `CustomerOrder` o ON o.id=i.orderId LEFT JOIN `Customer` c ON c.id=o.customerId LEFT JOIN `User` u ON u.id=o.engineerId
                                WHERE " . implode(' AND ', $w) . " ORDER BY o.orderDate ASC, o.orderNo LIMIT $limit");
            $s->execute($p);
        } catch (Throwable $e) {   // importedAt not there yet
            $s = db()->prepare("SELECT i.id, i.itemCode, i.productName, i.quantity, COALESCE(i.suppliedQty,0) AS suppliedQty, i.unit, i.suppliedAt,
                                       o.id AS orderId, o.orderNo, o.orderDate, o.deliveryStatus, c.companyName, u.name AS engineerName
                                FROM `CustomerOrderItem` i JOIN `CustomerOrder` o ON o.id=i.orderId LEFT JOIN `Customer` c ON c.id=o.customerId LEFT JOIN `User` u ON u.id=o.engineerId
                                WHERE " . implode(' AND ', array_slice($w, 0, 2)) . ($engineerId ? ' AND o.engineerId=?' : '') . " ORDER BY o.orderDate ASC LIMIT $limit");
            $s->execute($p);
        }
        $today = strtotime(date('Y-m-d'));
        return array_map(function ($r) use ($today) {
            $q = (float) $r['quantity']; $sq = (float) $r['suppliedQty'];
            return ['id' => $r['id'], 'orderId' => $r['orderId'], 'orderNo' => $r['orderNo'], 'customer' => $r['companyName'], 'engineer' => $r['engineerName'],
                    'itemCode' => $r['itemCode'], 'productName' => $r['productName'], 'unit' => $r['unit'], 'quantity' => $q, 'supplied' => $sq, 'pending' => round($q - $sq, 2),
                    'partly' => $sq > 0, 'orderDate' => substr((string) $r['orderDate'], 0, 10), 'lastSupplied' => $r['suppliedAt'] ? substr($r['suppliedAt'], 0, 10) : null,
                    'pendingDays' => max(0, (int) floor(($today - strtotime(substr((string) $r['orderDate'], 0, 10))) / 86400))];
        }, $s->fetchAll());
    }

    // GET /api/orders/pending-supply — for the Dashboard card (engineers: their own orders)
    public function pendingSupply(): void
    {
        $auth = authenticate();
        $lines = self::pendingSupplyLines(is_admin_tier($auth['role']) || $auth['role'] === 'ACCOUNTS' ? null : $auth['id']);
        usort($lines, fn($a, $b) => [$b['pendingDays'], $a['orderNo']] <=> [$a['pendingDays'], $b['orderNo']]);
        $orders = count(array_unique(array_column($lines, 'orderId')));
        sendSuccess(['lines' => array_slice($lines, 0, 50), 'totalLines' => count($lines), 'orders' => $orders,
                     'partly' => count(array_filter($lines, fn($l) => $l['partly'])), 'oldestDays' => $lines ? max(array_column($lines, 'pendingDays')) : 0]);
    }

    // PATCH /api/orders/:id/proforma — body { proformaStatus: NOT_CONFIRMED|CONFIRMED }
    // Whether the price / proforma invoice has been confirmed. The order's
    // engineer or admin-tier can set it (same rule as editing the order).
    public function updateProforma(string $id): void
    {
        $auth = authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        if (!$this->canEdit($auth, $row)) sendError('Not authorized to update this order.', 403);

        $b = request_body();
        $status = strtoupper(trim((string) ($b['proformaStatus'] ?? '')));
        if (!in_array($status, self::PROFORMA_STATUSES, true)) {
            sendError('proformaStatus must be one of: ' . implode(', ', self::PROFORMA_STATUSES), 400);
        }
        db()->prepare('UPDATE `CustomerOrder` SET proformaStatus=?,updatedAt=? WHERE id=?')->execute([$status, now_sql(), $id]);

        log_activity($auth['id'], 'ORDER_PROFORMA_UPDATED', 'CustomerOrder', $id, ['status' => $status]);
        $this->show($id);
    }

    // PATCH /api/orders/:id/eta — admin-tier only. Separate from update() since
    // this is the one field on an order a non-admin creator should never be
    // able to touch, even though they can edit everything else about it.
    public function updateEta(string $id): void
    {
        $auth = authenticate();
        if (!is_admin_tier($auth['role'])) sendError('Only admins can set the expected delivery date.', 403);
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);

        $b = request_body();
        if (!array_key_exists('expectedDeliveryDate', $b)) sendError('expectedDeliveryDate is required.', 400);
        $raw = $b['expectedDeliveryDate'];
        $eta = ($raw === null || $raw === '') ? null : to_date_only($raw);

        db()->prepare('UPDATE `CustomerOrder` SET expectedDeliveryDate=?,updatedAt=? WHERE id=?')->execute([$eta, now_sql(), $id]);

        log_activity($auth['id'], 'ORDER_ETA_UPDATED', 'CustomerOrder', $id, ['expectedDeliveryDate' => $eta]);
        $this->show($id);
    }

    // PATCH /api/orders/:id/procurement — admin-tier only. Whether the company
    // has placed its own order with its supplier yet — separate from
    // deliveryStatus, which is about handing the item to the customer.
    // Clearing back to NOT_ORDERED also clears the ETA, since an ETA for an
    // order that was never placed doesn't mean anything.
    public function updateProcurement(string $id): void
    {
        $auth = authenticate();
        if (!is_admin_tier($auth['role'])) sendError('Only admins can update the procurement status.', 403);
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);

        $b = request_body();
        $status = strtoupper(trim((string) ($b['procurementStatus'] ?? '')));
        if (!in_array($status, self::PROCUREMENT_STATUSES, true)) {
            sendError('procurementStatus must be one of: ' . implode(', ', self::PROCUREMENT_STATUSES), 400);
        }

        if ($status === 'NOT_ORDERED') {
            db()->prepare('UPDATE `CustomerOrder` SET procurementStatus=?,expectedDeliveryDate=NULL,updatedAt=? WHERE id=?')
                ->execute([$status, now_sql(), $id]);
            db()->prepare('UPDATE `CustomerOrderItem` SET procurementStatus=?,expectedDeliveryDate=NULL,orderedOn=NULL WHERE orderId=?')->execute([$status, $id]);
        } else {
            db()->prepare('UPDATE `CustomerOrder` SET procurementStatus=?,updatedAt=? WHERE id=?')
                ->execute([$status, now_sql(), $id]);
            // the whole order was placed with the supplier → every line is ordered too
            db()->prepare('UPDATE `CustomerOrderItem` SET procurementStatus=?, orderedOn=COALESCE(orderedOn, ?) WHERE orderId=?')->execute([$status, date('Y-m-d'), $id]);   // every product: ordered today unless it has its own date
        }

        log_activity($auth['id'], 'ORDER_PROCUREMENT_UPDATED', 'CustomerOrder', $id, ['status' => $status]);
        $this->show($id);
    }

    private function findItem(string $orderId, string $itemId): array
    {
        $s = db()->prepare('SELECT * FROM `CustomerOrderItem` WHERE id=? AND orderId=? LIMIT 1');
        $s->execute([$itemId, $orderId]);
        $item = $s->fetch();
        if (!$item) sendError('Item not found on this order.', 404);
        return $item;
    }

    // PATCH /api/orders/:id/items/:itemId/procurement — admin-tier only.
    // Same idea as updateProcurement() above, but scoped to one product
    // line — a multi-product order routinely has each line at a different
    // stage, from a different supplier, on a different timeline.
    public function updateItemProcurement(string $orderId, string $itemId): void
    {
        $auth = authenticate();
        if (!is_admin_tier($auth['role'])) sendError('Only admins can update procurement.', 403);
        if (!$this->fetchRow($orderId)) sendError('Order not found.', 404);
        $this->findItem($orderId, $itemId);

        $b = request_body();
        $status = strtoupper(trim((string) ($b['procurementStatus'] ?? '')));
        if (!in_array($status, self::PROCUREMENT_STATUSES, true)) {
            sendError('procurementStatus must be one of: ' . implode(', ', self::PROCUREMENT_STATUSES), 400);
        }

        if ($status === 'NOT_ORDERED') {
            db()->prepare('UPDATE `CustomerOrderItem` SET procurementStatus=?,expectedDeliveryDate=NULL,orderedOn=NULL WHERE id=?')
                ->execute([$status, $itemId]);
        } else {
            // "Ordered" — the day it was ordered from the supplier (today unless a date is given; kept if already set)
            $on = !empty($b['orderedOn']) ? to_date_only($b['orderedOn']) : null;
            db()->prepare('UPDATE `CustomerOrderItem` SET procurementStatus=?, orderedOn=COALESCE(?, orderedOn, ?) WHERE id=?')->execute([$status, $on, date('Y-m-d'), $itemId]);
        }

        $this->rollUpProcurement($orderId);
        log_activity($auth['id'], 'ORDER_ITEM_PROCUREMENT_UPDATED', 'CustomerOrder', $orderId, ['itemId' => $itemId, 'status' => $status]);
        $this->show($orderId);
    }

    /** The order shows "Ordered" once every line is ordered, and "Not ordered" again if any line is taken back. */
    private function rollUpProcurement(string $orderId): void
    {
        $s = db()->prepare("SELECT COUNT(*) AS n, SUM(procurementStatus='ORDERED') AS ordered FROM `CustomerOrderItem` WHERE orderId=?");
        $s->execute([$orderId]);
        $c = $s->fetch();
        if (!$c || (int) $c['n'] === 0) return;
        $status = (int) $c['ordered'] === (int) $c['n'] ? 'ORDERED' : 'NOT_ORDERED';
        db()->prepare('UPDATE `CustomerOrder` SET procurementStatus=?,updatedAt=? WHERE id=? AND procurementStatus<>?')
            ->execute([$status, now_sql(), $orderId, $status]);
    }

    // PATCH /api/orders/:id/items/:itemId/eta — admin-tier only, per line.
    public function updateItemEta(string $orderId, string $itemId): void
    {
        $auth = authenticate();
        if (!is_admin_tier($auth['role'])) sendError('Only admins can set the expected delivery date.', 403);
        if (!$this->fetchRow($orderId)) sendError('Order not found.', 404);
        $this->findItem($orderId, $itemId);

        $b = request_body();
        if (!array_key_exists('expectedDeliveryDate', $b) && !array_key_exists('orderedOn', $b)) sendError('expectedDeliveryDate is required.', 400);
        $item = $this->findItem($orderId, $itemId);
        $eta = $item['expectedDeliveryDate']; $on = $item['orderedOn'] ?? null;
        if (array_key_exists('expectedDeliveryDate', $b)) { $raw = $b['expectedDeliveryDate']; $eta = ($raw === null || $raw === '') ? null : to_date_only($raw); }
        if (array_key_exists('orderedOn', $b)) {
            $raw = $b['orderedOn']; $on = ($raw === null || $raw === '') ? null : to_date_only($raw);
            if ($on && $on > date('Y-m-d')) sendError('"Ordered on" cannot be a future date.', 400);
        }
        if ($on && $eta && $eta < $on) sendError('Expected arrival cannot be before the day it was ordered.', 400);
        // giving an "ordered on" date marks the line Ordered
        $st = $on ? 'ORDERED' : $item['procurementStatus'];
        db()->prepare('UPDATE `CustomerOrderItem` SET expectedDeliveryDate=?, orderedOn=?, procurementStatus=? WHERE id=?')->execute([$eta, $on, $st, $itemId]);
        if ($st !== $item['procurementStatus']) $this->rollUpProcurement($orderId);

        log_activity($auth['id'], 'ORDER_ITEM_ETA_UPDATED', 'CustomerOrder', $orderId, ['itemId' => $itemId, 'expectedDeliveryDate' => $eta, 'orderedOn' => $on]);
        $this->show($orderId);
    }

    // DELETE /api/orders/:id
    public function delete(string $id): void
    {
        $auth = authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        if ($auth['role'] !== 'SUPER_ADMIN') sendError('Only the Super Admin can delete orders.', 403);
        $this->deleteOne($row, $auth);
        sendSuccess([], 'Order deleted');
    }

    /** One order out: its file, the order (items cascade), stock put back, logged. */
    private function deleteOne(array $row, array $auth, ?string $batch = null): void
    {
        $id = $row['id'];
        $this->deleteFileIfAny($row);
        db()->prepare('DELETE FROM `CustomerOrder` WHERE id=?')->execute([$id]); // items cascade
        StockLedger::syncOrder($id, $auth['id']); // supplied lines come out of stock (undo puts them back)
        log_activity($auth['id'], 'ORDER_DELETED', 'CustomerOrder', $id, ['customer' => $row['companyName'], 'orderNo' => $row['orderNo'] ?? null] + ($batch ? ['bulk' => $batch] : []));
    }

    // POST /api/orders/bulk-delete  { ids: [...] } — v11.75: several orders at once (Super Admin)
    public function bulkDelete(): void
    {
        $auth = authenticate();
        if ($auth['role'] !== 'SUPER_ADMIN') sendError('Only the Super Admin can delete orders.', 403);
        $ids = array_values(array_unique(array_filter(array_map('strval', (array) (request_body()['ids'] ?? [])))));
        if (!$ids) sendError('Tick the orders to delete.', 400);
        if (count($ids) > 200) sendError('Delete at most 200 orders at a time.', 400);
        $done = []; $failed = []; $batch = gen_id();
        foreach ($ids as $id) {
            $row = $this->fetchRow($id);
            if (!$row) { $failed[] = ['id' => $id, 'error' => 'not found']; continue; }
            try { $this->deleteOne($row, $auth, $batch); $done[] = $row['orderNo'] ?: $id; }
            catch (Throwable $e) { $failed[] = ['id' => $id, 'orderNo' => $row['orderNo'] ?? null, 'error' => $e->getMessage()]; }
        }
        sendSuccess(['deleted' => $done, 'failed' => $failed], count($done) . ' order' . (count($done) === 1 ? '' : 's') . ' deleted' . ($failed ? ' · ' . count($failed) . ' could not be deleted' : ''));
    }

    // GET /api/orders/:id/pdf?company=TMS|APJ — the order as a PDF (lines, supplied / pending, stock)
    public function pdf(string $id): void
    {
        authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        $items = $this->itemsWithStock($id);
        $co = strtoupper((string) qp('company', 'TMS')) === 'APJ' ? 'APJ' : 'TMS';
        $C = PayrollController::COMPANIES[$co] ?? PayrollController::COMPANIES['TMS'];
        $ref = self::orderRef($row);
        $pdf = new SimplePdf();
        $W = SimplePdf::A4_WIDTH; $H = SimplePdf::A4_HEIGHT; $m = 32; $cw = $W - 2 * $m;
        $q = fn($v) => qtyfmt((float) $v);
        $d = fn($v) => $v ? date('d-m-Y', strtotime($v)) : '—';
        $label = ['PENDING' => 'Pending', 'DELIVERED' => 'Delivered', 'PARTIALLY_DELIVERED' => 'Partially delivered', 'NOT_DELIVERED' => 'Not delivered',
                  'NOT_ORDERED' => 'Not ordered', 'ORDERED' => 'Ordered', 'RECEIVED' => 'Received', 'CONFIRMED' => 'Confirmed', 'NOT_CONFIRMED' => 'Not confirmed'];
        $L = fn($k) => $label[$k] ?? ucwords(strtolower(str_replace('_', ' ', (string) $k)));

        $header = function () use ($pdf, $C, $co, $W, $m, $cw, $ref, $row, $L) {
            $pdf->addPage();
            $y = $m; $lh = 42; $lw = $lh * $C['logoRatio'];
            if (!$pdf->addImage(__DIR__ . '/../assets/' . $C['logo'], $m, $y, $lw, $lh)) { $pdf->setFont('Helvetica-Bold', 16); $pdf->setFillColor('#1E3A5F'); $pdf->text($co, $m, $y + 12); }
            $pdf->setFont('Helvetica-Bold', 12); $pdf->setFillColor('#1E3A5F'); $pdf->text($C['name'], $W - $m, $y + 2, ['align' => 'right']);
            $pdf->setFont('Helvetica', 7.5); $pdf->setFillColor('#4B5563');
            foreach ($C['lines'] as $i => $line) $pdf->text($line, $W - $m, $y + 18 + $i * 9.5, ['align' => 'right']);
            $y += $lh + 12;
            $pdf->rect($m, $y, $cw, 24, '#1E3A5F');
            $pdf->setFont('Helvetica-Bold', 12); $pdf->setFillColor('#FFFFFF'); $pdf->text('SALES ORDER  ' . $ref, $m + 10, $y + 6.5);
            $pdf->setFont('Helvetica', 9); $pdf->text($L($row['deliveryStatus']), $W - $m - 10, $y + 8, ['align' => 'right']);
            return $y + 34;
        };
        $y = $header();
        // details
        $left = [['Customer', $row['companyName']], ['Contact', trim(($row['contactPerson'] ?? '') . ' ' . ($row['contactNumber'] ?? ''))], ['Engineer', $row['engineerName']],
                 ['Order type', $row['orderType'] === 'PO' ? 'Purchase order' . ($row['poDocumentOriginalName'] ? ' (' . $row['poDocumentOriginalName'] . ')' : '') : 'Verbal order']];
        $right = [['Order date', $d($row['orderDate'])], ['Expected delivery', $d($row['expectedDeliveryDate'])],
                  ['Procurement', $L($row['procurementStatus']) . ' · Proforma ' . strtolower($L($row['proformaStatus']))],
                  ['Delivered', $row['deliveredDate'] ? $d($row['deliveredDate']) : '—']];
        $half = $cw / 2; $top = $y;
        foreach ($left as $i => $r) {
            foreach ([[$r, $m], [$right[$i], $m + $half]] as [[$k, $v], $x]) {
                $pdf->setFont('Helvetica', 8); $pdf->setFillColor('#6B7280'); $pdf->text($k, $x + 8, $y + 5);
                $pdf->setFont('Helvetica-Bold', 9); $pdf->setFillColor('#111827'); $pdf->text((string) ($v ?: '—'), $x + 92, $y + 5, ['width' => $half - 100]);
            }
            $y += 16;
        }
        $bc = '#E5E7EB'; $bh = $y - $top + 4;
        foreach ([[$m, $top, $m + $cw, $top], [$m, $top + $bh, $m + $cw, $top + $bh], [$m, $top, $m, $top + $bh], [$m + $cw, $top, $m + $cw, $top + $bh]] as $ln) $pdf->line($ln[0], $ln[1], $ln[2], $ln[3], $bc);
        $y += 16;
        // lines
        $cols = [['#', 20, 'left'], ['Item code', 92, 'left'], ['Product', 150, 'left'], ['Brand', 56, 'left'], ['Ordered', 42, 'right'], ['Supplied', 44, 'right'],
                 ['Pending', 42, 'right'], ['Stock (hand / total)', 85, 'right']];
        $thead = function ($y) use ($pdf, $cols, $m, $cw) {
            $pdf->rect($m, $y, $cw, 18, '#EEF2F7');
            $pdf->setFont('Helvetica-Bold', 7.8); $pdf->setFillColor('#1E3A5F');
            $x = $m + 4;
            foreach ($cols as [$t, $w, $al]) { $pdf->text($t, $x, $y + 5, ['width' => $w - 6, 'align' => $al]); $x += $w; }
            return $y + 20;
        };
        $y = $thead($y);
        $tq = $ts = $tp = 0;
        foreach ($items as $n => $it) {
            $supplied = self::suppliedQty($it); $pending = max(0, (float) $it['quantity'] - $supplied);
            $tq += (float) $it['quantity']; $ts += $supplied; $tp += $pending;
            $st = $it['_stock'];
            $pdf->setFont('Helvetica', 8.2);
            $nameLines = $pdf->splitTextToSize((string) $it['productName'], $cols[2][1] - 6);
            $rh = max(16, 11 * count($nameLines) + 5);
            if ($y + $rh > $H - 70) { $y = $thead($header()); }
            if ($n % 2) $pdf->rect($m, $y - 2, $cw, $rh, '#FAFBFC');
            $vals = [(string) ($n + 1), (string) $it['itemCode'], (string) $it['productName'], (string) ($it['brand'] ?? ''), $q($it['quantity']), $q($supplied),
                     $pending > 0 ? $q($pending) : '-', $st ? $q($st['hand']) . ' / ' . $q($st['total']) : 'not in stock list'];
            $x = $m + 4;
            foreach ($cols as $ci => [$t, $w, $al]) {
                $pdf->setFont($ci === 1 ? 'Helvetica-Bold' : 'Helvetica', 8.2);
                $pdf->setFillColor($ci === 6 && $pending > 0 ? '#B45309' : ($ci === 7 && $st && $st['total'] < $pending ? '#B91C1C' : '#111827'));
                $pdf->text($vals[$ci], $x, $y + 2, ['width' => $w - 6, 'align' => $al, 'lineGap' => 2.8]);
                $x += $w;
            }
            $y += $rh;
            $pdf->line($m, $y - 2, $m + $cw, $y - 2, '#E5E7EB', 0.5);
        }
        if (!$items) { $pdf->setFont('Helvetica', 9); $pdf->setFillColor('#6B7280'); $pdf->text('No product lines on this order.', $m + 6, $y + 4); $y += 20; }
        else {
            $pdf->setFont('Helvetica-Bold', 8.6); $pdf->setFillColor('#111827');
            $x = $m + 4 + 20 + 92 + 150 + 56;
            $pdf->text('Total', $m + 4, $y + 3);
            foreach ([[$tq, 42], [$ts, 44], [$tp, 42]] as [$v, $w]) { $pdf->text($q($v), $x, $y + 3, ['width' => $w - 6, 'align' => 'right']); $x += $w; }
            $y += 22;
        }
        foreach ([['Verbal order details', $row['verbalDetails']], ['Notes', $row['notes']], ['Reason (not / partly delivered)', $row['notDeliveredReason']]] as [$k, $v]) {
            if (!trim((string) $v)) continue;
            if ($y > $H - 110) $y = $header();
            $pdf->setFont('Helvetica-Bold', 8.5); $pdf->setFillColor('#1E3A5F'); $pdf->text($k, $m, $y);
            $pdf->setFont('Helvetica', 8.5); $pdf->setFillColor('#111827');
            $lines = $pdf->splitTextToSize((string) $v, $cw);
            foreach (array_slice($lines, 0, 12) as $li => $ln) $pdf->text($ln, $m, $y + 13 + $li * 11);
            $y += 18 + 11 * min(12, count($lines));
        }
        // footer on every page
        for ($p = 0; $p < $pdf->pageCount(); $p++) {
            $pdf->setActivePage($p);
            $pdf->setFont('Helvetica', 7.5); $pdf->setFillColor('#6B7280');
            $pdf->text('Generated ' . date('d-m-Y h:i A') . ' · ' . $ref . ' · page ' . ($p + 1) . ' of ' . $pdf->pageCount(), $W / 2, $H - 26, ['align' => 'center']);
        }
        $fn = 'order-' . preg_replace('/[^A-Za-z0-9]+/', '-', ($row['companyName'] ?: 'customer')) . '-' . date('d-m-Y', strtotime($row['orderDate'])) . '.pdf';
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: application/pdf');
        header('Content-Disposition: ' . (qp('inline') === '1' ? 'inline' : 'attachment') . '; filename="' . $fn . '"');
        echo $pdf->output(); exit;
    }

    /** Short readable order reference: ORD-YYMMDD-XXXX. */
    /** The order's number (ORD-yymm-nnnn-XX); old date-based reference only if it has none yet. */
    public static function orderRef(array $row): string
    {
        static $cache = [];
        if (!empty($row['orderNo'])) return $row['orderNo'];
        $id = (string) ($row['id'] ?? '');
        if ($id !== '' && !array_key_exists($id, $cache)) {
            try { $q = db()->prepare('SELECT orderNo FROM `CustomerOrder` WHERE id=?'); $q->execute([$id]); $cache[$id] = $q->fetchColumn() ?: null; }
            catch (Throwable $e) { $cache[$id] = null; }
        }
        if ($id !== '' && $cache[$id]) return $cache[$id];
        return 'ORD-' . date('ymd', strtotime($row['orderDate'] ?? 'now')) . '-' . strtoupper(substr($id, -4));
    }

    // GET /api/orders/:id/document
    public function downloadDocument(string $id): void
    {
        authenticate();
        $row = $this->fetchRow($id);
        if (!$row) sendError('Order not found.', 404);
        if (!$row['poDocumentStoredName']) sendError('No document attached to this order.', 404);

        $path = $this->storageDir() . '/' . $row['poDocumentStoredName'];
        if (!is_file($path)) sendError('File missing on server.', 404);

        $safeName = str_replace(['"', "\r", "\n"], '', $row['poDocumentOriginalName']);
        $disposition = qp('download') ? 'attachment' : 'inline';

        header('Content-Type: ' . $row['poDocumentMime']);
        header('X-Content-Type-Options: nosniff');
        header('Content-Length: ' . filesize($path));
        header("Content-Disposition: $disposition; filename=\"$safeName\"");
        readfile($path);
        exit;
    }
}
