const assert = require('assert/strict');
const care = require('../src/services/animalCareService');
const { query, pool } = require('../src/config/db');

const user = { id: 27 };
const other = { id: 1 };
const animalId = 'e53449e8-c916-4f1a-b0f3-5bd948b1266f';

async function main() {
  let taskId;
  let weightId;
  let reminderId;
  try {
    await assert.rejects(() => care.listTasks(other, animalId), (error) => error.status === 404);
    const created = await care.saveTask(user, animalId, {
      title: 'Fresh water check', category: 'water', recurrence: 'daily', scheduledTime: '08:00', startOn: '2026-12-01', notes: 'Acceptance check',
    });
    taskId = created.id;
    const listed = await care.listTasks(user, animalId);
    const today = listed.today.find((item) => item.id === taskId);
    assert.ok(today, 'daily task is on today schedule');
    await care.completeTask(user, animalId, taskId, today.occurrence_on, false);
    const done = await care.listTasks(user, animalId);
    assert.equal(done.today.find((item) => item.id === taskId).completed, true);
    await care.completeTask(user, animalId, taskId, today.occurrence_on, true);
    const undone = await care.listTasks(user, animalId);
    assert.equal(undone.today.find((item) => item.id === taskId).completed, false);
    const weight = await care.saveWeight(user, animalId, { weight: '2.5', unit: 'g', recordedOn: '2026-12-07', notes: 'Acceptance' });
    weightId = weight.id;
    const weights = await care.listWeights(user, animalId);
    assert.equal(weights.measurements.find((row) => row.id === weightId).label, '2.5 g');
    const reminder = await care.saveReminder(user, animalId, {
      title: 'Water reminder', kind: 'care', date: '2026-12-07', time: '00:00', recurrence: 'once', notifyInApp: true, notifyEmail: false, timezone: 'UTC',
    });
    reminderId = reminder.id;
    await query('UPDATE owner_care_reminders SET next_fire_at = DATE_SUB(CURRENT_TIMESTAMP(3), INTERVAL 1 MINUTE) WHERE public_id = ?', [reminderId]);
    await care.dispatchCareReminders();
    await care.dispatchCareReminders();
    const fires = await query('SELECT COUNT(*) AS n FROM owner_care_reminder_fires f JOIN owner_care_reminders r ON r.id = f.reminder_id WHERE r.public_id = ?', [reminderId]);
    const notes = await query('SELECT COUNT(*) AS n FROM notifications n JOIN owner_care_reminder_fires f ON f.notification_id = n.id JOIN owner_care_reminders r ON r.id = f.reminder_id WHERE r.public_id = ?', [reminderId]);
    assert.equal(Number(fires[0].n), 1, 'one reminder fire');
    assert.equal(Number(notes[0].n), 1, 'one in-app notification');
    const activity = await care.listActivity(user, animalId);
    assert.ok(activity.items.some((item) => item.kind === 'care_undone'));
    console.log('acceptance ok');
  } finally {
    if (taskId) await care.deleteTask(user, animalId, taskId);
    if (weightId) await care.deleteWeight(user, animalId, weightId);
    if (reminderId) {
      await query('DELETE f FROM owner_care_reminder_fires f JOIN owner_care_reminders r ON r.id = f.reminder_id WHERE r.public_id = ?', [reminderId]);
      await query('DELETE FROM owner_care_reminders WHERE public_id = ? AND owner_user_id = ?', [reminderId, user.id]);
    }
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
