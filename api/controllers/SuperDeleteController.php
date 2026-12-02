<?php
/**
 * Super Admin "Delete" on pages that had none (v11.58).
 *   DELETE /api/meetings/:id        a visit / meeting with its photos, voice notes and follow-up alerts
 *   DELETE /api/fuel-expense/:id    a day's fuel / travel claim with its bills
 * (Leaves: DELETE /api/leaves/:id — the Super Admin can delete any leave, see LeaveController::withdraw.)
 */
class SuperDeleteController
{
    private function sa(): array
    {
        $auth = authenticate();
        if ($auth['role'] !== 'SUPER_ADMIN') sendError('Only the Super Admin can delete this.', 403);
        return $auth;
    }

    public function meeting(string $id): void
    {
        $auth = $this->sa();
        $s = db()->prepare('SELECT m.id, c.companyName FROM `Meeting` m LEFT JOIN `Customer` c ON c.id=m.customerId WHERE m.id=?'); $s->execute([$id]);
        $m = $s->fetch();
        if (!$m) sendError('Visit not found.', 404);
        $f = db()->prepare('SELECT storedName FROM `MeetingAttachment` WHERE meetingId=?'); $f->execute([$id]);
        $files = $f->fetchAll(PDO::FETCH_COLUMN);
        db()->beginTransaction();
        try {
            db()->prepare('DELETE FROM `MeetingAttachment` WHERE meetingId=?')->execute([$id]);
            db()->prepare('DELETE FROM `FollowUpAlert` WHERE meetingId=?')->execute([$id]);
            db()->prepare('DELETE FROM `Meeting` WHERE id=?')->execute([$id]);
            db()->commit();
        } catch (Throwable $e) { db()->rollBack(); sendError('Could not delete the visit: ' . $e->getMessage(), 500); }
        foreach ($files as $n) if ($n) @unlink(UPLOADS_PATH . '/meeting-files/' . basename($n));
        log_activity($auth['id'], 'MEETING_DELETED', 'Meeting', $id, ['customer' => $m['companyName']]);
        sendSuccess([], 'Visit deleted');
    }

    public function fuel(string $id): void
    {
        $auth = $this->sa();
        $s = db()->prepare('SELECT id, userId, date, totalAmount FROM `FuelExpense` WHERE id=?'); $s->execute([$id]);
        $r = $s->fetch();
        if (!$r) sendError('Fuel expense not found.', 404);
        $f = db()->prepare('SELECT storedName FROM `FuelExpenseBill` WHERE expenseId=?'); $f->execute([$id]);
        $files = $f->fetchAll(PDO::FETCH_COLUMN);
        db()->prepare('DELETE FROM `FuelExpenseBill` WHERE expenseId=?')->execute([$id]);
        db()->prepare('DELETE FROM `FuelExpense` WHERE id=?')->execute([$id]);
        foreach ($files as $n) if ($n) @unlink(UPLOADS_PATH . '/fuel-bills/' . basename($n));
        log_activity($auth['id'], 'FUEL_EXPENSE_DELETED', 'FuelExpense', $id, ['date' => $r['date'], 'amount' => (float) $r['totalAmount']]);
        sendSuccess([], 'Fuel expense deleted');
    }
}
