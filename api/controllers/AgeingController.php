<?php
/**
 * Outstanding by days (v11.60) — Accounts → "Outstanding days".
 *
 * The accounts team uploads the pending-bills list from Tally (Bills Receivable /
 * Bills Payable, exported to Excel or JSON) or any Excel / CSV / JSON with one row
 * per pending bill. The CRM reads party, bill no, bill date, due date and pending
 * amount, keeps the latest upload per side, and counts every bill's days outstanding
 * (from the bill date) and days overdue (from the due date) up to today, so the
 * figures move on by themselves each day until the next upload.
 *
 *   GET    /api/accounts/ageing?side=CUST|SUP          latest upload, worked out to today
 *   POST   /api/accounts/ageing/upload                 multipart: file (.xlsx/.csv/.json), side, creditDays
 *   GET    /api/accounts/ageing/template               Excel template
 *   GET    /api/accounts/ageing/export?side=           party-wise ageing (Excel)
 *   DELETE /api/accounts/ageing?side=                  clear the upload
 */
class AgeingController
{
    public const BUCKETS = [[0, 30, '0–30'], [31, 60, '31–60'], [61, 90, '61–90'], [91, 180, '91–180'], [181, null, '180+']];

    /** header words → field (compared without spaces, dots, case) */
    private const ALIAS = [
        'party' => ['party', 'partyname', 'partysname', 'partyledger', 'customer', 'customername', 'ledger', 'ledgername', 'name', 'billparty', 'buyer', 'debtor',
            'debtorname', 'account', 'accountname', 'supplier', 'suppliername', 'vendor', 'vendorname', 'creditor', 'creditorname', 'company', 'companyname', 'particulars'],
        'billNo' => ['billno', 'billref', 'refno', 'ref', 'reference', 'referenceno', 'invoiceno', 'invoice', 'invno', 'voucherno', 'vchno', 'docno', 'billnumber',
            'invoicenumber', 'billname', 'bill', 'vouchernumber', 'documentno'],
        'billDate' => ['date', 'billdate', 'invoicedate', 'invdate', 'voucherdate', 'vchdate', 'docdate', 'documentdate', 'billeddate'],
        'dueDate' => ['duedate', 'dueon', 'due', 'billdue', 'paymentdue', 'duedt'],
        'amount' => ['pendingamount', 'pending', 'balance', 'outstanding', 'outstandingamount', 'billcl', 'closingbalance', 'closing', 'balanceamount', 'dueamount',
            'amountdue', 'pendingbalance', 'balancedue', 'amountpending', 'amount', 'netamount', 'receivable', 'payable'],
        'original' => ['openingamount', 'billamount', 'invoiceamount', 'totalamount', 'billop', 'originalamount', 'invoicevalue', 'billvalue', 'grossamount'],
        'days' => ['overdueby', 'overduebydays', 'overduedays', 'daysoverdue', 'billoverdue', 'overdue', 'days', 'ageing', 'age', 'agedays', 'ageingdays', 'agingdays',
            'aging', 'noofdays', 'pendingdays', 'pendingsince'],
    ];

    public static function schema(): array
    {
        return ['AccAgeingUpload' => ['create' => "CREATE TABLE IF NOT EXISTS `AccAgeingUpload` (
  `id` VARCHAR(30) NOT NULL, `side` VARCHAR(4) NOT NULL DEFAULT 'CUST', `fileName` VARCHAR(255) NULL,
  `asOn` DATE NOT NULL, `creditDays` INT NOT NULL DEFAULT 30, `rowCount` INT NOT NULL DEFAULT 0, `total` DECIMAL(16,2) NOT NULL DEFAULT 0,
  `skipped` INT NOT NULL DEFAULT 0, `rowsJson` MEDIUMTEXT NOT NULL,
  `uploadedById` VARCHAR(30) NULL, `uploadedByName` VARCHAR(120) NULL, `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`), KEY `AccAgeingUpload_side_idx` (`side`, `createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci", 'columns' => []]];
    }

    public function __construct()
    {
        ensure_schema(self::schema(), 'Accounts ageing');
    }

    private static function auth(): array
    {
        $auth = authenticate();
        if (!in_array($auth['role'], AccountsController::ROLES, true)) sendError('Accounts is for the accounts team, Admins and the Super Admin.', 403);
        return $auth;
    }

    private static function side(): string
    {
        $s = strtoupper((string) (qp('side') ?? ($_POST['side'] ?? 'CUST')));
        return $s === 'SUP' ? 'SUP' : 'CUST';
    }

    // ── reading the file ─────────────────────────────────────────────────

    private static function norm(string $h): string
    {
        $h = mb_strtolower(trim($h));
        $h = preg_replace('/\(.*?\)|₹|rs\.?|inr/u', '', $h);
        return preg_replace('/[^a-z0-9]/', '', $h);
    }

    private static function exact(string $h): ?string
    {
        $n = self::norm($h);
        foreach (self::ALIAS as $f => $words) if (in_array($n, $words, true)) return $f;
        return null;
    }

    /** looser: "Party's Name", "Pending Amount (Dr)", "Overdue by Days" … */
    private static function loose(string $h): ?string
    {
        $n = self::norm($h);
        if ($n === '' || str_contains($n, 'code') || str_contains($n, 'gst') || str_contains($n, 'credit') || str_contains($n, 'phone') || str_contains($n, 'mobile')) return null;
        if (str_contains($n, 'overdue') || str_contains($n, 'ageing') || str_contains($n, 'aging') || preg_match('/days$/', $n)) return 'days';
        if (str_contains($n, 'due') && (str_contains($n, 'date') || str_contains($n, 'on'))) return 'dueDate';
        if (str_contains($n, 'pending') || str_contains($n, 'balance') || str_contains($n, 'outstanding')) return 'amount';
        if (str_contains($n, 'party') || str_contains($n, 'customer') || str_contains($n, 'ledger') || str_contains($n, 'supplier') || str_contains($n, 'vendor') || str_contains($n, 'debtor')) return 'party';
        if (str_contains($n, 'date')) return 'billDate';
        if (str_contains($n, 'invoice') || str_contains($n, 'ref') || str_contains($n, 'billno') || str_contains($n, 'voucher')) return 'billNo';
        if (str_contains($n, 'amount') || str_contains($n, 'value')) return 'amount';
        return null;
    }

    /** headings → [column => field]: exact names first, then the looser guesses for what is still missing */
    private static function mapHeads(array $heads): array
    {
        $m = []; $used = [];
        foreach ($heads as $c => $h) { $f = self::exact((string) $h); if ($f && !isset($used[$f])) { $m[$c] = $f; $used[$f] = true; } }
        foreach ($heads as $c => $h) { if (isset($m[$c])) continue; $f = self::loose((string) $h); if ($f && !isset($used[$f])) { $m[$c] = $f; $used[$f] = true; } }
        return $m;
    }

    /** "12,500.00 Dr", "(1,200)", "-500", 1500 → [number, 'DR'|'CR'|null] */
    public static function money($v): array
    {
        if (is_int($v) || is_float($v)) return [(float) $v, null];
        $s = trim((string) $v);
        if ($s === '') return [null, null];
        $dc = null;
        if (preg_match('/\b(dr|cr)\.?\s*$/i', $s, $m)) { $dc = strtoupper($m[1]); $s = trim(substr($s, 0, -strlen($m[0]))); }
        $neg = false;
        if (preg_match('/^\((.*)\)$/', $s, $m)) { $neg = true; $s = $m[1]; }
        $s = preg_replace('/[₹,\s]|rs\.?|inr/iu', '', $s);
        if ($s === '' || !is_numeric($s)) return [null, null];
        $n = (float) $s;
        return [$neg ? -$n : $n, $dc];
    }

    /** Excel serial, d-m-Y, d/m/Y, 1-Apr-25, 2026-04-01, 20260401 → Y-m-d */
    public static function date($v): ?string
    {
        if ($v === null) return null;
        $s = trim((string) $v);
        if ($s === '') return null;
        if (preg_match('/^\d{5}(\.\d+)?$/', $s)) {          // Excel day number
            $n = (int) floor((float) $s);
            if ($n > 20000 && $n < 80000) return gmdate('Y-m-d', ($n - 25569) * 86400);
        }
        if (preg_match('/^(\d{4})(\d{2})(\d{2})$/', $s, $m)) return checkdate((int) $m[2], (int) $m[3], (int) $m[1]) ? "$m[1]-$m[2]-$m[3]" : null;
        if (preg_match('/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/', $s, $m)) return checkdate((int) $m[2], (int) $m[3], (int) $m[1]) ? sprintf('%04d-%02d-%02d', $m[1], $m[2], $m[3]) : null;
        if (preg_match('/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/', $s, $m)) {   // Indian order: day first
            $y = (int) $m[3]; if ($y < 100) $y += 2000;
            return checkdate((int) $m[2], (int) $m[1], $y) ? sprintf('%04d-%02d-%02d', $y, $m[2], $m[1]) : null;
        }
        if (preg_match('/^(\d{1,2})[-\s\/.]?([A-Za-z]{3,9})[-\s\/.,]*(\d{2,4})$/', $s, $m)) {   // 1-Apr-25, 01 April 2026
            $mon = date_parse($m[2] . ' 1 2000')['month'] ?? false;
            $y = (int) $m[3]; if ($y < 100) $y += 2000;
            return $mon && checkdate($mon, (int) $m[1], $y) ? sprintf('%04d-%02d-%02d', $y, $mon, $m[1]) : null;
        }
        $t = strtotime($s);
        return $t ? date('Y-m-d', $t) : null;
    }

    /** rows of cells (first rows may be the company name / report title) → bills */
    public static function fromGrid(array $grid): array
    {
        $grid = array_values($grid);
        $head = -1; $map = [];
        foreach (array_slice($grid, 0, 40, true) as $i => $row) {
            $m = self::mapHeads($row);
            $have = array_flip($m);
            if (isset($have['amount']) && (isset($have['party']) || isset($have['billNo'])) && count($m) >= 2) { $head = $i; $map = $m; break; }
        }
        if ($head < 0) throw new RuntimeException('Could not find the heading row. The file needs columns for the party (customer / supplier) and the pending amount — e.g. Party, Bill no, Bill date, Due date, Pending amount.');
        $out = [];
        foreach (array_slice($grid, $head + 1) as $k => $row) {
            $r = [];
            foreach ($map as $c => $f) $r[$f] = $row[$c] ?? '';
            $r['_line'] = $head + $k + 2;
            $out[] = $r;
        }
        return $out;
    }

    /** JSON: an array of bills, {data:[…]}, Tally's BILLFIXED / BILLCL… (objects or parallel lists) */
    public static function fromJson(string $raw): array
    {
        $raw = self::utf8($raw);
        $j = json_decode($raw, true);
        if (!is_array($j)) throw new RuntimeException('This JSON file could not be read (' . json_last_error_msg() . ').');
        // one bill object → flat key => value (nested Tally groups like BILLFIXED opened up; {"_": "…"} style values taken as the value)
        $flat = function ($o) use (&$flat): array {
            $r = [];
            foreach ((array) $o as $k => $v) {
                if (is_array($v) && !array_is_list($v)) {
                    foreach (['_', '#text', '$', 'value', 'content', '@value'] as $vk) if (isset($v[$vk]) && is_scalar($v[$vk])) { $r[$k] = $v[$vk]; continue 2; }
                    foreach ($flat($v) as $k2 => $v2) if (!array_key_exists($k2, $r)) $r[$k2] = $v2;
                } elseif (is_array($v)) {
                    if ($v && is_scalar($v[0])) $r[$k] = $v[0];
                    elseif ($v && is_array($v[0]) && !array_is_list($v[0])) foreach ($flat($v[0]) as $k2 => $v2) if (!array_key_exists($k2, $r)) $r[$k2] = $v2;
                } else $r[$k] = $v;
            }
            return $r;
        };
        // the biggest list of objects anywhere in the file = the bills
        $best = null;
        $walk = function ($n) use (&$walk, &$best) {
            if (!is_array($n)) return;
            if (array_is_list($n)) {
                $objs = array_filter($n, fn($x) => is_array($x) && !array_is_list($x));
                if (count($objs) >= max(1, count($n) * 0.6) && (!$best || count($objs) > count($best))) $best = array_values($objs);
            } else {
                // Tally XML→JSON: BILLFIXED:[…], BILLCL:[…], BILLDUE:[…] side by side, same length
                $lists = array_filter($n, fn($x) => is_array($x) && array_is_list($x) && count($x) > 0);
                if (count($lists) >= 2) {
                    $len = count(reset($lists));
                    $same = array_filter($lists, fn($x) => count($x) === $len);
                    if (count($same) >= 2 && (!$best || $len > count($best))) {
                        $z = [];
                        for ($i = 0; $i < $len; $i++) { $o = []; foreach ($same as $k => $l) $o[$k] = $l[$i]; $z[] = $o; }
                        $best = $z;
                    }
                }
            }
            foreach ($n as $v) $walk($v);
        };
        $walk($j);
        if (!$best) throw new RuntimeException('No list of bills found in this JSON file.');
        $objs = array_map($flat, $best);
        $keys = [];
        foreach (array_slice($objs, 0, 200) as $o) foreach (array_keys($o) as $k) $keys[(string) $k] = (string) $k;
        $map = self::mapHeads($keys);
        if (!in_array('amount', $map, true)) throw new RuntimeException('The bills in this JSON file have no amount field (looked for pending amount / balance / amount / BILLCL).');
        $out = [];
        foreach ($objs as $i => $o) {
            $r = ['_line' => $i + 1];
            foreach ($map as $k => $f) $r[$f] = isset($o[$k]) && is_scalar($o[$k]) ? (string) $o[$k] : '';
            $out[] = $r;
        }
        return $out;
    }

    /** raw rows → clean bills (party filled down, total / heading rows dropped) */
    public static function clean(array $rows): array
    {
        $bills = []; $skipped = 0; $party = null;
        foreach ($rows as $r) {
            $p = trim((string) ($r['party'] ?? ''));
            $no = trim((string) ($r['billNo'] ?? ''));
            [$amt, $dc] = self::money($r['amount'] ?? '');
            $text = mb_strtolower($p . ' ' . $no);
            if (preg_match('/\b(grand\s*)?total\b|sub\s*total|^\s*total/i', $text)) { $skipped++; continue; }
            if ($p !== '') $party = $p;
            if ($amt === null || abs($amt) < 0.005) {          // a party heading row (Tally "group by party") or an empty row
                if ($p === '' && $no === '') continue;
                if ($no === '' && ($r['billDate'] ?? '') === '') continue;
                $skipped++; continue;
            }
            if (!$party) { $skipped++; continue; }
            $days = trim((string) ($r['days'] ?? ''));
            $days = preg_match('/-?\d+/', $days, $m) ? (int) $m[0] : null;
            [$orig] = self::money($r['original'] ?? '');
            $bills[] = ['party' => mb_substr($party, 0, 200), 'billNo' => mb_substr($no, 0, 80), 'billDate' => self::date($r['billDate'] ?? null), 'dueDate' => self::date($r['dueDate'] ?? null),
                'amount' => round($amt, 2), 'dc' => $dc, 'original' => $orig === null ? null : round(abs($orig), 2), 'fileDays' => $days, 'line' => $r['_line'] ?? null];
        }
        // signs: Tally shows receivables as Dr (or as minus numbers in JSON). All minus → just the sign convention; flip.
        $neg = count(array_filter($bills, fn($b) => $b['amount'] < 0)); $pos = count($bills) - $neg;
        $flip = $neg > 0 && $pos === 0;
        foreach ($bills as &$b) {
            if ($flip) $b['amount'] = -$b['amount'];
            elseif ($b['dc']) $b['amount'] = abs($b['amount']) * ($b['dc'] === 'CR' ? -1 : 1);   // Dr/Cr written in the cell decides
            unset($b['dc']);
        }
        unset($b);
        return [$bills, $skipped];
    }

    private static function utf8(string $raw): string
    {
        if (str_starts_with($raw, "\xFF\xFE")) $raw = mb_convert_encoding(substr($raw, 2), 'UTF-8', 'UTF-16LE');
        elseif (str_starts_with($raw, "\xFE\xFF")) $raw = mb_convert_encoding(substr($raw, 2), 'UTF-8', 'UTF-16BE');
        elseif (strlen($raw) > 3 && $raw[1] === "\0" && $raw[3] === "\0") $raw = mb_convert_encoding($raw, 'UTF-8', 'UTF-16LE');
        return preg_replace('/^\xEF\xBB\xBF/', '', $raw);
    }

    public static function readUpload(array $f): array
    {
        $name = strtolower((string) ($f['name'] ?? ''));
        $raw = (string) file_get_contents($f['tmp_name']);
        if (substr($raw, 0, 2) !== 'PK') $raw = self::utf8($raw);   // Tally writes JSON / XML as UTF-16
        if (str_ends_with($name, '.json') || preg_match('/^\s*[\[{]/', $raw)) return self::fromJson($raw);
        if (str_ends_with($name, '.xml') || preg_match('/^\s*</', $raw)) {      // Tally's own export (XML) works too
            $raw = preg_replace('/<\?xml[^>]*\?>/', '', $raw);
            $raw = preg_replace('/&#(?:[0-8]|1[0-9]|2[0-9]|3[01]);/', '', $raw);   // Tally writes &#4; etc. — not allowed in XML
            $x = @simplexml_load_string($raw, 'SimpleXMLElement', LIBXML_NOCDATA | LIBXML_NONET);
            if (!$x) throw new RuntimeException('This XML file could not be read.');
            return self::fromJson((string) json_encode($x));
        }
        if (str_ends_with($name, '.csv') || str_ends_with($name, '.txt')) {
            $grid = [];
            $delim = substr_count(strtok($raw, "\n"), ';') > substr_count(strtok($raw, "\n"), ',') ? ';' : (str_contains(strtok($raw, "\n"), "\t") ? "\t" : ',');
            foreach (preg_split('/\r\n|\n|\r/', $raw) as $line) if (trim($line) !== '') $grid[] = str_getcsv($line, $delim);
            return self::fromGrid($grid);
        }
        if (str_ends_with($name, '.xls')) throw new RuntimeException('This is an old .xls file. In Excel use File → Save As → "Excel Workbook (.xlsx)" and upload that (Tally: export as Excel, it gives .xlsx).');
        if (substr($raw, 0, 2) !== 'PK') throw new RuntimeException('Upload the Tally / Excel file as .xlsx, .csv, .json or .xml.');
        $best = null; $err = null;
        foreach (XlsxReader::readAllSheets($f['tmp_name']) as $sh) {
            try { $r = self::fromGrid($sh['rows']); if (!$best || count($r) > count($best)) $best = $r; }
            catch (RuntimeException $e) { $err = $e; }
        }
        if (!$best) throw $err ?: new RuntimeException('No bills found in this file.');
        return $best;
    }

    // ── working out the days ─────────────────────────────────────────────

    public static function bucketOf(int $d): int
    {
        foreach (self::BUCKETS as $i => $b) if ($d <= ($b[1] ?? PHP_INT_MAX)) return $i;
        return count(self::BUCKETS) - 1;
    }

    /** one upload → parties with bills, days counted to $today */
    public static function work(array $up, string $today): array
    {
        $bills = json_decode($up['rowsJson'], true) ?: [];
        $credit = (int) $up['creditDays'];
        $since = max(0, (int) ((strtotime($today) - strtotime($up['asOn'])) / 86400));   // days since the upload — figures in the file move on by this
        $cust = [];
        try {
            foreach (db()->query('SELECT id, companyName FROM `Customer`')->fetchAll() as $c) $cust[mb_strtolower(trim((string) $c['companyName']))] = $c['id'];
        } catch (Throwable $e) {}
        $vend = [];
        try {
            foreach (db()->query('SELECT id, name FROM `Vendor`')->fetchAll() as $c) $vend[mb_strtolower(trim((string) $c['name']))] = $c['id'];
        } catch (Throwable $e) {}
        $parties = [];
        $nb = count(self::BUCKETS);
        $tot = ['amount' => 0.0, 'overdue' => 0.0, 'buckets' => array_fill(0, $nb, 0.0), 'credit' => 0.0, 'bills' => 0];
        foreach ($bills as $b) {
            $due = $b['dueDate'] ?: ($b['billDate'] ? date('Y-m-d', strtotime($b['billDate'] . " +$credit days")) : null);
            if ($b['billDate']) $age = (int) ((strtotime($today) - strtotime($b['billDate'])) / 86400);
            elseif ($b['fileDays'] !== null) $age = $b['fileDays'] + $since + ($b['dueDate'] ? 0 : $credit);
            else $age = null;
            if ($due) $od = (int) ((strtotime($today) - strtotime($due)) / 86400);
            elseif ($b['fileDays'] !== null) $od = $b['fileDays'] + $since;
            else $od = null;
            $b['dueUsed'] = $due; $b['dueGuessed'] = !$b['dueDate'] && $due;
            $b['ageDays'] = $age === null ? null : max(0, $age);
            $b['overdueDays'] = $od === null ? null : max(0, $od);
            $b['bucket'] = $b['ageDays'] === null ? null : self::bucketOf($b['ageDays']);
            $k = mb_strtolower($b['party']);
            if (!isset($parties[$k])) {
                $parties[$k] = ['party' => $b['party'], 'customerId' => $up['side'] === 'CUST' ? ($cust[$k] ?? null) : null, 'vendorId' => $up['side'] === 'SUP' ? ($vend[$k] ?? null) : null,
                    'amount' => 0.0, 'overdue' => 0.0, 'credit' => 0.0, 'buckets' => array_fill(0, $nb, 0.0), 'maxDays' => 0, 'maxOverdue' => 0, 'oldest' => null, 'bills' => []];
            }
            $P = &$parties[$k];
            $P['bills'][] = $b;
            $P['amount'] += $b['amount'];
            $tot['amount'] += $b['amount']; $tot['bills']++;
            if ($b['amount'] < 0) { $P['credit'] += $b['amount']; $tot['credit'] += $b['amount']; }
            else {
                if ($b['bucket'] !== null) { $P['buckets'][$b['bucket']] += $b['amount']; $tot['buckets'][$b['bucket']] += $b['amount']; }
                if (($b['overdueDays'] ?? 0) > 0) { $P['overdue'] += $b['amount']; $tot['overdue'] += $b['amount']; }
                $P['maxDays'] = max($P['maxDays'], (int) $b['ageDays']);
                $P['maxOverdue'] = max($P['maxOverdue'], (int) $b['overdueDays']);
                if ($b['billDate'] && (!$P['oldest'] || $b['billDate'] < $P['oldest'])) $P['oldest'] = $b['billDate'];
            }
            unset($P);
        }
        foreach ($parties as &$P) {
            usort($P['bills'], fn($a, $b) => ($b['ageDays'] ?? -1) <=> ($a['ageDays'] ?? -1));
            foreach (['amount', 'overdue', 'credit'] as $f) $P[$f] = round($P[$f], 2);
            $P['buckets'] = array_map(fn($x) => round($x, 2), $P['buckets']);
        }
        unset($P);
        $parties = array_values($parties);
        usort($parties, fn($a, $b) => [$b['maxDays'], $b['amount']] <=> [$a['maxDays'], $a['amount']]);
        $tot['buckets'] = array_map(fn($x) => round($x, 2), $tot['buckets']);
        foreach (['amount', 'overdue', 'credit'] as $f) $tot[$f] = round($tot[$f], 2);
        $tot['parties'] = count($parties);
        $ages = array_filter(array_map(fn($b) => $b['ageDays'] ?? null, array_merge(...array_map(fn($p) => array_filter($p['bills'], fn($x) => $x['amount'] > 0), $parties ?: [['bills' => []]]))), fn($x) => $x !== null);
        $amts = 0.0; $wsum = 0.0;
        foreach ($parties as $p) foreach ($p['bills'] as $b) if ($b['amount'] > 0 && $b['ageDays'] !== null) { $amts += $b['amount']; $wsum += $b['amount'] * $b['ageDays']; }
        $tot['avgDays'] = $amts > 0 ? (int) round($wsum / $amts) : null;   // amount-weighted
        $tot['maxDays'] = $ages ? max($ages) : null;
        return ['parties' => $parties, 'totals' => $tot];
    }

    private static function latest(string $side): ?array
    {
        $s = db()->prepare('SELECT * FROM `AccAgeingUpload` WHERE side=? ORDER BY createdAt DESC, id DESC LIMIT 1');
        $s->execute([$side]);
        return $s->fetch() ?: null;
    }

    private static function meta(array $up): array
    {
        return ['id' => $up['id'], 'side' => $up['side'], 'fileName' => $up['fileName'], 'asOn' => $up['asOn'], 'creditDays' => (int) $up['creditDays'], 'rowCount' => (int) $up['rowCount'],
            'skipped' => (int) $up['skipped'], 'total' => (float) $up['total'], 'uploadedByName' => $up['uploadedByName'], 'uploadedAt' => $up['createdAt']];
    }

    // ── routes ───────────────────────────────────────────────────────────

    public function show(): void
    {
        self::auth();
        $side = self::side();
        $up = self::latest($side);
        $today = date('Y-m-d');
        $other = self::latest($side === 'CUST' ? 'SUP' : 'CUST');
        $buckets = array_map(fn($b) => $b[2], self::BUCKETS);
        if (!$up) { sendSuccess(['upload' => null, 'side' => $side, 'today' => $today, 'buckets' => $buckets, 'otherSide' => $other ? self::meta($other) : null]); return; }
        sendSuccess(['upload' => self::meta($up), 'side' => $side, 'today' => $today, 'buckets' => $buckets, 'otherSide' => $other ? self::meta($other) : null] + self::work($up, $today));
    }

    public function upload(): void
    {
        $auth = self::auth();
        $side = self::side();
        $f = $_FILES['file'] ?? null;
        if (!$f || ($f['error'] ?? 1) !== UPLOAD_ERR_OK) sendError(($f['error'] ?? 0) === UPLOAD_ERR_INI_SIZE ? 'The file is too big for the server.' : 'Choose the Tally / Excel / JSON file to upload.', 400);
        $credit = (int) ($_POST['creditDays'] ?? 30);
        if ($credit < 0 || $credit > 365) $credit = 30;
        $asOn = self::date($_POST['asOn'] ?? '') ?: date('Y-m-d');
        if ($asOn > date('Y-m-d')) $asOn = date('Y-m-d');
        try {
            [$bills, $skipped] = self::clean(self::readUpload($f));
        } catch (RuntimeException $e) {
            sendError($e->getMessage(), 400);
        }
        if (!$bills) sendError('No pending bills found in this file. Check it has a party name and a pending amount on each bill row.', 400);
        if (count($bills) > 20000) sendError('This file has more than 20,000 bills — please upload one company at a time.', 400);
        $noDate = count(array_filter($bills, fn($b) => !$b['billDate'] && $b['fileDays'] === null));
        $id = gen_id();
        $total = round(array_sum(array_column($bills, 'amount')), 2);
        $s = db()->prepare('SELECT name FROM `User` WHERE id=?'); $s->execute([$auth['id']]);
        db()->prepare('INSERT INTO `AccAgeingUpload` (id, side, fileName, asOn, creditDays, rowCount, total, skipped, rowsJson, uploadedById, uploadedByName, createdAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$id, $side, mb_substr((string) $f['name'], 0, 250), $asOn, $credit, count($bills), $total, $skipped, json_encode($bills, JSON_UNESCAPED_UNICODE), $auth['id'], $s->fetchColumn() ?: null, date('Y-m-d H:i:s')]);
        // keep the last 12 uploads per side
        $old = db()->prepare('SELECT id FROM `AccAgeingUpload` WHERE side=? ORDER BY createdAt DESC, id DESC LIMIT 100 OFFSET 12'); $old->execute([$side]);
        foreach ($old->fetchAll(PDO::FETCH_COLUMN) as $o) db()->prepare('DELETE FROM `AccAgeingUpload` WHERE id=?')->execute([$o]);
        if (function_exists('log_activity')) { try { log_activity($auth['id'], 'UPLOAD', 'AccAgeing', $id, ['bills' => count($bills), 'side' => $side]); } catch (Throwable $e) {} }
        $up = self::latest($side);
        sendSuccess(['upload' => self::meta($up), 'side' => $side, 'today' => date('Y-m-d'), 'buckets' => array_map(fn($b) => $b[2], self::BUCKETS), 'noDate' => $noDate] + self::work($up, date('Y-m-d')), 'Read ' . count($bills) . ' bills');
    }

    public function clear(): void
    {
        $auth = self::auth();
        if (!in_array($auth['role'], ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTS'], true)) sendError('Not allowed.', 403);
        db()->prepare('DELETE FROM `AccAgeingUpload` WHERE side=?')->execute([self::side()]);
        sendSuccess(['cleared' => true]);
    }

    public function template(): void
    {
        self::auth();
        $w = new XlsxWriter('Outstanding bills');
        $w->addRow(['Party name', 'Bill no', 'Bill date', 'Due date', 'Bill amount', 'Pending amount', 'Overdue by days']);
        $w->addRow(['ABC Engineering Pvt Ltd', 'TMS/101/26-27', '05-10-2026', '04-11-2026', 59000, 59000, '']);
        $w->addRow(['ABC Engineering Pvt Ltd', 'TMS/118/26-27', '22-10-2026', '', 23600, 10000, '']);
        $w->addRow(['Sri Murugan Tools', 'APJ/77/26-27', '14-08-2026', '13-09-2026', 141600, 141600, '']);
        self::send($w, 'outstanding-bills-template.xlsx');
    }

    public function export(): void
    {
        self::auth();
        $side = self::side();
        $up = self::latest($side);
        if (!$up) sendError('Nothing uploaded yet.', 404);
        $d = self::work($up, date('Y-m-d'));
        $dmy = fn($v) => $v ? date('d-m-Y', strtotime($v)) : '';
        $w = new XlsxWriter('Outstanding by days');
        $w->addRow([($side === 'CUST' ? 'Customer outstanding' : 'Supplier outstanding') . ' by days — as on ' . date('d-m-Y') . ' (file: ' . $up['fileName'] . ')']);
        $w->addRow([]);
        $w->addRow(array_merge([$side === 'CUST' ? 'Customer' : 'Supplier', 'Bills', 'Outstanding', 'Overdue'], array_map(fn($b) => $b[2] . ' days', self::BUCKETS), ['Oldest bill (days)', 'Most overdue (days)']));
        foreach ($d['parties'] as $p) $w->addRow(array_merge([$p['party'], count($p['bills']), $p['amount'], $p['overdue']], $p['buckets'], [$p['maxDays'], $p['maxOverdue']]));
        $w->addRow(array_merge(['Total', $d['totals']['bills'], $d['totals']['amount'], $d['totals']['overdue']], $d['totals']['buckets'], [$d['totals']['maxDays'] ?? '', '']));
        $w->addRow([]);
        $w->addRow(['Bill-wise']);
        $w->addRow(['Party', 'Bill no', 'Bill date', 'Due date', 'Pending amount', 'Days outstanding', 'Days overdue', 'Ageing']);
        foreach ($d['parties'] as $p) foreach ($p['bills'] as $b)
            $w->addRow([$p['party'], $b['billNo'], $dmy($b['billDate']), $dmy($b['dueUsed']) . ($b['dueGuessed'] ? ' *' : ''), $b['amount'], $b['ageDays'] ?? '', $b['overdueDays'] ?? '', $b['bucket'] === null ? '' : self::BUCKETS[$b['bucket']][2] . ' days']);
        $w->addRow([]);
        $w->addRow(['* due date not in the file — bill date + ' . $up['creditDays'] . ' days credit']);
        self::send($w, ($side === 'CUST' ? 'customer' : 'supplier') . '-outstanding-days-' . date('Y-m-d') . '.xlsx');
    }

    private static function send(XlsxWriter $w, string $name): void
    {
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="' . $name . '"');
        echo $w->output(); exit;
    }
}
