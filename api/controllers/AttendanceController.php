<?php
class AttendanceController
{
    // Punch-in window (server / IST time): on time until 09:30, late (grace) until 09:45.
    // After 09:45 punching in is locked until an admin approves a request with a reason.
    public const ON_TIME_UNTIL = '09:30';
    public const GRACE_UNTIL   = '09:45';
    // Punch-out window: reminded at 18:30, grace until 19:30. Later → the reason (working late / travelling).
    public const OUT_FROM  = '18:30';
    public const OUT_UNTIL = '19:30';
    // No location point for this long while punched in (field staff) = phone / GPS was off → reason + manual km.
    public const GAP_MINUTES = 20;
    /** Odometer km and GPS km may differ by this much without a reason. */
    public const KM_TOLERANCE = 10;
    public const LATE_OUT_TYPES = ['WORK' => 'Working late', 'TRAVEL' => 'Travelling', 'CUSTOMER' => 'At a customer', 'OTHER' => 'Other'];

    public function __construct()
    {
        ensure_schema([
            'Attendance' => ['create' => '', 'columns' => [
                'checkInPhoto' => 'VARCHAR(120) NULL', 'checkOutPhoto' => 'VARCHAR(120) NULL', 'lateMinutes' => 'INT NULL', 'lateRequestId' => 'VARCHAR(30) NULL',
                // punch out (v11.47): km by GPS, km typed for the time the phone / GPS was off, late punch-out reason
                'gpsKm' => 'DECIMAL(8,2) NULL', 'manualKm' => 'DECIMAL(8,2) NULL', 'manualKmReason' => 'TEXT NULL', 'gpsGaps' => 'TEXT NULL',
                'lateOutType' => 'VARCHAR(12) NULL', 'lateOutReason' => 'TEXT NULL', 'travelFrom' => 'VARCHAR(160) NULL', 'travelTo' => 'VARCHAR(160) NULL',
                'outRemindedAt' => 'DATETIME NULL',
                'odoKm' => 'DECIMAL(8,2) NULL', 'kmDiffReason' => 'TEXT NULL',
                // v11.70: present marked by hand (forgot to punch / phone dead): who, when, why
                'markedById' => 'VARCHAR(30) NULL', 'markedAt' => 'DATETIME NULL', 'markedReason' => 'TEXT NULL',
            ]],
            // when a point reached the server: much later than capturedAt = the phone had no network then
            'LocationPing' => ['create' => '', 'columns' => ['receivedAt' => 'DATETIME NULL']],
            'PunchRequest' => ['create' => "CREATE TABLE IF NOT EXISTS `PunchRequest` (
  `id` VARCHAR(30) NOT NULL, `userId` VARCHAR(30) NOT NULL, `date` DATE NOT NULL, `reason` TEXT NOT NULL,
  `status` VARCHAR(12) NOT NULL DEFAULT 'PENDING', `adminNote` TEXT NULL, `decidedById` VARCHAR(30) NULL, `decidedAt` DATETIME NULL,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`), KEY `PunchRequest_user_date_idx` (`userId`, `date`), KEY `PunchRequest_status_idx` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"],
        ], 'Attendance punch-in window');
    }

    /** Now. Test servers only (env CRM_TEST_CLOCK=1, never set on the live server) may pass "X-Test-Now: HH:MM". */
    private static function nowTs(): int
    {
        if (getenv('CRM_TEST_CLOCK') === '1' && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', (string) ($_SERVER['HTTP_X_TEST_NOW'] ?? ''))) return strtotime(date('Y-m-d') . ' ' . $_SERVER['HTTP_X_TEST_NOW']);
        return time();
    }

    /** Where now falls in today's punch-in window: ON_TIME | GRACE | LOCKED, plus today's late request. */
    private function window(string $userId): array
    {
        $now = date('H:i', self::nowTs());
        $phase = $now < self::ON_TIME_UNTIL ? 'ON_TIME' : ($now < self::GRACE_UNTIL ? 'GRACE' : 'LOCKED');
        $s = db()->prepare('SELECT r.*, u.name AS decidedByName FROM `PunchRequest` r LEFT JOIN `User` u ON u.id=r.decidedById WHERE r.userId=? AND r.date=? ORDER BY FIELD(r.status,\'APPROVED\',\'PENDING\',\'REJECTED\'), r.createdAt DESC LIMIT 1');
        $s->execute([$userId, date('Y-m-d')]);
        $req = $s->fetch() ?: null;
        return ['now' => date('H:i:s', self::nowTs()), 'onTimeUntil' => self::ON_TIME_UNTIL, 'graceUntil' => self::GRACE_UNTIL, 'phase' => $phase,
                'request' => $req, 'canPunchIn' => $phase !== 'LOCKED' || ($req && $req['status'] === 'APPROVED')];
    }

    // A punch photo sent as data:image/...;base64 → [bytes, extension]; stops the request if unusable.
    private static function decodePhoto($photo, string $dir): array
    {
        $photo = (string) $photo;
        if (!preg_match('#^data:image/(jpeg|jpg|png|webp);base64,(.+)$#', $photo, $pm)) sendError('Take a photo to punch ' . $dir . '.', 400);
        $bin = base64_decode($pm[2], true);
        if ($bin === false || strlen($bin) < 1000) sendError('The photo could not be read — take it again.', 400);
        if (strlen($bin) > 4 * 1024 * 1024) sendError('The photo is too large.', 400);
        return [$bin, $pm[1] === 'png' ? 'png' : ($pm[1] === 'webp' ? 'webp' : 'jpg')];
    }

    private static function savePhoto(string $name, string $bin, string $ext): string
    {
        $dir = UPLOADS_PATH . '/attendance';
        if (!is_dir($dir)) @mkdir($dir, 0755, true);
        $file = $name . '.' . $ext;
        if (@file_put_contents("$dir/$file", $bin) === false) sendError('Could not save the photo on the server.', 500);
        return $file;
    }

    /**
     * v11.89: the attendance row to punch out / ping against — today's row, or, before 6 am, yesterday's
     * row that was punched in but not out (working / travelling past midnight).
     */
    private static function openRecord(string $userId): ?array
    {
        $s = db()->prepare('SELECT * FROM `Attendance` WHERE userId=? AND date>=? AND date<? ORDER BY checkIn IS NULL, createdAt LIMIT 1');
        $s->execute([$userId, start_of_day(), start_of_day_plus(1)]);
        $r = $s->fetch() ?: null;
        if ((!$r || !$r['checkIn']) && (int) date('G', self::nowTs()) < 6) {
            $y = db()->prepare('SELECT * FROM `Attendance` WHERE userId=? AND date>=? AND date<? AND checkIn IS NOT NULL AND checkOut IS NULL LIMIT 1');
            $y->execute([$userId, start_of_day(date('Y-m-d', strtotime('-1 day'))), start_of_day()]);
            $yr = $y->fetch();
            if ($yr) return $yr;
        }
        return $r;
    }
    /** One punch at a time per person (a double tap or a retry on a slow network must not make two rows). */
    private static function punchLock(string $userId): void
    {
        try { $l = db()->prepare('SELECT GET_LOCK(?, 8)'); $l->execute(['crm-punch-' . $userId]); } catch (Throwable $e) {}
    }

    // POST /api/attendance/checkin — { lat, lng, photo: data:image/jpeg;base64,... }
    public function checkIn(): void
    {
        $auth = authenticate();
        $b = request_body();
        $start = start_of_day(); $end = start_of_day_plus(1);

        self::punchLock($auth['id']);
        $s = db()->prepare('SELECT id, checkIn FROM `Attendance` WHERE userId=? AND date>=? AND date<? ORDER BY checkIn IS NULL LIMIT 1');
        $s->execute([$auth['id'], $start, $end]);
        $had = $s->fetch();
        if ($had && $had['checkIn']) sendError('You are already punched in today (at ' . fmt_ampm($had['checkIn']) . ').', 409);
        // a row without a punch (e.g. marked absent earlier) is filled in by this punch, not refused

        $win = $this->window($auth['id']);
        if (!$win['canPunchIn']) {
            $r = $win['request'];
            sendError($r && $r['status'] === 'PENDING' ? 'Punch-in is locked after ' . self::GRACE_UNTIL . '. Your request is waiting for admin approval.'
                : 'Punch-in closed at ' . self::GRACE_UNTIL . '. Send a request with the reason — an admin will release the punch-in.', 403);
        }
        // Field staff: the starting odometer reading is required (it starts the day's fuel / km record).
        $odoRequired = FuelExpenseController::odometerRequired($auth['id']);
        $hasOdo = isset($b['odometer']) && trim((string) $b['odometer']) !== '';
        $opening = ($odoRequired || $hasOdo) ? FuelExpenseController::readMeter($b['odometer'] ?? '', 'starting') : null;
        // Photo is required (selfie at punch-in).
        [$bin, $ext] = self::decodePhoto($b['photo'] ?? '', 'in');

        $lat = isset($b['lat']) && is_numeric($b['lat']) ? (float)$b['lat'] : null;
        $lng = isset($b['lng']) && is_numeric($b['lng']) ? (float)$b['lng'] : null;
        // Location is mandatory: live tracking and the location history depend on it.
        if ($lat === null || $lng === null) {
            sendError('Location is required to punch in. Turn on location (GPS) on your device and allow this site to use it, then try again.', 400);
        }
        $id = $had ? $had['id'] : gen_id();
        $photoName = self::savePhoto($id, $bin, $ext);
        $late = date('H:i', self::nowTs()) >= self::ON_TIME_UNTIL ? (int) floor((self::nowTs() - strtotime(date('Y-m-d') . ' ' . self::ON_TIME_UNTIL)) / 60) : 0;
        $reqId = ($win['phase'] === 'LOCKED' && $win['request']) ? $win['request']['id'] : null;
        if ($had) {
            db()->prepare("UPDATE `Attendance` SET checkIn=?,checkInLat=?,checkInLng=?,checkInPhoto=?,lateMinutes=?,lateRequestId=?,status='PRESENT',updatedAt=? WHERE id=?")
                ->execute([now_sql(), $lat, $lng, $photoName, $late ?: null, $reqId, now_sql(), $id]);
        } else {
            db()->prepare(
                'INSERT INTO `Attendance` (id,userId,date,checkIn,checkInLat,checkInLng,checkInPhoto,lateMinutes,lateRequestId,status,createdAt,updatedAt)
                 VALUES (?,?,?,?,?,?,?,?,?,\'PRESENT\',?,?)'
            )->execute([$id, $auth['id'], $start, now_sql(), $lat, $lng, $photoName, $late ?: null, $reqId, now_sql(), now_sql()]);
        }

        $s2 = db()->prepare('SELECT * FROM `Attendance` WHERE id=? LIMIT 1'); $s2->execute([$id]);
        $rec = $s2->fetch();
        if ($opening !== null) FuelExpenseController::recordOpening($auth['id'], $rec, $opening);
        sendSuccess(['record' => $rec, 'odometer' => $opening], 'Check-in recorded', 201);
    }

    // POST /api/attendance/checkout
    public function checkOut(): void
    {
        $auth = authenticate();
        $b = request_body();
        $start = start_of_day(); $end = start_of_day_plus(1);

        self::punchLock($auth['id']);
        $record = self::openRecord($auth['id']);
        if (!$record || !$record['checkIn']) sendError('No punch-in found for today — punch in first.', 400);
        if ($record['checkOut']) sendError('You are already punched out today (at ' . fmt_ampm($record['checkOut']) . ').', 409);

        $checkInTs = strtotime($record['checkIn']);
        $hours = round((time() - $checkInTs) / 3600, 2);
        $lat = isset($b['lat']) && is_numeric($b['lat']) ? (float)$b['lat'] : null;
        $lng = isset($b['lng']) && is_numeric($b['lng']) ? (float)$b['lng'] : null;
        if ($lat === null || $lng === null) {
            sendError('Location is required to punch out. Turn on location (GPS) on your device and allow this site to use it, then try again.', 400);
        }
        // Field staff: the closing odometer reading is required (not below this morning's).
        $hasOdo = isset($b['odometer']) && trim((string) $b['odometer']) !== '';
        $closing = null; $fx = null;
        if (FuelExpenseController::odometerRequired($auth['id']) || $hasOdo) {
            $closing = FuelExpenseController::readMeter($b['odometer'] ?? '', 'closing');
            $fx = FuelExpenseController::checkClosing($record, $closing);
        }
        // After 19:30: why so late — working late / travelling (from → to) / at a customer / other.
        $chk = self::outCheck($auth['id'], $record);
        $lateType = null; $lateReason = null; $tFrom = null; $tTo = null;
        if ($chk['phase'] === 'LATE') {
            $lateType = strtoupper(trim((string) ($b['lateOutType'] ?? '')));
            if (!isset(self::LATE_OUT_TYPES[$lateType])) sendError('It is after ' . self::ampm(self::OUT_UNTIL) . ' — choose why you are punching out late (working late, travelling, at a customer or other).', 400);
            $lateReason = trim((string) ($b['lateOutReason'] ?? ''));
            $tFrom = mb_substr(trim((string) ($b['travelFrom'] ?? '')), 0, 160) ?: null; $tTo = mb_substr(trim((string) ($b['travelTo'] ?? '')), 0, 160) ?: null;
            if ($lateType === 'TRAVEL' && (!$tFrom || !$tTo)) sendError('Travelling — enter where you are travelling from and to.', 400);
            if ($lateType !== 'TRAVEL' && $lateReason === '') sendError('Write the reason for punching out late.', 400);
            $lateReason = mb_substr($lateReason, 0, 1000) ?: null;
        }
        // Field staff: the phone / GPS was off for a while → the reason, and the km for that time can be typed.
        $manualKm = null; $manualReason = null;
        if ($chk['gaps']) {
            $manualReason = trim((string) ($b['manualKmReason'] ?? ''));
            if ($manualReason === '') sendError('Your location was not recorded for ' . $chk['gapMinutes'] . ' min today (phone or GPS off). Write the reason — and the km you travelled in that time, if any.', 400);
            $mk = trim(str_replace(',', '', (string) ($b['manualKm'] ?? '')));
            if ($mk !== '') { if (!is_numeric($mk) || (float) $mk < 0 || (float) $mk > 1500) sendError('Enter the km travelled while the GPS was off (0–1500).', 400); $manualKm = round((float) $mk, 2); }
            $manualReason = mb_substr($manualReason, 0, 1000);
        }
        // Odometer vs GPS: up to 10 km apart is fine; more needs a reason.
        $odoKm = null; $kmReason = null;
        if ($closing !== null && $chk['openingMeter'] !== null) {
            $odoKm = round($closing - $chk['openingMeter'], 2);
            if ($chk['points'] >= 5) {
                $gpsAll = $chk['gpsKm'] + ($manualKm ?? 0);
                $diff = abs($odoKm - $gpsAll);
                if ($diff > self::KM_TOLERANCE) {
                    $kmReason = mb_substr(trim((string) ($b['kmDiffReason'] ?? '')), 0, 1000);
                    if ($kmReason === '') sendError('Your odometer shows ' . self::km($odoKm) . ' km today but the GPS shows ' . self::km($gpsAll) . ' km — ' . self::km($diff) . ' km apart. Write the reason (e.g. GPS was off on the highway, personal trip, odometer typed wrong).', 400);
                }
            }
        }
        // Photo is required at punch-out too.
        [$bin, $ext] = self::decodePhoto($b['photo'] ?? '', 'out');
        $outPhoto = self::savePhoto($record['id'] . '_out', $bin, $ext);
        // Punching out ends any break that's still running.
        LocationHistoryController::closeOpenBreaks($auth['id']);

        db()->prepare(
            'UPDATE `Attendance` SET checkOut=?,checkOutLat=?,checkOutLng=?,checkOutPhoto=?,workingHours=?,gpsKm=?,manualKm=?,manualKmReason=?,gpsGaps=?,lateOutType=?,lateOutReason=?,travelFrom=?,travelTo=?,odoKm=?,kmDiffReason=?,updatedAt=? WHERE id=?'
        )->execute([now_sql(), $lat, $lng, $outPhoto, $hours, $chk['gpsKm'], $manualKm, $manualReason, $chk['gaps'] ? json_encode($chk['gaps']) : null,
                    $lateType, $lateReason, $tFrom, $tTo, $odoKm, $kmReason ?: null, now_sql(), $record['id']]);
        if ($lateType) log_activity($auth['id'], 'LATE_PUNCH_OUT', 'Attendance', $record['id'], ['type' => $lateType, 'reason' => $lateReason, 'from' => $tFrom, 'to' => $tTo]);

        if ($closing !== null && $fx) FuelExpenseController::recordClosing($fx, $closing);
        $s2 = db()->prepare('SELECT * FROM `Attendance` WHERE id=? LIMIT 1'); $s2->execute([$record['id']]);
        $upd = $s2->fetch();
        sendSuccess(['record' => $upd], "Checked out. Working hours: {$upd['workingHours']}h");
    }

    // GET /api/attendance
    public function index(): void
    {
        $auth = authenticate();
        [$page, $limit, $offset] = paginate(31);
        $now = new DateTime('now');
        $month = qp('month') ? (int)qp('month') - 1 : (int)$now->format('n') - 1;
        $year  = qp('year')  ? (int)qp('year')       : (int)$now->format('Y');
        $from  = (new DateTime("$year-" . ($month+1) . "-01 00:00:00"))->format('Y-m-d H:i:s');
        $to    = (new DateTime("$year-" . ($month+1) . "-01 00:00:00"))->modify('+1 month')->format('Y-m-d H:i:s');

        $targetUserId = (in_array($auth['role'], ['ADMIN', 'SUPER_ADMIN'], true) && qp('userId')) ? qp('userId') : $auth['id'];
        $where = ['a.userId=?','a.date>=?','a.date<?']; $params = [$targetUserId,$from,$to];
        if (qp('status')) { $where[] = 'a.status=?'; $params[] = qp('status'); }
        $w = 'WHERE ' . implode(' AND ', $where);

        $s = db()->prepare("SELECT COUNT(*) FROM `Attendance` a $w"); $s->execute($params);
        $total = (int)$s->fetchColumn();

        $s2 = db()->prepare(
            "SELECT a.*, u.name AS u_name, u.department
             FROM `Attendance` a LEFT JOIN `User` u ON u.id=a.userId
             $w ORDER BY a.date DESC LIMIT ? OFFSET ?"
        );
        $s2->execute(array_merge($params, [$limit, $offset]));
        $items = array_map(function($r) {
            $r['user'] = ['name'=>$r['u_name'],'department'=>$r['department']];
            $r['checkInFormatted'] = fmt_ampm($r['checkIn']);
            $r['checkOutFormatted'] = fmt_ampm($r['checkOut']);
            unset($r['u_name'],$r['department']); return $r;
        }, $s2->fetchAll());
        sendPaginated($items, $total, $page, $limit, 'Attendance fetched');
    }

    // GET /api/attendance/all — admin only. Every user's punch in/out, grouped date-wise
    // (most recent date first), for the attendance register view.
    /**
     * v11.89: the people for a month list — every active employee (not the Super Admin), PLUS anyone
     * who punched or was marked in that month (a Super Admin who punches, someone made inactive or
     * removed later), so nobody's attendance goes missing from the totals / calendar.
     */
    private static function monthUsers(string $from, string $to, string $cols = 'id, name, role, department'): array
    {
        try {
            $s = db()->prepare("SELECT $cols FROM `User` u WHERE (u.isActive=1 AND u.deletedAt IS NULL AND u.role<>'SUPER_ADMIN')
                OR u.id IN (SELECT DISTINCT a.userId FROM `Attendance` a WHERE a.date>=? AND a.date<?) ORDER BY u.name");
            $s->execute(["$from 00:00:00", "$to 00:00:00"]);
        } catch (Throwable $e) {
            $cols2 = preg_replace('/,\s*(u\.)?(employeeCode|dateOfJoining)/', '', $cols);
            $s = db()->prepare("SELECT $cols2 FROM `User` u WHERE (u.isActive=1 AND u.role<>'SUPER_ADMIN')
                OR u.id IN (SELECT DISTINCT a.userId FROM `Attendance` a WHERE a.date>=? AND a.date<?) ORDER BY u.name");
            $s->execute(["$from 00:00:00", "$to 00:00:00"]);
        }
        return $s->fetchAll();
    }

    // GET /api/attendance/summary?month=&year=   Admin: each employee's month — present, half days,
    // absent, on leave, not marked (working days Mon–Sat so far), total / average hours.
    public function summary(): void
    {
        $auth = authenticate(); require_admin($auth);
        $y = (int) (qp('year') ?: date('Y')); $m = (int) (qp('month') ?: date('n'));
        if ($y < 2000 || $y > 2100 || $m < 1 || $m > 12) sendError('Choose a valid month.', 400);
        $from = sprintf('%04d-%02d-01', $y, $m);
        $to = date('Y-m-d', strtotime("$from +1 month"));                 // exclusive
        $last = min(date('Y-m-d'), date('Y-m-d', strtotime("$to -1 day")));
        $workDays = 0;
        for ($d = $from; $d <= $last; $d = date('Y-m-d', strtotime("$d +1 day"))) if (date('N', strtotime($d)) !== '7') $workDays++;
        $users = self::monthUsers($from, $to);
        $s = db()->prepare("SELECT userId, SUM(status='PRESENT') p, SUM(status='HALF_DAY') h, SUM(status='ABSENT') a, SUM(COALESCE(workingHours,0)) hrs,
                                   SUM(workingHours IS NOT NULL AND workingHours>0) wd
                            FROM `Attendance` WHERE date>=? AND date<? GROUP BY userId");
        $s->execute([$from . ' 00:00:00', $to . ' 00:00:00']);
        $att = []; foreach ($s->fetchAll() as $r) $att[$r['userId']] = $r;
        $lv = [];
        try {
            // approved leave days inside the month (absent marked from this page counts as absent)
            $q = db()->prepare("SELECT userId, fromDate, toDate, leaveType, totalDays, originalType FROM `Leave` WHERE status='APPROVED' AND leaveType<>'PERMISSION' AND fromDate<? AND toDate>=?");
            $q->execute([$to, $from]);
            foreach ($q->fetchAll() as $r) {
                $k = ($r['originalType'] ?? '') === 'ABSENT' ? 'absent' : 'leave';
                if ($r['leaveType'] === 'HALF_DAY') { $lv[$r['userId']][$k] = ($lv[$r['userId']][$k] ?? 0) + 0.5; continue; }
                $a = max(substr($r['fromDate'], 0, 10), $from); $b = min(substr($r['toDate'], 0, 10), $last);
                for ($d = $a; $d <= $b; $d = date('Y-m-d', strtotime("$d +1 day"))) if (date('N', strtotime($d)) !== '7') $lv[$r['userId']][$k] = ($lv[$r['userId']][$k] ?? 0) + 1;
            }
        } catch (Throwable $e) {}
        $rows = []; $tot = ['present' => 0, 'halfDays' => 0, 'absent' => 0, 'leave' => 0, 'notMarked' => 0, 'hours' => 0.0];
        foreach ($users as $u) {
            $a = $att[$u['id']] ?? null; $l = $lv[$u['id']] ?? [];
            $present = (int) ($a['p'] ?? 0); $half = (int) ($a['h'] ?? 0);
            $absent = (int) ($a['a'] ?? 0) + (float) ($l['absent'] ?? 0); $leave = (float) ($l['leave'] ?? 0);
            $hours = round((float) ($a['hrs'] ?? 0), 2); $wd = (int) ($a['wd'] ?? 0);
            $notMarked = max(0, $workDays - $present - $half - $absent - $leave);
            $r = ['id' => $u['id'], 'name' => $u['name'], 'role' => $u['role'], 'department' => $u['department'], 'present' => $present, 'halfDays' => $half,
                  'absent' => $absent, 'leave' => $leave, 'notMarked' => $notMarked, 'hours' => $hours, 'avgHours' => $wd ? round($hours / $wd, 2) : 0];
            foreach ($tot as $k => $_) $tot[$k] += $r[$k];
            $rows[] = $r;
        }
        $tot['hours'] = round($tot['hours'], 2);
        usort($rows, fn($x, $y2) => [$y2['present'] + $y2['halfDays'] / 2, $x['name']] <=> [$x['present'] + $x['halfDays'] / 2, $y2['name']]);
        sendSuccess(['employees' => $rows, 'totals' => $tot, 'workingDays' => $workDays, 'from' => $from, 'to' => $last]);
    }

    /**
     * GET /api/attendance/calendar?month=&year=[&userId=] — v11.71: the month day by day.
     * Admins get everyone (or one person); others only themselves.
     * Day codes: P present · PM present (marked by hand) · H half day · A absent · L leave · LP leave waiting
     *            · NM not marked (past working day) · S Sunday · F future · '' before joining.
     */
    public function calendar(): void
    {
        $auth = authenticate();
        $isAdmin = (ROLE_LEVELS[$auth['role']] ?? 0) >= ROLE_LEVELS['ADMIN'];
        $y = (int) (qp('year') ?: date('Y')); $m = (int) (qp('month') ?: date('n'));
        if ($y < 2000 || $y > 2100 || $m < 1 || $m > 12) sendError('Choose a valid month.', 400);
        $from = sprintf('%04d-%02d-01', $y, $m); $n = (int) date('t', strtotime($from));
        $to = date('Y-m-d', strtotime("$from +1 month")); $today = date('Y-m-d');
        $only = $isAdmin ? (string) qp('userId', '') : $auth['id'];
        if (qp('mine')) $only = $auth['id'];   // v11.94: "My attendance" — the signed-in person, admins too
        if ($only !== '') {
            // one person (themselves, or the one an admin picked) — shown even if made inactive later
            $sql = "SELECT id, name, role, department, employeeCode, dateOfJoining FROM `User` WHERE id=?";
            try { $st = db()->prepare($sql); $st->execute([$only]); }
            catch (Throwable $e) { $st = db()->prepare(str_replace(', employeeCode, dateOfJoining', '', $sql)); $st->execute([$only]); }
            $users = $st->fetchAll();
        } else {
            $users = self::monthUsers($from, $to, 'u.id, u.name, u.role, u.department, u.employeeCode, u.dateOfJoining');
        }
        if (!$users) sendSuccess(['month' => $m, 'year' => $y, 'days' => $n, 'users' => []]);
        $ids = array_column($users, 'id'); $in = implode(',', array_fill(0, count($ids), '?'));
        $a = db()->prepare("SELECT userId, DATE(date) d, checkIn, checkOut, workingHours, status, markedById FROM `Attendance` WHERE userId IN ($in) AND date>=? AND date<?");
        $a->execute(array_merge($ids, ["$from 00:00:00", "$to 00:00:00"]));
        $att = []; foreach ($a->fetchAll() as $r) $att[$r['userId']][$r['d']] = $r;
        $lv = [];
        try {
            $q = db()->prepare("SELECT userId, fromDate, toDate, leaveType, status, originalType, isLop FROM `Leave` WHERE userId IN ($in) AND status IN ('PENDING','APPROVED') AND leaveType<>'PERMISSION' AND fromDate<? AND toDate>=?");
            $q->execute(array_merge($ids, [$to, $from]));
            foreach ($q->fetchAll() as $r) {
                $a1 = max(substr($r['fromDate'], 0, 10), $from); $b1 = min(substr($r['toDate'], 0, 10), date('Y-m-d', strtotime("$to -1 day")));
                for ($d = $a1; $d <= $b1; $d = date('Y-m-d', strtotime("$d +1 day"))) $lv[$r['userId']][$d] = $r;
            }
        } catch (Throwable $e) {}
        $LBL = ['CASUAL' => 'Casual leave', 'SICK' => 'Sick leave', 'PERSONAL' => 'Personal leave', 'HALF_DAY' => 'Half day', 'EARNED' => 'Earned leave'];
        $out = [];
        foreach ($users as $u) {
            $days = []; $t = ['P' => 0, 'H' => 0, 'A' => 0, 'L' => 0, 'NM' => 0, 'NO' => 0, 'hours' => 0.0];
            $join = !empty($u['dateOfJoining']) ? substr($u['dateOfJoining'], 0, 10) : null;
            for ($i = 1; $i <= $n; $i++) {
                $d = sprintf('%04d-%02d-%02d', $y, $m, $i); $r = $att[$u['id']][$d] ?? null; $l = $lv[$u['id']][$d] ?? null;
                $sun = date('N', strtotime($d)) === '7';
                $c = ''; $note = '';
                if ($l && $l['status'] === 'APPROVED' && $l['leaveType'] === 'HALF_DAY') { $c = 'H'; $note = 'Half day'; }
                elseif ($l && $l['status'] === 'APPROVED' && ($l['originalType'] ?? '') === 'ABSENT') { $c = 'A'; $note = 'Absent (loss of pay)'; }
                elseif ($l && $l['status'] === 'APPROVED') { $c = 'L'; $note = ($LBL[$l['leaveType']] ?? $l['leaveType']) . (!empty($l['isLop']) ? ' (loss of pay)' : ''); }
                elseif ($r && $r['checkIn']) { $c = $r['status'] === 'HALF_DAY' ? 'H' : (!empty($r['markedById']) ? 'PM' : 'P'); }
                elseif ($r && $r['status'] === 'ABSENT') { $c = 'A'; }
                elseif ($l) { $c = 'LP'; $note = 'Leave asked — waiting'; }
                elseif ($d > $today) $c = 'F';
                elseif ($sun) $c = 'S';
                elseif ($join && $d < $join) $c = '';
                else $c = 'NM';
                if ($c === 'F' && $sun) $c = 'S';
                // v11.92: a past day punched in but never punched out (shown so the missing punch-out is seen)
                $noOut = ($c === 'P' || $c === 'PM') && $r && $r['checkIn'] && !$r['checkOut'] && $d < $today;
                if ($noOut) $t['NO']++;
                if ($c === 'P' || $c === 'PM') $t['P']++; elseif ($c === 'H') $t['H']++; elseif ($c === 'A') $t['A']++; elseif ($c === 'L') $t['L']++; elseif ($c === 'NM') $t['NM']++;
                if ($r && $r['workingHours'] !== null) $t['hours'] += (float) $r['workingHours'];
                $days[] = ['d' => $i, 'c' => $c, 'in' => $r && $r['checkIn'] ? substr($r['checkIn'], 11, 5) : null, 'out' => $r && $r['checkOut'] ? substr($r['checkOut'], 11, 5) : null,
                           'hrs' => $r && $r['workingHours'] !== null ? (float) $r['workingHours'] : null, 'note' => $note, 'noOut' => $noOut];
            }
            $t['hours'] = round($t['hours'], 1);
            $out[] = ['id' => $u['id'], 'name' => $u['name'], 'role' => $u['role'], 'department' => $u['department'], 'code' => $u['employeeCode'] ?? null, 'days' => $days, 'totals' => $t];
        }
        sendSuccess(['month' => $m, 'year' => $y, 'days' => $n, 'firstWeekday' => (int) date('N', strtotime($from)), 'today' => $today, 'users' => $out]);
    }

    public function all(): void
    {
        $auth = authenticate(); require_admin($auth);
        $now = new DateTime('now');
        $month = qp('month') ? (int)qp('month') - 1 : (int)$now->format('n') - 1;
        $year  = qp('year')  ? (int)qp('year')       : (int)$now->format('Y');
        $from  = (new DateTime("$year-" . ($month+1) . "-01 00:00:00"))->format('Y-m-d H:i:s');
        $to    = (new DateTime("$year-" . ($month+1) . "-01 00:00:00"))->modify('+1 month')->format('Y-m-d H:i:s');

        $where = ['a.date>=?','a.date<?']; $params = [$from,$to];
        if (qp('status'))     { $where[] = 'a.status=?';     $params[] = qp('status'); }
        if (qp('department')) { $where[] = 'u.department=?'; $params[] = qp('department'); }
        $w = 'WHERE ' . implode(' AND ', $where);

        $s = db()->prepare(
            "SELECT a.id,a.userId,a.date,a.checkIn,a.checkOut,a.workingHours,a.status,
                    a.checkInLat,a.checkInLng,a.checkOutLat,a.checkOutLng,a.checkInPhoto,a.checkOutPhoto,
                    a.gpsKm,a.manualKm,a.manualKmReason,a.lateOutType,a.lateOutReason,a.travelFrom,a.travelTo,a.odoKm,a.kmDiffReason,
                    u.name AS u_name, u.department
             FROM `Attendance` a LEFT JOIN `User` u ON u.id=a.userId
             $w ORDER BY a.date DESC, u.name ASC"
        );
        $s->execute($params);

        $grouped = [];
        foreach ($s->fetchAll() as $r) {
            $dateKey = (new DateTime($r['date']))->format('Y-m-d');
            $grouped[$dateKey][] = [
                'attendanceId'      => $r['id'],
                'user'              => ['id' => $r['userId'], 'name' => $r['u_name'], 'department' => $r['department']],
                'checkIn'           => $r['checkIn'],
                'checkOut'          => $r['checkOut'],
                'checkInFormatted'  => fmt_ampm($r['checkIn']),
                'checkOutFormatted' => fmt_ampm($r['checkOut']),
                'workingHours'      => $r['workingHours'],
                'status'            => $r['status'],
                'checkInLat'        => $r['checkInLat'] !== null ? (float)$r['checkInLat'] : null,
                'checkInLng'        => $r['checkInLng'] !== null ? (float)$r['checkInLng'] : null,
                'checkOutLat'       => $r['checkOutLat'] !== null ? (float)$r['checkOutLat'] : null,
                'checkOutLng'       => $r['checkOutLng'] !== null ? (float)$r['checkOutLng'] : null,
                'checkInPhoto'      => !empty($r['checkInPhoto']),
                'checkOutPhoto'     => !empty($r['checkOutPhoto']),
                // v11.47: km by GPS + km typed for GPS-off time, and why they punched out after 7 pm
                'gpsKm'             => $r['gpsKm'] !== null ? (float) $r['gpsKm'] : null,
                'manualKm'          => $r['manualKm'] !== null ? (float) $r['manualKm'] : null,
                'manualKmReason'    => $r['manualKmReason'],
                'odoKm'             => $r['odoKm'] !== null ? (float) $r['odoKm'] : null,
                'kmDiffReason'      => $r['kmDiffReason'],
                'lateOut'           => $r['lateOutType'] ? ['type' => $r['lateOutType'], 'label' => self::LATE_OUT_TYPES[$r['lateOutType']] ?? $r['lateOutType'],
                                        'reason' => $r['lateOutReason'], 'from' => $r['travelFrom'], 'to' => $r['travelTo']] : null,
            ];
        }
        krsort($grouped); // newest date first

        $days = [];
        foreach ($grouped as $date => $records) {
            $days[] = ['date' => $date, 'records' => $records];
        }

        sendSuccess(['days' => $days, 'from' => $from, 'to' => $to], 'Attendance fetched for all users');
    }

    /**
     * GET /api/attendance/day?date=Y-m-d — admin: every active employee for one day:
     * punched in (present), on leave (type), marked absent, or not marked yet.
     */
    public function day(): void
    {
        $auth = authenticate(); $rules = self::gate($auth);
        new LeaveController();   // makes sure the Leave table has its newer columns
        $d = substr((string) qp('date', date('Y-m-d')), 0, 10);
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d)) $d = date('Y-m-d');
        $us = db()->prepare("SELECT id, name, role, department FROM `User` WHERE isActive=1 OR id IN (SELECT userId FROM `Attendance` WHERE DATE(date)=?)
            ORDER BY FIELD(role,'SALES_ENGINEER','SALES','MANAGER','ACCOUNTS','ADMIN','SUPER_ADMIN'), name");
        $us->execute([$d]); $users = $us->fetchAll();
        $a = db()->prepare('SELECT a.id, a.userId, a.checkIn, a.checkOut, a.workingHours, a.status, a.markedById, a.markedAt, a.markedReason, m.name AS markedByName
            FROM `Attendance` a LEFT JOIN `User` m ON m.id=a.markedById WHERE DATE(a.date)=?'); $a->execute([$d]);
        $att = []; foreach ($a->fetchAll() as $r) $att[$r['userId']] = $r;
        $l = db()->prepare("SELECT l.id, l.userId, l.leaveType, l.totalDays, l.fromDate, l.toDate, l.reason, l.isLop, l.originalType, l.status, l.convertedById, a.name AS byName
            FROM `Leave` l LEFT JOIN `User` a ON a.id=l.approvedById
            WHERE l.status IN ('PENDING','APPROVED') AND l.leaveType<>'PERMISSION' AND DATE(l.fromDate)<=? AND DATE(l.toDate)>=?");
        $l->execute([$d, $d]);
        $lv = []; foreach ($l->fetchAll() as $r) $lv[$r['userId']] = $r;
        $rows = [];
        foreach ($users as $u) {
            $r = $att[$u['id']] ?? null; $x = $lv[$u['id']] ?? null;
            $state = $x ? ($x['originalType'] === 'ABSENT' ? 'ABSENT' : ($x['status'] === 'PENDING' ? 'LEAVE_PENDING' : ($x['leaveType'] === 'HALF_DAY' ? 'HALF_DAY' : 'ON_LEAVE'))) : 'NOT_MARKED';
            if ($r && $r['checkIn'] && !in_array($state, ['HALF_DAY'], true)) $state = $x ? $state . '+PUNCHED' : 'PRESENT';
            $rows[] = ['user' => $u, 'state' => $state,
                'attendance' => $r ? ['id' => $r['id'], 'checkIn' => fmt_ampm($r['checkIn']), 'checkOut' => fmt_ampm($r['checkOut']), 'workingHours' => $r['workingHours'], 'status' => $r['status'],
                    'in' => $r['checkIn'] ? substr($r['checkIn'], 11, 5) : null, 'out' => $r['checkOut'] ? substr($r['checkOut'], 11, 5) : null,
                    'marked' => !empty($r['markedById']) ? ['by' => $r['markedByName'], 'at' => $r['markedAt'], 'reason' => $r['markedReason']] : null] : null,
                'leave' => $x ? ['id' => $x['id'], 'type' => $x['leaveType'], 'label' => $x['originalType'] === 'ABSENT' ? 'Absent' : (LeaveController::LABELS[$x['leaveType']] ?? $x['leaveType']),
                    'days' => (float) $x['totalDays'], 'from' => substr($x['fromDate'], 0, 10), 'to' => substr($x['toDate'], 0, 10), 'reason' => $x['reason'], 'lop' => !empty($x['isLop']),
                    'status' => $x['status'], 'by' => $x['byName'], 'marked' => !empty($x['convertedById'])] : null];
        }
        $count = array_count_values(array_map(fn($r) => explode('+', $r['state'])[0], $rows));
        $back = (int) floor((strtotime(date('Y-m-d')) - strtotime($d)) / 86400);
        $locked = $auth['role'] !== 'SUPER_ADMIN' && $rules['backDays'] > 0 && $back > $rules['backDays'];
        sendSuccess(['date' => $d, 'rows' => $rows, 'counts' => $count, 'rules' => $rules, 'locked' => $locked, 'canEditRules' => $auth['role'] === 'SUPER_ADMIN']);
    }

    /* v11.70: who may mark present / absent by hand, and how far back - set by the Super Admin */
    private const MARK_WHO = ['ADMIN' => 'Admins and Super Admin', 'SUPER_ADMIN' => 'Super Admin only'];
    public static function markRules(): array
    {
        $r = ['who' => 'ADMIN', 'backDays' => 31, 'reasonRequired' => true];
        try { $s = db()->prepare("SELECT v FROM `AppSetting` WHERE k='attendance-mark'"); $s->execute(); $v = json_decode((string) $s->fetchColumn(), true); } catch (Throwable $e) { $v = null; }
        if (is_array($v)) {
            if (isset($v['who']) && isset(self::MARK_WHO[$v['who']])) $r['who'] = $v['who'];
            if (isset($v['backDays']) && is_numeric($v['backDays'])) $r['backDays'] = max(0, min(366, (int) $v['backDays']));
            if (isset($v['reasonRequired'])) $r['reasonRequired'] = (bool) $v['reasonRequired'];
        }
        return $r;
    }
    /** Stops the request unless this user may mark attendance (and, with a date, that day is not too far back). */
    private static function gate(array $auth, ?string $date = null): array
    {
        $r = self::markRules();
        require_role($auth, $r['who']);
        if ($date !== null && $auth['role'] !== 'SUPER_ADMIN' && $r['backDays'] > 0) {
            $back = (int) floor((strtotime(date('Y-m-d')) - strtotime($date)) / 86400);
            if ($back > $r['backDays']) sendError('Attendance older than ' . $r['backDays'] . ' days can only be changed by the Super Admin.', 403);
        }
        return $r;
    }
    // GET /api/attendance/mark-settings — the rules + whether this user may change them
    public function markSettings(): void
    {
        $auth = authenticate(); $r = self::gate($auth);
        sendSuccess($r + ['canEdit' => $auth['role'] === 'SUPER_ADMIN', 'whoOptions' => self::MARK_WHO]);
    }
    // PUT /api/attendance/mark-settings — Super Admin: { who, backDays, reasonRequired }
    public function saveMarkSettings(): void
    {
        $auth = authenticate(); require_super_admin($auth);
        $b = request_body();
        $who = strtoupper((string) ($b['who'] ?? 'ADMIN'));
        if (!isset(self::MARK_WHO[$who])) sendError('Choose who may mark attendance.', 400);
        $v = ['who' => $who, 'backDays' => max(0, min(366, (int) ($b['backDays'] ?? 31))), 'reasonRequired' => !empty($b['reasonRequired'])];
        db()->prepare('INSERT INTO `AppSetting` (k,v,updatedById,updatedAt) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE v=VALUES(v), updatedById=VALUES(updatedById), updatedAt=VALUES(updatedAt)')
            ->execute(['attendance-mark', json_encode($v), $auth['id'], now_sql()]);
        log_activity($auth['id'], 'ATTENDANCE_MARK_RULES', 'AppSetting', 'attendance-mark', $v);
        sendSuccess($v, 'Saved');
    }
    private static function hm(string $t, string $label): string
    {
        $t = trim($t);
        if (!preg_match('/^([01]?\d|2[0-3]):([0-5]\d)$/', $t, $m)) sendError($label . ' must be a time like 09:30.', 400);
        return sprintf('%02d:%02d:00', (int) $m[1], (int) $m[2]);
    }
    /** present by hand: an attendance row with the typed times, marked by whom and why */
    private function markPresent(array $auth, array $b, array $usr, string $d, array $rules): void
    {
        if ($d > date('Y-m-d')) sendError('A future day cannot be marked present.', 400);
        $reason = trim((string) ($b['reason'] ?? ''));
        if ($rules['reasonRequired'] && $reason === '') sendError('Write the reason (e.g. forgot to punch in, phone not working).', 400);
        $in = self::hm((string) ($b['checkIn'] ?? '09:30'), 'In time');
        $out = trim((string) ($b['checkOut'] ?? '')) !== '' ? self::hm((string) $b['checkOut'], 'Out time') : null;
        if ($out !== null && $out <= $in) sendError('Out time must be after the in time.', 400);
        $p = db()->prepare('SELECT checkIn FROM `Attendance` WHERE userId=? AND DATE(date)=? LIMIT 1'); $p->execute([$usr['id'], $d]);
        if ($p->fetch()) sendError($usr['name'] . ' already has attendance on that day — change it there instead.', 400);
        $ov = db()->prepare("SELECT leaveType FROM `Leave` WHERE userId=? AND status IN ('PENDING','APPROVED') AND leaveType NOT IN ('PERMISSION','HALF_DAY') AND DATE(fromDate)<=? AND DATE(toDate)>=? LIMIT 1");
        $ov->execute([$usr['id'], $d, $d]);
        if ($ov->fetch()) sendError($usr['name'] . ' has leave / absent on that day — undo it first.', 400);
        $hrs = $out !== null ? round((strtotime("$d $out") - strtotime("$d $in")) / 3600, 2) : null;
        $id = gen_id(); $now = now_sql();
        db()->prepare("INSERT INTO `Attendance` (id,userId,date,checkIn,checkOut,workingHours,status,adminNote,approvedById,approvedAt,markedById,markedAt,markedReason,createdAt,updatedAt)
                       VALUES (?,?,?,?,?,?,'PRESENT',?,?,?,?,?,?,?,?)")
            ->execute([$id, $usr['id'], "$d 00:00:00", "$d $in", $out !== null ? "$d $out" : null, $hrs, 'Marked present by admin', $auth['id'], $now, $auth['id'], $now, mb_substr($reason, 0, 1000), $now, $now]);
        log_activity($auth['id'], 'ATTENDANCE_MARKED', 'Attendance', $id, ['userId' => $usr['id'], 'kind' => 'PRESENT', 'date' => $d, 'in' => $in, 'out' => $out, 'reason' => $reason]);
        sendSuccess(['id' => $id], $usr['name'] . ' marked present · ' . date('j M', strtotime($d)) . ' · ' . substr($in, 0, 5) . ($out ? '–' . substr($out, 0, 5) : ''), 201);
    }
    // PATCH /api/attendance/mark-present/:attendanceId — change the times / reason of a hand-marked present
    public function editPresent(string $id): void
    {
        $auth = authenticate();
        $s = db()->prepare('SELECT a.*, u.name FROM `Attendance` a JOIN `User` u ON u.id=a.userId WHERE a.id=?'); $s->execute([$id]);
        $r = $s->fetch();
        if (!$r) sendError('Not found.', 404);
        $d = substr($r['date'], 0, 10);
        $rules = self::gate($auth, $d);
        if (empty($r['markedById'])) sendError('This was punched in by ' . $r['name'] . ' — only hand-marked days can be changed here.', 400);
        $b = request_body();
        $in = self::hm((string) ($b['checkIn'] ?? substr((string) $r['checkIn'], 11, 5)), 'In time');
        $out = trim((string) ($b['checkOut'] ?? '')) !== '' ? self::hm((string) $b['checkOut'], 'Out time') : null;
        if ($out !== null && $out <= $in) sendError('Out time must be after the in time.', 400);
        $reason = trim((string) ($b['reason'] ?? $r['markedReason']));
        if ($rules['reasonRequired'] && $reason === '') sendError('Write the reason.', 400);
        $hrs = $out !== null ? round((strtotime("$d $out") - strtotime("$d $in")) / 3600, 2) : null;
        db()->prepare('UPDATE `Attendance` SET checkIn=?, checkOut=?, workingHours=?, markedById=?, markedAt=?, markedReason=?, updatedAt=? WHERE id=?')
            ->execute(["$d $in", $out !== null ? "$d $out" : null, $hrs, $auth['id'], now_sql(), mb_substr($reason, 0, 1000), now_sql(), $id]);
        log_activity($auth['id'], 'ATTENDANCE_MARK_EDITED', 'Attendance', $id, ['in' => $in, 'out' => $out, 'reason' => $reason]);
        sendSuccess([], 'Saved');
    }

    // POST /api/attendance/mark — admin: { userId, date, kind: ABSENT|CASUAL|SICK|PERSONAL|HALF_DAY, days?, reason?, lop? }
    // Saved as an approved leave so the leave page, calendar and payslip all count it (absent = loss of pay).
    public function mark(): void
    {
        $auth = authenticate(); self::gate($auth);
        new LeaveController();
        $b = request_body();
        $uid = trim((string) ($b['userId'] ?? ''));
        $u = db()->prepare('SELECT id, name FROM `User` WHERE id=? AND isActive=1'); $u->execute([$uid]);
        $usr = $u->fetch();
        if (!$usr) sendError('Choose the employee.', 400);
        $from = substr((string) ($b['date'] ?? ''), 0, 10);
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $from)) sendError('Choose the date.', 400);
        $rules = self::gate($auth, $from);
        $kind = strtoupper(trim((string) ($b['kind'] ?? '')));
        if ($kind === 'PRESENT') { $this->markPresent($auth, $b, $usr, $from, $rules); return; }
        if ($kind === 'ABSENT' && $rules['reasonRequired'] && trim((string) ($b['reason'] ?? '')) === '') sendError('Write the reason (e.g. did not come, not informed).', 400);
        if (!in_array($kind, ['ABSENT', 'CASUAL', 'SICK', 'PERSONAL', 'HALF_DAY'], true)) sendError('Choose absent, casual / sick / personal leave or half day.', 400);
        $days = $kind === 'HALF_DAY' ? 0.5 : max(1, min(60, (int) ($b['days'] ?? 1)));
        $to = $kind === 'HALF_DAY' ? $from : date('Y-m-d', strtotime("$from +" . ((int) $days - 1) . ' days'));
        $type = $kind === 'ABSENT' ? 'CASUAL' : $kind;
        $lop = $kind === 'ABSENT' ? 1 : (!empty($b['lop']) ? 1 : 0);
        if ($kind !== 'HALF_DAY') {
            $p = db()->prepare('SELECT checkIn FROM `Attendance` WHERE userId=? AND DATE(date) BETWEEN ? AND ? AND checkIn IS NOT NULL LIMIT 1'); $p->execute([$uid, $from, $to]);
            if ($ci = $p->fetchColumn()) sendError($usr['name'] . ' punched in at ' . fmt_ampm($ci) . ' on that day — mark a half day instead, or check the date.', 400);
        }
        $ov = db()->prepare("SELECT id FROM `Leave` WHERE userId=? AND status IN ('PENDING','APPROVED') AND leaveType<>'PERMISSION' AND DATE(fromDate)<=? AND DATE(toDate)>=? LIMIT 1");
        $ov->execute([$uid, $to, $from]);
        if ($ov->fetch()) sendError($usr['name'] . ' already has leave on that day — undo it first, or approve it on the Leave page.', 400);
        $label = ['ABSENT' => 'Absent', 'CASUAL' => 'Casual leave', 'SICK' => 'Sick leave', 'PERSONAL' => 'Personal leave', 'HALF_DAY' => 'Half day'][$kind];
        $reason = trim((string) ($b['reason'] ?? ''));
        $reason = mb_substr(($kind === 'ABSENT' ? 'Absent' : $label) . ' — marked by admin' . ($reason !== '' ? ': ' . $reason : ''), 0, 2000);
        $id = gen_id(); $now = now_sql();
        db()->prepare("INSERT INTO `Leave` (id,userId,leaveType,fromDate,toDate,totalDays,reason,status,approvedById,approvedAt,isLop,originalType,convertedById,convertedAt,createdAt,updatedAt)
                       VALUES (?,?,?,?,?,?,?,'APPROVED',?,?,?,?,?,?,?,?)")
            ->execute([$id, $uid, $type, "$from 00:00:00", "$to 00:00:00", $days, $reason, $auth['id'], $now, $lop, $kind === 'ABSENT' ? 'ABSENT' : null, $auth['id'], $now, $now, $now]);
        log_activity($auth['id'], 'ATTENDANCE_MARKED', 'Leave', $id, ['userId' => $uid, 'kind' => $kind, 'date' => $from, 'days' => $days]);
        sendSuccess(['id' => $id], $usr['name'] . ' marked ' . strtolower($label) . ($days > 1 ? " for $days days" : '') . ' · ' . date('j M', strtotime($from)), 201);
    }

    // DELETE /api/attendance/mark/:leaveId — admin: undo an absent / leave marked from this page
    public function unmark(string $id): void
    {
        $auth = authenticate(); self::gate($auth);
        // v11.70: a hand-marked present
        $p = db()->prepare('SELECT id, userId, date, markedById FROM `Attendance` WHERE id=?'); $p->execute([$id]);
        if ($pa = $p->fetch()) {
            self::gate($auth, substr($pa['date'], 0, 10));
            if (empty($pa['markedById'])) sendError('This day was punched in by the employee — it cannot be removed here.', 400);
            db()->prepare('DELETE FROM `Attendance` WHERE id=?')->execute([$id]);
            log_activity($auth['id'], 'ATTENDANCE_UNMARKED', 'Attendance', $id, ['userId' => $pa['userId'], 'kind' => 'PRESENT']);
            sendSuccess([], 'Removed');
        }
        $s = db()->prepare('SELECT id, userId, convertedById, reason, fromDate FROM `Leave` WHERE id=?'); $s->execute([$id]);
        $r = $s->fetch();
        if (!$r) sendError('Not found.', 404);
        self::gate($auth, substr($r['fromDate'], 0, 10));
        if (empty($r['convertedById'])) sendError('This leave was applied by the employee — reject it on the Leave page instead.', 400);
        db()->prepare('DELETE FROM `Leave` WHERE id=?')->execute([$id]);
        log_activity($auth['id'], 'ATTENDANCE_UNMARKED', 'Leave', $id, ['userId' => $r['userId']]);
        sendSuccess([], 'Removed');
    }

    // GET /api/attendance/today
    public function today(): void
    {
        $auth = authenticate();
        $rec = self::openRecord($auth['id']);
        $fx = null;
        if ($rec) { try { $f = db()->prepare('SELECT openingMeter, closingMeter FROM `FuelExpense` WHERE attendanceId=? LIMIT 1'); $f->execute([$rec['id']]); $fx = $f->fetch() ?: null; } catch (PDOException $e) {} }
        sendSuccess(['record' => $rec, 'window' => $this->window($auth['id']),
                     'odometerRequired' => FuelExpenseController::odometerRequired($auth['id']),
                     'openingMeter' => $fx && $fx['openingMeter'] !== null ? (float) $fx['openingMeter'] : null,
                     'lastClosingMeter' => self::lastClosing($auth['id'])]);
    }

    /** The last closing odometer reading, shown as a hint at punch in. */
    private static function lastClosing(string $uid): ?float
    {
        try {
            $s = db()->prepare('SELECT closingMeter FROM `FuelExpense` WHERE userId=? AND closingMeter IS NOT NULL ORDER BY date DESC LIMIT 1');
            $s->execute([$uid]); $v = $s->fetchColumn();
            return $v === false || $v === null ? null : (float) $v;
        } catch (PDOException $e) { return null; }
    }

    // POST /api/attendance/late-request { reason } — after the grace time, ask an admin to release punch-in
    public function lateRequest(): void
    {
        $auth = authenticate();
        $reason = trim((string) (request_body()['reason'] ?? ''));
        if ($reason === '') sendError('Give the reason you are late.', 400);
        $w = $this->window($auth['id']);
        if ($w['phase'] !== 'LOCKED') sendError('Punch-in is still open — punch in now.', 400);
        if ($w['request'] && in_array($w['request']['status'], ['PENDING', 'APPROVED'], true)) sendError('You already sent a request today.', 400);
        $id = gen_id();
        db()->prepare('INSERT INTO `PunchRequest` (id,userId,date,reason,status,createdAt) VALUES (?,?,?,?,\'PENDING\',?)')
            ->execute([$id, $auth['id'], date('Y-m-d'), mb_substr($reason, 0, 1000), now_sql()]);
        log_activity($auth['id'], 'LATE_PUNCH_REQUESTED', 'PunchRequest', $id, []);
        sendSuccess(['window' => $this->window($auth['id'])], 'Request sent — you can punch in once an admin approves it.', 201);
    }

    // GET /api/attendance/late-requests?status=PENDING — admin-tier: everyone's; others: their own
    public function lateRequests(): void
    {
        $auth = authenticate();
        $where = []; $p = [];
        if (!is_admin_tier($auth['role'])) { $where[] = 'r.userId=?'; $p[] = $auth['id']; }
        if (qp('status')) { $where[] = 'r.status=?'; $p[] = strtoupper(qp('status')); }
        $s = db()->prepare('SELECT r.*, u.name AS userName, u.department, d.name AS decidedByName FROM `PunchRequest` r
                            LEFT JOIN `User` u ON u.id=r.userId LEFT JOIN `User` d ON d.id=r.decidedById ' . ($where ? 'WHERE ' . implode(' AND ', $where) : '') . '
                            ORDER BY (r.status=\'PENDING\') DESC, r.createdAt DESC LIMIT 100');
        $s->execute($p);
        sendSuccess(['requests' => $s->fetchAll()]);
    }

    // PATCH /api/attendance/late-requests/:id { status: APPROVED|REJECTED, note }
    public function decideLateRequest(string $id): void
    {
        $auth = authenticate();
        if (!is_admin_tier($auth['role'])) sendError('Only managers and admins can release punch-in.', 403);
        $b = request_body();
        $st = strtoupper((string) ($b['status'] ?? ''));
        if (!in_array($st, ['APPROVED', 'REJECTED'], true)) sendError('Approve or reject.', 400);
        $note = trim((string) ($b['note'] ?? ''));
        if ($st === 'REJECTED' && $note === '') sendError('Give a reason for rejecting.', 400);
        $u = db()->prepare("UPDATE `PunchRequest` SET status=?, adminNote=?, decidedById=?, decidedAt=? WHERE id=? AND status='PENDING'");
        $u->execute([$st, $note ?: null, $auth['id'], now_sql(), $id]);
        if (!$u->rowCount()) sendError('Request not found or already decided.', 404);
        log_activity($auth['id'], 'LATE_PUNCH_' . $st, 'PunchRequest', $id, []);
        sendSuccess([], $st === 'APPROVED' ? 'Punch-in released' : 'Request rejected');
    }

    // GET /api/attendance/:id/photo[?kind=out] — the punch-in (or punch-out) photo (own, or admin-tier)
    public function photo(string $id): void
    {
        $auth = authenticate();
        $col = qp('kind') === 'out' ? 'checkOutPhoto' : 'checkInPhoto';
        $s = db()->prepare("SELECT userId, `$col` AS file FROM `Attendance` WHERE id=?"); $s->execute([$id]);
        $r = $s->fetch();
        if (!$r || !$r['file']) sendError('No photo.', 404);
        if ($r['userId'] !== $auth['id'] && !is_admin_tier($auth['role'])) sendError('Not allowed.', 403);
        $path = UPLOADS_PATH . '/attendance/' . basename($r['file']);
        if (!is_file($path)) sendError('Photo missing on the server.', 404);
        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        header('Content-Type: ' . ($ext === 'png' ? 'image/png' : ($ext === 'webp' ? 'image/webp' : 'image/jpeg')));
        header('Cache-Control: private, max-age=86400');
        readfile($path); exit;
    }

    private static function km(float $v): string { return rtrim(rtrim(number_format($v, 1, '.', ''), '0'), '.'); }

    private static function ampm(string $hm): string { return date('g:i a', strtotime('2000-01-01 ' . $hm)); }

    /**
     * Punch-out facts for today's record: the phase (EARLY before 18:30, WINDOW 18:30–19:30, LATE after),
     * km by GPS so far, and — for field staff — the stretches with no location point for 20+ min (phone / GPS off).
     */
    public static function outCheck(string $uid, array $record): array
    {
        $now = date('H:i', self::nowTs());
        $phase = $now < self::OUT_FROM ? 'EARLY' : ($now < self::OUT_UNTIL ? 'WINDOW' : 'LATE');
        if (substr((string) $record['checkIn'], 0, 10) < date('Y-m-d', self::nowTs())) $phase = 'LATE';   // past midnight
        $p = db()->prepare('SELECT lat, lng, accuracy, capturedAt FROM `LocationPing` WHERE attendanceId=? ORDER BY capturedAt');
        $p->execute([$record['id']]);
        $pts = $p->fetchAll();
        $km = round(LocationHistoryController::distanceKm($pts, $record), 2);
        $field = FuelExpenseController::odometerRequired($uid);
        $gaps = [];
        if ($field) {
            $times = [strtotime((string) $record['checkIn'])];
            foreach ($pts as $q) $times[] = strtotime((string) $q['capturedAt']);
            $times[] = self::nowTs();
            sort($times);
            for ($i = 1; $i < count($times); $i++) {
                $min = (int) floor(($times[$i] - $times[$i - 1]) / 60);
                if ($min >= self::GAP_MINUTES) $gaps[] = ['from' => date('H:i', $times[$i - 1]), 'to' => date('H:i', $times[$i]), 'minutes' => $min];
            }
        }
        $off = 0;
        try { $o = db()->prepare("SELECT COUNT(*) FROM `StationaryLog` WHERE userId=? AND eventType='LOCATION_OFF' AND detectedAt>=?"); $o->execute([$uid, substr((string) $record['checkIn'], 0, 10) . ' 00:00:00']); $off = (int) $o->fetchColumn(); } catch (PDOException $e) {}
        $opening = null;
        try { $f = db()->prepare('SELECT openingMeter FROM `FuelExpense` WHERE attendanceId=? LIMIT 1'); $f->execute([$record['id']]); $v = $f->fetchColumn(); $opening = $v !== false && $v !== null ? (float) $v : null; } catch (PDOException $e) {}
        return ['now' => date('H:i:s', self::nowTs()), 'outFrom' => self::OUT_FROM, 'outUntil' => self::OUT_UNTIL, 'phase' => $phase,
                'gpsKm' => $km, 'points' => count($pts), 'fieldStaff' => $field, 'gaps' => $gaps, 'gapMinutes' => array_sum(array_column($gaps, 'minutes')),
                'locationOff' => $off, 'openingMeter' => $opening, 'suggestedClosing' => $opening !== null ? round($opening + $km, 1) : null,
                'lateOutTypes' => self::LATE_OUT_TYPES, 'kmTolerance' => self::KM_TOLERANCE];
    }

    // GET /api/attendance/punch-out-check — what the punch-out form has to ask (late reason, GPS-off reason / km)
    public function punchOutCheck(): void
    {
        $auth = authenticate();
        $r = self::openRecord($auth['id']);
        if (!$r || !$r['checkIn']) sendError('No punch-in found for today — punch in first.', 400);
        if ($r['checkOut']) sendError('You are already punched out today (at ' . fmt_ampm($r['checkOut']) . ').', 409);
        sendSuccess(self::outCheck($auth['id'], $r));
    }

    // POST /api/attendance/ping
    public function ping(): void
    {
        $auth = authenticate();
        $b = request_body();
        if (!isset($b['lat'],$b['lng'])) sendError('lat and lng are required.', 400);

        $open = self::openRecord($auth['id']);
        $rec = $open && $open['checkIn'] && !$open['checkOut'] ? ['id' => $open['id']] : null;
        if (!$rec) sendError('No active check-in session. Punch in first.', 400);

        // A point the phone kept while it had no network is sent later with the time it was taken ("at", ms):
        // stored at that time (between punch in and now), so the route and km stay complete.
        $at = now_sql();
        if (isset($b['at']) && is_numeric($b['at'])) {
            $ts = (int) floor((float) $b['at'] / 1000);
            $ci = db()->prepare('SELECT checkIn FROM `Attendance` WHERE id=?'); $ci->execute([$rec['id']]);
            $in = strtotime((string) $ci->fetchColumn());
            if ($ts >= $in && $ts <= time() + 60) $at = date('Y-m-d H:i:s', min($ts, time()));
        }
        $acc = isset($b['accuracy']) && is_numeric($b['accuracy']) ? (float) $b['accuracy'] : null;
        if ($acc !== null && $acc > 2000) sendSuccess(['ping' => null], 'Location too vague — not recorded');   // a tower guess kilometres off
        $id = gen_id();
        db()->prepare('INSERT INTO `LocationPing` (id,attendanceId,lat,lng,accuracy,capturedAt,receivedAt) VALUES (?,?,?,?,?,?,?)')
           ->execute([$id, $rec['id'], (float)$b['lat'], (float)$b['lng'], $acc, $at, now_sql()]);
        // 6:30 pm: remind once to punch out (shows as an alert on the phone too)
        if (date('H:i', self::nowTs()) >= self::OUT_FROM) {
            try {
                $u = db()->prepare('UPDATE `Attendance` SET outRemindedAt=? WHERE id=? AND outRemindedAt IS NULL'); $u->execute([now_sql(), $rec['id']]);
                if ($u->rowCount() === 1) {
                    ChangeNotice::ensure();
                    db()->prepare('INSERT INTO `ChangeNotice` (id,userId,byId,title,body,link,createdAt) VALUES (?,?,?,?,?,?,?)')
                        ->execute([gen_id(), $auth['id'], $auth['id'], '🕡 Time to punch out', 'Please punch out between ' . self::ampm(self::OUT_FROM) . ' and ' . self::ampm(self::OUT_UNTIL) . ' with your closing odometer. Working late or travelling? You will be asked the reason.', '/attendance/', now_sql()]);
                }
            } catch (Throwable $e) { error_log('Punch-out reminder: ' . $e->getMessage()); }
        }
        $s2 = db()->prepare('SELECT * FROM `LocationPing` WHERE id=? LIMIT 1'); $s2->execute([$id]);
        sendSuccess(['ping' => $s2->fetch()], 'Location recorded', 201);
    }

    // GET /api/attendance/live
    public function live(): void
    {
        $auth = authenticate(); require_admin($auth);
        $start = start_of_day(); $end = start_of_day_plus(1);
        $s = db()->prepare(
            'SELECT a.id,a.checkIn,a.checkInLat,a.checkInLng,u.id AS u_id,u.name AS u_name,u.department,u.phone
             FROM `Attendance` a LEFT JOIN `User` u ON u.id=a.userId
             WHERE a.date>=? AND a.date<? AND a.checkIn IS NOT NULL AND a.checkOut IS NULL
             ORDER BY a.checkIn DESC'
        );
        $s->execute([$start, $end]);
        $records = $s->fetchAll();

        $live = [];
        $ps = db()->prepare('SELECT lat,lng,accuracy,capturedAt FROM `LocationPing` WHERE attendanceId=? ORDER BY capturedAt DESC LIMIT 25');
        foreach ($records as $r) {
            // v11.59: the latest GOOD fix — a vague tower / Wi-Fi guess (accuracy worse than 150 m) put the pin kilometres away
            $ps->execute([$r['id']]);
            $recent = $ps->fetchAll();
            $lastPing = null;
            foreach ($recent as $q) if ($q['lat'] !== null && ($q['accuracy'] === null || (float) $q['accuracy'] <= 150)) { $lastPing = $q; break; }
            if (!$lastPing && $recent) $lastPing = $recent[0];
            if ($lastPing && $recent && $recent[0]['capturedAt'] > $lastPing['capturedAt']) $lastPing['capturedAt'] = $recent[0]['capturedAt'];   // "last seen" = the phone's latest report
            $live[] = [
                'attendanceId' => $r['id'],
                'user'         => ['id'=>$r['u_id'],'name'=>$r['u_name'],'department'=>$r['department'],'phone'=>$r['phone']],
                'checkIn'      => $r['checkIn'],
                'checkInLat'   => $r['checkInLat'] !== null ? (float)$r['checkInLat'] : null,
                'checkInLng'   => $r['checkInLng'] !== null ? (float)$r['checkInLng'] : null,
                'lastLocation' => $lastPing
                    ? ['lat'=>(float)$lastPing['lat'],'lng'=>(float)$lastPing['lng'],'capturedAt'=>$lastPing['capturedAt']]
                    : ($r['checkInLat'] !== null ? ['lat'=>(float)$r['checkInLat'],'lng'=>(float)$r['checkInLng'],'capturedAt'=>$r['checkIn']] : null),
            ];
        }
        sendSuccess(['live' => $live, 'count' => count($live)], 'Live tracking data fetched');
    }

    // GET /api/attendance/:id/locations
    public function locations(string $id): void
    {
        $auth = authenticate();
        $s = db()->prepare('SELECT a.*,u.id AS u_id,u.name AS u_name FROM `Attendance` a LEFT JOIN `User` u ON u.id=a.userId WHERE a.id=? LIMIT 1');
        $s->execute([$id]);
        $record = $s->fetch();
        if (!$record) sendError('Attendance record not found.', 404);
        if (!is_admin_tier($auth['role']) && $record['userId'] !== $auth['id'])
            sendError('Not authorized to view this record.', 403);
        $record['user'] = ['id'=>$record['u_id'],'name'=>$record['u_name']];
        unset($record['u_id'],$record['u_name']);

        $ps = db()->prepare('SELECT * FROM `LocationPing` WHERE attendanceId=? ORDER BY capturedAt ASC');
        $ps->execute([$id]);
        $raw = $ps->fetchAll();
        // v11.59: the trail drawn on Live tracking = the cleaned route (as on Location history): vague fixes,
        // GPS jitter and impossible jumps removed, so it no longer zig-zags across the city
        $pings = $raw;
        try {
            $path = LocationHistoryController::cleanPath(LocationHistoryController::withEnds($raw, $record));
            if ($path) $pings = array_map(fn($p) => ['lat' => $p['lat'], 'lng' => $p['lng'], 'capturedAt' => $p['at'], 'until' => $p['until'], 'km' => $p['km']], $path);
        } catch (Throwable $e) { /* fall back to the raw points */ }
        sendSuccess(['record'=>$record,'pings'=>$pings,'rawCount'=>count($raw),'km'=>$pings && isset(end($pings)['km']) ? end($pings)['km'] : null], 'Location trail fetched');
    }

    // PATCH /api/attendance/:id/approve
    public function approve(string $id): void
    {
        $auth = authenticate(); require_admin($auth);
        $b = request_body();
        $status = $b['status'] ?? '';
        if (!in_array($status, ['APPROVED','REJECTED'])) sendError('Status must be APPROVED or REJECTED.', 400);
        $s = db()->prepare('UPDATE `Attendance` SET status=?,adminNote=?,approvedById=?,approvedAt=?,updatedAt=? WHERE id=?');
        if (!$s->execute([$status,$b['adminNote']??null,$auth['id'],now_sql(),now_sql(),$id])||$s->rowCount()===0)
            sendError('Attendance record not found.', 404);
        $s2 = db()->prepare('SELECT * FROM `Attendance` WHERE id=? LIMIT 1'); $s2->execute([$id]);
        sendSuccess(['record'=>$s2->fetch()], 'Attendance ' . strtolower($status));
    }

    // GET /api/attendance/export
    public function export(): void
    {
        $auth = authenticate(); require_admin($auth);
        $s = db()->query('SELECT u.name,a.date,a.checkIn,a.checkOut,a.workingHours,a.status FROM `Attendance` a LEFT JOIN `User` u ON u.id=a.userId ORDER BY a.date DESC LIMIT 5000');
        $w = new XlsxWriter('Attendance');
        $w->addRow(['Employee','Date','Check In','Check Out','Working Hours','Status']);
        foreach($s->fetchAll() as $r) $w->addRow([$r['name'],$r['date'],$r['checkIn'],$r['checkOut'],$r['workingHours'],$r['status']]);
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="attendance-export.xlsx"');
        echo $w->output(); exit;
    }
}
