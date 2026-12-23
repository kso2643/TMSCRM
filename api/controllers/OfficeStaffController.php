<?php
/**
 * Office cleaners & helpers (v11.88) — people who work in the office but don't log in to the CRM.
 *
 *   A manager marks each day Present / Half day / Absent, and the month's wages are worked out:
 *     Daily wage    → wage × (present days + ½ × half days)
 *     Monthly wage  → wage ÷ days in month × days paid, where days paid = every day of the month
 *                     (up to today, from the joining date) minus absent days and ½ for half days.
 *   Payments (salary / advance) are kept so the balance to pay is shown.
 *
 *   Super Admin / Admin / Manager / Accounts only.
 *
 *   GET    /api/office-staff?month=YYYY-MM        people, days, payments and wages for the month
 *   POST   /api/office-staff                      { name, phone, work, wageType DAILY|MONTHLY, wage, joinedOn, notes }
 *   PUT    /api/office-staff/:id                  edit (also { active: 0|1 })
 *   DELETE /api/office-staff/:id                  remove with all their days and payments
 *   PUT    /api/office-staff/:id/day              { date, status PRESENT|HALF_DAY|ABSENT|'' (clear), note }
 *   POST   /api/office-staff/:id/pay              { month, amount, kind SALARY|ADVANCE, paidOn, note }
 *   DELETE /api/office-staff/pay/:payId
 */
class OfficeStaffController
{
    public const MANAGERS = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'ACCOUNTS'];
    private const STATUSES = ['PRESENT', 'HALF_DAY', 'ABSENT'];

    public static function ensure(): void
    {
        $tail = ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
        ensure_schema([
            'OfficeHelper' => ['create' => "CREATE TABLE IF NOT EXISTS `OfficeHelper` (
  `id` VARCHAR(30) NOT NULL, `name` VARCHAR(120) NOT NULL, `phone` VARCHAR(30) NULL, `work` VARCHAR(60) NOT NULL DEFAULT 'Cleaner',
  `wageType` VARCHAR(10) NOT NULL DEFAULT 'DAILY', `wage` DECIMAL(12,2) NOT NULL DEFAULT 0, `joinedOn` DATE NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1, `notes` VARCHAR(500) NULL,
  `createdById` VARCHAR(30) NULL, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`)
$tail"],
            'OfficeHelperDay' => ['create' => "CREATE TABLE IF NOT EXISTS `OfficeHelperDay` (
  `id` VARCHAR(30) NOT NULL, `helperId` VARCHAR(30) NOT NULL, `date` DATE NOT NULL, `status` VARCHAR(10) NOT NULL,
  `note` VARCHAR(200) NULL, `markedById` VARCHAR(30) NULL, `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`), UNIQUE KEY `OfficeHelperDay_one` (`helperId`, `date`), KEY `OfficeHelperDay_date` (`date`)
$tail"],
            'OfficeHelperPay' => ['create' => "CREATE TABLE IF NOT EXISTS `OfficeHelperPay` (
  `id` VARCHAR(30) NOT NULL, `helperId` VARCHAR(30) NOT NULL, `month` CHAR(7) NOT NULL, `amount` DECIMAL(12,2) NOT NULL,
  `kind` VARCHAR(10) NOT NULL DEFAULT 'SALARY', `paidOn` DATE NOT NULL, `note` VARCHAR(200) NULL,
  `byId` VARCHAR(30) NULL, `createdAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`), KEY `OfficeHelperPay_month` (`helperId`, `month`)
$tail"],
        ], 'Office cleaners & helpers');
    }

    public function __construct() { self::ensure(); }

    private static function guard(): array
    {
        $a = authenticate();
        if (!in_array($a['role'], self::MANAGERS, true)) sendError('Only Manager / Admin / Accounts can see office cleaners and their wages.', 403);
        return $a;
    }
    private static function num($v): ?float { $v = trim(str_replace(',', '', (string) $v)); return $v === '' || !is_numeric($v) ? null : (float) $v; }
    private static function date($v): ?string
    {
        $v = trim((string) $v);
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $v)) return null;
        [$y, $m, $d] = array_map('intval', explode('-', $v));
        return checkdate($m, $d, $y) ? $v : null;
    }
    private static function one(string $id): array
    {
        $s = db()->prepare('SELECT * FROM `OfficeHelper` WHERE id=?'); $s->execute([$id]);
        $r = $s->fetch();
        if (!$r) sendError('Person not found.', 404);
        $r['wage'] = (float) $r['wage']; $r['active'] = (int) $r['active'];
        return $r;
    }

    private static function clean(array $b, bool $partial): array
    {
        $f = [];
        if (!$partial || array_key_exists('name', $b)) {
            $n = mb_substr(trim((string) ($b['name'] ?? '')), 0, 120);
            if ($n === '') sendError('Enter the name.', 400);
            $f['name'] = $n;
        }
        if (array_key_exists('phone', $b)) $f['phone'] = mb_substr(trim((string) $b['phone']), 0, 30) ?: null;
        if (!$partial || array_key_exists('work', $b)) $f['work'] = mb_substr(trim((string) ($b['work'] ?? '')), 0, 60) ?: 'Cleaner';
        if (!$partial || array_key_exists('wageType', $b)) {
            $t = strtoupper(trim((string) ($b['wageType'] ?? 'DAILY')));
            if (!in_array($t, ['DAILY', 'MONTHLY'], true)) sendError('Wage must be daily or monthly.', 400);
            $f['wageType'] = $t;
        }
        if (!$partial || array_key_exists('wage', $b)) {
            $w = self::num($b['wage'] ?? '');
            if ($w === null || $w < 0 || $w > 10000000) sendError('Enter the wage in ₹.', 400);
            $f['wage'] = round($w, 2);
        }
        if (array_key_exists('joinedOn', $b)) {
            $j = trim((string) $b['joinedOn']);
            if ($j !== '' && !self::date($j)) sendError('Joining date is not right.', 400);
            $f['joinedOn'] = $j ?: null;
        }
        if (array_key_exists('notes', $b)) $f['notes'] = mb_substr(trim((string) $b['notes']), 0, 500) ?: null;
        if ($partial && array_key_exists('active', $b)) $f['active'] = $b['active'] ? 1 : 0;
        return $f;
    }

    /** Wages for one person for the month, from their marked days. */
    public static function wages(array $p, array $days, string $month, string $today): array
    {
        $first = $month . '-01';
        $dim = (int) date('t', strtotime($first));
        $last = $month . '-' . str_pad((string) $dim, 2, '0', STR_PAD_LEFT);
        $from = $first; $to = $last;
        if (!empty($p['joinedOn']) && $p['joinedOn'] > $from) $from = $p['joinedOn'];
        if ($today < $to) $to = $today;
        $c = ['PRESENT' => 0, 'HALF_DAY' => 0, 'ABSENT' => 0];
        foreach ($days as $d => $st) if (isset($c[$st])) $c[$st]++;
        $span = $to >= $from ? (int) ((strtotime($to) - strtotime($from)) / 86400) + 1 : 0;   // days that count so far
        $marked = 0;
        foreach ($days as $d => $st) if ($d >= $from && $d <= $to) $marked++;
        if ($p['wageType'] === 'MONTHLY') {
            $perDay = $p['wage'] / $dim;
            $paidDays = max(0, $span - $c['ABSENT'] - 0.5 * $c['HALF_DAY']);
        } else {
            $perDay = $p['wage'];
            $paidDays = $c['PRESENT'] + 0.5 * $c['HALF_DAY'];
        }
        return [
            'present' => $c['PRESENT'], 'half' => $c['HALF_DAY'], 'absent' => $c['ABSENT'],
            'notMarked' => max(0, $span - $marked), 'daysInMonth' => $dim, 'daysSoFar' => $span,
            'perDay' => round($perDay, 2), 'paidDays' => $paidDays, 'earned' => round($perDay * $paidDays, 0),
        ];
    }

    // GET /api/office-staff?month=YYYY-MM
    public function index(): void
    {
        self::guard();
        $month = (string) ($_GET['month'] ?? '');
        if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month)) $month = date('Y-m');
        $first = $month . '-01'; $last = date('Y-m-t', strtotime($first));
        $today = date('Y-m-d');
        $people = db()->query('SELECT * FROM `OfficeHelper` ORDER BY active DESC, name')->fetchAll();
        $s = db()->prepare('SELECT helperId, date, status, note FROM `OfficeHelperDay` WHERE date BETWEEN ? AND ?'); $s->execute([$first, $last]);
        $days = []; $notes = [];
        foreach ($s->fetchAll() as $r) { $days[$r['helperId']][$r['date']] = $r['status']; if ($r['note']) $notes[$r['helperId']][$r['date']] = $r['note']; }
        $s = db()->prepare('SELECT p.*, u.name AS byName FROM `OfficeHelperPay` p LEFT JOIN `User` u ON u.id=p.byId WHERE p.month=? ORDER BY p.paidOn, p.createdAt'); $s->execute([$month]);
        $pays = [];
        foreach ($s->fetchAll() as $r) { $r['amount'] = (float) $r['amount']; $pays[$r['helperId']][] = $r; }
        $out = []; $tot = ['earned' => 0, 'paid' => 0, 'balance' => 0];
        foreach ($people as $p) {
            $p['wage'] = (float) $p['wage']; $p['active'] = (int) $p['active'];
            // someone who joined after this month, or was made inactive with nothing this month, is left out
            if (!empty($p['joinedOn']) && $p['joinedOn'] > $last) continue;
            if (!$p['active'] && empty($days[$p['id']]) && empty($pays[$p['id']])) continue;
            $w = self::wages($p, $days[$p['id']] ?? [], $month, $today);
            $paid = array_sum(array_map(fn($x) => $x['amount'], $pays[$p['id']] ?? []));
            $w['paid'] = $paid; $w['balance'] = round($w['earned'] - $paid, 0);
            $p['days'] = (object) ($days[$p['id']] ?? []); $p['dayNotes'] = (object) ($notes[$p['id']] ?? []);
            $p['pays'] = $pays[$p['id']] ?? []; $p['month'] = $w;
            $tot['earned'] += $w['earned']; $tot['paid'] += $paid; $tot['balance'] += $w['balance'];
            $out[] = $p;
        }
        sendSuccess(['month' => $month, 'today' => $today, 'people' => $out, 'totals' => $tot]);
    }

    // POST /api/office-staff
    public function create(): void
    {
        $a = self::guard();
        $f = self::clean(request_body(), false);
        $now = now_sql(); $id = gen_id();
        $row = $f + ['id' => $id, 'active' => 1, 'createdById' => $a['id'], 'createdAt' => $now, 'updatedAt' => $now];
        db()->prepare('INSERT INTO `OfficeHelper` (' . implode(',', array_map(fn($k) => "`$k`", array_keys($row))) . ') VALUES (' . implode(',', array_fill(0, count($row), '?')) . ')')->execute(array_values($row));
        log_activity($a['id'], 'OFFICE_HELPER_ADDED', 'OfficeHelper', $id, ['name' => $f['name']]);
        sendSuccess(['person' => self::one($id)], 'Added ' . $f['name'], 201);
    }

    // PUT /api/office-staff/:id
    public function update(string $id): void
    {
        self::guard(); self::one($id);
        $f = self::clean(request_body(), true);
        if (!$f) sendError('Nothing to change.', 400);
        $f['updatedAt'] = now_sql();
        db()->prepare('UPDATE `OfficeHelper` SET ' . implode(',', array_map(fn($k) => "`$k`=?", array_keys($f))) . ' WHERE id=?')->execute(array_merge(array_values($f), [$id]));
        sendSuccess(['person' => self::one($id)], 'Saved');
    }

    // DELETE /api/office-staff/:id
    public function delete(string $id): void
    {
        $a = self::guard(); $p = self::one($id);
        db()->prepare('DELETE FROM `OfficeHelperDay` WHERE helperId=?')->execute([$id]);
        db()->prepare('DELETE FROM `OfficeHelperPay` WHERE helperId=?')->execute([$id]);
        db()->prepare('DELETE FROM `OfficeHelper` WHERE id=?')->execute([$id]);
        log_activity($a['id'], 'OFFICE_HELPER_DELETED', 'OfficeHelper', $id, ['name' => $p['name']]);
        sendSuccess(['deleted' => true], 'Removed ' . $p['name']);
    }

    // PUT /api/office-staff/:id/day { date, status, note }
    public function day(string $id): void
    {
        $a = self::guard(); $p = self::one($id);
        $b = request_body();
        $d = self::date($b['date'] ?? '');
        if (!$d) sendError('Pick the date.', 400);
        if ($d > date('Y-m-d')) sendError('You can\'t mark a day that hasn\'t come yet.', 400);
        if (!empty($p['joinedOn']) && $d < $p['joinedOn']) sendError($p['name'] . ' joined on ' . date('d M Y', strtotime($p['joinedOn'])) . '.', 400);
        $st = strtoupper(trim((string) ($b['status'] ?? '')));
        if ($st === '') {
            db()->prepare('DELETE FROM `OfficeHelperDay` WHERE helperId=? AND date=?')->execute([$id, $d]);
            sendSuccess(['date' => $d, 'status' => null], 'Cleared');
        }
        if (!in_array($st, self::STATUSES, true)) sendError('Mark present, half day or absent.', 400);
        $note = mb_substr(trim((string) ($b['note'] ?? '')), 0, 200) ?: null;
        db()->prepare('INSERT INTO `OfficeHelperDay` (id,helperId,date,status,note,markedById,updatedAt) VALUES (?,?,?,?,?,?,?)
            ON DUPLICATE KEY UPDATE status=VALUES(status), note=VALUES(note), markedById=VALUES(markedById), updatedAt=VALUES(updatedAt)')
            ->execute([gen_id(), $id, $d, $st, $note, $a['id'], now_sql()]);
        $label = ['PRESENT' => 'present', 'HALF_DAY' => 'half day', 'ABSENT' => 'absent'][$st];
        sendSuccess(['date' => $d, 'status' => $st], $p['name'] . ' — ' . $label . ' on ' . date('d M', strtotime($d)));
    }

    // POST /api/office-staff/:id/pay
    public function pay(string $id): void
    {
        $a = self::guard(); $p = self::one($id);
        $b = request_body();
        $m = (string) ($b['month'] ?? '');
        if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $m)) sendError('Pick the month.', 400);
        $amt = self::num($b['amount'] ?? '');
        if ($amt === null || $amt <= 0 || $amt > 10000000) sendError('Enter the amount paid.', 400);
        $kind = strtoupper((string) ($b['kind'] ?? 'SALARY')) === 'ADVANCE' ? 'ADVANCE' : 'SALARY';
        $on = trim((string) ($b['paidOn'] ?? '')) === '' ? date('Y-m-d') : self::date($b['paidOn']);
        if (!$on) sendError('Paid-on date is not right.', 400);
        $id2 = gen_id();
        db()->prepare('INSERT INTO `OfficeHelperPay` (id,helperId,month,amount,kind,paidOn,note,byId,createdAt) VALUES (?,?,?,?,?,?,?,?,?)')
            ->execute([$id2, $id, $m, round($amt, 2), $kind, $on, mb_substr(trim((string) ($b['note'] ?? '')), 0, 200) ?: null, $a['id'], now_sql()]);
        log_activity($a['id'], 'OFFICE_HELPER_PAID', 'OfficeHelper', $id, ['amount' => $amt, 'month' => $m, 'kind' => $kind]);
        sendSuccess(['id' => $id2], '₹' . number_format($amt) . ($kind === 'ADVANCE' ? ' advance' : '') . ' paid to ' . $p['name'], 201);
    }

    // DELETE /api/office-staff/pay/:payId
    public function deletePay(string $payId): void
    {
        self::guard();
        $s = db()->prepare('DELETE FROM `OfficeHelperPay` WHERE id=?'); $s->execute([$payId]);
        if (!$s->rowCount()) sendError('Payment not found.', 404);
        sendSuccess(['deleted' => true], 'Payment removed');
    }
}
