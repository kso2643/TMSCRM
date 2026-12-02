<?php
/**
 * Organization chart for TMS and APJ (v11.59) — page /org-chart/.
 *
 * Each person has a company (TMS, APJ or BOTH) and who they report to. Until the Super
 * Admin / Admin sets "reports to", the chart is arranged from the roles: CEO (Super Admin)
 * on top, Admin / Manager / Accounts under the CEO, sales and service engineers under the
 * Manager (or Admin). Everyone can see the chart; Super Admin / Admin change it.
 *
 *   GET /api/org-chart                 people + their place
 *   PUT /api/org-chart/:userId         { company, reportsToId, designation }   Super Admin / Admin
 */
class OrgChartController
{
    public function __construct()
    {
        ensure_schema(['User' => ['create' => '', 'columns' => [
            'company'     => 'VARCHAR(5) NULL',       // TMS, APJ or BOTH (NULL = both, not set yet)
            'reportsToId' => 'VARCHAR(30) NULL',
        ]]], 'v11.59 organization chart');
    }
    private const LEVEL = ['SUPER_ADMIN' => 0, 'ADMIN' => 1, 'MANAGER' => 2, 'ACCOUNTS' => 2, 'SALES_ENGINEER' => 3, 'SALES' => 3];
    private const ROLE = ['SUPER_ADMIN' => 'CEO / Managing Director', 'ADMIN' => 'Admin', 'MANAGER' => 'Manager', 'ACCOUNTS' => 'Accounts',
                          'SALES_ENGINEER' => 'Sales / Service Engineer', 'SALES' => 'Sales'];

    private static function people(): array
    {
        return db()->query("SELECT id, name, email, phone, role, designation, department, employeeCode, company, reportsToId, avatar
                            FROM `User` WHERE isActive=1 AND deletedAt IS NULL ORDER BY FIELD(role,'SUPER_ADMIN','ADMIN','MANAGER','ACCOUNTS','SALES_ENGINEER','SALES'), name")->fetchAll();
    }

    /** The manager each person sits under: their own "reports to", else one from the roles. */
    private static function arrange(array $rows): array
    {
        $byId = []; foreach ($rows as $r) $byId[$r['id']] = $r;
        $first = function (array $roles) use ($rows) { foreach ($rows as $r) if (in_array($r['role'], $roles, true)) return $r['id']; return null; };
        $ceo = $first(['SUPER_ADMIN']); $mgr = $first(['MANAGER']) ?: $first(['ADMIN']) ?: $ceo;
        $out = [];
        foreach ($rows as $r) {
            $set = $r['reportsToId'] && isset($byId[$r['reportsToId']]) && $r['reportsToId'] !== $r['id'];
            $boss = $set ? $r['reportsToId'] : null; $auto = false;
            if (!$set) {
                $lv = self::LEVEL[$r['role']] ?? 3;
                if ($lv === 0) $boss = $r['id'] === $ceo ? null : $ceo;   // a second Super Admin under the first
                elseif ($lv <= 2) $boss = $ceo;
                else $boss = $mgr;
                if ($boss === $r['id']) $boss = null;
                $auto = $boss !== null;
            }
            $out[] = ['id' => $r['id'], 'name' => $r['name'], 'email' => $r['email'], 'phone' => $r['phone'], 'role' => $r['role'],
                'roleLabel' => self::ROLE[$r['role']] ?? $r['role'], 'designation' => $r['designation'] ?: (self::ROLE[$r['role']] ?? ''),
                'ownDesignation' => $r['designation'], 'department' => $r['department'], 'employeeCode' => $r['employeeCode'],
                'company' => $r['company'] ?: 'BOTH', 'companySet' => (bool) $r['company'], 'reportsToId' => $boss, 'auto' => $auto,
                'avatar' => $r['avatar']];
        }
        return $out;
    }

    // GET /api/org-chart
    public function index(): void
    {
        $a = authenticate();
        sendSuccess(['people' => self::arrange(self::people()), 'canEdit' => in_array($a['role'], ['SUPER_ADMIN', 'ADMIN'], true),
            'companies' => ['TMS' => 'Tulips Machining Solutions', 'APJ' => 'APJ Technologies']]);
    }

    // PUT /api/org-chart/:userId
    public function update(string $id): void
    {
        $a = authenticate();
        if (!in_array($a['role'], ['SUPER_ADMIN', 'ADMIN'], true)) sendError('Only the Super Admin or an Admin can change the organization chart.', 403);
        $s = db()->prepare('SELECT id, name FROM `User` WHERE id=? AND isActive=1'); $s->execute([$id]);
        $u = $s->fetch();
        if (!$u) sendError('Person not found.', 404);
        $b = request_body();
        $sets = []; $p = [];
        if (array_key_exists('company', $b)) {
            $c = strtoupper(trim((string) $b['company']));
            if (!in_array($c, ['TMS', 'APJ', 'BOTH'], true)) sendError('Company must be TMS, APJ or Both.', 400);
            $sets[] = 'company=?'; $p[] = $c;
        }
        if (array_key_exists('reportsToId', $b)) {
            $boss = trim((string) $b['reportsToId']) ?: null;
            if ($boss !== null) {
                if ($boss === $id) sendError('A person cannot report to themselves.', 400);
                $chk = db()->prepare('SELECT 1 FROM `User` WHERE id=? AND isActive=1'); $chk->execute([$boss]);
                if (!$chk->fetch()) sendError('Choose who they report to.', 400);
                // no circles: walk up from the new manager — must not reach this person
                $map = []; foreach (self::arrange(self::people()) as $x) $map[$x['id']] = $x['reportsToId'];
                for ($cur = $boss, $n = 0; $cur && $n < 200; $cur = $map[$cur] ?? null, $n++) {
                    if ($cur === $id) sendError($u['name'] . ' cannot report to someone who (in the chart) reports to them.', 400);
                }
            }
            $sets[] = 'reportsToId=?'; $p[] = $boss;
        }
        if (array_key_exists('designation', $b)) { $sets[] = 'designation=?'; $p[] = mb_substr(trim((string) $b['designation']), 0, 120) ?: null; }
        if (!$sets) sendError('Nothing to change.', 400);
        $p[] = now_sql(); $p[] = $id;
        db()->prepare('UPDATE `User` SET ' . implode(',', $sets) . ', updatedAt=? WHERE id=?')->execute($p);
        log_activity($a['id'], 'ORG_CHART_UPDATED', 'User', $id, $b);
        sendSuccess(['people' => self::arrange(self::people())], 'Saved — ' . $u['name']);
    }
}
