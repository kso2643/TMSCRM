<?php
/**
 * Fund planning — CEO Desk → "💰 Fund planning" (v11.58).
 *
 * Month by month: the money in hand at the start (bank + cash), the payments that have to be
 * made (vendors, salary, rent, EMI, GST…) and the money expected in (customer payments).
 * Each line has a due date and priority; the running balance by date shows the days the money
 * falls short. Accounts / Admin plan the lines, the Super Admin (CEO) approves them, and they
 * are marked Paid / Received when done. Unpaid lines can be moved to the next month.
 * "Suggestions" lists the open vendor bills and customer invoices from Accounts due in that month,
 * one tap adds them.
 *
 *   GET    /api/fund-plan?month=YYYY-MM          the month: opening, lines, totals, running balance, suggestions
 *   PUT    /api/fund-plan/opening               { month, opening, note }
 *   POST   /api/fund-plan                       { month, kind: OUT|IN, title, party, category, amount, dueDate, priority, notes, srcId }
 *   PUT    /api/fund-plan/:id                   same fields
 *   PATCH  /api/fund-plan/:id/status            { status: PLANNED|APPROVED|DONE|HOLD }   (APPROVED / HOLD: Super Admin)
 *   POST   /api/fund-plan/:id/next-month        moves an unpaid line to the next month
 *   DELETE /api/fund-plan/:id                   Super Admin, or whoever added it while still planned
 *   GET    /api/fund-plan/export?month=         Excel
 */
class FundPlanController
{
    public const ROLES = ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTS'];
    public const OUT_CATS = ['Vendor payment', 'Salary', 'Rent', 'EMI / loan', 'GST / tax', 'Electricity / utilities', 'Transport / freight', 'Office expenses', 'Advance', 'Other payment'];
    public const IN_CATS = ['Customer payment', 'Advance from customer', 'Loan / capital', 'Other receipt'];
    public const PRIORITIES = ['HIGH', 'NORMAL', 'LOW'];
    public const STATUSES = ['PLANNED', 'APPROVED', 'DONE', 'HOLD'];

    public function __construct()
    {
        $tail = ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
        ensure_schema([
            'FundPlan' => ['create' => "CREATE TABLE IF NOT EXISTS `FundPlan` (
  `id` VARCHAR(30) NOT NULL, `month` CHAR(7) NOT NULL, `kind` VARCHAR(3) NOT NULL, `title` VARCHAR(200) NOT NULL, `party` VARCHAR(200) NULL,
  `category` VARCHAR(60) NULL, `amount` DECIMAL(14,2) NOT NULL, `dueDate` DATE NOT NULL, `priority` VARCHAR(6) NOT NULL DEFAULT 'NORMAL',
  `status` VARCHAR(8) NOT NULL DEFAULT 'PLANNED', `notes` VARCHAR(500) NULL, `srcId` VARCHAR(30) NULL,
  `approvedById` VARCHAR(30) NULL, `approvedAt` DATETIME NULL, `doneAt` DATETIME NULL, `doneById` VARCHAR(30) NULL,
  `createdById` VARCHAR(30) NULL, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`), KEY `FundPlan_month` (`month`, `dueDate`)$tail", 'columns' => []],
            'FundPlanMonth' => ['create' => "CREATE TABLE IF NOT EXISTS `FundPlanMonth` (
  `month` CHAR(7) NOT NULL, `opening` DECIMAL(14,2) NOT NULL DEFAULT 0, `note` VARCHAR(300) NULL, `updatedById` VARCHAR(30) NULL, `updatedAt` DATETIME NULL,
  PRIMARY KEY (`month`)$tail", 'columns' => []],
        ], 'Fund planning');
    }

    private static function auth(): array
    {
        $a = authenticate();
        if (!in_array($a['role'], self::ROLES, true)) sendError('Fund planning is for the CEO, Admin and Accounts.', 403);
        return $a;
    }
    private static function month($v): string
    {
        $v = trim((string) $v);
        return preg_match('/^(20\d\d)-(0[1-9]|1[0-2])$/', $v) ? $v : date('Y-m');
    }
    private static function names(): array
    {
        $n = [];
        foreach (db()->query('SELECT id, name FROM `User`')->fetchAll() as $u) $n[$u['id']] = $u['name'];
        return $n;
    }
    private static function shape(array $r, array $n): array
    {
        return ['id' => $r['id'], 'month' => $r['month'], 'kind' => $r['kind'], 'title' => $r['title'], 'party' => $r['party'], 'category' => $r['category'],
            'amount' => (float) $r['amount'], 'dueDate' => $r['dueDate'], 'priority' => $r['priority'], 'status' => $r['status'], 'notes' => $r['notes'], 'srcId' => $r['srcId'],
            'approvedBy' => $r['approvedById'] ? ($n[$r['approvedById']] ?? '—') : null, 'approvedAt' => $r['approvedAt'],
            'doneBy' => $r['doneById'] ? ($n[$r['doneById']] ?? '—') : null, 'doneAt' => $r['doneAt'],
            'createdBy' => $n[$r['createdById']] ?? '—', 'createdById' => $r['createdById']];
    }
    private static function row(string $id): array
    {
        $s = db()->prepare('SELECT * FROM `FundPlan` WHERE id=?'); $s->execute([$id]);
        $r = $s->fetch();
        if (!$r) sendError('Fund plan line not found.', 404);
        return $r;
    }

    /** Everything for one month. */
    private static function monthData(string $m): array
    {
        $s = db()->prepare('SELECT * FROM `FundPlanMonth` WHERE month=?'); $s->execute([$m]);
        $mo = $s->fetch() ?: ['opening' => 0, 'note' => null, 'updatedAt' => null];
        $s = db()->prepare("SELECT * FROM `FundPlan` WHERE month=? ORDER BY dueDate, FIELD(priority,'HIGH','NORMAL','LOW'), createdAt"); $s->execute([$m]);
        $n = self::names();
        $lines = array_map(fn($r) => self::shape($r, $n), $s->fetchAll());
        $opening = round((float) $mo['opening'], 2);
        $t = ['in' => 0.0, 'out' => 0.0, 'inDone' => 0.0, 'outDone' => 0.0, 'outApproved' => 0.0, 'outPlanned' => 0.0, 'hold' => 0.0, 'highOut' => 0.0];
        foreach ($lines as $l) {
            if ($l['status'] === 'HOLD') { $t['hold'] += $l['amount']; continue; }
            if ($l['kind'] === 'IN') { $t['in'] += $l['amount']; if ($l['status'] === 'DONE') $t['inDone'] += $l['amount']; }
            else {
                $t['out'] += $l['amount'];
                if ($l['status'] === 'DONE') $t['outDone'] += $l['amount'];
                elseif ($l['status'] === 'APPROVED') $t['outApproved'] += $l['amount'];
                else $t['outPlanned'] += $l['amount'];
                if ($l['priority'] === 'HIGH') $t['highOut'] += $l['amount'];
            }
        }
        foreach ($t as $k => $v) $t[$k] = round($v, 2);
        $closing = round($opening + $t['in'] - $t['out'], 2);
        // running balance by due date (lines on hold left out) → the first day the money falls short
        $bal = $opening; $low = $opening; $lowDate = null; $short = null; $days = [];
        foreach ($lines as $l) {
            if ($l['status'] === 'HOLD') continue;
            $bal = round($bal + ($l['kind'] === 'IN' ? $l['amount'] : -$l['amount']), 2);
            $days[$l['dueDate']] = $bal;
            if ($bal < $low) { $low = $bal; $lowDate = $l['dueDate']; }
            if ($bal < 0 && !$short) $short = $l['dueDate'];
        }
        $run = []; foreach ($days as $d => $b) $run[] = ['date' => $d, 'balance' => $b];
        // week-wise (1–7, 8–14, 15–21, 22–end)
        $weeks = [];
        foreach ([[1, 7], [8, 14], [15, 21], [22, 31]] as $w) {
            $in = 0.0; $out = 0.0;
            foreach ($lines as $l) {
                if ($l['status'] === 'HOLD') continue;
                $d = (int) substr($l['dueDate'], 8, 2);
                if ($d < $w[0] || $d > $w[1]) continue;
                if ($l['kind'] === 'IN') $in += $l['amount']; else $out += $l['amount'];
            }
            $weeks[] = ['from' => $w[0], 'to' => $w[1] === 31 ? (int) date('t', strtotime($m . '-01')) : $w[1], 'in' => round($in, 2), 'out' => round($out, 2)];
        }
        return ['month' => $m, 'opening' => $opening, 'note' => $mo['note'], 'lines' => $lines,
                'totals' => $t + ['closing' => $closing, 'lowest' => round($low, 2), 'lowestDate' => $lowDate, 'shortFrom' => $short,
                                  'pendingOut' => round($t['out'] - $t['outDone'], 2), 'pendingIn' => round($t['in'] - $t['inDone'], 2)],
                'running' => $run, 'weeks' => $weeks];
    }

    /** Open vendor bills / customer invoices from Accounts due by the end of the month and not planned yet. */
    private static function suggestions(string $m, array $lines): array
    {
        $end = date('Y-m-t', strtotime($m . '-01'));
        $have = array_flip(array_filter(array_column($lines, 'srcId')));
        $s = db()->prepare("SELECT DISTINCT srcId FROM `FundPlan` WHERE srcId IS NOT NULL AND month<>? AND status<>'HOLD'"); $s->execute([$m]);
        foreach ($s->fetchAll(PDO::FETCH_COLUMN) as $x) $have[$x] = true;
        $out = [];
        try {
            foreach (['BILL' => 'OUT', 'INVOICE' => 'IN'] as $kind => $k) {
                foreach (AccountsController::openDocs($kind) as $r) {
                    if (isset($have[$r['id']])) continue;
                    $due = $r['dueDate'] ?: $r['docDate'];
                    if ($due > $end) continue;
                    $out[] = ['srcId' => $r['id'], 'kind' => $k, 'party' => $r['partyName'], 'docNo' => $r['docNo'], 'dueDate' => $due, 'amount' => round((float) $r['balance'], 2),
                        'overdue' => $due < date('Y-m-d'), 'category' => $k === 'OUT' ? 'Vendor payment' : 'Customer payment',
                        'title' => ($k === 'OUT' ? 'Vendor bill ' : 'Invoice ') . ($r['docNo'] ?: '') . ($r['partyName'] ? ' — ' . $r['partyName'] : '')];
                }
            }
        } catch (Throwable $e) { /* Accounts not set up yet */ }
        // this month's first (by date), then the older overdue ones
        usort($out, fn($a, $b) => [substr($a['dueDate'], 0, 7) !== $m, $a['dueDate']] <=> [substr($b['dueDate'], 0, 7) !== $m, $b['dueDate']]);
        return array_slice($out, 0, 150);
    }

    // GET /api/fund-plan?month=
    public function index(): void
    {
        $a = self::auth();
        $m = self::month(qp('month', ''));
        $d = self::monthData($m);
        $d['suggestions'] = self::suggestions($m, $d['lines']);
        $prev = date('Y-m', strtotime($m . '-01 -1 month'));
        $p = self::monthData($prev);
        $d['prevMonth'] = ['month' => $prev, 'closing' => $p['totals']['closing'], 'hasPlan' => count($p['lines']) > 0 || $p['opening'] != 0,
                           'unpaid' => count(array_filter($p['lines'], fn($l) => $l['status'] !== 'DONE' && $l['status'] !== 'HOLD'))];
        $d['outCategories'] = self::OUT_CATS; $d['inCategories'] = self::IN_CATS;
        $d['canApprove'] = $a['role'] === 'SUPER_ADMIN';
        $d['me'] = $a['id'];
        sendSuccess($d);
    }

    // PUT /api/fund-plan/opening
    public function saveOpening(): void
    {
        $a = self::auth();
        $b = request_body();
        $m = self::month($b['month'] ?? '');
        $v = str_replace([',', '₹', ' '], '', (string) ($b['opening'] ?? ''));
        if (!is_numeric($v)) sendError('Enter the money in hand at the start of the month (bank + cash).', 400);
        db()->prepare('INSERT INTO `FundPlanMonth` (month,opening,note,updatedById,updatedAt) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE opening=VALUES(opening), note=VALUES(note), updatedById=VALUES(updatedById), updatedAt=VALUES(updatedAt)')
            ->execute([$m, round((float) $v, 2), mb_substr(trim((string) ($b['note'] ?? '')), 0, 300) ?: null, $a['id'], now_sql()]);
        log_activity($a['id'], 'FUND_PLAN_OPENING', 'FundPlanMonth', $m, ['opening' => (float) $v]);
        sendSuccess(self::monthData($m), 'Opening balance saved');
    }

    private static function fields(array $b): array
    {
        $kind = strtoupper((string) ($b['kind'] ?? 'OUT')) === 'IN' ? 'IN' : 'OUT';
        $title = mb_substr(trim((string) ($b['title'] ?? '')), 0, 200);
        if ($title === '') sendError($kind === 'OUT' ? 'Write what the payment is for.' : 'Write what money is expected.', 400);
        $amt = str_replace([',', '₹', ' '], '', (string) ($b['amount'] ?? ''));
        if (!is_numeric($amt) || (float) $amt <= 0) sendError('Enter the amount (more than 0).', 400);
        $due = to_date_only((string) ($b['dueDate'] ?? ''));
        if (!$due) sendError('Enter the due date.', 400);
        $m = isset($b['month']) && $b['month'] !== '' ? self::month($b['month']) : substr($due, 0, 7);
        if (substr($due, 0, 7) !== $m) sendError('The due date must be in ' . date('F Y', strtotime($m . '-01')) . ' — or plan it in that month.', 400);
        $pr = strtoupper((string) ($b['priority'] ?? 'NORMAL'));
        if (!in_array($pr, self::PRIORITIES, true)) $pr = 'NORMAL';
        $cat = mb_substr(trim((string) ($b['category'] ?? '')), 0, 60);
        if ($cat === '') $cat = $kind === 'OUT' ? 'Other payment' : 'Other receipt';
        return ['month' => $m, 'kind' => $kind, 'title' => $title, 'party' => mb_substr(trim((string) ($b['party'] ?? '')), 0, 200) ?: null, 'category' => $cat,
                'amount' => round((float) $amt, 2), 'dueDate' => $due, 'priority' => $pr, 'notes' => mb_substr(trim((string) ($b['notes'] ?? '')), 0, 500) ?: null];
    }

    // POST /api/fund-plan
    public function create(): void
    {
        $a = self::auth();
        $b = request_body();
        $f = self::fields($b);
        $src = trim((string) ($b['srcId'] ?? '')) ?: null;
        if ($src) {
            $s = db()->prepare("SELECT month FROM `FundPlan` WHERE srcId=? AND status<>'HOLD' LIMIT 1"); $s->execute([$src]);
            if ($mm = $s->fetchColumn()) sendError('This bill / invoice is already in the plan for ' . date('F Y', strtotime($mm . '-01')) . '.', 409);
        }
        $id = gen_id();
        // the CEO's own lines are approved at once
        $st = $a['role'] === 'SUPER_ADMIN' ? 'APPROVED' : 'PLANNED';
        db()->prepare('INSERT INTO `FundPlan` (id,month,kind,title,party,category,amount,dueDate,priority,status,notes,srcId,approvedById,approvedAt,createdById,createdAt,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$id, $f['month'], $f['kind'], $f['title'], $f['party'], $f['category'], $f['amount'], $f['dueDate'], $f['priority'], $st, $f['notes'], $src,
                $st === 'APPROVED' ? $a['id'] : null, $st === 'APPROVED' ? now_sql() : null, $a['id'], now_sql(), now_sql()]);
        log_activity($a['id'], 'FUND_PLAN_ADDED', 'FundPlan', $id, ['kind' => $f['kind'], 'amount' => $f['amount'], 'title' => $f['title']]);
        if ($st === 'PLANNED' && $f['kind'] === 'OUT') self::tellCeo($a, '💰 Fund plan: approve ₹' . number_format($f['amount'], 0) . ' — ' . $f['title'],
            ($a['name'] ?? 'Someone') . ' planned a payment due ' . date('d-m-Y', strtotime($f['dueDate'])) . '. Approve or hold it on CEO Desk → Fund planning.');
        $d = self::monthData($f['month']); $d['suggestions'] = self::suggestions($f['month'], $d['lines']);
        sendSuccess($d, ($f['kind'] === 'OUT' ? 'Payment' : 'Expected money') . ' added' . ($st === 'PLANNED' && $f['kind'] === 'OUT' ? ' — waiting for the CEO\'s approval' : ''), 201);
    }

    // PUT /api/fund-plan/:id
    public function update(string $id): void
    {
        $a = self::auth();
        $old = self::row($id);
        if ($old['status'] === 'DONE' && $a['role'] !== 'SUPER_ADMIN') sendError('This line is already paid / received — only the CEO can change it.', 403);
        $f = self::fields(request_body() + ['month' => '']);
        // a non-CEO change to an approved payment's amount / date sends it back for approval
        $back = $a['role'] !== 'SUPER_ADMIN' && $old['status'] === 'APPROVED' && ((float) $old['amount'] !== $f['amount'] || $old['dueDate'] !== $f['dueDate']);
        $sets = implode(',', array_map(fn($k) => "`$k`=?", array_keys($f)));
        db()->prepare("UPDATE `FundPlan` SET $sets" . ($back ? ", status='PLANNED', approvedById=NULL, approvedAt=NULL" : '') . ', updatedAt=? WHERE id=?')
            ->execute(array_merge(array_values($f), [now_sql(), $id]));
        $d = self::monthData($f['month']); $d['suggestions'] = self::suggestions($f['month'], $d['lines']);
        sendSuccess($d, $back ? 'Saved — the amount / date changed, so it goes back to the CEO for approval' : 'Saved');
    }

    // PATCH /api/fund-plan/:id/status
    public function setStatus(string $id): void
    {
        $a = self::auth();
        $r = self::row($id);
        $st = strtoupper((string) (request_body()['status'] ?? ''));
        if (!in_array($st, self::STATUSES, true)) sendError('Unknown status.', 400);
        if (in_array($st, ['APPROVED', 'HOLD'], true) && $a['role'] !== 'SUPER_ADMIN') sendError('Only the CEO (Super Admin) can approve or hold a payment.', 403);
        if ($r['status'] === 'DONE' && $st !== 'DONE' && $a['role'] !== 'SUPER_ADMIN') sendError('Only the CEO can undo a paid / received line.', 403);
        if ($st === 'DONE' && $r['kind'] === 'OUT' && $r['status'] !== 'APPROVED' && $r['status'] !== 'DONE' && $a['role'] !== 'SUPER_ADMIN') sendError('This payment is not approved by the CEO yet.', 400);
        $set = ['status=?']; $p = [$st];
        if ($st === 'APPROVED') { $set[] = 'approvedById=?'; $set[] = 'approvedAt=?'; array_push($p, $a['id'], now_sql()); }
        if ($st === 'DONE') { $set[] = 'doneById=?'; $set[] = 'doneAt=?'; array_push($p, $a['id'], now_sql()); if (!$r['approvedById'] && $r['kind'] === 'OUT') { $set[] = 'approvedById=?'; $set[] = 'approvedAt=?'; array_push($p, $a['id'], now_sql()); } }
        else { $set[] = 'doneById=NULL'; $set[] = 'doneAt=NULL'; }
        if ($st === 'PLANNED') { $set[] = 'approvedById=NULL'; $set[] = 'approvedAt=NULL'; }
        $p[] = now_sql(); $p[] = $id;
        db()->prepare('UPDATE `FundPlan` SET ' . implode(',', $set) . ', updatedAt=? WHERE id=?')->execute($p);
        log_activity($a['id'], 'FUND_PLAN_' . $st, 'FundPlan', $id, ['amount' => (float) $r['amount'], 'title' => $r['title']]);
        if (in_array($st, ['APPROVED', 'HOLD'], true) && $r['createdById'] && $r['createdById'] !== $a['id']) {
            try {
                db()->prepare('INSERT INTO `ChangeNotice` (id,userId,byId,title,body,link,createdAt) VALUES (?,?,?,?,?,?,?)')
                    ->execute([gen_id(), $r['createdById'], $a['id'], ($st === 'APPROVED' ? '✅ Payment approved — ' : '⏸ Payment on hold — ') . mb_substr($r['title'], 0, 150),
                        '₹' . number_format((float) $r['amount'], 0) . ' due ' . date('d-m-Y', strtotime($r['dueDate'])), '/md-desk/#funds', now_sql()]);
            } catch (Throwable $e) {}
        }
        $d = self::monthData($r['month']); $d['suggestions'] = self::suggestions($r['month'], $d['lines']);
        $msg = ['PLANNED' => 'Back to planned', 'APPROVED' => 'Approved', 'DONE' => $r['kind'] === 'OUT' ? 'Marked paid' : 'Marked received', 'HOLD' => 'Put on hold'][$st];
        sendSuccess($d, $msg);
    }

    // POST /api/fund-plan/:id/next-month
    public function nextMonth(string $id): void
    {
        $a = self::auth();
        $r = self::row($id);
        if ($r['status'] === 'DONE') sendError('This line is already paid / received.', 400);
        $d0 = strtotime($r['dueDate']);
        $nm = date('Y-m', strtotime(date('Y-m-01', $d0) . ' +1 month'));
        $day = min((int) date('j', $d0), (int) date('t', strtotime($nm . '-01')));
        $nd = $nm . '-' . str_pad((string) $day, 2, '0', STR_PAD_LEFT);
        db()->prepare("UPDATE `FundPlan` SET month=?, dueDate=?, status=IF(status='HOLD','PLANNED',status), notes=CONCAT(COALESCE(notes,''), IF(notes IS NULL OR notes='', '', ' · '), ?), updatedAt=? WHERE id=?")
            ->execute([$nm, $nd, 'moved from ' . date('d-m-Y', $d0), now_sql(), $id]);
        log_activity($a['id'], 'FUND_PLAN_MOVED', 'FundPlan', $id, ['to' => $nd]);
        $d = self::monthData($r['month']); $d['suggestions'] = self::suggestions($r['month'], $d['lines']);
        sendSuccess($d, 'Moved to ' . date('d M Y', strtotime($nd)));
    }

    // DELETE /api/fund-plan/:id
    public function delete(string $id): void
    {
        $a = self::auth();
        $r = self::row($id);
        if ($a['role'] !== 'SUPER_ADMIN' && !($r['createdById'] === $a['id'] && $r['status'] === 'PLANNED')) sendError('Only the CEO, or the person who added it while still planned, can delete this line.', 403);
        db()->prepare('DELETE FROM `FundPlan` WHERE id=?')->execute([$id]);
        log_activity($a['id'], 'FUND_PLAN_DELETED', 'FundPlan', $id, ['amount' => (float) $r['amount'], 'title' => $r['title']]);
        $d = self::monthData($r['month']); $d['suggestions'] = self::suggestions($r['month'], $d['lines']);
        sendSuccess($d, 'Deleted');
    }

    private static function tellCeo(array $a, string $title, string $body): void
    {
        try {
            foreach (db()->query("SELECT id FROM `User` WHERE isActive=1 AND role='SUPER_ADMIN'")->fetchAll(PDO::FETCH_COLUMN) as $u) {
                if ($u === $a['id']) continue;
                db()->prepare('INSERT INTO `ChangeNotice` (id,userId,byId,title,body,link,createdAt) VALUES (?,?,?,?,?,?,?)')
                    ->execute([gen_id(), $u, $a['id'], mb_substr($title, 0, 190), mb_substr($body, 0, 500), '/md-desk/#funds', now_sql()]);
            }
        } catch (Throwable $e) { /* best effort */ }
    }

    // GET /api/fund-plan/export?month=
    public function export(): void
    {
        self::auth();
        $m = self::month(qp('month', ''));
        $d = self::monthData($m);
        $wb = new StyledXlsxWriter();
        $sh = $wb->addSheet('Fund plan ' . $m);
        $wb->setWidths($sh, [12, 11, 34, 24, 20, 9, 12, 14, 14, 14, 30]);
        $wb->addRow($sh, ['Fund planning — ' . date('F Y', strtotime($m . '-01'))], 'header');
        $wb->addRow($sh, ['Due date', 'In / Out', 'For', 'Party', 'Category', 'Priority', 'Status', 'Money in', 'Payment', 'Balance', 'Notes'], 'header', 22);
        $bal = $d['opening'];
        $wb->addRow($sh, ['', '', 'Opening balance (bank + cash)', '', '', '', '', '', '', $bal, (string) ($d['note'] ?? '')]);
        $stL = ['PLANNED' => 'Planned', 'APPROVED' => 'Approved', 'DONE' => 'Paid / received', 'HOLD' => 'On hold'];
        foreach ($d['lines'] as $l) {
            $hold = $l['status'] === 'HOLD';
            if (!$hold) $bal = round($bal + ($l['kind'] === 'IN' ? $l['amount'] : -$l['amount']), 2);
            $wb->addRow($sh, [date('d-m-Y', strtotime($l['dueDate'])), $l['kind'] === 'IN' ? 'In' : 'Out', $l['title'], (string) $l['party'], (string) $l['category'], ucfirst(strtolower($l['priority'])),
                $stL[$l['status']] ?? $l['status'], $l['kind'] === 'IN' ? $l['amount'] : '', $l['kind'] === 'OUT' ? $l['amount'] : '', $hold ? '(on hold)' : $bal, (string) $l['notes']]);
        }
        $t = $d['totals'];
        $wb->addRow($sh, ['', '', 'Total / closing balance', '', '', '', '', $t['in'], $t['out'], $t['closing'], ''], 'header');
        $bytes = $wb->output();
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="fund-plan-' . $m . '.xlsx"');
        echo $bytes; exit;
    }
}
