<?php
/**
 * v11.73 — Stock only gets items someone confirmed, and never the same item twice.
 *
 * - New items typed on other pages (price requests, quotations, orders, purchase orders,
 *   Products) no longer go straight into Stock. They wait in StockPending until an Admin
 *   on the Stock page adds them (with a description), links them to an item already in
 *   stock, or marks them "not a stock item".
 * - Duplicates: an item code that differs only in spaces / dashes / dots / case
 *   ("APKT1604" = "apkt-1604" = "APKT 1604"), or the same brand + the same name under
 *   another code, counts as the same item.
 */

function stock_guard_schema(): void
{
    static $done = false;
    if ($done) return;
    $done = true;
    try {
        ensure_schema([
            'Stock' => ['create' => '', 'columns' => ['description' => 'TEXT NULL', 'addedFrom' => 'VARCHAR(40) NULL', 'confirmedById' => 'VARCHAR(30) NULL', 'confirmedAt' => 'DATETIME NULL']],
            'StockPending' => ['create' => "CREATE TABLE IF NOT EXISTS `StockPending` (
  `id` VARCHAR(30) NOT NULL, `itemCode` VARCHAR(100) NOT NULL, `codeKey` VARCHAR(100) NOT NULL, `itemName` VARCHAR(255) NOT NULL,
  `brand` VARCHAR(100) NULL, `unit` VARCHAR(20) NULL, `category` VARCHAR(100) NULL, `price` DECIMAL(14,2) NULL, `description` TEXT NULL,
  `productId` VARCHAR(30) NULL, `source` VARCHAR(30) NOT NULL, `sourceRef` VARCHAR(120) NULL, `sources` TEXT NULL, `times` INT NOT NULL DEFAULT 1,
  `requestedById` VARCHAR(30) NULL, `status` VARCHAR(12) NOT NULL DEFAULT 'PENDING', `decidedById` VARCHAR(30) NULL, `decidedAt` DATETIME NULL,
  `note` TEXT NULL, `stockId` VARCHAR(30) NULL, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`), KEY `StockPending_status_idx` (`status`), KEY `StockPending_key_idx` (`codeKey`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"],
        ], 'Stock confirmation');
    } catch (Throwable $e) { error_log('stock_guard_schema: ' . $e->getMessage()); }
}

/** "APKT-1604 / pdtr" → "APKT1604PDTR" */
function stock_code_key(?string $code): string
{
    return preg_replace('/[^A-Z0-9]/', '', strtoupper((string) $code));
}

/** "Insert  APKT-1604, PDTR" → "insert apkt 1604 pdtr" */
function stock_name_key(?string $s): string
{
    return trim(preg_replace('/[^a-z0-9]+/', ' ', mb_strtolower((string) $s)));
}

/**
 * The stock item this one would duplicate, or null.
 * Returns ['id','itemCode','itemName','brand','why'] — why: 'code' | 'name'.
 */
function stock_find_duplicate(?string $code, ?string $name, ?string $brand, ?string $exceptId = null): ?array
{
    $ck = stock_code_key($code); $nk = stock_name_key($name); $bk = stock_name_key($brand);
    if ($ck === '' && $nk === '') return null;
    $rows = db()->query('SELECT id, itemCode, itemName, brand FROM `Stock`')->fetchAll();
    foreach ($rows as $r) {
        if ($exceptId !== null && $r['id'] === $exceptId) continue;
        if ($ck !== '' && stock_code_key($r['itemCode']) === $ck) return $r + ['why' => 'code'];
    }
    if ($nk !== '' && $bk !== '') {
        foreach ($rows as $r) {
            if ($exceptId !== null && $r['id'] === $exceptId) continue;
            if (stock_name_key($r['itemName']) === $nk && stock_name_key($r['brand']) === $bk) return $r + ['why' => 'name'];
        }
    }
    return null;
}

/** Stops the request with a clear message if the item is already in stock. */
function stock_refuse_duplicate(?string $code, ?string $name, ?string $brand, ?string $exceptId = null): void
{
    $d = stock_find_duplicate($code, $name, $brand, $exceptId);
    if (!$d) return;
    $what = $d['itemCode'] . ' — ' . $d['itemName'] . ($d['brand'] ? ' (' . $d['brand'] . ')' : '');
    sendError($d['why'] === 'code'
        ? 'Already in stock: ' . $what . '. The same code cannot be added twice (spaces, dashes and capitals do not make a new code).'
        : 'Already in stock with the same brand and name: ' . $what . '. Use that item, or change the name.', 409, ['duplicate' => $d]);
}

/**
 * Puts an item on the Stock page's "waiting for confirmation" list (once per code).
 * $x: brand, unit, category, price, description, productId, source, ref, by
 */
function stock_queue(string $code, string $name, array $x = []): void
{
    try {
        stock_guard_schema();
        $ck = stock_code_key($code);
        if ($ck === '') return;
        $dup = stock_find_duplicate($code, $name, $x['brand'] ?? null);
        if ($dup) {   // already in stock (maybe written differently) → just link the product
            if (!empty($x['productId'])) { try { db()->prepare('UPDATE `Stock` SET productId=? WHERE id=? AND productId IS NULL')->execute([$x['productId'], $dup['id']]); } catch (Throwable $e) {} }
            return;
        }
        $src = strtoupper((string) ($x['source'] ?? 'OTHER'));
        $ref = mb_substr(trim((string) ($x['ref'] ?? '')), 0, 120) ?: null;
        $label = trim($src . ($ref ? ' ' . $ref : ''));
        $s = db()->prepare("SELECT id, sources, status FROM `StockPending` WHERE codeKey=? ORDER BY FIELD(status,'PENDING','REJECTED','ADDED') LIMIT 1");
        $s->execute([$ck]);
        $p = $s->fetch();
        $now = now_sql();
        if ($p) {
            if ($p['status'] !== 'PENDING') return;   // already decided once — not asked again
            $list = array_values(array_unique(array_filter(array_merge(json_decode((string) $p['sources'], true) ?: [], [$label]))));
            db()->prepare('UPDATE `StockPending` SET sources=?, times=times+1, updatedAt=?, brand=COALESCE(brand,?), unit=COALESCE(unit,?), productId=COALESCE(productId,?) WHERE id=?')
                ->execute([json_encode(array_slice($list, -10)), $now, $x['brand'] ?? null, $x['unit'] ?? null, $x['productId'] ?? null, $p['id']]);
            return;
        }
        db()->prepare('INSERT INTO `StockPending` (id,itemCode,codeKey,itemName,brand,unit,category,price,description,productId,source,sourceRef,sources,requestedById,status,createdAt,updatedAt)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,\'PENDING\',?,?)')
            ->execute([gen_id(), mb_substr(strtoupper(trim($code)), 0, 100), $ck, mb_substr($name !== '' ? $name : $code, 0, 255),
                       mb_substr(trim((string) ($x['brand'] ?? '')), 0, 100) ?: null, mb_substr(trim((string) ($x['unit'] ?? '')), 0, 20) ?: null,
                       mb_substr(trim((string) ($x['category'] ?? '')), 0, 100) ?: null, is_numeric($x['price'] ?? null) ? (float) $x['price'] : null,
                       trim((string) ($x['description'] ?? '')) ?: null, $x['productId'] ?? null, $src, $ref, json_encode([$label]), $x['by'] ?? null, $now, $now]);
    } catch (Throwable $e) {
        error_log('stock_queue: ' . $e->getMessage());
    }
}

/** Creates the Stock row for a confirmed item (callers check duplicates first). Returns the stock id. */
function stock_insert_confirmed(array $d, ?string $userId, string $from): string
{
    stock_guard_schema();
    $id = gen_id(); $now = now_sql();
    db()->prepare('INSERT INTO `Stock` (id,itemCode,itemName,itemType,productId,brand,itemGroup,description,availableStock,reservedStock,minimumStock,netPrice,isActive,addedFrom,confirmedById,confirmedAt,lastUpdated,updatedAt)
                   VALUES (?,?,?,?,?,?,?,?,0,0,?,?,1,?,?,?,?,?)')
        ->execute([$id, mb_substr(strtoupper(trim((string) $d['itemCode'])), 0, 100), mb_substr(trim((string) $d['itemName']), 0, 255), 'Regular', $d['productId'] ?? null,
                   mb_substr(trim((string) ($d['brand'] ?? '')), 0, 100) ?: null, trim((string) ($d['itemGroup'] ?? '')) ?: null, trim((string) ($d['description'] ?? '')) ?: null,
                   is_numeric($d['minimumStock'] ?? null) ? (float) $d['minimumStock'] : 0, is_numeric($d['netPrice'] ?? null) ? (float) $d['netPrice'] : 0,
                   $from, $userId, $now, $now, $now]);
    return $id;
}
