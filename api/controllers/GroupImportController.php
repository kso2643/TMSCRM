<?php
/**
 * Excel upload of Orders and Quotations (v11.67) — one row per ITEM; rows with the same
 * Order no. / Quotation no. become one order / quotation (blank no. → same customer + date + company).
 *
 * Same routes and answers as the other page uploads (BulkImportController), so the same
 * "⬇ Template / ⬆ Upload Excel" buttons and check-first screen work:
 *   GET  /api/bulk/orders|quotations/template
 *   POST /api/bulk/orders|quotations/import[?save=1]
 */
class GroupImportController
{
    private const MAX_ROWS = 3000;

    private static function pages(): array
    {
        return [
            'orders' => [
                'title' => 'Orders', 'file' => 'orders-template.xlsx',
                'help' => 'One row per item. Rows with the same Order no. become one order (leave Order no. blank and rows with the same customer, date and company become one order). Use it for old orders: a line with a Supplied date is marked supplied (old orders never take stock out). New item codes wait for a Manager / Admin to confirm the code, as with typed orders. Invoices are not created — add them on the order if needed.',
                'cols' => [
                    ['no', 'Order no.', 0, 'text', 'OLD-2025-014', 'Same number on every item row of one order; blank = a new number is given'],
                    ['date', 'Order date', 1, 'date', '12-08-2025'],
                    ['customer', 'Customer', 1, 'customer', 'Velavan Industries', 'Exact name as on the Customers page'],
                    ['firm', 'Company', 0, 'enum', 'TMS', 'options' => ['TMS' => 'TMS', 'APJ' => 'APJ']],
                    ['po', 'Customer PO no.', 0, 'text', 'PO/4471'],
                    ['engineer', 'Sales engineer', 0, 'user', 'raj@tms.com', 'blank = you (Admins can give it to an engineer)'],
                    ['itemCode', 'Item code', 0, 'text', 'ZE-6D-4F'],
                    ['product', 'Product / description', 1, 'text', '6 mm 4 flute end mill'],
                    ['brand', 'Brand', 0, 'text', 'Zecha'],
                    ['qty', 'Qty', 1, 'number', '10'],
                    ['unit', 'Unit', 0, 'text', 'Nos'],
                    ['rate', 'Rate', 0, 'number', '1450', 'Net rate per unit (₹)'],
                    ['supplied', 'Supplied date', 0, 'date', '20-08-2025', 'filled = this item was supplied on that date'],
                    ['notes', 'Notes', 0, 'text', ''],
                ],
            ],
            'quotations' => [
                'title' => 'Quotations', 'file' => 'quotations-template.xlsx',
                'help' => 'One row per item. Rows with the same Quotation no. become one quotation (blank = rows with the same customer, date and company become one, and the next number is given). An old number already in the CRM is refused. The brand is written after the description ("… — Zecha") so the dashboard can count it.',
                'cols' => [
                    ['no', 'Quotation no.', 0, 'text', 'TMS/2025/0412-RK', 'Same number on every item row of one quotation; blank = next number'],
                    ['date', 'Quotation date', 1, 'date', '05-09-2025'],
                    ['customer', 'Customer', 1, 'customer', 'Velavan Industries', 'Exact name as on the Customers page'],
                    ['firm', 'Company', 1, 'enum', 'TMS', 'options' => ['TMS' => 'TMS', 'APJ' => 'APJ']],
                    ['engineer', 'Sales engineer', 0, 'user', 'raj@tms.com', 'blank = you (Admins can give it to an engineer)'],
                    ['attn', 'Kind attn', 0, 'text', 'Mr. Kumar'],
                    ['subject', 'Subject', 0, 'text', 'Offer for end mills'],
                    ['itemCode', 'Item code', 0, 'text', 'ZE-6D-4F'],
                    ['product', 'Product / description', 1, 'text', '6 mm 4 flute end mill'],
                    ['brand', 'Brand', 0, 'text', 'Zecha'],
                    ['qty', 'Qty', 1, 'number', '10'],
                    ['unit', 'Unit', 0, 'text', 'Nos'],
                    ['rate', 'Rate', 1, 'number', '1600', 'List price per unit (₹)'],
                    ['disc', 'Disc %', 0, 'number', '10'],
                    ['delivery', 'Delivery / lead time', 0, 'text', '2 weeks'],
                    ['notes', 'Item notes', 0, 'text', ''],
                    ['payment', 'Payment terms', 0, 'text', '30 days'],
                    ['validity', 'Validity', 0, 'text', '15 Days'],
                ],
            ],
        ];
    }

    public static function allowed(array $a): array { return ['orders' => 'Orders', 'quotations' => 'Quotations']; }

    private static function page(string $key): array
    {
        $p = self::pages()[$key] ?? null;
        if (!$p) sendError('No Excel upload for this page.', 404);
        if ($key === 'orders') new OrderController(); else new QuotationController();
        return $p;
    }
    private static function norm(string $s): string { return preg_replace('/[^a-z0-9]/', '', strtolower($s)); }

    public function template(string $key): void
    {
        authenticate();
        $p = self::page($key);
        $wb = new StyledXlsxWriter();
        $sh = $wb->addSheet($p['title']);
        $wb->setWidths($sh, array_map(fn($c) => max(13, min(34, mb_strlen($c[1]) + 6, mb_strlen((string) $c[4]) + 4)), $p['cols']));
        $wb->addRow($sh, array_map(fn($c) => $c[1] . ($c[2] ? ' *' : ''), $p['cols']), 'header', 30);
        $wb->freeze($sh, 1);
        $hs = $wb->addSheet('How to fill');
        $wb->setWidths($hs, [26, 12, 30, 70]);
        $wb->addRow($hs, [$p['title'] . ' — how to fill'], 'header');
        $wb->addRow($hs, [$p['help']]);
        $wb->addRow($hs, ['One row per ITEM, from row 2. Two items of one ' . rtrim(strtolower($p['title']), 's') . ' = two rows with the same number (customer, date, company repeated). Columns marked * must be filled.']);
        $wb->addRow($hs, ['']);
        $wb->addRow($hs, ['Column', 'Required', 'Example', 'What to write'], 'header');
        foreach ($p['cols'] as $c) {
            $fmt = match ($c[3]) { 'date' => 'Date: 25-11-2026 (or an Excel date)', 'number' => 'Number', 'user' => 'E-mail, employee ID or name of a CRM user',
                'customer' => 'Customer name exactly as on the Customers page', 'enum' => 'One of: ' . implode(' / ', array_values($c['options'])), default => 'Text' };
            $wb->addRow($hs, [$c[1], $c[2] ? 'Yes' : '', (string) $c[4], trim($fmt . (is_string($c[5] ?? null) ? ' — ' . $c[5] : ''))]);
        }
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="' . $p['file'] . '"');
        echo $wb->output(); exit;
    }

    private static function readRows(array $f): array
    {
        $name = strtolower((string) ($f['name'] ?? ''));
        if (str_ends_with($name, '.csv')) {
            $rows = []; if (($fh = fopen($f['tmp_name'], 'r')) !== false) { while (($r = fgetcsv($fh)) !== false) $rows[] = $r; fclose($fh); }
            if ($rows && isset($rows[0][0])) $rows[0][0] = preg_replace('/^\xEF\xBB\xBF/', '', (string) $rows[0][0]);
            return $rows;
        }
        if (!str_ends_with($name, '.xlsx')) sendError('Upload the filled template as .xlsx (or .csv).', 400);
        try { return XlsxReader::readFirstSheetRows($f['tmp_name']); } catch (Throwable $e) { sendError('Could not read the Excel file: ' . $e->getMessage(), 400); }
        return [];
    }

    private static function date($v): ?string
    {
        $v = trim((string) $v); if ($v === '') return null;
        if (is_numeric($v) && (float) $v > 20000 && (float) $v < 80000) return gmdate('Y-m-d', (int) round(((float) $v - 25569) * 86400));
        if (preg_match('~^(\d{4})-(\d{1,2})-(\d{1,2})~', $v, $m)) return checkdate((int) $m[2], (int) $m[3], (int) $m[1]) ? sprintf('%04d-%02d-%02d', $m[1], $m[2], $m[3]) : null;
        if (preg_match('~^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$~', $v, $m)) { $y = (int) $m[3]; if ($y < 100) $y += 2000; return checkdate((int) $m[2], (int) $m[1], $y) ? sprintf('%04d-%02d-%02d', $y, $m[2], $m[1]) : null; }
        if (preg_match('~^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s,-]+(\d{2,4})$~', $v, $m)) { $t = strtotime("$m[1] $m[2] " . ((int) $m[3] < 100 ? 2000 + (int) $m[3] : $m[3])); return $t ? date('Y-m-d', $t) : null; }
        return null;
    }
    private static function num($v): ?float { $v = str_replace([',', '₹', ' ', '%'], '', trim((string) $v)); return $v === '' ? null : (is_numeric($v) ? (float) $v : NAN); }

    public function import(string $key): void
    {
        $a = authenticate();
        $p = self::page($key);
        $admin = is_admin_tier($a['role']);
        $f = $_FILES['file'] ?? null;
        if (!$f || $f['error'] !== UPLOAD_ERR_OK) sendError('Choose the filled Excel file.', 400);
        $rows = self::readRows($f);
        $best = -1; $hdr = 0; $map = [];
        foreach (array_slice($rows, 0, 10, true) as $i => $r) {
            $m = [];
            foreach ((array) $r as $ci => $cell) { $n = self::norm((string) $cell); if ($n === '') continue; foreach ($p['cols'] as $c) if (!isset($m[$c[0]]) && $n === self::norm($c[1])) $m[$c[0]] = $ci; }
            if (count($m) > $best) { $best = count($m); $hdr = $i; $map = $m; }
        }
        $missing = array_values(array_map(fn($c) => $c[1], array_filter($p['cols'], fn($c) => $c[2] && !isset($map[$c[0]]))));
        if ($best < 2) sendError('This is not the ' . $p['title'] . ' template — download the template and fill that.', 400);
        if ($missing) sendError('These columns are missing in the heading row: ' . implode(', ', $missing) . '.', 400);
        $data = array_slice($rows, $hdr + 1, null, true);
        if (count($data) > self::MAX_ROWS) sendError('Up to ' . self::MAX_ROWS . ' rows at a time.', 400);
        // lookups
        $cust = []; foreach (db()->query('SELECT id, companyName, createdById FROM `Customer` WHERE isActive=1')->fetchAll() as $c) $cust[mb_strtolower(trim($c['companyName']))] = $c;
        $users = db()->query('SELECT id, name, email, employeeCode FROM `User` WHERE isActive=1')->fetchAll();
        $user = function ($v) use ($users) {
            $v = mb_strtolower(trim((string) $v)); if ($v === '') return null;
            foreach ($users as $u) if ($v === mb_strtolower((string) $u['email']) || $v === mb_strtolower((string) $u['employeeCode']) || $v === mb_strtolower((string) $u['name'])) return $u['id'];
            return false;
        };
        // rows → groups
        $groups = [];
        foreach ($data as $i => $r) {
            $g = fn($k) => isset($map[$k]) ? trim((string) ($r[$map[$k]] ?? '')) : '';
            $cells = array_map(fn($ci) => trim((string) ($r[$ci] ?? '')), $map);
            if (implode('', $cells) === '') continue;
            $line = $i + 1; $errs = [];
            $date = self::date($g('date')); if (!$date) $errs[] = 'date missing or not a date';
            elseif ($date > date('Y-m-d')) $errs[] = 'the date is in the future';
            $cn = $g('customer'); $c = $cust[mb_strtolower($cn)] ?? null; if (!$c) $errs[] = $cn === '' ? 'customer missing' : 'customer "' . $cn . '" is not on the Customers page';
            $firm = strtoupper($g('firm')) ?: 'TMS'; if (!in_array($firm, ['TMS', 'APJ'], true)) $errs[] = 'Company must be TMS or APJ';
            $eng = $user($g('engineer')); if ($eng === false) { $errs[] = 'no CRM user "' . $g('engineer') . '"'; $eng = null; }
            if ($eng && $eng !== $a['id'] && !$admin) $errs[] = 'only Admins can give it to another engineer';
            $qty = self::num($g('qty')); if ($qty === null || is_nan($qty) || $qty <= 0) $errs[] = 'Qty must be a number more than 0';
            $rate = self::num($g('rate')); if ($rate !== null && (is_nan($rate) || $rate < 0)) $errs[] = 'Rate must be a number';
            if ($key === 'quotations' && $rate === null) $errs[] = 'Rate is required';
            $disc = $key === 'quotations' ? self::num($g('disc')) : null; if ($disc !== null && (is_nan($disc) || $disc < 0 || $disc > 100)) $errs[] = 'Disc % must be 0–100';
            if ($g('product') === '') $errs[] = 'Product / description missing';
            $sup = $key === 'orders' ? self::date($g('supplied')) : null; if ($key === 'orders' && $g('supplied') !== '' && !$sup) $errs[] = 'Supplied date is not a date';
            $no = $g('no');
            $gk = $no !== '' ? 'N|' . mb_strtolower($no) : 'K|' . mb_strtolower($cn) . '|' . $date . '|' . $firm;
            $groups[$gk] = $groups[$gk] ?? ['no' => $no, 'first' => $line, 'lines' => [], 'errs' => [], 'head' => null];
            $G = &$groups[$gk];
            $head = ['date' => $date, 'customer' => $c['id'] ?? null, 'customerName' => $cn, 'firm' => $firm, 'engineer' => $eng ?: ($admin && $c ? ($c['createdById'] ?: $a['id']) : $a['id'])];
            if ($G['head'] === null) $G['head'] = $head + ['po' => $g('po'), 'attn' => $g('attn'), 'subject' => $g('subject'), 'payment' => $g('payment'), 'validity' => $g('validity'), 'notes' => $key === 'orders' ? $g('notes') : ''];
            elseif ($no !== '' && ($G['head']['customer'] !== $head['customer'] || $G['head']['firm'] !== $firm)) $errs[] = 'row ' . $G['first'] . ' has the same number but another customer / company';
            foreach ($errs as $e) $G['errs'][] = 'row ' . $line . ': ' . $e;
            $G['lines'][] = ['itemCode' => $g('itemCode'), 'productName' => $g('product'), 'brand' => $g('brand'), 'quantity' => $qty, 'unit' => $g('unit'), 'unitPrice' => $rate, 'discount' => $disc,
                'delivery' => $g('delivery'), 'notes' => $key === 'quotations' ? $g('notes') : '', 'supplied' => $sup];
            unset($G);
        }
        // already in the CRM?
        foreach ($groups as &$G) {
            if ($G['no'] === '') continue;
            $s = db()->prepare($key === 'orders' ? 'SELECT 1 FROM `CustomerOrder` WHERE orderNo=?' : 'SELECT 1 FROM `Quotation` WHERE quotationNumber=?');
            $s->execute([$G['no']]);
            if ($s->fetch()) $G['errs'][] = ($key === 'orders' ? 'order' : 'quotation') . ' ' . $G['no'] . ' is already in the CRM';
        }
        unset($G);
        $out = []; $counts = ['new' => 0, 'update' => 0, 'same' => 0, 'error' => 0];
        foreach ($groups as $G) {
            $val = array_sum(array_map(fn($l) => (float) $l['quantity'] * (float) $l['unitPrice'] * (1 - (float) $l['discount'] / 100), $G['lines']));
            $label = ($G['no'] ?: 'new no.') . ' · ' . ($G['head']['customerName'] ?: '—') . ' · ' . count($G['lines']) . ' item' . (count($G['lines']) === 1 ? '' : 's') . ' · ₹' . number_format($val, 0);
            if ($G['errs']) { $counts['error']++; $out[] = ['row' => $G['first'], 'action' => 'error', 'label' => $label, 'errors' => $G['errs']]; }
            else { $counts['new']++; $out[] = ['row' => $G['first'], 'action' => 'new', 'label' => $label]; }
        }
        $save = (bool) qp('save');
        if ($save) {
            if ($counts['error']) sendError('Fix the rows with problems first — nothing was saved.', 400, ['rows' => $out, 'counts' => $counts]);
            $pdo = db(); $pdo->beginTransaction();
            try {
                foreach ($groups as $G) {
                    $h = $G['head'];
                    if ($key === 'orders') {
                        (new OrderController())->insertImported([
                            'customerId' => $h['customer'], 'firm' => $h['firm'], 'engineerId' => $h['engineer'], 'orderDate' => $h['date'], 'orderNo' => $G['no'], 'poNumber' => $h['po'],
                            'notes' => $h['notes'], 'verbalDetails' => 'Uploaded from Excel' . ($G['no'] ? ' (' . $G['no'] . ')' : ''),
                            'items' => array_map(fn($l) => ['itemCode' => $l['itemCode'], 'productName' => $l['productName'], 'brand' => $l['brand'], 'quantity' => $l['quantity'], 'unit' => $l['unit'], 'unitPrice' => $l['unitPrice']], $G['lines']),
                            'supplied' => array_column($G['lines'], 'supplied'),
                        ], $a);
                    } else {
                        (new QuotationController())->insertQuotation([
                            'customerId' => $h['customer'], 'company' => $h['firm'], 'quotationNumber' => $G['no'], 'quotationDate' => $h['date'], 'kindAttn' => $h['attn'], 'subject' => $h['subject'],
                            'paymentTerms' => $h['payment'], 'validity' => $h['validity'], 'toName' => $h['customerName'],
                            'signCompany' => $h['firm'] === 'APJ' ? 'APJ Technologies Private Limited' : 'Tulips Machining Solutions',
                            'signName' => (string) (array_values(array_filter($users, fn($u) => $u['id'] === $h['engineer']))[0]['name'] ?? ''),
                            'items' => array_map(fn($l) => ['itemCode' => $l['itemCode'], 'productName' => $l['productName'],
                                'description' => $l['productName'] . ($l['brand'] !== '' && stripos($l['productName'], $l['brand']) === false ? ' — ' . $l['brand'] : ''),
                                'quantity' => $l['quantity'], 'unit' => $l['unit'] ?: 'PCS', 'unitPrice' => $l['unitPrice'], 'discount' => $l['discount'] ?? 0, 'delivery' => $l['delivery'], 'notes' => $l['notes']], $G['lines']),
                        ], ['id' => $h['engineer']] + $a);   // the engineer's quotation — their initials in the new number
                    }
                }
                $pdo->commit();
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                sendError('Could not save — nothing was saved: ' . $e->getMessage(), 400);
            }
            log_activity($a['id'], 'BULK_IMPORT', $key === 'orders' ? 'CustomerOrder' : 'Quotation', null, ['page' => $key, 'new' => $counts['new']]);
        }
        sendSuccess(['rows' => $out, 'counts' => $counts, 'saved' => $save, 'title' => $p['title']],
            $save ? $counts['new'] . ' ' . strtolower($p['title']) . ' added' : 'Checked — nothing saved yet');
    }
}
