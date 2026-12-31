<?php
/**
 * Quotation e-mails (v11.52) — TMS and APJ.
 *
 * Anyone who can see a quotation drafts the mail (To / CC / subject / text — all editable,
 * pre-filled with the company's wording), picks catalogues to attach, and sends it for
 * approval. A Super Admin, Admin or Manager checks it (can still edit), then "Approve & send"
 * — the server e-mails it with the quotation PDF and the catalogues. Or rejects it with a note.
 * Two kinds: QUOTATION (the offer) and CONFIRMATION (order / quotation confirmation).
 *
 *   GET  /api/quote-mail/draft?quotationId=&kind=      pre-filled draft + catalogue list
 *   GET  /api/quote-mail?quotationId=&status=           mails (approvers: all; others: their own)
 *   POST /api/quote-mail                                 save + send for approval (approvers may "sendNow")
 *   PUT  /api/quote-mail/:id                             edit (requester while not sent; approvers)
 *   POST /api/quote-mail/:id/approve                     approve + send now
 *   POST /api/quote-mail/:id/reject  { note }
 *   GET  /api/quote-mail/templates  PUT /api/quote-mail/templates   default wording per company / kind (approvers)
 */
class QuoteMailController
{
    public const APPROVERS = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];
    public const KINDS = ['QUOTATION' => 'Quotation', 'CONFIRMATION' => 'Quotation confirmation'];
    private const MAX_ATTACH = 20 * 1024 * 1024;

    public function __construct()
    {
        ensure_schema(['QuoteMail' => ['create' => "CREATE TABLE IF NOT EXISTS `QuoteMail` (
  `id` VARCHAR(30) NOT NULL, `quotationId` VARCHAR(30) NOT NULL, `kind` VARCHAR(14) NOT NULL DEFAULT 'QUOTATION', `company` VARCHAR(10) NOT NULL DEFAULT 'TMS',
  `toEmails` VARCHAR(1000) NOT NULL, `ccEmails` VARCHAR(1000) NULL, `subject` VARCHAR(300) NOT NULL, `body` MEDIUMTEXT NOT NULL,
  `attachPdf` TINYINT(1) NOT NULL DEFAULT 1, `catalogueIds` TEXT NULL,
  `status` VARCHAR(10) NOT NULL DEFAULT 'PENDING', `requestedById` VARCHAR(30) NULL, `reviewedById` VARCHAR(30) NULL, `reviewedAt` DATETIME NULL,
  `reviewNote` VARCHAR(500) NULL, `sentAt` DATETIME NULL, `sendError` VARCHAR(500) NULL, `driver` VARCHAR(8) NULL,
  `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`), KEY `QuoteMail_q` (`quotationId`), KEY `QuoteMail_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci", 'columns' => ['extraFiles' => 'TEXT NULL']],
            // v11.95: photos / files the person adds to the mail (besides the quotation PDF and catalogues)
            'QuoteMailFile' => ['create' => "CREATE TABLE IF NOT EXISTS `QuoteMailFile` (
  `id` VARCHAR(30) NOT NULL, `quotationId` VARCHAR(30) NOT NULL, `fileName` VARCHAR(255) NOT NULL, `storedName` VARCHAR(120) NOT NULL,
  `mime` VARCHAR(120) NULL, `size` INT NOT NULL DEFAULT 0, `uploadedById` VARCHAR(30) NULL, `createdAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`), KEY `QuoteMailFile_q` (`quotationId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"]], 'Quotation e-mails');
        new AppSettingsController();
        new CatalogController();
    }

    private static function isApprover(array $a): bool { return in_array($a['role'], self::APPROVERS, true); }

    // ── v11.95: photos / files added to a mail ───────────────────────────
    private const EXTRA_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'txt', 'zip', 'dwg', 'dxf', 'step', 'stp', 'igs', 'iges'];
    private const EXTRA_MAX = 10 * 1024 * 1024;
    private static function extraPath(string $stored): string { return UPLOADS_PATH . '/quote-mail/' . basename($stored); }
    private static function extraFiles(array $ids): array
    {
        if (!$ids) return [];
        $in = implode(',', array_fill(0, count($ids), '?'));
        $s = db()->prepare("SELECT id, quotationId, fileName, storedName, mime, size FROM `QuoteMailFile` WHERE id IN ($in)"); $s->execute(array_values($ids));
        $by = []; foreach ($s->fetchAll() as $r) { $r['size'] = (int) $r['size']; $by[$r['id']] = $r; }
        return array_values(array_filter(array_map(fn($i) => $by[$i] ?? null, $ids)));
    }
    // POST /api/quote-mail/upload  (multipart: quotationId, file — or files[])  → the stored files
    public function upload(): void
    {
        $a = authenticate();
        $q = self::quotation((string) ($_POST['quotationId'] ?? ''));
        if (!self::canSee($a, $q)) sendError('Access denied.', 403);
        $list = [];
        if (!empty($_FILES['file']) && is_array($_FILES['file']['name'] ?? null) === false) $list[] = $_FILES['file'];
        if (!empty($_FILES['files']) && is_array($_FILES['files']['name'] ?? null))
            foreach ($_FILES['files']['name'] as $k => $n) $list[] = ['name' => $n, 'tmp_name' => $_FILES['files']['tmp_name'][$k], 'error' => $_FILES['files']['error'][$k], 'size' => $_FILES['files']['size'][$k], 'type' => $_FILES['files']['type'][$k]];
        if (!$list) sendError('Choose a photo or file to add.', 400);
        $dir = UPLOADS_PATH . '/quote-mail';
        if (!is_dir($dir)) @mkdir($dir, 0755, true);
        $out = [];
        foreach ($list as $f) {
            if (($f['error'] ?? 1) !== UPLOAD_ERR_OK) sendError('The file "' . ($f['name'] ?? '') . '" could not be uploaded (too big for the server?).', 400);
            $name = trim((string) preg_replace('#[\\\\/:*?"<>|\x00-\x1f]+#u', '_', (string) $f['name'])) ?: 'file';
            $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
            if (!in_array($ext, self::EXTRA_EXT, true)) sendError('"' . $name . '" — this kind of file cannot be attached (photos, PDF, Word, Excel, PowerPoint, drawings, zip are fine).', 400);
            if ((int) $f['size'] > self::EXTRA_MAX) sendError('"' . $name . '" is bigger than 10 MB.', 400);
            $id = gen_id(); $stored = $id . '.' . $ext;
            if (!(@move_uploaded_file($f['tmp_name'], "$dir/$stored") || @rename($f['tmp_name'], "$dir/$stored"))) sendError('Could not save the file on the server.', 500);
            $mime = function_exists('mime_content_type') ? (mime_content_type("$dir/$stored") ?: null) : null;
            if ($ext === 'pdf') $mime = 'application/pdf';
            db()->prepare('INSERT INTO `QuoteMailFile` (id,quotationId,fileName,storedName,mime,size,uploadedById,createdAt) VALUES (?,?,?,?,?,?,?,?)')
                ->execute([$id, $q['id'], mb_substr($name, 0, 255), $stored, $mime, (int) filesize("$dir/$stored"), $a['id'], now_sql()]);
            $out[] = ['id' => $id, 'fileName' => $name, 'mime' => $mime, 'size' => (int) filesize("$dir/$stored")];
        }
        sendSuccess(['files' => $out], count($out) === 1 ? 'Added ' . $out[0]['fileName'] : 'Added ' . count($out) . ' files', 201);
    }
    // GET /api/quote-mail/upload/:id — the file (thumbnail / download)
    public function uploaded(string $id): void
    {
        $a = authenticate();
        $s = db()->prepare('SELECT * FROM `QuoteMailFile` WHERE id=?'); $s->execute([$id]);
        $f = $s->fetch();
        if (!$f) sendError('File not found.', 404);
        if (!self::canSee($a, self::quotation($f['quotationId']))) sendError('Access denied.', 403);
        $path = self::extraPath($f['storedName']);
        if (!is_file($path)) sendError('File missing on the server.', 404);
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: ' . ($f['mime'] ?: 'application/octet-stream'));
        header('Content-Disposition: inline; filename="' . str_replace('"', '', $f['fileName']) . '"');
        header('Content-Length: ' . filesize($path));
        readfile($path); exit;
    }

    private static function quotation(string $id): array
    {
        $s = db()->prepare('SELECT q.*, c.companyName, c.contactPerson, c.email AS c_email, u.name AS u_name, u.email AS u_email, u.phone AS u_phone, u.designation AS u_designation
            FROM `Quotation` q LEFT JOIN `Customer` c ON c.id=q.customerId LEFT JOIN `User` u ON u.id=q.userId WHERE q.id=?');
        $s->execute([$id]);
        $q = $s->fetch();
        if (!$q) sendError('Quotation not found.', 404);
        return $q;
    }

    private static function canSee(array $a, array $q): bool
    {
        return self::isApprover($a) || $q['userId'] === $a['id'] || in_array($a['role'], ['SALES_ENGINEER', 'SALES', 'ACCOUNTS'], true);
    }

    // ── wording ─────────────────────────────────────────────────────────
    private static function defaults(): array
    {
        // v11.54: the company's own wording (same for TMS and APJ, the company name changes);
        // the subject is the quotation's own subject.
        $q = "Kind Attn: {attn}\n\nDear Sir,\n\nGreetings From {COMPANY}….!\n\n"
           . "We thank you for your valuable enquiry given to us for {quotationSubject}\n\n"
           . "Kindly find the attached best final offer for the same.\n\n"
           . "Request you to kindly confirm us your valuable feedback at the earliest.\n\n"
           . "Please do not hesitate to contact us, in case of any doubts{catalogueLine}\n\n{regards}"; // the sales person's regards (v11.58), no company signature
        $c = "Kind Attn: {attn}\n\nDear Sir,\n\nGreetings From {COMPANY}….!\n\n"
           . "We thank you for your valuable order confirmation given to us for {quotationSubject}\n\n"
           . "Kindly find the attached order confirmation for the same (our offer ref. {quotationNo}).\n\n"
           . "We will process your order at the earliest and keep you informed about the delivery.\n\n"
           . "Please do not hesitate to contact us, in case of any doubts{catalogueLine}\n\n{regards}";
        $out = [];
        foreach (['TMS', 'APJ'] as $co) $out[$co] = [
            'QUOTATION' => ['subject' => '{quotationSubject}', 'body' => $q],
            'CONFIRMATION' => ['subject' => 'Order confirmation — {quotationSubject}', 'body' => $c],
        ];
        return $out;
    }

    private static function templates(): array
    {
        $s = db()->prepare("SELECT v FROM `AppSetting` WHERE k='qmail-tpl'"); $s->execute();
        $saved = json_decode((string) $s->fetchColumn(), true) ?: [];
        $d = self::defaults();
        foreach ($d as $co => $kinds) foreach ($kinds as $k => $t) {
            $d[$co][$k]['cc'] = (string) ($saved[$co][$k]['cc'] ?? '');   // v11.80: CC addresses kept with the wording
            if (!empty($saved[$co][$k]['body'])) $d[$co][$k] = ['subject' => (string) ($saved[$co][$k]['subject'] ?? $t['subject']), 'body' => (string) $saved[$co][$k]['body'], 'cc' => $d[$co][$k]['cc']];
        }
        return $d;
    }

    private static function fill(string $t, array $q): string
    {
        $v = self::values($q);
        if (($v['{signDesignation}'] ?? '') === '') $t = str_replace("{signDesignation}\n", '', $t);
        return trim(preg_replace("/\n{3,}/", "\n\n", strtr($t, $v)));
    }

    /** placeholder → this quotation's value */
    private static function values(array $q): array
    {
        $co = in_array($q['company'], ['TMS', 'APJ'], true) ? $q['company'] : 'TMS';
        $p = PurchaseOrderController::profile($co);
        $d = $q['quotationDate'] ?: substr((string) $q['createdAt'], 0, 10);
        $total = (float) $q['totalAmount'];
        if ($total <= 0) {
            $s = db()->prepare('SELECT COALESCE(SUM(COALESCE(NULLIF(totalPrice,0), quantity*unitPrice*(1-COALESCE(discount,0)/100))),0) FROM `QuotationItem` WHERE quotationId=?');
            $s->execute([$q['id']]);
            $total = (float) $s->fetchColumn();
        }
        $v = [
            '{attn}' => trim((string) ($q['kindAttn'] ?: ($q['contactPerson'] ?: ($q['toName'] ?: ($q['companyName'] ?: 'Sir / Madam'))))),
            '{customer}' => (string) ($q['toName'] ?: $q['companyName']),
            '{company}' => (string) ($p['name'] ?? $co), '{COMPANY}' => mb_strtoupper((string) ($p['name'] ?? $co)),
            '{quotationSubject}' => trim((string) ($q['subject'] ?? '')) !== '' ? trim((string) $q['subject']) : 'Quotation ' . $q['quotationNumber'], '{companyPhone}' => (string) ($p['phone'] ?? ''), '{companyEmail}' => (string) ($p['email'] ?? ''),
            '{quotationNo}' => (string) $q['quotationNumber'], '{date}' => $d ? date('d-m-Y', strtotime($d)) : '',
            '{enquiryRef}' => $q['enquiryRef'] ? ' (your ref: ' . $q['enquiryRef'] . ')' : '',
            '{subjectLine}' => $q['subject'] ? ' for ' . $q['subject'] : '',
            '{total}' => number_format($total, 2), '{validity}' => (string) ($q['validity'] ?: '30 days'),
            '{signName}' => (string) ($q['signName'] ?: $q['u_name']), '{signDesignation}' => (string) ($q['signDesignation'] ?? ''),
            '{salesName}' => (string) ($q['u_name'] ?? ''), '{salesPhone}' => (string) ($q['u_phone'] ?? ''),
            '{salesDesignation}' => (string) ($q['u_designation'] ?? ''), '{salesEmail}' => (string) ($q['u_email'] ?? ''),
            '{regards}' => self::regards($q, (string) ($p['name'] ?? $co)),
        ];
        return $v;
    }

    /**
     * v11.80: text written for one quotation → standard wording: this customer's name, Kind Attn, quotation
     * no. / subject, date, total and the sales person's regards go back to their {placeholders}, so the
     * saved wording fills in correctly for every other quotation.
     */
    private static function unfill(string $t, array $q): string
    {
        $v = self::values($q);
        $t = str_replace("\r", '', $t);
        $t = preg_replace('/^(Kind\s*Attn\s*:\s*).+$/mi', '$1{attn}', $t, 1);
        $map = [];
        foreach (['{regards}', '{quotationSubject}', '{quotationNo}', '{customer}', '{attn}', '{COMPANY}', '{company}', '{date}', '{total}', '{salesEmail}', '{salesPhone}'] as $k) {
            $val = trim((string) ($v[$k] ?? ''));
            if (mb_strlen($val) < 3 || isset($map[$val])) continue;
            $map[$val] = $k;
        }
        return strtr($t, $map);   // longest text first
    }

    /** "Thanks & Regards," + the sales person who made the quotation: name, designation, mobile, e-mail, company. */
    private static function regards(array $q, string $company): string
    {
        $lines = ['Thanks & Regards,', trim((string) ($q['u_name'] ?? ''))];
        if (trim((string) ($q['u_designation'] ?? '')) !== '') $lines[] = trim((string) $q['u_designation']);
        if (trim((string) ($q['u_phone'] ?? '')) !== '') $lines[] = 'Mobile: ' . trim((string) $q['u_phone']);
        if (trim((string) ($q['u_email'] ?? '')) !== '') $lines[] = 'E-mail: ' . trim((string) $q['u_email']);
        $lines[] = mb_strtoupper($company);
        return implode("\n", array_filter($lines, fn($l) => $l !== ''));
    }

    /** active staff who can sign a quotation mail */
    private static function senders(): array
    {
        try {
            $rows = db()->query("SELECT id, name, role, designation, phone, email FROM `User` WHERE isActive=1 AND (deletedAt IS NULL) AND role IN ('SUPER_ADMIN','ADMIN','MANAGER','SALES_ENGINEER','SALES','ACCOUNTS') ORDER BY name")->fetchAll();
        } catch (Throwable $e) {
            $rows = db()->query("SELECT id, name, role, designation, phone, email FROM `User` WHERE isActive=1 ORDER BY name")->fetchAll();
        }
        return array_map(fn($r) => ['id' => $r['id'], 'name' => (string) $r['name'], 'role' => $r['role'], 'designation' => (string) ($r['designation'] ?? ''), 'phone' => (string) ($r['phone'] ?? ''), 'email' => (string) ($r['email'] ?? '')], $rows);
    }

    private static function catalogues(): array
    {
        $rows = db()->query("SELECT id, title, brand, brands, docType, fileName, storedName, linkUrl, size FROM `ProductCatalogueFile` ORDER BY brand, title")->fetchAll();
        return array_map(fn($r) => ['id' => $r['id'], 'title' => $r['title'], 'brand' => $r['brands'] ?: $r['brand'], 'docType' => $r['docType'] ?: 'CATALOGUE',
            'isLink' => $r['storedName'] === '' && $r['linkUrl'], 'linkUrl' => $r['linkUrl'], 'size' => (int) $r['size'], 'fileName' => $r['fileName']], $rows);
    }

    // GET /api/quote-mail/draft?quotationId=&kind=
    public function draft(): void
    {
        $a = authenticate();
        $q = self::quotation((string) qp('quotationId'));
        if (!self::canSee($a, $q)) sendError('Access denied.', 403);
        $kind = strtoupper((string) qp('kind', 'QUOTATION'));
        if (!isset(self::KINDS[$kind])) $kind = 'QUOTATION';
        $co = in_array($q['company'], ['TMS', 'APJ'], true) ? $q['company'] : 'TMS';
        $t = self::templates()[$co][$kind];
        $body = str_replace("{catalogueLine}\n", '', str_replace('{catalogueLine}', '', $t['body'])); // attachments are listed when it is sent
        if (strpos($body, '{regards}') === false && stripos($body, 'regards') === false) $body = rtrim($body) . "\n\n{regards}";   // saved wording from before v11.58
        // v11.80: the CC addresses saved with the standard wording + my own
        $cc = implode(', ', Mailer::list(trim($t['cc'] . ', ' . (string) ($a['email'] ?? ''), ', ')));
        $recent = [];
        try {
            $rs = db()->prepare("SELECT ccEmails, toEmails FROM `QuoteMail` WHERE company=? ORDER BY createdAt DESC LIMIT 200"); $rs->execute([$co]);
            foreach ($rs->fetchAll() as $r) foreach (Mailer::list((string) $r['ccEmails']) as $e) $recent[$e] = ($recent[$e] ?? 0) + 1;
        } catch (Throwable $e) {}
        foreach (self::templates()[$co] as $tt) foreach (Mailer::list((string) ($tt['cc'] ?? '')) as $e) $recent[$e] = ($recent[$e] ?? 0) + 1;
        arsort($recent);
        sendSuccess([
            'recentCc' => array_slice(array_keys($recent), 0, 30), 'standardCc' => $t['cc'], 'logo' => self::logoFile($co) ? true : false,
            // v11.86: "Regards from" — anyone can be the person signing the mail (their name, designation, mobile, e-mail)
            'senders' => self::senders(), 'senderId' => $q['userId'], 'companyName' => mb_strtoupper((string) (PurchaseOrderController::profile($co)['name'] ?? $co)),
            'draft' => ['quotationId' => $q['id'], 'kind' => $kind, 'company' => $co, 'to' => (string) ($q['c_email'] ?? ''), 'cc' => $cc,
                'subject' => self::fill($t['subject'], $q), 'body' => self::fill($body, $q), 'attachPdf' => true],
            'quotation' => ['id' => $q['id'], 'quotationNumber' => $q['quotationNumber'], 'customer' => $q['toName'] ?: $q['companyName'], 'company' => $co, 'total' => (float) $q['totalAmount']],
            'catalogues' => self::catalogues(),
            'canApprove' => self::isApprover($a), 'kinds' => self::KINDS, 'driver' => Mailer::driver(),
        ]);
    }

    private static function read(array $b, array $q): array
    {
        $to = Mailer::list($b['to'] ?? '');
        $cc = Mailer::list($b['cc'] ?? '');
        if (!$to) sendError('Enter the customer\'s e-mail address (To).', 400);
        $subject = trim((string) ($b['subject'] ?? ''));
        $body = trim(str_replace("\r", '', (string) ($b['body'] ?? '')));
        if ($subject === '') sendError('Enter the subject.', 400);
        if ($body === '') sendError('Write the mail text.', 400);
        $kind = strtoupper((string) ($b['kind'] ?? 'QUOTATION'));
        if (!isset(self::KINDS[$kind])) $kind = 'QUOTATION';
        $cats = array_values(array_unique(array_filter(array_map('strval', (array) ($b['catalogueIds'] ?? [])))));
        // v11.95: added photos / files — only ones uploaded for this quotation
        $extra = array_values(array_unique(array_filter(array_map('strval', (array) ($b['extraFileIds'] ?? [])))));
        if ($extra) {
            $in = implode(',', array_fill(0, count($extra), '?'));
            $s = db()->prepare("SELECT id FROM `QuoteMailFile` WHERE quotationId=? AND id IN ($in)"); $s->execute(array_merge([$q['id']], $extra));
            $ok = $s->fetchAll(PDO::FETCH_COLUMN); $extra = array_values(array_filter($extra, fn($x) => in_array($x, $ok, true)));
        }
        return ['toEmails' => implode(', ', $to), 'ccEmails' => $cc ? implode(', ', $cc) : null, 'subject' => mb_substr($subject, 0, 300), 'body' => $body,
                'kind' => $kind, 'attachPdf' => array_key_exists('attachPdf', $b) ? (bool_val($b['attachPdf']) ? 1 : 0) : 1, 'catalogueIds' => json_encode($cats), 'extraFiles' => json_encode($extra)];
    }

    private static function row(string $id): array
    {
        $s = db()->prepare('SELECT m.*, q.quotationNumber, q.toName, c.companyName, r.name AS requestedBy, v.name AS reviewedBy
            FROM `QuoteMail` m JOIN `Quotation` q ON q.id=m.quotationId LEFT JOIN `Customer` c ON c.id=q.customerId
            LEFT JOIN `User` r ON r.id=m.requestedById LEFT JOIN `User` v ON v.id=m.reviewedById WHERE m.id=?');
        $s->execute([$id]);
        $r = $s->fetch();
        if (!$r) sendError('Mail not found.', 404);
        return self::shape($r);
    }

    private static function shape(array $r): array
    {
        $r['catalogueIds'] = json_decode((string) $r['catalogueIds'], true) ?: [];
        $r['extraFiles'] = self::extraFiles(json_decode((string) ($r['extraFiles'] ?? ''), true) ?: []);
        $r['attachPdf'] = (bool) $r['attachPdf'];
        $r['customer'] = $r['toName'] ?: $r['companyName'];
        $r['kindLabel'] = self::KINDS[$r['kind']] ?? $r['kind'];
        unset($r['toName'], $r['companyName']);
        return $r;
    }

    private static function notify(array $userIds, string $byId, string $title, string $body, string $link): void
    {
        foreach (array_unique(array_filter($userIds)) as $u) {
            if ($u === $byId) continue;
            try {
                db()->prepare('INSERT INTO `ChangeNotice` (id,userId,byId,title,body,link,createdAt) VALUES (?,?,?,?,?,?,?)')
                    ->execute([gen_id(), $u, $byId, mb_substr($title, 0, 190), mb_substr($body, 0, 500), $link, now_sql()]);
            } catch (Throwable $e) { /* alerts are best-effort */ }
        }
    }

    private static function approverIds(): array
    {
        return db()->query("SELECT id FROM `User` WHERE isActive=1 AND role IN ('SUPER_ADMIN','ADMIN','MANAGER')")->fetchAll(PDO::FETCH_COLUMN);
    }

    // POST /api/quote-mail
    public function create(): void
    {
        $a = authenticate();
        $b = request_body();
        $q = self::quotation((string) ($b['quotationId'] ?? ''));
        if (!self::canSee($a, $q)) sendError('Access denied.', 403);
        $d = self::read($b, $q);
        $id = gen_id();
        db()->prepare('INSERT INTO `QuoteMail` (id,quotationId,kind,company,toEmails,ccEmails,subject,body,attachPdf,catalogueIds,extraFiles,status,requestedById,createdAt,updatedAt)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,\'PENDING\',?,?,?)')
            ->execute([$id, $q['id'], $d['kind'], in_array($q['company'], ['TMS', 'APJ'], true) ? $q['company'] : 'TMS', $d['toEmails'], $d['ccEmails'], $d['subject'], $d['body'],
                $d['attachPdf'], $d['catalogueIds'], $d['extraFiles'], $a['id'], now_sql(), now_sql()]);
        log_activity($a['id'], 'QUOTE_MAIL_REQUESTED', 'Quotation', $q['id'], ['mailId' => $id, 'kind' => $d['kind']]);
        if (self::isApprover($a) && bool_val($b['sendNow'] ?? false)) { $this->doApprove($a, $id); return; }
        self::notify(self::approverIds(), $a['id'], '✉ Approve ' . strtolower(self::KINDS[$d['kind']]) . ' mail — ' . $q['quotationNumber'],
            ($a['name'] ?? 'Someone') . ' wants to e-mail ' . ($q['toName'] ?: $q['companyName']) . ' (' . $d['toEmails'] . '). Check and approve.', '/quotations/#mail-approvals');
        sendSuccess(['mail' => self::row($id)], 'Sent for approval to the Manager / Admin', 201);
    }

    // GET /api/quote-mail
    public function index(): void
    {
        $a = authenticate();
        $w = []; $p = [];
        if (qp('quotationId')) { $w[] = 'm.quotationId=?'; $p[] = qp('quotationId'); }
        if (qp('status')) { $w[] = 'm.status=?'; $p[] = strtoupper((string) qp('status')); }
        if (!self::isApprover($a)) { $w[] = 'm.requestedById=?'; $p[] = $a['id']; }
        $s = db()->prepare('SELECT m.*, q.quotationNumber, q.toName, c.companyName, r.name AS requestedBy, v.name AS reviewedBy
            FROM `QuoteMail` m JOIN `Quotation` q ON q.id=m.quotationId LEFT JOIN `Customer` c ON c.id=q.customerId
            LEFT JOIN `User` r ON r.id=m.requestedById LEFT JOIN `User` v ON v.id=m.reviewedById'
            . ($w ? ' WHERE ' . implode(' AND ', $w) : '') . ' ORDER BY m.createdAt DESC LIMIT 200');
        $s->execute($p);
        $rows = array_map([self::class, 'shape'], $s->fetchAll());
        $pending = self::isApprover($a) ? (int) db()->query("SELECT COUNT(*) FROM `QuoteMail` WHERE status='PENDING'")->fetchColumn() : 0;
        sendSuccess(['mails' => $rows, 'pendingForMe' => $pending, 'canApprove' => self::isApprover($a), 'driver' => Mailer::driver()]);
    }

    // PUT /api/quote-mail/:id
    public function update(string $id): void
    {
        $a = authenticate();
        $m = self::row($id);
        if ($m['status'] === 'SENT') sendError('This mail is already sent.', 409);
        if (!self::isApprover($a) && $m['requestedById'] !== $a['id']) sendError('Access denied.', 403);
        $q = self::quotation($m['quotationId']);
        $d = self::read(request_body() + ['kind' => $m['kind']], $q);
        $st = self::isApprover($a) ? $m['status'] : 'PENDING'; // a rejected mail edited by the requester goes back for approval
        if ($st === 'REJECTED' || $st === 'FAILED') $st = $st === 'FAILED' ? 'FAILED' : 'PENDING';
        db()->prepare('UPDATE `QuoteMail` SET kind=?,toEmails=?,ccEmails=?,subject=?,body=?,attachPdf=?,catalogueIds=?,extraFiles=?,status=?,updatedAt=? WHERE id=?')
            ->execute([$d['kind'], $d['toEmails'], $d['ccEmails'], $d['subject'], $d['body'], $d['attachPdf'], $d['catalogueIds'], $d['extraFiles'], $st, now_sql(), $id]);
        if ($m['status'] === 'REJECTED' && $st === 'PENDING') self::notify(self::approverIds(), $a['id'], '✉ Mail corrected — approve ' . $m['quotationNumber'], 'The rejected mail was changed and sent again for approval.', '/quotations/#mail-approvals');
        sendSuccess(['mail' => self::row($id)], 'Saved');
    }

    // POST /api/quote-mail/:id/approve
    public function approve(string $id): void
    {
        $a = authenticate();
        if (!self::isApprover($a)) sendError('Only a Manager, Admin or the Super Admin can approve quotation mails.', 403);
        $b = request_body();
        if (!empty($b['subject']) || !empty($b['body']) || !empty($b['to'])) { // approver edited before approving
            $m = self::row($id);
            $d = self::read($b + ['kind' => $m['kind']], self::quotation($m['quotationId']));
            db()->prepare('UPDATE `QuoteMail` SET toEmails=?,ccEmails=?,subject=?,body=?,attachPdf=?,catalogueIds=?,extraFiles=?,updatedAt=? WHERE id=? AND status<>\'SENT\'')
                ->execute([$d['toEmails'], $d['ccEmails'], $d['subject'], $d['body'], $d['attachPdf'], $d['catalogueIds'], $d['extraFiles'], now_sql(), $id]);
        }
        $this->doApprove($a, $id);
    }

    /** The final mail: to / cc / subject / text (with the attachment line) and the files (quotation PDF + catalogues). */
    private static function compose(array $m, bool $withFiles): array
    {
        $q = self::quotation($m['quotationId']);
        $att = []; $size = 0; $links = []; $catNames = [];
        if ($m['attachPdf']) {
            try { $pdf = QuotationController::pdfBytes($q['id']); } catch (Throwable $e) { $pdf = null; }
            if (!$pdf || $pdf[1] === '') sendError('The quotation PDF could not be made, so it would be missing from the mail — open the quotation, save it once and try again.', 500);
            $att[] = [$pdf[0], 'application/pdf', $pdf[1], strlen($pdf[1])]; $size += strlen($pdf[1]);
        }
        if ($m['catalogueIds']) {
            $in = implode(',', array_fill(0, count($m['catalogueIds']), '?'));
            $s = db()->prepare("SELECT * FROM `ProductCatalogueFile` WHERE id IN ($in)"); $s->execute($m['catalogueIds']);
            foreach ($s->fetchAll() as $f) {
                if ($f['storedName'] === '' && $f['linkUrl']) { $links[] = $f['title'] . ': ' . $f['linkUrl']; continue; }
                $path = UPLOADS_PATH . '/catalogues/' . basename($f['storedName']);
                if (!is_file($path)) sendError('The catalogue "' . $f['title'] . '" file is missing on the server — upload it again on the Catalogues page, or untick it.', 400);
                $size += filesize($path);
                if ($size > self::MAX_ATTACH) sendError('The attachments are bigger than 20 MB — pick fewer catalogues.', 400);
                $ext = strtolower(pathinfo($f['storedName'], PATHINFO_EXTENSION));
                $name = preg_replace('/[^\w.\- ()]+/u', '_', $f['title'] ?: pathinfo($f['fileName'], PATHINFO_FILENAME)) . '.' . $ext;
                $att[] = [$name, $ext === 'pdf' ? 'application/pdf' : (mime_content_type($path) ?: 'application/octet-stream'), $withFiles ? file_get_contents($path) : '', (int) filesize($path)];
                $catNames[] = $name;
            }
        }
        foreach ($m['extraFiles'] ?? [] as $f) {   // v11.95: photos / files added to the mail
            $path = self::extraPath($f['storedName']);
            if (!is_file($path)) sendError('The added file "' . $f['fileName'] . '" is missing on the server — remove it and add it again.', 400);
            $size += filesize($path);
            if ($size > self::MAX_ATTACH) sendError('The attachments are bigger than 20 MB — remove some files or catalogues.', 400);
            $att[] = [$f['fileName'], $f['mime'] ?: 'application/octet-stream', $withFiles ? file_get_contents($path) : '', (int) filesize($path)];
        }
        $catLine = '';
        if ($catNames) $catLine .= "\nAlso attached: " . implode(', ', $catNames) . '.';
        if ($links) $catLine .= "\nCatalogues online:\n" . implode("\n", $links);
        $body = $m['body'];
        if ($catLine !== '') {
            $pos = stripos($body, "\nThanks & regards");
            if ($pos === false) $pos = stripos($body, "\nRegards");
            $body = $pos === false ? $body . "\n" . $catLine : rtrim(substr($body, 0, $pos)) . "\n" . $catLine . "\n" . substr($body, $pos);
        }
        return ['to' => Mailer::list($m['toEmails']), 'cc' => Mailer::list($m['ccEmails'] ?? ''), 'subject' => $m['subject'], 'body' => trim($body),
            'files' => array_map(fn($x) => ['name' => $x[0], 'mime' => $x[1], 'size' => $x[3], 'base64' => $withFiles ? base64_encode($x[2]) : null], $att)];
    }

    /** v11.56: approving no longer sends from the server — the mail is opened in Gmail / Outlook and sent from there. */
    private function doApprove(array $a, string $id): void
    {
        $m = self::row($id);
        if ($m['status'] === 'SENT') sendError('This mail is already sent.', 409);
        self::compose($m, false); // checks the attachments (size) now, not when the mail app opens
        db()->prepare("UPDATE `QuoteMail` SET status='APPROVED', reviewedById=?, reviewedAt=?, sendError=NULL, driver='APP', updatedAt=? WHERE id=?")
            ->execute([$a['id'], now_sql(), now_sql(), $id]);
        log_activity($a['id'], 'QUOTE_MAIL_APPROVED', 'Quotation', $m['quotationId'], ['mailId' => $id]);
        if ($m['requestedById'] && $m['requestedById'] !== $a['id'])
            self::notify([$m['requestedById']], $a['id'], '✅ Quotation mail approved — ' . $m['quotationNumber'],
                'Approved by ' . ($a['name'] ?? 'the approver') . '. Open it on the Quotations page and press "Open in mail app" (Gmail / Outlook) to send it to ' . $m['toEmails'] . '.', '/quotations/#mail-approvals');
        sendSuccess(['mail' => self::row($id)], 'Approved — now open it in Gmail / Outlook and send');
    }

    private static function canOpen(array $a, array $m): bool
    {
        return self::isApprover($a) || $m['requestedById'] === $a['id'];
    }

    // GET /api/quote-mail/:id/compose[?files=1] — everything the mail app needs (only once approved)
    public function composeMail(string $id): void
    {
        $a = authenticate();
        $m = self::row($id);
        if (!self::canOpen($a, $m)) sendError('Access denied.', 403);
        if (!in_array($m['status'], ['APPROVED', 'SENT'], true)) sendError('This mail is not approved yet.', 409);
        sendSuccess(['compose' => self::compose($m, (bool) qp('files')), 'mail' => $m]);
    }

    // GET /api/quote-mail/:id/file/:n — one attachment (to download on a computer)
    public function file(string $id, string $n): void
    {
        $a = authenticate();
        $m = self::row($id);
        if (!self::canOpen($a, $m)) sendError('Access denied.', 403);
        if (!in_array($m['status'], ['APPROVED', 'SENT'], true)) sendError('This mail is not approved yet.', 409);
        $c = self::compose($m, true);
        $f = $c['files'][(int) $n] ?? null;
        if (!$f) sendError('File not found.', 404);
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: ' . $f['mime']);
        header('Content-Disposition: attachment; filename="' . str_replace('"', '', $f['name']) . '"');
        $b = base64_decode($f['base64']);
        header('Content-Length: ' . strlen($b));
        echo $b; exit;
    }

    /** the mail text as HTML: same words, same line breaks and spacing; "| a | b |" table lines → a real table */
    /** GET /api/quote-mail/logo/tms.png | apj.png — PUBLIC (no login): the logo under the regards.
     *  Gmail removes pictures that travel inside the pasted text (data:), so the mail pasted into Gmail
     *  points here; Gmail fetches it once and shows it to the customer. Only these two pictures are served. */
    public function mailLogo(string $name): void
    {
        if (!preg_match('#^(tms|apj)\.png$#i', $name, $m)) sendError('Not found.', 404);
        $f = self::logoFile($m[1]);
        if (!$f) sendError('No logo.', 404);
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: image/png');
        header('Cache-Control: public, max-age=86400');
        header('Access-Control-Allow-Origin: *');
        header('Cross-Origin-Resource-Policy: cross-origin');
        header('Content-Length: ' . filesize($f));
        readfile($f); exit;
    }

    /** v11.80: the small mail logo of TMS / APJ (api/assets/mail-logo-*.png), or null */
    public static function logoFile(string $co): ?string
    {
        $f = BASE_PATH . '/assets/mail-logo-' . strtolower($co) . '.png';
        return is_file($f) ? $f : null;
    }

    /** $logo (an <img>) goes right after the last line that is $afterLine (the company name closing the regards), else at the end */
    public static function bodyHtml(string $text, ?string $logo = null, ?string $afterLine = null): string
    {
        if ($logo !== null) {
            $ls = explode("\n", str_replace("\r\n", "\n", $text)); $at = null;
            if ($afterLine) for ($i = count($ls) - 1; $i >= 0; $i--) if (trim($ls[$i]) === trim($afterLine)) { $at = $i; break; }
            if ($at === null) for ($i = count($ls) - 1; $i >= 0; $i--) if (preg_match('/^\s*(thanks\s*&\s*regards|regards|best regards|with regards)/i', $ls[$i])) { $at = $i; for ($j = $i + 1; $j < count($ls) && trim($ls[$j]) !== ''; $j++) $at = $j; break; }
            $mark = "\x01LOGO\x01";
            if ($at === null) $ls[] = $mark; else array_splice($ls, $at + 1, 0, [$mark]);
            $text = implode("\n", $ls);
        }
        $e = fn($x) => htmlspecialchars($x, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $line = fn($x) => preg_replace_callback('/ {2,}/', fn($m) => str_repeat('&nbsp;', strlen($m[0]) - 1) . ' ', $e($x));
        $lines = explode("\n", str_replace("\r\n", "\n", $text));
        $html = ''; $n = count($lines);
        for ($i = 0; $i < $n; $i++) {
            if (preg_match('/^\s*\|.*\|\s*$/', $lines[$i]) && isset($lines[$i + 1]) && preg_match('/^\s*\|[\s:|-]*-[\s:|-]*\|\s*$/', $lines[$i + 1])) {
                $cells = fn($l) => array_map('trim', explode('|', trim(trim($l), '|')));
                $head = $cells($lines[$i]);
                $right = array_map(fn($x) => str_ends_with(trim($x), ':'), explode('|', trim(trim($lines[$i + 1]), '|')));
                $t = '<table cellpadding="5" cellspacing="0" border="1" style="border-collapse:collapse;border:1px solid #9ca3af;font-family:Calibri,Arial,sans-serif;font-size:11pt;margin:4px 0"><tr>';
                foreach ($head as $k => $x) $t .= '<th style="background:#e8eef6;border:1px solid #9ca3af;text-align:' . (!empty($right[$k]) ? 'right' : 'left') . '">' . $e($x) . '</th>';
                $t .= '</tr>';
                for ($i += 2; $i < $n && preg_match('/^\s*\|.*\|\s*$/', $lines[$i]); $i++) {
                    $t .= '<tr>';
                    foreach ($cells($lines[$i]) as $k => $x) $t .= '<td style="border:1px solid #9ca3af;text-align:' . (!empty($right[$k]) ? 'right' : 'left') . '">' . $e($x) . '</td>';
                    $t .= '</tr>';
                }
                $i--;
                $html .= $t . '</table>';
                continue;
            }
            $html .= $line($lines[$i]) . "<br>\r\n";
        }
        if ($logo !== null) $html = str_replace("\x01LOGO\x01<br>\r\n", $logo, $html);
        return '<html><head><meta charset="utf-8"></head><body><div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#000">' . $html . '</div></body></html>';
    }

    // GET /api/quote-mail/:id/eml — the whole mail WITH the attachments as one .eml file. Outlook (desktop) and
    // Windows Mail open it as a ready draft: To, CC, subject, text and every attachment — press Send.
    public function eml(string $id): void
    {
        $a = authenticate();
        $m = self::row($id);
        if (!self::canOpen($a, $m)) sendError('Access denied.', 403);
        if (!in_array($m['status'], ['APPROVED', 'SENT'], true)) sendError('This mail is not approved yet.', 409);
        $c = self::compose($m, true);
        $h = fn($s) => preg_match('/[^\x20-\x7e]/', $s) ? '=?UTF-8?B?' . base64_encode($s) . '?=' : $s;
        $b = '----=_crm_' . bin2hex(random_bytes(8));
        // v11.63: plain text AND an HTML copy of the same text — Outlook shows the HTML one exactly as written
        // (it "removes extra line breaks" from plain text, which changed the mail); pasted tables become real tables
        $alt = '----=_crm_alt_' . bin2hex(random_bytes(6));
        // v11.80: the company logo under the regards (embedded in the mail, shows in Outlook / Gmail)
        $co = in_array($m['company'], ['TMS', 'APJ'], true) ? $m['company'] : 'TMS';
        $logo = self::logoFile($co); $rel = '----=_crm_rel_' . bin2hex(random_bytes(6)); $cid = 'logo-' . strtolower($co) . '@crm';
        $prof = PurchaseOrderController::profile($co);
        $html = self::bodyHtml($c['body'], $logo ? '<img src="cid:' . $cid . '" alt="' . htmlspecialchars((string) ($prof['name'] ?? $co)) . '" height="60" style="height:60px;width:auto;display:block;margin-top:6px;border:0">' : null, mb_strtoupper((string) ($prof['name'] ?? $co)));
        $htmlPart = "Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html)) . "\r\n";
        if ($logo) $htmlPart = "Content-Type: multipart/related; boundary=\"$rel\"\r\n\r\n--$rel\r\n" . $htmlPart
            . "--$rel\r\nContent-Type: image/png; name=\"" . strtolower($co) . "-logo.png\"\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <$cid>\r\nContent-Disposition: inline; filename=\"" . strtolower($co) . "-logo.png\"\r\n\r\n"
            . chunk_split(base64_encode((string) file_get_contents($logo))) . "\r\n--$rel--\r\n";
        $out = "X-Unsent: 1\r\nTo: " . implode(', ', $c['to']) . "\r\n" . ($c['cc'] ? 'Cc: ' . implode(', ', $c['cc']) . "\r\n" : '')
             . 'Subject: ' . $h($c['subject']) . "\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=\"$b\"\r\n\r\n"
             . "--$b\r\nContent-Type: multipart/alternative; boundary=\"$alt\"\r\n\r\n"
             . "--$alt\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
             . chunk_split(base64_encode(str_replace("\n", "\r\n", str_replace("\r\n", "\n", $c['body'])))) . "\r\n"
             . "--$alt\r\n" . $htmlPart . "--$alt--\r\n";
        foreach ($c['files'] as $f) {
            $n = str_replace('"', '', $f['name']);
            $out .= "--$b\r\nContent-Type: {$f['mime']}; name=\"" . $h($n) . "\"\r\nContent-Transfer-Encoding: base64\r\n"
                  . 'Content-Disposition: attachment; filename="' . $h($n) . "\"\r\n\r\n" . chunk_split($f['base64']) . "\r\n";
        }
        $out .= "--$b--\r\n";
        while (ob_get_level()) ob_end_clean();
        header('Content-Type: message/rfc822');
        header('Content-Disposition: attachment; filename="' . preg_replace('/[^A-Za-z0-9._-]+/', '-', $m['quotationNumber']) . '-mail.eml"');
        header('Content-Length: ' . strlen($out));
        echo $out; exit;
    }

    // POST /api/quote-mail/:id/sent — "I've sent it" from the mail app
    public function markSent(string $id): void
    {
        $a = authenticate();
        $m = self::row($id);
        if (!self::canOpen($a, $m)) sendError('Access denied.', 403);
        if ($m['status'] !== 'APPROVED' && $m['status'] !== 'SENT') sendError('Only an approved mail can be marked as sent.', 409);
        db()->prepare("UPDATE `QuoteMail` SET status='SENT', sentAt=COALESCE(sentAt, ?), driver='APP', updatedAt=? WHERE id=?")->execute([now_sql(), now_sql(), $id]);
        log_activity($a['id'], 'QUOTE_MAIL_SENT', 'Quotation', $m['quotationId'], ['mailId' => $id, 'via' => 'mail app']);
        sendSuccess(['mail' => self::row($id)], 'Marked as e-mailed');
    }

    // POST /api/quote-mail/:id/reject
    public function reject(string $id): void
    {
        $a = authenticate();
        if (!self::isApprover($a)) sendError('Only a Manager, Admin or the Super Admin can reject quotation mails.', 403);
        $m = self::row($id);
        if ($m['status'] === 'SENT') sendError('This mail is already sent.', 409);
        $note = trim((string) (request_body()['note'] ?? ''));
        if ($note === '') sendError('Write what should be corrected.', 400);
        db()->prepare("UPDATE `QuoteMail` SET status='REJECTED', reviewedById=?, reviewedAt=?, reviewNote=?, updatedAt=? WHERE id=?")->execute([$a['id'], now_sql(), mb_substr($note, 0, 500), now_sql(), $id]);
        self::notify([$m['requestedById']], $a['id'], '✖ Quotation mail not approved — ' . $m['quotationNumber'], $note, '/quotations/');
        sendSuccess(['mail' => self::row($id)], 'Sent back with your note');
    }

    public function getTemplates(): void
    {
        $a = authenticate();
        if (!self::isApprover($a)) sendError('Access denied.', 403);
        sendSuccess(['templates' => self::templates(), 'placeholders' => ['{attn}', '{quotationSubject}', '{COMPANY}', '{customer}', '{company}', '{quotationNo}', '{date}', '{enquiryRef}', '{subjectLine}', '{total}', '{validity}', '{catalogueLine}', '{signName}', '{signDesignation}', '{companyPhone}', '{companyEmail}', '{regards}', '{salesName}', '{salesPhone}', '{salesDesignation}', '{salesEmail}']]);
    }

    public function saveTemplate(): void
    {
        $a = authenticate();
        if (!self::isApprover($a)) sendError('Only a Manager, Admin or the Super Admin can change the standard wording.', 403);
        $b = request_body();
        $co = strtoupper((string) ($b['company'] ?? '')); $k = strtoupper((string) ($b['kind'] ?? ''));
        if (!in_array($co, ['TMS', 'APJ'], true) || !isset(self::KINDS[$k])) sendError('Pick the company and the kind.', 400);
        $s = db()->prepare("SELECT v FROM `AppSetting` WHERE k='qmail-tpl'"); $s->execute();
        $all = json_decode((string) $s->fetchColumn(), true) ?: [];
        $subject = mb_substr(trim((string) ($b['subject'] ?? '')), 0, 300); $body = trim(str_replace("\r", '', (string) ($b['body'] ?? '')));
        if (!empty($b['quotationId'])) {   // v11.80: written for one quotation → back to placeholders
            $q = self::quotation((string) $b['quotationId']);
            $body = self::unfill($body, $q); $subject = self::unfill($subject, $q);
        }
        $prev = $all[$co][$k] ?? [];
        $cc = array_key_exists('cc', $b) ? implode(', ', array_values(array_diff(Mailer::list($b['cc']), [strtolower((string) ($a['email'] ?? ''))]))) : (string) ($prev['cc'] ?? '');
        if (!empty($b['ccOnly'])) $all[$co][$k] = ['subject' => (string) ($prev['subject'] ?? ''), 'body' => (string) ($prev['body'] ?? ''), 'cc' => $cc];
        else $all[$co][$k] = ['subject' => $subject, 'body' => $body, 'cc' => $cc];
        if ($all[$co][$k]['body'] === '' && $all[$co][$k]['cc'] === '') unset($all[$co][$k]);
        db()->prepare("INSERT INTO `AppSetting` (k,v,updatedById,updatedAt) VALUES ('qmail-tpl',?,?,?) ON DUPLICATE KEY UPDATE v=VALUES(v), updatedById=VALUES(updatedById), updatedAt=VALUES(updatedAt)")
            ->execute([json_encode($all), $a['id'], now_sql()]);
        log_activity($a['id'], 'QUOTE_MAIL_STANDARD', 'AppSetting', 'qmail-tpl', ['company' => $co, 'kind' => $k, 'ccOnly' => !empty($b['ccOnly'])]);
        $t = self::templates()[$co][$k];
        sendSuccess(['templates' => self::templates()], !empty($b['ccOnly'])
            ? 'CC saved for every ' . $co . ' ' . strtolower(self::KINDS[$k]) . ' mail' . ($t['cc'] !== '' ? ': ' . $t['cc'] : ' (none)')
            : 'Saved for every ' . $co . ' ' . strtolower(self::KINDS[$k]) . ' mail — wording' . ($t['cc'] !== '' ? ' and CC (' . $t['cc'] . ')' : ''));
    }
}
