<?php
/**
 * Office stationery (v11.87) — pens, paper, files, toner, tea / coffee… with a simple stock count.
 *
 *   Everyone sees the list and can take items (−) with a note (who took it is kept).
 *   Manager / Admin / Accounts / Super Admin also add items, add stock (+), edit and delete.
 *   Every + / − is kept (StationeryMove) with who, when, how many and the balance after.
 *
 *   GET    /api/stationery                 items (+ low count, categories)
 *   POST   /api/stationery                 { name, category, unit, stock, minStock, notes }
 *   PUT    /api/stationery/:id             edit (not the stock — use + / −)
 *   DELETE /api/stationery/:id
 *   POST   /api/stationery/:id/adjust      { delta: +n | -n, note }
 *   GET    /api/stationery/:id/moves       history of one item
 *   GET    /api/stationery/moves           latest moves (all items)
 */
class StationeryController
{
    public const MANAGERS = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'ACCOUNTS'];

    public static function ensure(): void
    {
        $tail = ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
        ensure_schema([
            'StationeryItem' => ['create' => "CREATE TABLE IF NOT EXISTS `StationeryItem` (
  `id` VARCHAR(30) NOT NULL, `name` VARCHAR(160) NOT NULL, `category` VARCHAR(80) NULL, `unit` VARCHAR(20) NOT NULL DEFAULT 'Nos',
  `stock` DECIMAL(12,2) NOT NULL DEFAULT 0, `minStock` DECIMAL(12,2) NOT NULL DEFAULT 0, `notes` VARCHAR(500) NULL,
  `createdById` VARCHAR(30) NULL, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`), KEY `StationeryItem_name` (`name`)
$tail"],
            'StationeryMove' => ['create' => "CREATE TABLE IF NOT EXISTS `StationeryMove` (
  `id` VARCHAR(30) NOT NULL, `itemId` VARCHAR(30) NOT NULL, `qty` DECIMAL(12,2) NOT NULL, `balance` DECIMAL(12,2) NOT NULL,
  `note` VARCHAR(300) NULL, `userId` VARCHAR(30) NULL, `createdAt` DATETIME NOT NULL, `seq` BIGINT NOT NULL AUTO_INCREMENT,
  PRIMARY KEY (`id`), UNIQUE KEY `StationeryMove_seq` (`seq`), KEY `StationeryMove_item` (`itemId`, `createdAt`), KEY `StationeryMove_at` (`createdAt`)
$tail"],
        ], 'Office stationery');
    }

    public function __construct() { self::ensure(); }

    private static function canManage(array $a): bool { return in_array($a['role'], self::MANAGERS, true); }
    private static function num($v): ?float { $v = trim(str_replace(',', '', (string) $v)); return $v === '' || !is_numeric($v) ? null : (float) $v; }
    private static function shape(array $r): array
    {
        $r['stock'] = (float) $r['stock']; $r['minStock'] = (float) $r['minStock'];
        $r['low'] = $r['minStock'] > 0 && $r['stock'] <= $r['minStock'];
        $r['out'] = $r['stock'] <= 0;
        return $r;
    }
    private static function one(string $id): array
    {
        $s = db()->prepare('SELECT * FROM `StationeryItem` WHERE id=?'); $s->execute([$id]);
        $r = $s->fetch();
        if (!$r) sendError('Item not found.', 404);
        return self::shape($r);
    }

    // GET /api/stationery
    public function index(): void
    {
        $a = authenticate();
        $rows = array_map([self::class, 'shape'], db()->query("SELECT i.*, (SELECT MAX(m.createdAt) FROM `StationeryMove` m WHERE m.itemId=i.id) AS lastMoveAt FROM `StationeryItem` i ORDER BY i.category IS NULL, i.category, i.name")->fetchAll());
        $cats = array_values(array_unique(array_filter(array_column($rows, 'category'))));
        sendSuccess(['items' => $rows, 'categories' => $cats, 'canManage' => self::canManage($a),
            'counts' => ['items' => count($rows), 'low' => count(array_filter($rows, fn($r) => $r['low'] && !$r['out'])), 'out' => count(array_filter($rows, fn($r) => $r['out']))]]);
    }

    private static function clean(array $b, bool $partial): array
    {
        $f = [];
        $has = fn($k) => !$partial || array_key_exists($k, $b);
        if ($has('name')) { $n = trim((string) ($b['name'] ?? '')); if ($n === '') sendError('Enter the item name.', 400); $f['name'] = mb_substr($n, 0, 160); }
        if ($has('category')) { $c = trim((string) ($b['category'] ?? '')); $f['category'] = $c === '' ? null : mb_substr($c, 0, 80); }
        if ($has('unit')) { $u = trim((string) ($b['unit'] ?? '')); $f['unit'] = $u === '' ? 'Nos' : mb_substr($u, 0, 20); }
        if ($has('minStock')) { $m = self::num($b['minStock'] ?? '') ?? 0; if ($m < 0) sendError('Minimum stock cannot be below 0.', 400); $f['minStock'] = $m; }
        if ($has('notes')) { $t = trim((string) ($b['notes'] ?? '')); $f['notes'] = $t === '' ? null : mb_substr($t, 0, 500); }
        return $f;
    }

    // POST /api/stationery
    public function create(): void
    {
        $a = authenticate();
        if (!self::canManage($a)) sendError('Only Manager / Admin / Accounts can add stationery items.', 403);
        $b = request_body();
        $f = self::clean($b, false);
        $dup = db()->prepare('SELECT id FROM `StationeryItem` WHERE LOWER(name)=LOWER(?)'); $dup->execute([$f['name']]);
        if ($dup->fetch()) sendError('"' . $f['name'] . '" is already on the list — use + to add stock.', 409);
        $stock = self::num($b['stock'] ?? '') ?? 0;
        if ($stock < 0) sendError('Stock cannot be below 0.', 400);
        $id = gen_id(); $now = now_sql();
        $row = $f + ['id' => $id, 'stock' => $stock, 'createdById' => $a['id'], 'createdAt' => $now, 'updatedAt' => $now];
        db()->prepare('INSERT INTO `StationeryItem` (' . implode(',', array_map(fn($k) => "`$k`", array_keys($row))) . ') VALUES (' . implode(',', array_fill(0, count($row), '?')) . ')')->execute(array_values($row));
        if ($stock > 0) db()->prepare('INSERT INTO `StationeryMove` (id,itemId,qty,balance,note,userId,createdAt) VALUES (?,?,?,?,?,?,?)')->execute([gen_id(), $id, $stock, $stock, 'Opening stock', $a['id'], $now]);
        log_activity($a['id'], 'STATIONERY_ADDED', 'StationeryItem', $id, ['name' => $f['name'], 'stock' => $stock]);
        sendSuccess(['item' => self::one($id)], 'Added ' . $f['name'], 201);
    }

    // PUT /api/stationery/:id
    public function update(string $id): void
    {
        $a = authenticate();
        if (!self::canManage($a)) sendError('Only Manager / Admin / Accounts can edit stationery items.', 403);
        self::one($id);
        $f = self::clean(request_body(), true);
        if (!$f) sendError('Nothing to change.', 400);
        $f['updatedAt'] = now_sql();
        db()->prepare('UPDATE `StationeryItem` SET ' . implode(',', array_map(fn($k) => "`$k`=?", array_keys($f))) . ' WHERE id=?')->execute(array_merge(array_values($f), [$id]));
        sendSuccess(['item' => self::one($id)], 'Saved');
    }

    // DELETE /api/stationery/:id
    public function delete(string $id): void
    {
        $a = authenticate();
        if (!self::canManage($a)) sendError('Only Manager / Admin / Accounts can delete stationery items.', 403);
        $it = self::one($id);
        db()->prepare('DELETE FROM `StationeryMove` WHERE itemId=?')->execute([$id]);
        db()->prepare('DELETE FROM `StationeryItem` WHERE id=?')->execute([$id]);
        log_activity($a['id'], 'STATIONERY_DELETED', 'StationeryItem', $id, ['name' => $it['name']]);
        sendSuccess(['deleted' => true], 'Deleted ' . $it['name']);
    }

    // POST /api/stationery/:id/adjust { delta, note }
    public function adjust(string $id): void
    {
        $a = authenticate();
        $b = request_body();
        $d = self::num($b['delta'] ?? '');
        if ($d === null || $d == 0) sendError('Enter how many.', 400);
        if (abs($d) > 100000) sendError('That number is too big.', 400);
        if ($d > 0 && !self::canManage($a)) sendError('Only Manager / Admin / Accounts can add stock. You can take (−) items.', 403);
        $note = mb_substr(trim((string) ($b['note'] ?? '')), 0, 300);
        db()->beginTransaction();
        try {
            $s = db()->prepare('SELECT * FROM `StationeryItem` WHERE id=? FOR UPDATE'); $s->execute([$id]);
            $it = $s->fetch();
            if (!$it) { db()->rollBack(); sendError('Item not found.', 404); }
            $new = round((float) $it['stock'] + $d, 2);
            if ($new < 0) { db()->rollBack(); sendError('Only ' . rtrim(rtrim(number_format((float) $it['stock'], 2, '.', ''), '0'), '.') . ' ' . $it['unit'] . ' of ' . $it['name'] . ' left.', 400); }
            db()->prepare('UPDATE `StationeryItem` SET stock=?, updatedAt=? WHERE id=?')->execute([$new, now_sql(), $id]);
            db()->prepare('INSERT INTO `StationeryMove` (id,itemId,qty,balance,note,userId,createdAt) VALUES (?,?,?,?,?,?,?)')->execute([gen_id(), $id, $d, $new, $note ?: null, $a['id'], now_sql()]);
            db()->commit();
        } catch (Throwable $e) { if (db()->inTransaction()) db()->rollBack(); throw $e; }
        $item = self::one($id);
        $q = rtrim(rtrim(number_format(abs($d), 2, '.', ''), '0'), '.');
        sendSuccess(['item' => $item], ($d > 0 ? '+' . $q . ' added to ' : '−' . $q . ' taken from ') . $item['name'] . ' · ' . rtrim(rtrim(number_format($item['stock'], 2, '.', ''), '0'), '.') . ' ' . $item['unit'] . ' left' . ($item['low'] ? ' (low — order more)' : ''));
    }

    // GET /api/stationery/:id/moves   GET /api/stationery/moves
    public function moves(?string $id = null): void
    {
        authenticate();
        $w = $id ? 'WHERE m.itemId=?' : '';
        $s = db()->prepare("SELECT m.*, u.name AS userName, i.name AS itemName, i.unit FROM `StationeryMove` m LEFT JOIN `User` u ON u.id=m.userId LEFT JOIN `StationeryItem` i ON i.id=m.itemId $w ORDER BY m.createdAt DESC, m.seq DESC LIMIT 300");
        $s->execute($id ? [$id] : []);
        sendSuccess(['moves' => array_map(function ($r) { $r['qty'] = (float) $r['qty']; $r['balance'] = (float) $r['balance']; return $r; }, $s->fetchAll())]);
    }
}
