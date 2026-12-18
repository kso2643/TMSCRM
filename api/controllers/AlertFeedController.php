<?php
/**
 * Live alert feed for crm/crm-global.js (the site-wide script that shows a
 * toast + plays a sound on every page).
 *
 * GET /api/alerts-feed?since=Y-m-d H:i:s
 *   → { now, events: [{ id, type, title, body, link, at }] }
 *
 * Events are derived from existing rows (no new table): anything that
 * happened after `since` and concerns the caller —
 *   TASK_ASSIGNED          a task was assigned to you
 *   TASK_COMPLETED         a task you assigned was completed (Super Admin: any task)
 *   PRICE_REQUEST_NEW      a new price request (Super Admin / Admin)
 *   PRICE_REQUEST_ANSWERED your price request was approved / rejected
 *   TRIAL_REQUESTED        a new trial request (Super Admin / Admin)
 *   TRIAL_DECIDED          your trial request was approved / rejected
 *   TRIAL_COMPLETED        a trial's savings report was submitted (Super Admin / Admin)
 *   LEAVE_REQUESTED        someone applied for leave (Super Admin / Admin)
 *   LEAVE_DECIDED          your leave was approved / rejected
 *   BREAK_STARTED          someone started a tea / lunch break (Super Admin)
 *   STATIONARY             someone stayed 30+ min in one place and said it wasn't a break,
 *                          or didn't answer the prompt (Super Admin)
 *   LOCATION_OFF           someone punched in has location turned off (Super Admin)
 *   MD_DESK_NEW / _REPLY / _DONE  MD desk items between the Super Admin and Admins
 *   INVOICE_OVERDUE / BILL_DUE     accounts reminders (accounts team + Super Admin)
 *   CHANGE_NOTICE          someone else changed / deleted my leave, order, trial, task, appointment…
 *   PETTY_CASH_LOW         petty cash dropped to the low-balance alert (people with petty cash access)
 *
 * GET /api/alerts-feed/history?days=30 returns the same events over the
 * last N days (max 60) for the Alerts & reminders page.
 *
 * The client passes back `now` from the previous call as the next `since`,
 * so clock differences between browser and server don't matter. Each
 * source is queried independently and skipped if its table doesn't exist
 * yet (a module nobody has opened), so one missing table never breaks the feed.
 */
class AlertFeedController
{
    private const MAX_EVENTS = 30;

    private static function fmtDuration(int $sec): string
    {
        $h = intdiv($sec, 3600); $m = intdiv($sec % 3600, 60);
        return $h ? "{$h}h {$m}m" : ($m ? "{$m}m" : "{$sec}s");
    }

    /** Runs one source query, returning [] if its table doesn't exist (or any DB error). */
    private static function rows(string $sql, array $params): array
    {
        try {
            $s = db()->prepare($sql);
            $s->execute($params);
            return $s->fetchAll();
        } catch (PDOException $e) {
            return [];
        }
    }

    // ── read state per person (kept on the server, so every device and the phone app agree) ──
    private static function readKey(string $uid): string { return 'ar:' . $uid; }
    /** { at: everything up to this time is read, ids: single alerts read / dismissed after that } */
    private static function readState(string $uid): array
    {
        try {
            new AppSettingsController();
            $s = db()->prepare('SELECT v FROM `AppSetting` WHERE k=?'); $s->execute([self::readKey($uid)]);
            $v = json_decode((string) $s->fetchColumn(), true);
            return ['at' => is_array($v) && !empty($v['at']) ? (string) $v['at'] : null, 'ids' => is_array($v) && is_array($v['ids'] ?? null) ? array_values($v['ids']) : []];
        } catch (Throwable $e) { return ['at' => null, 'ids' => []]; }
    }
    private static function saveState(string $uid, array $st): void
    {
        $now = now_sql();
        db()->prepare('INSERT INTO `AppSetting` (k,v,updatedById,updatedAt) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE v=VALUES(v), updatedById=VALUES(updatedById), updatedAt=VALUES(updatedAt)')
            ->execute([self::readKey($uid), json_encode(['at' => $st['at'], 'ids' => array_slice(array_values(array_unique($st['ids'])), -800)]), $uid, $now]);
    }
    public static function readAt(string $uid): ?string { return self::readState($uid)['at']; }
    /** Alerts after the person's "read" time (at most the last 7 days), minus the ones read / dismissed one by one. */
    private function unreadCount(array $auth): int
    {
        $floor = (new DateTime('-7 days'))->format('Y-m-d H:i:s');
        $st = self::readState($auth['id']); $ra = $st['at']; $ids = array_flip($st['ids']);
        $since = $ra && $ra > $floor ? $ra : $floor;
        return count(array_filter($this->collect($auth, $since, 100), fn($e) => ($e['at'] ?? '') > $since && !isset($ids[(string) ($e['id'] ?? '')])));
    }

    // GET /api/alerts-feed/unread → { count, readAt }
    public function unread(): void
    {
        $auth = authenticate();
        $st = self::readState($auth['id']);
        sendSuccess(['count' => $this->unreadCount($auth), 'readAt' => $st['at'], 'readIds' => $st['ids'], 'now' => now_sql()]);
    }

    // POST /api/alerts-feed/read-all — "Dismiss all" / "Mark all as read" / opening the Alerts page: everything so far is read,
    // the follow-up and appointment reminders too (they kept the sidebar count up after "Dismiss all")
    public function readAll(): void
    {
        $auth = authenticate();
        $now = now_sql();
        self::saveState($auth['id'], ['at' => $now, 'ids' => []]);
        $n = 0;
        try { $u = db()->prepare('UPDATE `FollowUpAlert` SET isRead=1 WHERE userId=? AND isRead=0'); $u->execute([$auth['id']]); $n += $u->rowCount(); } catch (Throwable $e) {}
        try { $u = db()->prepare('UPDATE `AppointmentAlert` SET isRead=1 WHERE userId=? AND isRead=0'); $u->execute([$auth['id']]); $n += $u->rowCount(); } catch (Throwable $e) {}
        sendSuccess(['readAt' => $now, 'count' => 0, 'reminders' => $n], 'All alerts marked as read');
    }

    // POST /api/alerts-feed/read { ids: [...] } — one alert dismissed / marked read (kept on the server: every device agrees)
    public function readSome(): void
    {
        $auth = authenticate();
        $ids = array_values(array_filter(array_map(fn($x) => mb_substr(trim((string) $x), 0, 80), (array) (request_body()['ids'] ?? []))));
        if (!$ids) sendError('Nothing to mark.', 400);
        $st = self::readState($auth['id']);
        $st['ids'] = array_merge($st['ids'], $ids);
        self::saveState($auth['id'], $st);
        // reminders behind these alerts (follow-up / appointment rows) are read too
        foreach ($ids as $id) {
            if (preg_match('/^fu-(?!today-)(.+)$/', $id, $m)) db()->prepare('UPDATE `FollowUpAlert` SET isRead=1 WHERE id=? AND userId=?')->execute([$m[1], $auth['id']]);
            if (preg_match('/^ap-(.+)$/', $id, $m)) { try { db()->prepare('UPDATE `AppointmentAlert` SET isRead=1 WHERE id=? AND userId=?')->execute([$m[1], $auth['id']]); } catch (Throwable $e) {} }
        }
        sendSuccess(['count' => $this->unreadCount($auth)], 'Marked as read');
    }

    public function feed(): void
    {
        $auth = authenticate();
        // First call from a browser: look back 12h so alerts raised while
        // you were away still show once. Never look back more than 7 days.
        $since = to_dt(qp('since')) ?? (new DateTime('-12 hours'))->format('Y-m-d H:i:s');
        $floor = (new DateTime('-7 days'))->format('Y-m-d H:i:s');
        if ($since < $floor) $since = $floor;
        $now = now_sql();
        $rs = self::readState($auth['id']);
        $out = ['now' => $now, 'readAt' => $rs['at'], 'readIds' => $rs['ids'], 'events' => array_slice($this->collect($auth, $since, 20), 0, self::MAX_EVENTS)];
        if (qp('count') === '1') $out['unread'] = $this->unreadCount($auth);
        sendSuccess($out);
    }

    // GET /api/alerts-feed/history?days=30
    public function history(): void
    {
        $auth = authenticate();
        $days = max(1, min(60, (int) qp('days', 30)));
        $since = (new DateTime("-{$days} days"))->format('Y-m-d H:i:s');
        $rs = self::readState($auth['id']);
        sendSuccess(['now' => now_sql(), 'days' => $days, 'readAt' => $rs['at'], 'readIds' => $rs['ids'], 'events' => $this->collect($auth, $since, 200)]);
    }

    /** Every event since $since that concerns $auth, newest first. */
    private function collect(array $auth, string $since, int $per): array
    {
        $me = $auth['id'];
        $isManager = (ROLE_LEVELS[$auth['role']] ?? 0) >= ROLE_LEVELS['ADMIN'];
        $isSuper = $auth['role'] === 'SUPER_ADMIN';

        $ev = [];
        $add = function (string $id, string $type, string $title, string $body, string $link, string $at) use (&$ev) {
            $ev[] = ['id' => $id, 'type' => $type, 'title' => $title, 'body' => $body, 'link' => $link, 'at' => $at];
        };

        // Appointments: did the visit happen? (to the engineer, once the visit time has passed)
        try {
            $nowDt = now_sql();
            foreach (self::rows(
                "SELECT a.id, a.appointmentDate, a.appointmentTime, a.title, c.companyName,
                        CONCAT(a.appointmentDate, ' ', IF(a.appointmentTime REGEXP '^[0-9]{1,2}:[0-9]{2}', CONCAT(a.appointmentTime, ':00'), '17:00:00')) AS dueAt
                 FROM `Appointment` a LEFT JOIN `Customer` c ON c.id=a.customerId
                 WHERE a.assignedToId=? AND a.status='SCHEDULED' AND a.visitStatus IS NULL AND a.appointmentDate BETWEEN ? AND ?
                 ORDER BY a.appointmentDate DESC LIMIT $per", [$me, substr($since, 0, 10), substr($nowDt, 0, 10)]) as $r) {
                $due = date('Y-m-d H:i:s', strtotime($r['dueAt']) + 3600);   // an hour after the planned time
                if ($due > $nowDt || $due <= $since) continue;
                $add('appt-visit-' . $r['id'], 'APPOINTMENT_VISIT', 'Did you visit ' . ($r['companyName'] ?: 'the customer') . '?',
                    'Visit on ' . date('j M', strtotime($r['appointmentDate'])) . ($r['appointmentTime'] ? ' ' . $r['appointmentTime'] : '') . ' — mark visited / not visited and the next follow-up',
                    '/appointments/?date=' . $r['appointmentDate'] . '&visit=' . rawurlencode($r['id']), $due);
            }
            // to the person who booked it: confirmed by the engineer / visit outcome
            foreach (self::rows(
                "SELECT a.id, a.appointmentDate, a.confirmedAt, a.visitStatus, a.visitReason, a.visitMarkedAt, c.companyName, e.name AS engName
                 FROM `Appointment` a LEFT JOIN `Customer` c ON c.id=a.customerId LEFT JOIN `User` e ON e.id=a.assignedToId
                 WHERE a.userId=? AND a.assignedToId<>? AND ((a.confirmedAt>? AND a.confirmedById<>?) OR (a.visitMarkedAt>? AND a.visitMarkedById<>?)) LIMIT $per",
                [$me, $me, $since, $me, $since, $me]) as $r) {
                if ($r['confirmedAt'] && $r['confirmedAt'] > $since)
                    $add('appt-conf-' . $r['id'], 'APPOINTMENT_CONFIRMED', '✓ Visit confirmed by ' . ($r['engName'] ?: 'the engineer'),
                        ($r['companyName'] ?: '') . ' · ' . date('j M', strtotime($r['appointmentDate'])), '/appointments/?date=' . $r['appointmentDate'], $r['confirmedAt']);
                if ($r['visitMarkedAt'] && $r['visitMarkedAt'] > $since)
                    $add('appt-out-' . $r['id'], 'APPOINTMENT_VISIT', ($r['visitStatus'] === 'VISITED' ? '✓ Visited: ' : '✕ Not visited: ') . ($r['companyName'] ?: ''),
                        ($r['engName'] ?: '') . ' · ' . date('j M', strtotime($r['appointmentDate'])) . ($r['visitReason'] ? ' — ' . $r['visitReason'] : ''), '/appointments/?date=' . $r['appointmentDate'], $r['visitMarkedAt']);
            }
        } catch (Throwable $e) {}

        // Tasks assigned to me (by someone else)
        foreach (self::rows(
            "SELECT t.id, t.title, t.priority, t.createdAt, b.name AS byName FROM `AdminTask` t
             LEFT JOIN `User` b ON b.id = t.assignedById
             WHERE t.assignedToId=? AND t.assignedById<>? AND t.createdAt>? ORDER BY t.createdAt DESC LIMIT $per",
            [$me, $me, $since]) as $r) {
            $add('task-assigned-' . $r['id'], 'TASK_ASSIGNED', 'New task assigned',
                '“' . $r['title'] . '” from ' . ($r['byName'] ?: 'admin') . ($r['priority'] === 'URGENT' || $r['priority'] === 'HIGH' ? ' · ' . strtolower($r['priority']) . ' priority' : ''),
                '/md-desk/#tasks', $r['createdAt']);
        }

        // Tasks completed — ones I assigned (Super Admin: all)
        if ($isManager) {
            foreach (self::rows(
                "SELECT t.id, t.title, t.workedSeconds, t.completedAt, t.completionNote, a.name AS whoName FROM `AdminTask` t
                 LEFT JOIN `User` a ON a.id = t.assignedToId
                 WHERE t.status='COMPLETED' AND t.completedAt>? AND t.assignedToId<>? " . ($isSuper ? '' : 'AND t.assignedById=? ') .
                "ORDER BY t.completedAt DESC LIMIT $per",
                $isSuper ? [$since, $me] : [$since, $me, $me]) as $r) {
                $add('task-done-' . $r['id'], 'TASK_COMPLETED', 'Task completed',
                    ($r['whoName'] ?: 'Someone') . ' completed “' . $r['title'] . '” in ' . self::fmtDuration((int) $r['workedSeconds']) .
                    ($r['completionNote'] ? ' — ' . mb_substr($r['completionNote'], 0, 80) : ''),
                    '/md-desk/#tasks-completed', $r['completedAt']);
            }
        }

        // Price requests (make sure the multi-item columns/table exist before querying them)
        try { ensure_schema(PriceRequestController::schema(), 'migration_tasks_price_requests.sql'); } catch (Throwable $e) {}
        if ($isManager) {
            // One alert per request (a multi-item request is one alert, not one per item).
            foreach (self::rows(
                "SELECT COALESCE(r.batchId, r.id) AS gid, MIN(r.productName) AS productName, COUNT(*) AS n, MAX(r.createdAt) AS createdAt,
                        MAX(u.name) AS byName, MAX(c.companyName) AS companyName, MAX(b.requestNo) AS requestNo, MAX(r.revisionCount) AS rev, MAX(r.priority='URGENT') AS urgent, MAX(r.priority='HIGH') AS high
                 FROM `PriceRequest` r
                 LEFT JOIN `User` u ON u.id = r.requestedById
                 LEFT JOIN `Customer` c ON c.id = r.customerId
                 LEFT JOIN `PriceRequestBatch` b ON b.id = r.batchId
                 WHERE r.status='PENDING' AND r.createdAt>? AND r.requestedById<>?
                 GROUP BY COALESCE(r.batchId, r.id) ORDER BY MAX(r.createdAt) DESC LIMIT $per",
                [$since, $me]) as $r) {
                $what = (int) $r['n'] > 1 ? $r['n'] . ' items' : $r['productName'];
                $add('price-new-' . $r['gid'] . '-' . $r['createdAt'], 'PRICE_REQUEST_NEW', ((int) $r['urgent'] ? '🔴 URGENT · ' : ((int) $r['high'] ? 'High priority · ' : '')) . ((int) $r['rev'] ? 'Revised price request' : 'New price request') . ($r['requestNo'] ? ' ' . $r['requestNo'] : ''),
                    ($r['byName'] ?: 'An engineer') . ' asks for a price on ' . $what . ($r['companyName'] ? ' for ' . $r['companyName'] : ''),
                    '/price-requests/', $r['createdAt']);
            }
            // Engineer pressed "Remind admin"
            foreach (self::rows(
                "SELECT b.id, b.requestNo, b.lastRemindedAt, b.remindCount, u.name AS byName, c.companyName,
                        (SELECT COUNT(*) FROM `PriceRequest` r WHERE r.batchId=b.id AND r.status='PENDING') AS pending
                 FROM `PriceRequestBatch` b LEFT JOIN `User` u ON u.id=b.requestedById LEFT JOIN `Customer` c ON c.id=b.customerId
                 WHERE b.lastRemindedAt>? AND b.requestedById<>? ORDER BY b.lastRemindedAt DESC LIMIT $per",
                [$since, $me]) as $r) {
                if (!(int) $r['pending']) continue;
                $add('price-remind-' . $r['id'] . '-' . $r['lastRemindedAt'], 'PRICE_REQUEST_REMINDER', 'Reminder: price request ' . $r['requestNo'],
                    ($r['byName'] ?: 'An engineer') . ' is waiting for ' . $r['pending'] . ' price' . ((int) $r['pending'] === 1 ? '' : 's') . ($r['companyName'] ? ' for ' . $r['companyName'] : '') . ((int) $r['remindCount'] > 1 ? ' (reminder ' . $r['remindCount'] . ')' : ''),
                    '/price-requests/#' . $r['id'], $r['lastRemindedAt']);
            }
        }
        foreach (self::rows(
            "SELECT COALESCE(r.batchId, r.id) AS gid, MIN(r.productName) AS productName, COUNT(*) AS n, MAX(r.respondedAt) AS respondedAt,
                    SUM(r.status='APPROVED') AS ok, SUM(r.status='REJECTED') AS bad, MAX(r.approvedPrice) AS approvedPrice, MAX(b.requestNo) AS requestNo
             FROM `PriceRequest` r LEFT JOIN `PriceRequestBatch` b ON b.id = r.batchId
             WHERE r.requestedById=? AND r.respondedAt>? AND r.respondedById<>?
             GROUP BY COALESCE(r.batchId, r.id), r.respondedAt ORDER BY MAX(r.respondedAt) DESC LIMIT $per",
            [$me, $since, $me]) as $r) {
            // Answers saved together (one admin "Save") arrive as one alert.
            $n = (int) $r['n']; $ok = (int) $r['ok']; $bad = (int) $r['bad'];
            $title = $bad === 0 ? 'Price request approved' : ($ok === 0 ? 'Price request rejected' : 'Price request answered');
            $body = $n === 1
                ? $r['productName'] . ($ok ? ' — approved at ₹' . number_format((float) $r['approvedPrice'], 2) : '')
                : ($r['requestNo'] ? $r['requestNo'] . ': ' : '') . $ok . ' approved' . ($bad ? ', ' . $bad . ' rejected' : '');
            $add('price-answer-' . $r['gid'] . '-' . $r['respondedAt'], 'PRICE_REQUEST_ANSWERED', $title, $body, '/price-requests/', $r['respondedAt']);
        }

        // Trials
        if ($isManager) {
            foreach (self::rows(
                "SELECT t.id, t.trialNo, t.customerName, t.component, t.createdAt, u.name AS byName FROM `Trial` t
                 LEFT JOIN `User` u ON u.id = t.requestedById
                 WHERE t.status='PENDING_APPROVAL' AND t.createdAt>? AND t.requestedById<>? ORDER BY t.createdAt DESC LIMIT $per",
                [$since, $me]) as $r) {
                $add('trial-new-' . $r['id'], 'TRIAL_REQUESTED', 'New trial request',
                    $r['trialNo'] . ' · ' . trim(($r['customerName'] ?: '') . ' ' . ($r['component'] ? '— ' . $r['component'] : '')) . ' (by ' . ($r['byName'] ?: '—') . ')',
                    '/trials/#/t/' . rawurlencode($r['id']), $r['createdAt']);
            }
            foreach (self::rows(
                "SELECT t.id, t.trialNo, t.customerName, t.savingsPerYear, t.completedAt FROM `Trial` t
                 WHERE t.status='COMPLETED' AND t.completedAt>? AND t.requestedById<>? ORDER BY t.completedAt DESC LIMIT $per",
                [$since, $me]) as $r) {
                $add('trial-done-' . $r['id'], 'TRIAL_COMPLETED', 'Trial completed',
                    $r['trialNo'] . ' · ' . ($r['customerName'] ?: '') . ($r['savingsPerYear'] !== null ? ' — saving ₹' . number_format((float) $r['savingsPerYear']) . ' / year' : ''),
                    '/trials/#/t/' . rawurlencode($r['id']), $r['completedAt']);
            }
        }
        foreach (self::rows(
            "SELECT t.id, t.trialNo, t.status, t.decidedAt, t.approvalNote FROM `Trial` t
             WHERE t.requestedById=? AND t.decidedAt>? AND t.decidedById<>? AND t.status IN ('APPROVED','REJECTED','COMPLETED')
             ORDER BY t.decidedAt DESC LIMIT $per",
            [$me, $since, $me]) as $r) {
            $rej = $r['status'] === 'REJECTED';
            $add('trial-decided-' . $r['id'] . '-' . $r['decidedAt'], 'TRIAL_DECIDED', $rej ? 'Trial request rejected' : 'Trial request approved',
                $r['trialNo'] . ($rej && $r['approvalNote'] ? ' — ' . mb_substr($r['approvalNote'], 0, 80) : ($rej ? '' : ' — you can run the trial now')),
                '/trials/#/t/' . rawurlencode($r['id']), $r['decidedAt']);
        }

        // MD desk: new items to me (directly or to my group), replies, done
        if (true) {
            try { ensure_schema(MdDeskController::schema(), 'MD desk'); } catch (Throwable $e) {}
            [$toMe, $toMeP] = MdDeskController::toMeSql($auth);
            $kinds = ['MESSAGE' => 'Message', 'TASK' => 'Important task', 'PRICE' => 'Get price task', 'QUOTATION' => 'New quotation given'];
            foreach (self::rows(
                "SELECT i.id, i.type, i.title, i.priority, i.dueDate, i.createdAt, f.name AS fromName FROM `MdDeskItem` i LEFT JOIN `User` f ON f.id=i.fromId
                 WHERE i.createdAt>? AND $toMe ORDER BY i.createdAt DESC LIMIT $per", array_merge([$since], $toMeP)) as $r) {
                $add('md-new-' . $r['id'], 'MD_DESK_NEW', ($r['priority'] === 'URGENT' ? '🔴 URGENT · ' : ($r['priority'] === 'HIGH' ? 'High priority · ' : '')) . ($kinds[$r['type']] ?? 'Message') . ' from ' . ($r['fromName'] ?: 'MD'),
                    $r['title'] . ($r['dueDate'] ? ' · due ' . date('j M', strtotime($r['dueDate'])) : ''), '/md-desk/#' . rawurlencode($r['id']), $r['createdAt']);
            }
            foreach (self::rows(
                "SELECT r.id, r.body, r.createdAt, r.itemId, i.title, u.name AS byName FROM `MdDeskReply` r JOIN `MdDeskItem` i ON i.id=r.itemId LEFT JOIN `User` u ON u.id=r.userId
                 WHERE r.createdAt>? AND r.userId<>? AND (i.fromId=? OR i.toId=? OR i.assignees LIKE ? OR i.reportTo LIKE ? OR (i.toId IS NULL AND EXISTS (SELECT 1 FROM `MdDeskReply` x WHERE x.itemId=i.id AND x.userId=?)))
                 ORDER BY r.createdAt DESC LIMIT $per", [$since, $me, $me, $me, '%"' . $me . '"%', '%"' . $me . '"%', $me]) as $r) {
                $add('md-reply-' . $r['id'], 'MD_DESK_REPLY', 'Reply from ' . ($r['byName'] ?: 'someone') . ' · ' . mb_substr($r['title'], 0, 60), mb_substr($r['body'], 0, 140),
                    '/md-desk/#' . rawurlencode($r['itemId']), $r['createdAt']);
            }
            foreach (self::rows(
                "SELECT i.id, i.title, i.doneAt, d.name AS byName FROM `MdDeskItem` i LEFT JOIN `User` d ON d.id=i.doneById
                 WHERE (i.fromId=? OR i.reportTo LIKE ? OR i.assignees LIKE ?) AND i.status='DONE' AND i.doneAt>? AND i.doneById<>? ORDER BY i.doneAt DESC LIMIT $per", [$me, '%"' . $me . '"%', '%"' . $me . '"%', $since, $me]) as $r) {
                $add('md-done-' . $r['id'] . '-' . $r['doneAt'], 'MD_DESK_DONE', 'Done: ' . mb_substr($r['title'], 0, 70), 'Marked done by ' . ($r['byName'] ?: '—'),
                    '/md-desk/#' . rawurlencode($r['id']), $r['doneAt']);
            }
        }

        // Accounts: invoices that went overdue, vendor bills falling due (accounts team + Super Admin)
        if (in_array($auth['role'], ['SUPER_ADMIN', 'ACCOUNTS'], true)) {
            $sinceDay = substr($since, 0, 10);
            foreach (self::rows(
                "SELECT e.id, e.kind, e.docNo, e.partyName, e.amount, e.dueDate,
                        e.amount - COALESCE((SELECT SUM(p.amount) FROM `AccEntry` p WHERE p.linkId=e.id), 0) AS balance
                 FROM `AccEntry` e WHERE e.kind IN ('INVOICE','BILL') AND e.dueDate IS NOT NULL
                   AND ((e.kind='INVOICE' AND e.dueDate >= DATE_SUB(?, INTERVAL 1 DAY) AND e.dueDate < CURDATE())
                     OR (e.kind='BILL' AND e.dueDate >= ? AND e.dueDate <= CURDATE()))
                 ORDER BY e.dueDate LIMIT $per", [$sinceDay, $sinceDay]) as $r) {
                if ((float) $r['balance'] <= 0) continue;
                $inv = $r['kind'] === 'INVOICE';
                $at = $inv ? date('Y-m-d', strtotime($r['dueDate'] . ' +1 day')) . ' 09:00:00' : $r['dueDate'] . ' 09:00:00';
                if ($at <= $since || $at > now_sql()) continue;
                $add('acc-due-' . $r['id'] . '-' . $r['dueDate'], $inv ? 'INVOICE_OVERDUE' : 'BILL_DUE', $inv ? 'Invoice overdue · ' . $r['docNo'] : 'Vendor bill due today · ' . $r['docNo'],
                    ($r['partyName'] ?: '') . ' — balance ₹' . number_format((float) $r['balance'], 2), $inv ? '/accounts/#/invoices' : '/accounts/#/bills', $at);
            }
        }

        // Someone else changed one of my records (leave, order, trial, task…)
        if (class_exists('ChangeNotice')) foreach (ChangeNotice::since($me, $since, $per) as $r)
            $add('chg-' . $r['id'], 'CHANGE_NOTICE', $r['title'], (string) ($r['body'] ?? ''), (string) ($r['link'] ?: '/alerts/'), $r['createdAt']);

        // Petty cash low (everyone who can see petty cash)
        try {
            if (class_exists('PettyCashController') && PageAccess::levelFor($auth, 'petty-cash') !== 'hidden') {
                new PettyCashController();
                $pc = PettyCashController::settings();
                if ($pc['lowAt'] && $pc['lowAt'] > $since && $pc['lowAt'] <= now_sql()) {
                    $top = $pc['limit'] !== null ? max(0, $pc['limit'] - (float) $pc['lowBalance']) : null;
                    $add('petty-low-' . $pc['lowAt'], 'PETTY_CASH_LOW', '💵 Petty cash is low',
                        'Balance ₹' . number_format((float) $pc['lowBalance']) . ' — at or below the alert amount of ₹' . number_format((float) $pc['lowAlert'])
                        . ($top !== null ? '. Top up ₹' . number_format($top) . ' to reach the limit.' : '.'), '/fuel-expense/#petty-cash', $pc['lowAt']);
                }
            }
        } catch (Throwable $e) {}

        // Chat messages to me
        try { new ChatController(); } catch (Throwable $e) {}
        foreach (self::rows(
            "SELECT m.id, IF(m.storedName IS NOT NULL AND m.body='', CONCAT(CASE m.fileKind WHEN 'AUDIO' THEN '🎤 Voice / audio' WHEN 'IMAGE' THEN '📷 Photo' WHEN 'VIDEO' THEN '🎬 Video' ELSE '📎 File' END, ' · ', m.fileName), m.body) AS body, m.createdAt, u.name AS fromName, m.fromId FROM `ChatMessage` m LEFT JOIN `User` u ON u.id=m.fromId
             WHERE m.toId=? AND m.createdAt>? AND m.readAt IS NULL ORDER BY m.createdAt DESC LIMIT $per", [$me, $since]) as $r) {
            $add('chat-' . $r['id'], 'CHAT_MESSAGE', 'Message from ' . ($r['fromName'] ?: 'admin'), mb_substr(trim(preg_replace('~📷?\s*https?://\S+/api/pasted-images/\S+~u', '📷 Photo', (string) $r['body'])), 0, 140), '/chat/#' . rawurlencode($r['fromId']), $r['createdAt']);
        }

        // Late punch-in: requests to admins, decisions back to the employee
        if (is_admin_tier($auth['role'])) {
            foreach (self::rows(
                "SELECT r.id, r.reason, r.createdAt, u.name FROM `PunchRequest` r LEFT JOIN `User` u ON u.id=r.userId
                 WHERE r.status='PENDING' AND r.createdAt>? AND r.userId<>? ORDER BY r.createdAt DESC LIMIT $per", [$since, $me]) as $r) {
                $add('late-punch-' . $r['id'], 'LATE_PUNCH_REQUEST', ($r['name'] ?: 'Employee') . ' wants to punch in late',
                    mb_substr($r['reason'], 0, 140) . ' — approve on the Attendance page', '/attendance/', $r['createdAt']);
            }
        }
        foreach (self::rows(
            "SELECT r.id, r.status, r.adminNote, r.decidedAt FROM `PunchRequest` r WHERE r.userId=? AND r.decidedAt>? ORDER BY r.decidedAt DESC LIMIT $per", [$me, $since]) as $r) {
            $add('late-punch-dec-' . $r['id'], 'LATE_PUNCH_DECIDED', $r['status'] === 'APPROVED' ? 'Punch-in released' : 'Late punch-in rejected',
                $r['status'] === 'APPROVED' ? 'Your request was approved — punch in now.' : ($r['adminNote'] ?: 'Your request was rejected.'), '/attendance/', $r['decidedAt']);
        }

        // Trial PDFs sent to admin (existing data on raising, comparison on completion)
        if ($isManager) {
            foreach (self::rows(
                "SELECT f.id, f.kind, f.createdAt, t.id AS tid, t.trialNo, t.customerName, u.name AS byName FROM `TrialFile` f
                 JOIN `Trial` t ON t.id=f.trialId LEFT JOIN `User` u ON u.id=f.uploadedById
                 WHERE f.createdAt>? AND f.uploadedById<>? ORDER BY f.createdAt DESC LIMIT $per", [$since, $me]) as $r) {
                $add('trial-file-' . $r['id'], 'TRIAL_PDF', ($r['kind'] === 'CMP' ? 'Trial comparison PDF' : 'Existing data PDF') . ' received',
                    $r['trialNo'] . ' · ' . ($r['customerName'] ?: '') . ' — from ' . ($r['byName'] ?: 'engineer') . ', open it on the trial',
                    '/trials/#/t/' . rawurlencode($r['tid']), $r['createdAt']);
            }
        }
        // DC approved for my trial
        foreach (self::rows(
            "SELECT t.id, t.trialNo, t.dcDate, t.dcApprovedAt FROM `Trial` t WHERE t.requestedById=? AND t.dcApprovedAt>? AND t.dcApprovedById<>? ORDER BY t.dcApprovedAt DESC LIMIT $per",
            [$me, $since, $me]) as $r) {
            $add('trial-dc-' . $r['id'] . '-' . $r['dcApprovedAt'], 'TRIAL_DECIDED', 'DC approved',
                $r['trialNo'] . ' — trial on ' . date('d M Y', strtotime($r['dcDate'])) . '. Fill the comparison after the trial.',
                '/trials/#/t/' . rawurlencode($r['id']) . '/savings', $r['dcApprovedAt']);
        }

        // Leave (make sure the permission-hours columns exist before selecting them)
        try { new LeaveController(); } catch (Throwable $e) {}
        $what = fn($r) => ($r['leaveType'] === 'PERMISSION' ? 'permission ' . ($r['fromTime'] ?? '') . '–' . ($r['toTime'] ?? '') . ' (' . rtrim(rtrim(number_format((float) ($r['hours'] ?? 0), 2), '0'), '.') . ' h)'
                         : strtolower(LeaveController::LABELS[$r['leaveType']] ?? str_replace('_', ' ', $r['leaveType']) . ' leave'));
        if ($isManager) {
            foreach (self::rows(
                "SELECT l.id, l.leaveType, l.fromDate, l.toDate, l.totalDays, l.fromTime, l.toTime, l.hours, l.createdAt, u.name AS byName FROM `Leave` l
                 LEFT JOIN `User` u ON u.id = l.userId
                 WHERE l.status='PENDING' AND l.createdAt>? AND l.userId<>? ORDER BY l.createdAt DESC LIMIT $per",
                [$since, $me]) as $r) {
                $add('leave-new-' . $r['id'], 'LEAVE_REQUESTED', $r['leaveType'] === 'PERMISSION' ? 'New permission request' : 'New leave request',
                    ($r['byName'] ?: 'Someone') . ' · ' . $what($r) . ($r['leaveType'] === 'PERMISSION' ? '' : ', ' . self::days($r['totalDays'])) .
                    ' (' . self::dmy($r['fromDate']) . ($r['toDate'] && substr($r['toDate'], 0, 10) !== substr($r['fromDate'], 0, 10) ? ' – ' . self::dmy($r['toDate']) : '') . ')',
                    '/leaves/', $r['createdAt']);
            }
        }
        foreach (self::rows(
            "SELECT l.id, l.leaveType, l.status, l.fromDate, l.fromTime, l.toTime, l.hours, l.approvedAt, l.adminNote FROM `Leave` l
             WHERE l.userId=? AND l.approvedAt>? AND l.status IN ('APPROVED','REJECTED') AND (l.approvedById IS NULL OR l.approvedById<>?)
             ORDER BY l.approvedAt DESC LIMIT $per",
            [$me, $since, $me]) as $r) {
            $ok = $r['status'] === 'APPROVED';
            $noun = $r['leaveType'] === 'PERMISSION' ? 'Permission' : 'Leave';
            $add('leave-decided-' . $r['id'] . '-' . $r['approvedAt'], 'LEAVE_DECIDED', $noun . ($ok ? ' approved' : ' rejected'),
                'Your ' . $what($r) . ' on ' . self::dmy($r['fromDate']) . ($r['adminNote'] ? ' — ' . mb_substr($r['adminNote'], 0, 80) : ''),
                '/leaves/', $r['approvedAt']);
        }

        // Breaks & location (Super Admin)
        if ($isSuper) {
            foreach (self::rows(
                "SELECT b.id, b.breakType, b.triggerType, b.startedAt, u.name AS whoName FROM `AttendanceBreak` b
                 LEFT JOIN `User` u ON u.id = b.userId
                 WHERE b.startedAt>? AND b.userId<>? ORDER BY b.startedAt DESC LIMIT $per",
                [$since, $me]) as $r) {
                $add('break-' . $r['id'], 'BREAK_STARTED', ($r['breakType'] === 'LUNCH' ? 'Lunch' : 'Tea') . ' break started',
                    ($r['whoName'] ?: 'Someone') . ' started a ' . strtolower($r['breakType']) . ' break' . ($r['triggerType'] === 'AUTO' ? ' (after 30+ min in one place)' : ''),
                    '/admin/location-history/', $r['startedAt']);
            }
            foreach (self::rows(
                "SELECT s.id, s.userId, s.eventType, s.minutes, s.detectedAt, s.lat, s.lng, u.name AS whoName FROM `StationaryLog` s
                 LEFT JOIN `User` u ON u.id = s.userId
                 WHERE s.detectedAt>? AND s.userId<>? ORDER BY s.detectedAt DESC LIMIT $per",
                [$since, $me]) as $r) {
                $who = $r['whoName'] ?: 'Someone';
                if ($r['eventType'] === 'LOCATION_OFF') {
                    $where = $r['lat'] !== null ? ' — last seen at ' . round((float) $r['lat'], 5) . ', ' . round((float) $r['lng'], 5) . ' (tap to see on the map)' : '';
                    $add('loc-off-' . $r['id'], 'LOCATION_OFF', '📵 ' . $who . ' turned location off',
                        $who . ' turned off location at ' . date('g:i a', strtotime($r['detectedAt'])) . ' while punched in' . $where,
                        '/admin/location-history/?userId=' . rawurlencode($r['userId']) . '&date=' . substr($r['detectedAt'], 0, 10), $r['detectedAt']);
                } else {
                    $add('stationary-' . $r['id'], 'STATIONARY', 'In one place for ' . (int) $r['minutes'] . '+ min',
                        $who . ($r['eventType'] === 'STATIONARY_WORKING' ? ' says it is not a break (working there)' : ' did not answer the break prompt'),
                        '/admin/location-history/', $r['detectedAt']);
                }
            }
        }

        // No location from someone punched in for 30+ minutes (phone off, app closed, GPS off without
        // the page noticing) — once per silence, with where they were last seen (Super Admin).
        if ($isSuper) {
            foreach (self::rows(
                "SELECT a.id, a.userId, a.checkIn, u.name AS whoName,
                        (SELECT p.capturedAt FROM `LocationPing` p WHERE p.attendanceId=a.id ORDER BY p.capturedAt DESC LIMIT 1) AS lastAt,
                        (SELECT CONCAT(p.lat, ',', p.lng) FROM `LocationPing` p WHERE p.attendanceId=a.id ORDER BY p.capturedAt DESC LIMIT 1) AS lastLL
                 FROM `Attendance` a LEFT JOIN `User` u ON u.id=a.userId
                 WHERE a.date>=? AND a.checkIn IS NOT NULL AND a.checkOut IS NULL AND a.userId<>?", [start_of_day(), $me]) as $r) {
                $last = $r['lastAt'] ?: $r['checkIn'];
                $at = date('Y-m-d H:i:s', strtotime($last) + 1800);
                if ($at > now_sql() || $at <= $since) continue;
                $ll = $r['lastLL'] ? array_map(fn($x) => round((float) $x, 5), explode(',', $r['lastLL'])) : null;
                $who = $r['whoName'] ?: 'Someone';
                $add('no-loc-' . $r['id'] . '-' . strtotime($last), 'LOCATION_OFF', '📵 No location from ' . $who,
                    $who . ' is punched in but has sent no location since ' . date('g:i a', strtotime($last)) . ($ll ? ' — last seen at ' . $ll[0] . ', ' . $ll[1] : '') . '. Phone off, app closed or location off.',
                    '/admin/location-history/?userId=' . rawurlencode($r['userId']) . '&date=' . substr($last, 0, 10), $at);
            }
        }

        // The person themselves: punched in but no location for 30+ minutes → remind them to turn it on.
        foreach (self::rows(
            "SELECT a.id, a.checkIn, (SELECT p.capturedAt FROM `LocationPing` p WHERE p.attendanceId=a.id ORDER BY p.capturedAt DESC LIMIT 1) AS lastAt
             FROM `Attendance` a WHERE a.userId=? AND a.date>=? AND a.checkIn IS NOT NULL AND a.checkOut IS NULL", [$me, start_of_day()]) as $r) {
            $last = $r['lastAt'] ?: $r['checkIn'];
            $at = date('Y-m-d H:i:s', strtotime($last) + 1800);
            if ($at > now_sql() || $at <= $since) continue;
            $add('my-no-loc-' . $r['id'] . '-' . strtotime($last), 'LOCATION_OFF', '📵 Your location is not reaching the CRM',
                'No location from your phone since ' . date('g:i a', strtotime($last)) . '. Turn on Location / GPS and open the CRM app so your route and km are recorded.', '/attendance/', $at);
        }

        // v11.76: every morning (9:30) — order lines still not (fully) supplied; engineers get their own orders
        $morn = date('Y-m-d') . ' 09:30:00';
        if (date('Y-m-d H:i:s') >= $morn && $morn > $since && class_exists('OrderController')) {
            try {
                $mine = is_admin_tier($auth['role']) || $auth['role'] === 'ACCOUNTS' ? null : $me;
                $pl = OrderController::pendingSupplyLines($mine);
                if ($pl) {
                    $orders = count(array_unique(array_column($pl, 'orderId'))); $partly = count(array_filter($pl, fn($l) => $l['partly']));
                    usort($pl, fn($x, $y) => $y['pendingDays'] <=> $x['pendingDays']);
                    $top = array_slice(array_map(fn($l) => ($l['orderNo'] ?: '') . ' ' . ($l['itemCode'] ?: $l['productName']) . ' (' . $l['pendingDays'] . 'd)', $pl), 0, 3);
                    $add('supply-pending-' . date('Y-m-d'), 'SUPPLY_PENDING', '🚚 Pending supplies',
                        count($pl) . ' item' . (count($pl) === 1 ? '' : 's') . ' in ' . $orders . ' order' . ($orders === 1 ? '' : 's') . ' not fully supplied' . ($partly ? ' (' . $partly . ' partly supplied)' : '') .
                        ' — oldest ' . $pl[0]['pendingDays'] . ' days: ' . implode(', ', $top), '/orders/?delivery=open', $morn);
                }
            } catch (Throwable $e) { error_log('supply alert: ' . $e->getMessage()); }
        }
        // v11.79: quote follow-up — "⏰ Remind me" reminders when due (to the engineer and whoever set it)
        if (class_exists('QuoteFollowController')) {
            try {
                new QuoteFollowController();
                $nowS = now_sql();
                foreach (self::rows("SELECT r.id, r.remindAt, r.note, r.quotationId, q.quotationNumber, q.totalAmount, COALESCE(c.companyName, q.toName) AS customer
                        FROM `QuoteReminder` r JOIN `Quotation` q ON q.id=r.quotationId LEFT JOIN `Customer` c ON c.id=q.customerId
                        WHERE r.doneAt IS NULL AND (r.userId=? OR r.createdById=?) AND r.remindAt>? AND r.remindAt<=? ORDER BY r.remindAt DESC LIMIT $per", [$me, $me, $since, $nowS]) as $r) {
                    $add('quote-rem-' . $r['id'], 'QUOTE_REMINDER', '⏰ Follow up: ' . ($r['quotationNumber'] ?: 'quotation'),
                        ($r['customer'] ?: 'Customer') . ($r['totalAmount'] ? ' · ₹' . number_format((float) $r['totalAmount']) : '') . ($r['note'] ? ' — ' . $r['note'] : ' — call / mail the customer about this quote'),
                        '/md-desk/#track-' . rawurlencode($r['quotationId']), $r['remindAt']);
                }
                // every morning (9:30): quotes with no follow-up for N days — engineers their own, admins everyone's
                if (date('Y-m-d H:i:s') >= $morn && $morn > $since) {
                    $fd = QuoteFollowController::followDays();
                    $dl = QuoteFollowController::dueList($fd, is_admin_tier($auth['role']) ? null : $me);
                    if ($dl) {
                        $val = array_sum(array_map(fn($x) => (float) $x['totalAmount'], $dl));
                        $show = array_slice(array_map(fn($x) => ($x['quotationNumber'] ?: '—') . ' ' . ($x['customer'] ?: '') . ' (' . $x['days'] . 'd)', $dl), 0, 3);
                        $add('quote-follow-' . date('Y-m-d'), 'QUOTE_FOLLOW_DUE', '📞 Quotes to follow up',
                            count($dl) . ' quote' . (count($dl) === 1 ? '' : 's') . ' with no follow-up for ' . $fd . '+ days' . ($val ? ' (₹' . number_format($val) . ')' : '') . ': ' . implode(', ', $show) . (count($dl) > 3 ? '…' : ''),
                            '/md-desk/#track', $morn);
                    }
                }
            } catch (Throwable $e) { error_log('quote follow alert: ' . $e->getMessage()); }
        }
        // v11.79: every morning — low regular items found for Auto PO (checks first), to Manager / Admin / Accounts
        if ((is_admin_tier($auth['role']) || $auth['role'] === 'ACCOUNTS') && date('Y-m-d H:i:s') >= $morn && $morn > $since && class_exists('AutoPoController')) {
            try {
                $ap = AutoPoController::openCount();
                if ($ap['n']) {
                    $add('auto-po-' . date('Y-m-d'), 'AUTO_PO_NEEDED', '🧾 Items to order (Auto PO)',
                        $ap['n'] . ' item' . ($ap['n'] === 1 ? '' : 's') . ' waiting for a purchase order' . ($ap['auto'] ? ' (' . $ap['auto'] . ' low regular item' . ($ap['auto'] === 1 ? '' : 's') . ' found by itself)' : '') . ': ' .
                        implode(', ', array_map(fn($x) => ($x['itemCode'] ?: '') . ($x['customerName'] ? ' for ' . $x['customerName'] : ''), $ap['top'])) . ($ap['n'] > 3 ? '…' : '') . ' — tick them and press Raise PO.',
                        '/vendors/#/auto', $morn);
                }
            } catch (Throwable $e) { error_log('auto po alert: ' . $e->getMessage()); }
        }
        // v11.76: every morning — key customers' regular moving items with stock below the limit (default 50)
        if (is_admin_tier($auth['role']) && date('Y-m-d H:i:s') >= $morn && $morn > $since && class_exists('SupplyController')) {
            try {
                new SupplyController();
                $kl = SupplyController::keyLowList();
                if ($kl) {
                    $show = array_slice(array_map(fn($x) => $x['itemCode'] . ' ' . rtrim(rtrim(number_format((float) $x['stock'], 2), '0'), '.') . ' left for ' . $x['customerName'], $kl), 0, 4);
                    $add('key-low-' . date('Y-m-d'), 'KEY_LOW_STOCK', '⭐ Low stock for key customers',
                        count($kl) . ' regular item' . (count($kl) === 1 ? '' : 's') . ' below ' . rtrim(rtrim(number_format(SupplyController::lowLimit(), 2), '0'), '.') . ': ' . implode(', ', $show) . (count($kl) > 4 ? '…' : ''),
                        '/orders/supplied/#regular', $morn);
                }
            } catch (Throwable $e) { error_log('key low alert: ' . $e->getMessage()); }
        }

        // Stock reminders (Manager and up): an item that just fell to / below its
        // minimum or ran out, plus one morning summary per day while any are low.
        if (is_admin_tier($auth['role'])) {
            try {
                StockLedger::ensure();
                // v11.53: only when stock really went DOWN (supplied / issued) to the minimum or to zero —
                // not when an order or price request merely adds a new item that never had stock,
                // and at most once per item per day.
                foreach (self::rows(
                    "SELECT s.id, s.itemCode, s.itemName, s.brand, s.availableStock, s.minimumStock, MAX(m.createdAt) AS lastUpdated
                     FROM `Stock` s JOIN `StockMovement` m ON m.stockId=s.id AND m.qty<0 AND (m.balance - m.qty) > 0 AND m.createdAt>?
                     WHERE s.isActive=1 AND (s.availableStock<=0 OR (s.minimumStock>0 AND s.availableStock<=s.minimumStock))
                     GROUP BY s.id, s.itemCode, s.itemName, s.brand, s.availableStock, s.minimumStock
                     ORDER BY lastUpdated DESC LIMIT $per", [$since]) as $r) {
                    $out = (float) $r['availableStock'] <= 0;
                    $add('stock-low-' . $r['id'] . '-' . substr((string) $r['lastUpdated'], 0, 10), 'STOCK_LOW', $out ? 'Out of stock' : 'Low stock',
                        $r['itemCode'] . ' · ' . $r['itemName'] . ($r['brand'] ? ' (' . $r['brand'] . ')' : '') . ' — ' . rtrim(rtrim(number_format((float) $r['availableStock'], 2), '0'), '.') . ' left' . ((float) $r['minimumStock'] > 0 ? ', minimum ' . rtrim(rtrim(number_format((float) $r['minimumStock'], 2), '0'), '.') : ''),
                        '/stock/?status=' . ($out ? 'out' : 'low'), $r['lastUpdated']);
                }
                $morning = date('Y-m-d') . ' 09:30:00';
                if (date('Y-m-d H:i:s') >= $morning && $morning > $since) {
                    $c = self::rows("SELECT SUM(availableStock<=0) AS outN, SUM(availableStock>0 AND minimumStock>0 AND availableStock<=minimumStock) AS lowN
                                     FROM `Stock` WHERE isActive=1 AND (minimumStock>0 OR availableStock<0)", [])[0] ?? null;
                    if ($c && ((int) $c['outN'] + (int) $c['lowN']) > 0) {
                        $add('stock-daily-' . date('Y-m-d'), 'STOCK_LOW', 'Stock reminder',
                            (int) $c['lowN'] . ' item' . ((int) $c['lowN'] === 1 ? '' : 's') . ' low and ' . (int) $c['outN'] . ' out of stock — reorder before they run out.',
                            '/stock/?status=low', $morning);
                    }
                }
                // Regular items of customers that need restocking (once a day, 9:30)
                if (date('Y-m-d H:i:s') >= $morning && $morning > $since && class_exists('RegularItemController')) {
                    try {
                        $rl = RegularItemController::restockList(30);
                        if ($rl) {
                            $show = array_slice(array_map(fn($x) => $x['itemCode'] . ' for ' . $x['customerName'], $rl), 0, 4);
                            $add('restock-daily-' . date('Y-m-d'), 'RESTOCK_NEEDED', 'Restock for regular customers',
                                count($rl) . ' regular item' . (count($rl) === 1 ? '' : 's') . ' short: ' . implode(', ', $show) . (count($rl) > 4 ? '…' : ''),
                                '/orders/#restock', $morning);
                        }
                    } catch (Throwable $e) { error_log('restock alert: ' . $e->getMessage()); }
                }
                // Saturday: check all the stock (9:30), and a second nudge at 4 pm if nobody marked it done.
                if (date('N') === '6') {
                    $sat = date('Y-m-d');
                    $doneS = db()->prepare('SELECT COUNT(*) FROM `StockCheck` WHERE checkDate=?'); $doneS->execute([$sat]);
                    $isDone = (int) $doneS->fetchColumn() > 0;
                    foreach ([['09:30:00', 'stock-check-', 'Saturday stock check', 'Check all the stock today — hand stock, local stock (every city) and state stock — and update the Stock page. Press "Mark stock check done" when finished.'],
                              ['16:00:00', 'stock-check-late-', 'Stock check not done yet', 'Today\'s Saturday stock check hasn\'t been marked done. Please check all the stock before closing.']] as $i => [$at, $idp, $title, $body]) {
                        $when = "$sat $at";
                        if ($i === 1 && $isDone) continue;
                        if (date('Y-m-d H:i:s') >= $when && $when > $since) $add($idp . $sat, 'STOCK_CHECK', $title, $body, '/stock/', $when);
                    }
                }
            } catch (Throwable $e) { error_log('Stock alerts: ' . $e->getMessage()); }
        }

        usort($ev, fn($a, $b) => strcmp($b['at'], $a['at']));
        return $ev;
    }

    private static function dmy(?string $d): string
    {
        return $d ? date('j M', strtotime($d)) : '';
    }
    private static function days($n): string
    {
        $n = (float) $n;
        return rtrim(rtrim(number_format($n, 1), '0'), '.') . ($n == 1 ? ' day' : ' days');
    }
}
