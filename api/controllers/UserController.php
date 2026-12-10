<?php
class UserController
{
    private const ROLES = ['SUPER_ADMIN','ADMIN','MANAGER','SALES_ENGINEER','SALES','ACCOUNTS'];

    private const SAFE_COLS = 'id,name,email,role,phone,department,avatar,isActive,isLocked,
        twoFactorEnabled,lastLoginAt,sessionTimeout,
        employeeCode,designation,dateOfBirth,dateOfJoining,dateOfLeaving,gender,maritalStatus,bloodGroup,
        personalEmail,currentAddress,emergencyContactName,emergencyContactPhone,panNumber,aadharNumber,
        bankAccountName,bankAccountNumber,bankIFSC,bankName,uanNumber,pfNumber,esiNumber,employmentType,
        fatherName,fatherPhone,spousePhone,
        permanentAddress,permanentCity,permanentDistrict,permanentState,permanentPincode,
        presentAddress,presentCity,presentDistrict,presentState,presentPincode,presentAddressSameAsPermanent,
        bankBranchName,upiId,
        createdAt,updatedAt';

    /** HR-profile fields accepted by create()/update() — all live directly on the User table. */
    private const HR_FIELDS = [
        'employeeCode','designation','gender','maritalStatus','bloodGroup','personalEmail','currentAddress',
        'emergencyContactName','emergencyContactPhone','panNumber','aadharNumber',
        'bankAccountName','bankAccountNumber','bankIFSC','bankName','uanNumber','pfNumber','esiNumber','employmentType',
        'fatherName','fatherPhone','spousePhone',
        'permanentAddress','permanentCity','permanentDistrict','permanentState','permanentPincode',
        'presentAddress','presentCity','presentDistrict','presentState','presentPincode',
        'bankBranchName','upiId',
    ];
    private const HR_DATE_FIELDS = ['dateOfBirth', 'dateOfJoining', 'dateOfLeaving'];
    /** Boolean HR fields — handled separately from HR_FIELDS since they need bool_val(), not trim-to-null. */
    private const HR_BOOL_FIELDS = ['presentAddressSameAsPermanent'];
    private const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'];

    /** deletedAt: a removed user (has records, so not deleted outright) is hidden from the list. */
    private static function ensure(): void
    {
        ensure_schema(['User' => ['create' => '', 'columns' => [
            'deletedAt'   => 'DATETIME NULL',
            'fatherPhone' => 'VARCHAR(30) NULL',
            'spousePhone' => 'VARCHAR(30) NULL',
            // module-1 HR fields (were only in database/migration_module1_employee_fields.sql)
            'fatherName' => 'VARCHAR(150) NULL',
            'permanentAddress' => 'TEXT NULL', 'permanentCity' => 'VARCHAR(100) NULL', 'permanentDistrict' => 'VARCHAR(100) NULL',
            'permanentState' => 'VARCHAR(100) NULL', 'permanentPincode' => 'VARCHAR(12) NULL',
            'presentAddress' => 'TEXT NULL', 'presentCity' => 'VARCHAR(100) NULL', 'presentDistrict' => 'VARCHAR(100) NULL',
            'presentState' => 'VARCHAR(100) NULL', 'presentPincode' => 'VARCHAR(12) NULL',
            'presentAddressSameAsPermanent' => 'TINYINT(1) NOT NULL DEFAULT 0',
            'bankBranchName' => 'VARCHAR(150) NULL', 'upiId' => 'VARCHAR(100) NULL',
            // v11.68: deactivated / deleted users get DAU-1001 / DEL-1001 and a renamed e-mail, so the e-mail can be used again
            'originalEmail' => 'VARCHAR(255) NULL', 'originalEmployeeCode' => 'VARCHAR(40) NULL', 'exitCode' => 'VARCHAR(20) NULL', 'exitAt' => 'DATETIME NULL',
        ]]], 'User removal / family contacts / HR fields');
    }

    /** Only the Super Admin may change, remove or create a Super Admin. */
    private static function guardTarget(array $auth, ?array $target, ?string $newRole = null): void
    {
        if ($auth['role'] === 'SUPER_ADMIN') return;
        if ($target && $target['role'] === 'SUPER_ADMIN') sendError('Only the Super Admin can change a Super Admin account.', 403);
        if ($newRole === 'SUPER_ADMIN') sendError('Only the Super Admin can give the Super Admin role.', 403);
    }

    private function fetchSafe(string $id): ?array
    {
        self::ensure();
        $stmt = db()->prepare(
            'SELECT id,name,email,role,phone,department,avatar,isActive,isLocked,
                    twoFactorEnabled,lastLoginAt,sessionTimeout,
                    employeeCode,designation,dateOfBirth,dateOfJoining,dateOfLeaving,gender,maritalStatus,bloodGroup,
                    personalEmail,currentAddress,emergencyContactName,emergencyContactPhone,panNumber,aadharNumber,
                    bankAccountName,bankAccountNumber,bankIFSC,bankName,uanNumber,pfNumber,esiNumber,employmentType,
                    fatherName,fatherPhone,spousePhone,
                    permanentAddress,permanentCity,permanentDistrict,permanentState,permanentPincode,
                    presentAddress,presentCity,presentDistrict,presentState,presentPincode,presentAddressSameAsPermanent,
                    bankBranchName,upiId,
                    createdAt,updatedAt
             FROM `User` WHERE id=? LIMIT 1'
        );
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if ($row) {
            $row['isActive'] = (bool)$row['isActive'];
            $row['isLocked'] = (bool)$row['isLocked'];
            $row['twoFactorEnabled'] = (bool)$row['twoFactorEnabled'];
            $row['presentAddressSameAsPermanent'] = (bool)$row['presentAddressSameAsPermanent'];
        }
        return $row ?: null;
    }

    // GET /api/users
    public function index(): void
    {
        $auth = authenticate(); require_admin($auth);
        self::ensure();
        [$page, $limit, $offset] = paginate(50);
        $search   = qp('search', '');
        $role     = qp('role', '');
        $isActive = qp('isActive', null);

        $where = []; $params = [];
        if ($search) {
            $like = "%$search%";
            $where[] = '(name LIKE ? OR email LIKE ? OR department LIKE ? OR employeeCode LIKE ? OR originalEmail LIKE ? OR originalEmployeeCode LIKE ?)';
            $params = array_merge($params, [$like, $like, $like, $like, $like, $like]);
        }
        if ($role) { $where[] = 'role=?'; $params[] = $role; }
        if ($isActive !== null) { $where[] = 'isActive=?'; $params[] = ($isActive === 'true' ? 1 : 0); }
        $where[] = qp('removed', '') === '1' ? 'deletedAt IS NOT NULL' : 'deletedAt IS NULL';
        $w = $where ? 'WHERE ' . implode(' AND ', $where) : '';

        $total = (int)db()->prepare("SELECT COUNT(*) FROM `User` $w")->execute($params) ? 0 : 0;
        $s = db()->prepare("SELECT COUNT(*) FROM `User` $w"); $s->execute($params);
        $total = (int)$s->fetchColumn();

        $s2 = db()->prepare(
            "SELECT id,name,email,role,phone,department,avatar,isActive,isLocked,
                    twoFactorEnabled,lastLoginAt,sessionTimeout,
                    employeeCode,designation,dateOfJoining,employmentType,createdAt,updatedAt,originalEmail,originalEmployeeCode,exitCode,exitAt
             FROM `User` $w ORDER BY name ASC LIMIT ? OFFSET ?"
        );
        $s2->execute(array_merge($params, [$limit, $offset]));
        $users = array_map([$this, 'castBools'], $s2->fetchAll());
        sendPaginated($users, $total, $page, $limit, 'Users fetched');
    }

    // GET /api/users/:id
    public function show(string $id): void
    {
        $auth = authenticate(); require_admin($auth);
        $user = $this->fetchSafe($id);
        if (!$user) sendError('User not found.', 404);
        sendSuccess(['user' => $user]);
    }

    // POST /api/users
    public function create(): void
    {
        $auth = authenticate(); require_admin($auth);
        // v11.68: a user is created only with all the HR details and documents (Users → + Add user → POST /api/hr/employees)
        sendError('Add new users with “+ Add user” on the Users page — every HR detail and document is needed before the login is created.', 400);
        $id = $this->createUser($auth, request_body());
        sendSuccess(['user' => $this->fetchSafe($id)], 'User created successfully', 201);
    }

    /** Validates + inserts a user (shared by POST /users and the HR "New employee" form). Returns the new id. */
    public function createUser(array $auth, array $body): string
    {
        $name    = trim($body['name'] ?? '');
        $email   = strtolower(trim($body['email'] ?? ''));
        $pass    = $body['password'] ?? '';
        $role    = $body['role'] ?? 'SALES';
        $phone   = trim($body['phone'] ?? '');
        $dept    = trim($body['department'] ?? '');
        $timeout = isset($body['sessionTimeout']) ? (int)$body['sessionTimeout'] : 480;

        if (!$name || !$email || !$pass) sendError('Name, email, and password are required.', 400);
        if (!in_array($role, self::ROLES)) sendError('Role must be one of: ' . implode(', ', self::ROLES), 400);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) sendError('Enter a valid email address.', 400);
        self::guardTarget($auth, null, $role);
        if (strlen($pass) < 6) sendError('Password must be at least 6 characters.', 400);

        $s = db()->prepare('SELECT id FROM `User` WHERE email=? LIMIT 1');
        $s->execute([$email]);
        if ($s->fetch()) sendError('An account with this email already exists.', 409);

        $hr = $this->hrFieldsFromBody($body);
        if ($hr['employeeCode']) {
            $ec = db()->prepare('SELECT id FROM `User` WHERE employeeCode=? LIMIT 1');
            $ec->execute([$hr['employeeCode']]);
            if ($ec->fetch()) sendError("Employee code \"{$hr['employeeCode']}\" is already in use.", 409);
        }

        $hash = password_hash($pass, PASSWORD_BCRYPT, ['cost' => 12]);
        $id   = gen_id();
        db()->prepare(
            'INSERT INTO `User`
             (id,name,email,password,role,phone,department,sessionTimeout,
              employeeCode,designation,dateOfBirth,dateOfJoining,dateOfLeaving,gender,maritalStatus,bloodGroup,
              personalEmail,currentAddress,emergencyContactName,emergencyContactPhone,panNumber,aadharNumber,
              bankAccountName,bankAccountNumber,bankIFSC,bankName,uanNumber,pfNumber,esiNumber,employmentType,
              fatherName,fatherPhone,spousePhone,
              permanentAddress,permanentCity,permanentDistrict,permanentState,permanentPincode,
              presentAddress,presentCity,presentDistrict,presentState,presentPincode,presentAddressSameAsPermanent,
              bankBranchName,upiId,
              createdAt,updatedAt)
             VALUES (?,?,?,?,?,?,?,?, ?,?,?,?,?,?,?,?, ?,?,?,?,?,?, ?,?,?,?,?,?,?,?,
                     ?,?,?, ?,?,?,?,?, ?,?,?,?,?,?, ?,?, ?,?)'
        )->execute([
            $id, $name, $email, $hash, $role, $phone ?: null, $dept ?: null, $timeout,
            $hr['employeeCode'], $hr['designation'], $hr['dateOfBirth'], $hr['dateOfJoining'], $hr['dateOfLeaving'],
            $hr['gender'], $hr['maritalStatus'], $hr['bloodGroup'],
            $hr['personalEmail'], $hr['currentAddress'], $hr['emergencyContactName'], $hr['emergencyContactPhone'],
            $hr['panNumber'], $hr['aadharNumber'],
            $hr['bankAccountName'], $hr['bankAccountNumber'], $hr['bankIFSC'], $hr['bankName'],
            $hr['uanNumber'], $hr['pfNumber'], $hr['esiNumber'], $hr['employmentType'],
            $hr['fatherName'], $hr['fatherPhone'], $hr['spousePhone'],
            $hr['permanentAddress'], $hr['permanentCity'], $hr['permanentDistrict'], $hr['permanentState'], $hr['permanentPincode'],
            $hr['presentAddress'], $hr['presentCity'], $hr['presentDistrict'], $hr['presentState'], $hr['presentPincode'],
            $hr['presentAddressSameAsPermanent'] ? 1 : 0,
            $hr['bankBranchName'], $hr['upiId'],
            now_sql(), now_sql(),
        ]);

        log_activity($auth['id'], 'USER_CREATED', 'User', $id, ['name'=>$name,'email'=>$email,'role'=>$role]);
        return $id;
    }

    public function safeUser(string $id): ?array { return $this->fetchSafe($id); }

    /** Normalizes HR-profile fields from a request body. Every key is always present (null when absent/blank) so create() can bind positionally. */
    private function hrFieldsFromBody(array $body): array
    {
        self::ensure();
        $out = [];
        foreach (self::HR_FIELDS as $f) {
            $val = array_key_exists($f, $body) ? trim((string)($body[$f] ?? '')) : '';
            $out[$f] = $val !== '' ? $val : null;
        }
        foreach (self::HR_DATE_FIELDS as $f) {
            $out[$f] = array_key_exists($f, $body) ? to_date_only($body[$f]) : null;
        }
        foreach (self::HR_BOOL_FIELDS as $f) {
            $out[$f] = array_key_exists($f, $body) ? bool_val($body[$f]) : false;
        }
        $out['employmentType'] = $out['employmentType'] ?: 'FULL_TIME';
        if (!in_array($out['employmentType'], self::EMPLOYMENT_TYPES)) {
            sendError('Employment type must be one of: ' . implode(', ', self::EMPLOYMENT_TYPES), 400);
        }
        return $out;
    }

    // PUT /api/users/:id
    public function update(string $id): void
    {
        $auth = authenticate(); require_admin($auth);
        $body = request_body();

        $existing = $this->fetchSafe($id);
        if (!$existing) sendError('User not found.', 404);

        $role = $body['role'] ?? null;
        if ($role && !in_array($role, self::ROLES)) sendError('Invalid role.', 400);
        self::guardTarget($auth, $existing, $role);
        if ($id === $auth['id'] && $role && $role !== $existing['role']) sendError('You cannot change your own role.', 400);

        $sets = []; $params = [];
        if (array_key_exists('name', $body) && trim((string) $body['name']) === '') sendError('Name cannot be empty.', 400);
        if (!empty($body['name']))                    { $sets[]='name=?';           $params[]=trim($body['name']); }
        if (array_key_exists('email', $body)) {
            $em = strtolower(trim((string) $body['email']));
            if (!filter_var($em, FILTER_VALIDATE_EMAIL)) sendError('Enter a valid email address.', 400);
            if ($em !== strtolower((string) $existing['email'])) {
                $es = db()->prepare('SELECT id FROM `User` WHERE email=? AND id<>? LIMIT 1'); $es->execute([$em, $id]);
                if ($es->fetch()) sendError('Another account already uses this email.', 409);
                $sets[] = 'email=?'; $params[] = $em;
            }
        }
        if (array_key_exists('phone',$body))          { $sets[]='phone=?';          $params[]=trim($body['phone'])?: null; }
        if (array_key_exists('department',$body))     { $sets[]='department=?';     $params[]=trim($body['department'])?: null; }
        if ($role)                                    { $sets[]='role=?';           $params[]=$role; }
        if (!empty($body['sessionTimeout']))          { $sets[]='sessionTimeout=?'; $params[]=(int)$body['sessionTimeout']; }

        // ── HR profile fields (Payroll & HR module) — partial update, admin-only ──
        if (array_key_exists('employeeCode', $body)) {
            $ec = trim((string)($body['employeeCode'] ?? ''));
            if ($ec !== '') {
                $es = db()->prepare('SELECT id FROM `User` WHERE employeeCode=? AND id<>? LIMIT 1');
                $es->execute([$ec, $id]);
                if ($es->fetch()) sendError("Employee code \"$ec\" is already in use.", 409);
            }
        }
        foreach (self::HR_FIELDS as $f) {
            if (!array_key_exists($f, $body)) continue;
            if ($f === 'employmentType') {
                $val = trim((string)($body[$f] ?? '')) ?: 'FULL_TIME';
                if (!in_array($val, self::EMPLOYMENT_TYPES)) {
                    sendError('Employment type must be one of: ' . implode(', ', self::EMPLOYMENT_TYPES), 400);
                }
                $sets[] = "$f=?"; $params[] = $val;
            } else {
                $val = trim((string)($body[$f] ?? ''));
                $sets[] = "$f=?"; $params[] = $val !== '' ? $val : null;
            }
        }
        foreach (self::HR_DATE_FIELDS as $f) {
            if (array_key_exists($f, $body)) { $sets[] = "$f=?"; $params[] = to_date_only($body[$f]); }
        }
        foreach (self::HR_BOOL_FIELDS as $f) {
            if (array_key_exists($f, $body)) { $sets[] = "$f=?"; $params[] = bool_val($body[$f]) ? 1 : 0; }
        }

        if (!empty($sets)) {
            $params[] = $id;
            db()->prepare('UPDATE `User` SET ' . implode(',', $sets) . ' WHERE id=?')->execute($params);
        }
        log_activity($auth['id'], 'USER_UPDATED', 'User', $id);
        sendSuccess(['user' => $this->fetchSafe($id)], 'User updated');
    }

    // DELETE /api/users/:id               deactivate (can log in again after "Reactivate")
    // DELETE /api/users/:id?permanent=1   delete for good; someone with quotations, meetings, attendance…
    //                                     is removed instead (deactivated + hidden) so those records keep their name
    public function delete(string $id): void
    {
        $auth = authenticate(); require_admin($auth);
        self::ensure();
        if ($id === $auth['id']) sendError('You cannot deactivate or delete your own account.', 400);
        $target = $this->fetchSafe($id);
        if (!$target) sendError('User not found.', 404);
        self::guardTarget($auth, $target);
        if (qp('permanent', '') !== '1') {
            $code = self::retire($id, 'DAU');
            db()->prepare('UPDATE `User` SET isActive=0 WHERE id=?')->execute([$id]);
            log_activity($auth['id'], 'USER_DEACTIVATED', 'User', $id, ['name' => $target['name'], 'code' => $code, 'email' => $target['email']]);
            sendSuccess(['user' => $this->fetchSafe($id), 'exitCode' => $code], 'User deactivated — now ' . $code . '. Their e-mail is free for a new person (the old employee code stays reserved for them).');
        }
        // v11.68: "delete" keeps the record (quotations, meetings, payroll… keep their name) under a DEL-1001 code
        $code = self::retire($id, 'DEL');
        db()->prepare('UPDATE `User` SET isActive=0, isLocked=0, deletedAt=? WHERE id=?')->execute([now_sql(), $id]);
        log_activity($auth['id'], 'USER_DELETED', 'User', $id, ['name' => $target['name'], 'code' => $code, 'email' => $target['email']]);
        sendSuccess(['deleted' => true, 'exitCode' => $code], 'User "' . $target['name'] . '" deleted — now ' . $code . '. Their e-mail is free for a new person; their old records keep their name.');
    }

    /** Next DAU-1001 / DEL-1001 number (never reused). */
    private static function nextExit(string $kind): string
    {
        $k = 'seq:' . $kind;
        $s = db()->prepare('SELECT v FROM `AppSetting` WHERE k=? FOR UPDATE'); $s->execute([$k]);
        $n = max(1000, (int) $s->fetchColumn());
        $s2 = db()->prepare('SELECT exitCode FROM `User` WHERE exitCode LIKE ?'); $s2->execute([$kind . '-%']);
        foreach ($s2->fetchAll(PDO::FETCH_COLUMN) as $c) $n = max($n, (int) substr((string) $c, strlen($kind) + 1));
        $n++;
        db()->prepare('INSERT INTO `AppSetting` (k, v, updatedAt) VALUES (?,?,?) ON DUPLICATE KEY UPDATE v=VALUES(v), updatedAt=VALUES(updatedAt)')->execute([$k, (string) $n, now_sql()]);
        return $kind . '-' . $n;
    }

    /** Deactivate / delete: the employee code becomes DAU-1001 / DEL-1001 and the e-mail raj@tms.com → raj-dau-1001@tms.com (originals kept). */
    private static function retire(string $id, string $kind): string
    {
        $s = db()->prepare('SELECT email, employeeCode, originalEmail, originalEmployeeCode FROM `User` WHERE id=?'); $s->execute([$id]);
        $u = $s->fetch();
        $origEmail = $u['originalEmail'] ?: $u['email'];
        $origCode = $u['originalEmployeeCode'] ?: (preg_match('/^(DAU|DEL)-\d+$/', (string) $u['employeeCode']) ? null : $u['employeeCode']);
        $code = self::nextExit($kind);
        $at = strrpos((string) $origEmail, '@');
        $email = $at !== false ? substr($origEmail, 0, $at) . '-' . strtolower($code) . substr($origEmail, $at) : $origEmail . '-' . strtolower($code);
        db()->prepare('UPDATE `User` SET email=?, employeeCode=?, originalEmail=?, originalEmployeeCode=?, exitCode=?, exitAt=? WHERE id=?')
            ->execute([mb_substr($email, 0, 255), $code, $origEmail, $origCode, $code, now_sql(), $id]);
        return $code;
    }

    // PATCH /api/users/:id/reset-password
    public function resetPassword(string $id): void
    {
        $auth = authenticate(); require_admin($auth);
        $t = $this->fetchSafe($id); if ($t) self::guardTarget($auth, $t);
        $body = request_body();
        $new_pw = $body['newPassword'] ?? '';
        if (!$new_pw || strlen($new_pw) < 6) sendError('New password must be at least 6 characters.', 400);
        $hash = password_hash($new_pw, PASSWORD_BCRYPT, ['cost' => 12]);
        $s = db()->prepare('UPDATE `User` SET password=?,failedLoginCount=0,isLocked=0 WHERE id=?');
        if (!$s->execute([$hash, $id]) || $s->rowCount() === 0) sendError('User not found.', 404);
        log_activity($auth['id'], 'PASSWORD_RESET', 'User', $id);
        sendSuccess([], 'Password reset successfully');
    }

    // PATCH /api/users/:id/toggle-lock
    public function toggleLock(string $id): void
    {
        $auth = authenticate(); require_admin($auth);
        if ($id === $auth['id']) sendError('You cannot lock your own account.', 400);
        $t = $this->fetchSafe($id); if ($t) self::guardTarget($auth, $t);
        $s = db()->prepare('SELECT id,isLocked FROM `User` WHERE id=? LIMIT 1');
        $s->execute([$id]);
        $user = $s->fetch();
        if (!$user) sendError('User not found.', 404);
        $newLocked = (bool)$user['isLocked'] ? 0 : 1;
        db()->prepare('UPDATE `User` SET isLocked=? WHERE id=?')->execute([$newLocked, $id]);
        $action = $newLocked ? 'USER_LOCKED' : 'USER_UNLOCKED';
        log_activity($auth['id'], $action, 'User', $id);
        sendSuccess(['isLocked' => (bool)$newLocked], $newLocked ? 'Account locked' : 'Account unlocked');
    }

    // PATCH /api/users/:id/reactivate
    public function reactivate(string $id): void
    {
        $auth = authenticate(); require_admin($auth);
        self::ensure();
        $t = $this->fetchSafe($id); if ($t) self::guardTarget($auth, $t);
        $s = db()->prepare('SELECT originalEmail, originalEmployeeCode, exitCode, email FROM `User` WHERE id=?'); $s->execute([$id]);
        $u = $s->fetch();
        if (!$u) sendError('User not found.', 404);
        $msg = 'User reactivated';
        if ($u['exitCode']) {
            // v11.68: back to the original e-mail and employee code — if nobody else has them now
            $b = request_body();
            $email = strtolower(trim((string) ($b['email'] ?? '')) ?: (string) $u['originalEmail']);
            $c = db()->prepare('SELECT name FROM `User` WHERE email=? AND id<>? LIMIT 1'); $c->execute([$email, $id]);
            if ($other = $c->fetchColumn()) sendError('The e-mail ' . $email . ' is now used by ' . $other . '. Give this person a new e-mail to reactivate them.', 409, ['needEmail' => true]);
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) sendError('Enter a valid e-mail address.', 400, ['needEmail' => true]);
            $code = $u['originalEmployeeCode'];
            if ($code) { $c = db()->prepare('SELECT 1 FROM `User` WHERE employeeCode=? AND id<>?'); $c->execute([$code, $id]); if ($c->fetch()) $code = HrController::nextCode(preg_replace('/[-\s]?\d+$/', '', $code) ?: 'TMS'); }
            db()->prepare('UPDATE `User` SET email=?, employeeCode=?, exitCode=NULL, exitAt=NULL, originalEmail=NULL WHERE id=?')->execute([$email, $code, $id]);
            log_activity($auth['id'], 'USER_REACTIVATED', 'User', $id, ['was' => $u['exitCode'], 'email' => $email, 'code' => $code]);
            $msg = 'User reactivated — ' . $email . ($code ? ' · ' . $code : '');
        }
        $s = db()->prepare('UPDATE `User` SET isActive=1,isLocked=0,failedLoginCount=0,deletedAt=NULL WHERE id=?');
        $s->execute([$id]);
        sendSuccess(['user' => $this->fetchSafe($id)], $msg);
    }

    // GET /api/users/dashboard — the Users page dashboard (v11.68)
    public function dashboard(): void
    {
        $auth = authenticate(); require_admin($auth);
        self::ensure();
        $hasCo = (bool) db()->query("SHOW COLUMNS FROM `User` LIKE 'company'")->fetch();
        $all = db()->query('SELECT id, name, role, department, designation, employmentType, ' . ($hasCo ? 'company' : 'NULL AS company') . ', isActive, isLocked, deletedAt, exitCode, exitAt, dateOfJoining, dateOfBirth, createdAt, lastLoginAt, originalEmail, email, employeeCode, originalEmployeeCode FROM `User`')->fetchAll();
        $active = array_values(array_filter($all, fn($u) => (int) $u['isActive'] === 1 && !$u['deletedAt']));
        $deact = array_values(array_filter($all, fn($u) => (int) $u['isActive'] === 0 && !$u['deletedAt']));
        $deleted = array_values(array_filter($all, fn($u) => (bool) $u['deletedAt']));
        $count = function (array $list, string $k, string $blank = 'Not set') { $o = []; foreach ($list as $u) { $v = trim((string) ($u[$k] ?? '')) ?: $blank; $o[$v] = ($o[$v] ?? 0) + 1; } arsort($o); return $o; };
        $months = [];
        for ($i = 11; $i >= 0; $i--) { $m = date('Y-m', strtotime(date('Y-m-01') . " -$i months")); $months[$m] = ['month' => $m, 'joined' => 0, 'left' => 0]; }
        foreach ($all as $u) {
            $j = substr((string) ($u['dateOfJoining'] ?: $u['createdAt']), 0, 7); if (isset($months[$j])) $months[$j]['joined']++;
            $x = substr((string) $u['exitAt'], 0, 7); if ($x && isset($months[$x])) $months[$x]['left']++;
        }
        $today = date('Y-m-d'); $soon = [];
        foreach ($active as $u) {
            foreach (['dateOfBirth' => 'Birthday', 'dateOfJoining' => 'Work anniversary'] as $k => $what) {
                if (!$u[$k]) continue;
                $md = substr($u[$k], 5, 5); $next = date('Y') . '-' . $md; if ($next < $today) $next = (date('Y') + 1) . '-' . $md;
                $days = (int) ((strtotime($next) - strtotime($today)) / 86400);
                if ($days <= 30 && !($k === 'dateOfJoining' && substr($u[$k], 0, 4) === date('Y'))) $soon[] = ['name' => $u['name'], 'what' => $what, 'date' => $next, 'days' => $days, 'years' => $k === 'dateOfJoining' ? (int) substr($next, 0, 4) - (int) substr($u[$k], 0, 4) : null];
            }
        }
        usort($soon, fn($a, $b) => $a['days'] <=> $b['days']);
        $exits = array_merge($deact, $deleted);
        usort($exits, fn($a, $b) => strcmp((string) $b['exitAt'], (string) $a['exitAt']));
        $docs = 0; $docTotal = count(HrController::DOC_TYPES);
        try { $r = db()->query("SELECT u.id, COUNT(f.id) n FROM `User` u LEFT JOIN `EmployeeFile` f ON f.userId=u.id WHERE u.isActive=1 AND u.deletedAt IS NULL GROUP BY u.id")->fetchAll(); foreach ($r as $x) if ((int) $x['n'] < $docTotal) $docs++; } catch (Throwable $e) {}
        sendSuccess([
            'totals' => ['active' => count($active), 'deactivated' => count($deact), 'deleted' => count($deleted), 'locked' => count(array_filter($active, fn($u) => (int) $u['isLocked'] === 1)),
                'joinedThisYear' => count(array_filter($all, fn($u) => substr((string) ($u['dateOfJoining'] ?: $u['createdAt']), 0, 4) === date('Y'))),
                'missingDocs' => $docs, 'neverLoggedIn' => count(array_filter($active, fn($u) => !$u['lastLoginAt']))],
            'byRole' => $count($active, 'role'), 'byDepartment' => $count($active, 'department'), 'byCompany' => $count($active, 'company', 'TMS / APJ not set'),
            'byType' => $count($active, 'employmentType'), 'months' => array_values($months), 'soon' => array_slice($soon, 0, 12),
            'exits' => array_map(fn($u) => ['id' => $u['id'], 'name' => $u['name'], 'code' => $u['exitCode'] ?: ($u['deletedAt'] ? 'deleted' : 'deactivated'), 'kind' => $u['deletedAt'] ? 'DEL' : 'DAU',
                'was' => trim(($u['originalEmployeeCode'] ?: '') . ' · ' . ($u['originalEmail'] ?: $u['email']), ' ·'), 'at' => $u['exitAt'] ?: $u['deletedAt'], 'role' => $u['role']], array_slice($exits, 0, 15)),
        ]);
    }

    // GET /api/users/export
    public function export(): void
    {
        $auth = authenticate(); require_admin($auth);
        // PDF / CSV / the styled Excel come from the shared report writer (Reports page, "⬇ Report")
        if (in_array(strtolower((string) qp('format', '')), ['pdf', 'csv', 'excel'], true)) { (new ExportController())->exportUsers(); return; }
        $s = db()->query('SELECT name,email,role,department,phone,isActive,createdAt FROM `User` ORDER BY name');
        $rows = $s->fetchAll();
        $w = new XlsxWriter('Users');
        $w->addRow(['Name','Email','Role','Department','Phone','Active','Created At']);
        foreach ($rows as $r) {
            $w->addRow([$r['name'],$r['email'],$r['role'],$r['department']??'',$r['phone']??'',$r['isActive']?'Yes':'No',$r['createdAt']]);
        }
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="users-export.xlsx"');
        echo $w->output(); exit;
    }

    private function castBools(array $row): array
    {
        foreach (['isActive','isLocked','twoFactorEnabled'] as $k) {
            if (array_key_exists($k,$row)) $row[$k] = (bool)$row[$k];
        }
        return $row;
    }
}
