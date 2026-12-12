const { query, exec, withTransaction } = require('../config/db');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');
const { notify } = require('./notificationService');

const TASK_CATEGORIES = ['feeding', 'water', 'grooming', 'exercise', 'cleaning', 'medication', 'training', 'custom'];
const RECURRENCE = ['once', 'daily', 'weekly', 'monthly', 'custom'];
const HEALTH_KINDS = ['visit', 'medication', 'allergy', 'condition', 'treatment', 'observation', 'vet_contact'];
const REMINDER_KINDS = ['feeding', 'care', 'appointment', 'vaccination', 'medication', 'grooming', 'deworming', 'flea_tick', 'checkup', 'birthday', 'custom'];

function text(value, max, label) {
  const trimmed = String(value || '').replace(/\s+/g, ' ').trim();
  if (!trimmed) return null;
  if (trimmed.length > max) throw new AppError(400, 'invalid_field', `${label} is too long.`);
  return trimmed;
}

function required(value, max, label) {
  const trimmed = text(value, max, label);
  if (!trimmed) throw new AppError(400, 'invalid_field', `Enter ${label}.`);
  return trimmed;
}

function day(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const textValue = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(textValue)) return null;
  return textValue;
}

function requireDay(value, label) {
  const parsed = day(value);
  if (!parsed) throw new AppError(400, 'invalid_date', `Enter ${label}.`);
  return parsed;
}

function timeValue(value) {
  const match = String(value || '').match(/^(\d{2}):(\d{2})/);
  if (!match) throw new AppError(400, 'invalid_time', 'Enter a time.');
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) throw new AppError(400, 'invalid_time', 'Enter a time.');
  return `${match[1]}:${match[2]}`;
}

function weekday(iso) {
  const [year, month, date] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date)).getUTCDay();
}

function daysBetween(start, end) {
  const [ay, am, ad] = start.split('-').map(Number);
  const [by, bm, bd] = end.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

function addDays(iso, count) {
  const [year, month, date] = iso.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, date + count));
  return next.toISOString().slice(0, 10);
}

function occursOn(task, iso) {
  const start = day(task.start_on);
  const end = day(task.end_on);
  if (!start || iso < start) return false;
  if (end && iso > end) return false;
  if (task.recurrence === 'once') return iso === start;
  if (task.recurrence === 'daily') return true;
  if (task.recurrence === 'weekly') {
    const days = String(task.weekdays || weekday(start)).split(',').map(Number).filter((item) => item >= 0 && item <= 6);
    return days.includes(weekday(iso));
  }
  if (task.recurrence === 'monthly') {
    const [year, month, date] = iso.split('-').map(Number);
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return date === Math.min(Number(start.slice(8, 10)), last);
  }
  if (task.recurrence === 'custom') {
    const interval = Number(task.interval_days);
    if (!interval) return false;
    const span = daysBetween(start, iso);
    return span >= 0 && span % interval === 0;
  }
  return false;
}

function zonedParts(date, timeZone) {
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const parts = Object.fromEntries(format.formatToParts(date).map((part) => [part.type, part.value]));
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(hour) * 60 + Number(parts.minute) };
}

function zonedNow(timeZone) {
  try {
    return zonedParts(new Date(), timeZone || 'UTC');
  } catch {
    return zonedParts(new Date(), 'UTC');
  }
}

function zonedTimeToUtc(iso, hhmm, timeZone) {
  const [year, month, date] = iso.split('-').map(Number);
  const [hour, minute] = hhmm.split(':').map(Number);
  let utc = Date.UTC(year, month - 1, date, hour, minute);
  const zone = timeZone || 'UTC';
  for (let pass = 0; pass < 4; pass += 1) {
    let parts;
    try { parts = zonedParts(new Date(utc), zone); } catch { parts = zonedParts(new Date(utc), 'UTC'); }
    const got = Date.UTC(Number(parts.date.slice(0, 4)), Number(parts.date.slice(5, 7)) - 1, Number(parts.date.slice(8, 10)), Math.floor(parts.minutes / 60), parts.minutes % 60);
    const want = Date.UTC(year, month - 1, date, hour, minute);
    utc += want - got;
  }
  return new Date(utc);
}

function toMilligrams(value, unit) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) throw new AppError(400, 'invalid_weight', 'Enter a weight greater than zero.');
  const factor = unit === 'kg' ? 1000000 : unit === 'lb' ? 453592.37 : unit === 'g' ? 1000 : null;
  if (!factor) throw new AppError(400, 'invalid_weight', 'Choose grams, kilograms, or pounds.');
  const milligrams = Math.round(amount * factor);
  if (milligrams < 1 || milligrams > 2000000000) throw new AppError(400, 'invalid_weight', 'Enter a weight that can be recorded.');
  return milligrams;
}

function formatWeight(milligrams) {
  const value = Number(milligrams);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (value >= 1000000) {
    const kilograms = value / 1000000;
    const text = kilograms >= 10 ? kilograms.toFixed(2).replace(/\.?0+$/, '') : kilograms.toFixed(3).replace(/\.?0+$/, '');
    return `${text} kg`;
  }
  if (value >= 1000) {
    const grams = value / 1000;
    return `${grams.toFixed(3).replace(/\.?0+$/, '')} g`;
  }
  return `${value} mg`;
}

function suggestionsFor(slug, name) {
  const textValue = `${slug || ''} ${name || ''}`.toLowerCase();
  const item = (category, title, recurrence) => ({ category, title, recurrence, description: 'A starting point you can change or ignore.' });
  if (/dog|puppy/.test(textValue)) return [item('feeding', 'Feeding', 'daily'), item('water', 'Fresh water', 'daily'), item('exercise', 'Walk', 'daily'), item('grooming', 'Grooming', 'weekly')];
  if (/cat|kitten/.test(textValue)) return [item('feeding', 'Feeding', 'daily'), item('water', 'Fresh water', 'daily'), item('cleaning', 'Litter cleaning', 'daily'), item('grooming', 'Grooming', 'weekly')];
  if (/parrot|budgerigar|cockatiel|bird|finch|canary|macaw|conure|lovebird|pigeon/.test(textValue)) return [item('feeding', 'Feeding', 'daily'), item('water', 'Fresh water', 'daily'), item('cleaning', 'Enclosure cleaning', 'weekly')];
  if (/rabbit|guinea|hamster|gerbil|chinchilla|rat|mouse|ferret|degu/.test(textValue)) return [item('feeding', 'Feeding', 'daily'), item('water', 'Fresh water', 'daily'), item('cleaning', 'Enclosure cleaning', 'weekly')];
  if (/fish|goldfish|betta|tetra|cichlid|aquarium|axolotl/.test(textValue)) return [item('feeding', 'Feeding', 'daily'), item('cleaning', 'Water check', 'weekly')];
  if (/snake|lizard|gecko|turtle|tortoise|frog|dragon|skink/.test(textValue)) return [item('feeding', 'Feeding', 'custom'), item('cleaning', 'Enclosure cleaning', 'weekly')];
  if (/horse|pony|donkey|goat|sheep|cattle|cow|pig|chicken|duck/.test(textValue)) return [item('feeding', 'Feeding', 'daily'), item('water', 'Fresh water', 'daily'), item('cleaning', 'Enclosure cleaning', 'daily')];
  return [item('feeding', 'Feeding', 'daily'), item('water', 'Fresh water', 'daily')];
}

async function owned(run, userId, publicId, lock = false) {
  const rows = await run(
    `SELECT a.id, a.public_id, a.name, a.weight_grams, a.weight_milligrams, a.weight_source, s.slug AS species_slug, s.common_name AS species_name
     FROM animal_records a
     JOIN animal_owners o ON o.animal_record_id = a.id AND o.is_current = 1 AND o.current_marker = a.id
     JOIN animal_species s ON s.id = a.species_id
     WHERE a.public_id = ? AND o.user_id = ?${lock ? ' FOR UPDATE' : ''}`,
    [publicId, userId],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That animal record could not be found.');
  return rows[0];
}

async function zoneFor(userId, requested) {
  if (requested) {
    try { Intl.DateTimeFormat('en-CA', { timeZone: requested }); return requested; } catch { /* use the account timezone */ }
  }
  const rows = await query('SELECT timezone FROM users WHERE id = ?', [userId]);
  const zone = rows[0]?.timezone || 'UTC';
  try { Intl.DateTimeFormat('en-CA', { timeZone: zone }); return zone; } catch { return 'UTC'; }
}

async function recordActivity(run, animalId, userId, kind, summary, detail) {
  await run(
    `INSERT INTO animal_activity (animal_record_id, actor_user_id, kind, summary, detail_json) VALUES (?, ?, ?, ?, ?)`,
    [animalId, userId, kind, summary.slice(0, 255), detail ? JSON.stringify(detail) : null],
  );
}

function taskInput(input, zone) {
  const recurrence = RECURRENCE.includes(input.recurrence) ? input.recurrence : null;
  if (!recurrence) throw new AppError(400, 'invalid_recurrence', 'Choose how often this care repeats.');
  const category = TASK_CATEGORIES.includes(input.category) ? input.category : null;
  if (!category) throw new AppError(400, 'invalid_category', 'Choose a care category.');
  const start = requireDay(input.startOn, 'a start date');
  const end = input.endOn ? requireDay(input.endOn, 'an end date') : null;
  if (end && end < start) throw new AppError(400, 'invalid_date', 'The end date must be on or after the start date.');
  let interval = null;
  let weekdays = null;
  if (recurrence === 'custom') {
    interval = Number(input.intervalDays);
    if (!Number.isInteger(interval) || interval < 1 || interval > 365) throw new AppError(400, 'invalid_recurrence', 'Enter how many days are between each occurrence.');
  }
  if (recurrence === 'weekly') {
    const days = Array.isArray(input.weekdays) ? input.weekdays.map(Number) : String(input.weekdays || weekday(start)).split(',').map(Number);
    const unique = [...new Set(days.filter((item) => item >= 0 && item <= 6))];
    if (!unique.length) throw new AppError(400, 'invalid_recurrence', 'Choose at least one day of the week.');
    weekdays = unique.sort().join(',');
  }
  return {
    title: required(input.title, 160, 'a title'),
    description: text(input.description, 1000, 'Description'),
    category,
    time: timeValue(input.scheduledTime || '09:00'),
    start,
    recurrence,
    interval,
    weekdays,
    end,
    notes: text(input.notes, 1000, 'Notes'),
    zone,
  };
}

async function listTasks(user, animalId) {
  const animal = await owned(query, user.id, animalId);
  const zone = await zoneFor(user.id);
  const today = zonedNow(zone).date;
  const tasks = await query(
    `SELECT public_id AS id, title, description, category, DATE_FORMAT(scheduled_time, '%H:%i') AS scheduled_time,
            DATE_FORMAT(start_on, '%Y-%m-%d') AS start_on, recurrence, interval_days, weekdays,
            DATE_FORMAT(end_on, '%Y-%m-%d') AS end_on, notes, status, timezone
     FROM care_tasks WHERE animal_record_id = ? AND owner_user_id = ? ORDER BY status, scheduled_time, id`,
    [animal.id, user.id],
  );
  const completions = tasks.length ? await query(
    `SELECT t.public_id AS task_id, DATE_FORMAT(c.occurrence_on, '%Y-%m-%d') AS occurrence_on, c.completed_at
     FROM care_task_completions c JOIN care_tasks t ON t.id = c.task_id
     WHERE t.animal_record_id = ? AND t.owner_user_id = ? AND c.occurrence_on >= DATE_SUB(?, INTERVAL 30 DAY)`,
    [animal.id, user.id, today],
  ) : [];
  const done = new Set(completions.map((row) => `${row.task_id}:${row.occurrence_on}`));
  const groups = { today: [], upcoming: [], overdue: [], completed: [] };
  for (const task of tasks) {
    if (task.status !== 'active') continue;
    for (let offset = -30; offset <= 7; offset += 1) {
      const date = addDays(today, offset);
      if (!occursOn(task, date)) continue;
      const item = { ...task, occurrence_on: date, completed: done.has(`${task.id}:${date}`) };
      if (offset < 0) {
        if (item.completed) { if (offset >= -14) groups.completed.push(item); }
        else groups.overdue.push(item);
      } else if (offset === 0) {
        const due = Number(String(task.scheduled_time).slice(0, 2)) * 60 + Number(String(task.scheduled_time).slice(3, 5));
        item.late = !item.completed && zonedNow(task.timezone || zone).minutes > due;
        groups.today.push(item);
        if (item.completed) groups.completed.push(item);
      } else if (!item.completed) groups.upcoming.push(item);
    }
  }
  const scheduled = groups.today.length;
  const completed = groups.today.filter((item) => item.completed).length;
  return {
    timezone: zone,
    today: today,
    progress: { scheduled, completed, percent: scheduled ? Math.round((completed / scheduled) * 100) : 0 },
    suggestions: suggestionsFor(animal.species_slug, animal.species_name),
    tasks,
    ...groups,
  };
}

async function saveTask(user, animalId, input, taskId) {
  const zone = await zoneFor(user.id, input.timezone);
  const fields = taskInput(input, zone);
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    if (!taskId) {
      const publicId = uuid();
      await run(
        `INSERT INTO care_tasks
          (public_id, animal_record_id, owner_user_id, title, description, category, scheduled_time, start_on, recurrence, interval_days, weekdays, end_on, notes, timezone)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [publicId, animal.id, user.id, fields.title, fields.description, fields.category, fields.time, fields.start, fields.recurrence, fields.interval, fields.weekdays, fields.end, fields.notes, fields.zone],
      );
      await recordActivity(run, animal.id, user.id, 'care_task_created', `Care task added: ${fields.title}`, { taskId: publicId });
      return { id: publicId };
    }
    const rows = await run('SELECT id FROM care_tasks WHERE public_id = ? AND animal_record_id = ? AND owner_user_id = ? FOR UPDATE', [taskId, animal.id, user.id]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That care task could not be found.');
    await run(
      `UPDATE care_tasks SET title=?, description=?, category=?, scheduled_time=?, start_on=?, recurrence=?, interval_days=?, weekdays=?, end_on=?, notes=?, timezone=? WHERE id=?`,
      [fields.title, fields.description, fields.category, fields.time, fields.start, fields.recurrence, fields.interval, fields.weekdays, fields.end, fields.notes, fields.zone, rows[0].id],
    );
    await recordActivity(run, animal.id, user.id, 'care_task_updated', `Care task updated: ${fields.title}`, { taskId });
    return { id: taskId };
  });
}

async function setTaskStatus(user, animalId, taskId, status) {
  if (!['active', 'paused'].includes(status)) throw new AppError(400, 'invalid_status', 'Choose active or paused.');
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    const rows = await run('SELECT id, title FROM care_tasks WHERE public_id = ? AND animal_record_id = ? AND owner_user_id = ? FOR UPDATE', [taskId, animal.id, user.id]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That care task could not be found.');
    await run('UPDATE care_tasks SET status = ? WHERE id = ?', [status, rows[0].id]);
    await recordActivity(run, animal.id, user.id, status === 'paused' ? 'care_task_paused' : 'care_task_resumed', `${rows[0].title} ${status === 'paused' ? 'paused' : 'resumed'}`, { taskId });
    return { id: taskId, status };
  });
}

async function deleteTask(user, animalId, taskId) {
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    const rows = await run('SELECT id, title FROM care_tasks WHERE public_id = ? AND animal_record_id = ? AND owner_user_id = ? FOR UPDATE', [taskId, animal.id, user.id]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That care task could not be found.');
    await run('DELETE FROM care_task_completions WHERE task_id = ?', [rows[0].id]);
    await run('DELETE FROM care_tasks WHERE id = ?', [rows[0].id]);
    await recordActivity(run, animal.id, user.id, 'care_task_deleted', `Care task removed: ${rows[0].title}`, { taskId });
    return { deleted: true };
  });
}

async function completeTask(user, animalId, taskId, occurrenceOn, undo) {
  const date = requireDay(occurrenceOn, 'the care date');
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    const rows = await run('SELECT * FROM care_tasks WHERE public_id = ? AND animal_record_id = ? AND owner_user_id = ? FOR UPDATE', [taskId, animal.id, user.id]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That care task could not be found.');
    if (rows[0].status !== 'active') throw new AppError(409, 'task_paused', 'Resume this care task before recording it.');
    if (!occursOn(rows[0], date)) throw new AppError(409, 'not_scheduled', 'That care is not scheduled on that date.');
    if (undo) {
      const removed = await run('DELETE FROM care_task_completions WHERE task_id = ? AND occurrence_on = ?', [rows[0].id, date]);
      if (!removed.affectedRows) throw new AppError(404, 'not_found', 'That completion could not be found.');
      await recordActivity(run, animal.id, user.id, 'care_undone', `${rows[0].title} marked not done`, { taskId, date });
      return { completed: false };
    }
    try {
      await run('INSERT INTO care_task_completions (task_id, occurrence_on) VALUES (?, ?)', [rows[0].id, date]);
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
    }
    await recordActivity(run, animal.id, user.id, 'care_completed', `${rows[0].title} completed`, { taskId, date });
    return { completed: true };
  });
}

async function syncWeight(run, animalId, userId) {
  const latest = await run(
    `SELECT weight_milligrams FROM animal_weight_records WHERE animal_record_id = ? AND author_user_id = ? ORDER BY recorded_on DESC, id DESC LIMIT 1`,
    [animalId, userId],
  );
  if (!latest.length) return;
  const milligrams = Number(latest[0].weight_milligrams);
  await run(
    'UPDATE animal_records SET weight_milligrams = ?, weight_grams = ?, weight_source = ? WHERE id = ?',
    [milligrams, Math.round(milligrams / 1000), 'measurement', animalId],
  );
}

async function listWeights(user, animalId) {
  const animal = await owned(query, user.id, animalId);
  const rows = await query(
    `SELECT public_id AS id, DATE_FORMAT(recorded_on, '%Y-%m-%d') AS recorded_on, weight_milligrams, notes
     FROM animal_weight_records WHERE animal_record_id = ? AND author_user_id = ? ORDER BY recorded_on, id`,
    [animal.id, user.id],
  );
  const milestones = await query(
    `SELECT public_id AS id, title, DATE_FORMAT(noted_on, '%Y-%m-%d') AS noted_on, notes
     FROM animal_milestones WHERE animal_record_id = ? AND author_user_id = ? ORDER BY noted_on DESC, id DESC`,
    [animal.id, user.id],
  );
  const latest = rows.length ? rows[rows.length - 1] : null;
  const previous = rows.length > 1 ? rows[rows.length - 2] : null;
  return {
    measurements: rows.map((row) => ({ ...row, label: formatWeight(row.weight_milligrams) })),
    latest: latest ? { ...latest, label: formatWeight(latest.weight_milligrams) } : null,
    changeMilligrams: latest && previous ? Number(latest.weight_milligrams) - Number(previous.weight_milligrams) : null,
    milestones,
  };
}

async function saveWeight(user, animalId, input, weightId) {
  const recorded = requireDay(input.recordedOn, 'the measurement date');
  if (recorded > new Date().toISOString().slice(0, 10)) throw new AppError(400, 'invalid_date', 'A measurement date cannot be in the future.');
  const milligrams = toMilligrams(input.weight, input.unit || 'g');
  const notes = text(input.notes, 1000, 'Notes');
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    let publicId = weightId;
    if (!weightId) {
      publicId = uuid();
      await run(
        `INSERT INTO animal_weight_records (public_id, animal_record_id, recorded_on, weight_grams, weight_milligrams, notes, source, author_user_id)
         VALUES (?, ?, ?, ?, ?, ?, 'owner', ?)`,
        [publicId, animal.id, recorded, Math.round(milligrams / 1000), milligrams, notes, user.id],
      );
      await recordActivity(run, animal.id, user.id, 'weight_recorded', `Weight recorded: ${formatWeight(milligrams)}`, { weightId: publicId, recordedOn: recorded });
    } else {
      const rows = await run('SELECT id FROM animal_weight_records WHERE public_id = ? AND animal_record_id = ? AND author_user_id = ? FOR UPDATE', [weightId, animal.id, user.id]);
      if (!rows.length) throw new AppError(404, 'not_found', 'That measurement could not be found.');
      await run('UPDATE animal_weight_records SET recorded_on=?, weight_grams=?, weight_milligrams=?, notes=? WHERE id=?', [recorded, Math.round(milligrams / 1000), milligrams, notes, rows[0].id]);
      await recordActivity(run, animal.id, user.id, 'weight_updated', `Weight updated: ${formatWeight(milligrams)}`, { weightId, recordedOn: recorded });
    }
    await syncWeight(run, animal.id, user.id);
    return { id: publicId };
  });
}

async function deleteWeight(user, animalId, weightId) {
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    const rows = await run('SELECT id, weight_milligrams FROM animal_weight_records WHERE public_id = ? AND animal_record_id = ? AND author_user_id = ? FOR UPDATE', [weightId, animal.id, user.id]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That measurement could not be found.');
    await run('DELETE FROM animal_weight_records WHERE id = ?', [rows[0].id]);
    const remaining = await run('SELECT weight_milligrams FROM animal_weight_records WHERE animal_record_id = ? AND author_user_id = ? ORDER BY recorded_on DESC, id DESC LIMIT 1', [animal.id, user.id]);
    if (remaining.length) await syncWeight(run, animal.id, user.id);
    else if (animal.weight_source === 'measurement') await run('UPDATE animal_records SET weight_grams = NULL, weight_milligrams = NULL WHERE id = ?', [animal.id]);
    await recordActivity(run, animal.id, user.id, 'weight_removed', 'A weight measurement was removed', { weightId });
    return { deleted: true };
  });
}

async function saveMilestone(user, animalId, input, milestoneId) {
  const title = required(input.title, 180, 'a milestone');
  const noted = requireDay(input.notedOn, 'a date');
  const notes = text(input.notes, 1000, 'Notes');
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    if (!milestoneId) {
      const publicId = uuid();
      await run('INSERT INTO animal_milestones (public_id, animal_record_id, author_user_id, title, noted_on, notes) VALUES (?, ?, ?, ?, ?, ?)', [publicId, animal.id, user.id, title, noted, notes]);
      await recordActivity(run, animal.id, user.id, 'milestone_recorded', `Milestone recorded: ${title}`, { milestoneId: publicId });
      return { id: publicId };
    }
    const rows = await run('SELECT id FROM animal_milestones WHERE public_id = ? AND animal_record_id = ? AND author_user_id = ? FOR UPDATE', [milestoneId, animal.id, user.id]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That milestone could not be found.');
    await run('UPDATE animal_milestones SET title=?, noted_on=?, notes=? WHERE id=?', [title, noted, notes, rows[0].id]);
    await recordActivity(run, animal.id, user.id, 'milestone_updated', `Milestone updated: ${title}`, { milestoneId });
    return { id: milestoneId };
  });
}

async function deleteMilestone(user, animalId, milestoneId) {
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    const removed = await run('DELETE FROM animal_milestones WHERE public_id = ? AND animal_record_id = ? AND author_user_id = ?', [milestoneId, animal.id, user.id]);
    if (!removed.affectedRows) throw new AppError(404, 'not_found', 'That milestone could not be found.');
    await recordActivity(run, animal.id, user.id, 'milestone_removed', 'A milestone was removed', { milestoneId });
    return { deleted: true };
  });
}

function healthInput(input) {
  const kind = HEALTH_KINDS.includes(input.kind) ? input.kind : null;
  if (!kind) throw new AppError(400, 'invalid_kind', 'Choose the kind of health record.');
  const source = input.source === 'veterinarian' ? 'veterinarian' : 'owner';
  return {
    kind,
    source,
    recorded: input.recordedOn ? requireDay(input.recordedOn, 'a date') : new Date().toISOString().slice(0, 10),
    summary: required(input.summary, 255, 'a summary'),
    details: text(input.details, 4000, 'Details'),
    followUp: input.followUpOn ? requireDay(input.followUpOn, 'a follow-up date') : null,
    vetName: text(input.vetName, 160, 'Veterinary contact'),
    vetContact: text(input.vetContact, 255, 'Veterinary contact'),
  };
}

async function listHealth(user, animalId) {
  const animal = await owned(query, user.id, animalId);
  const records = await query(
    `SELECT public_id AS id, kind, DATE_FORMAT(recorded_at, '%Y-%m-%d') AS recorded_on, summary, details, source, verification_status,
            DATE_FORMAT(follow_up_on, '%Y-%m-%d') AS follow_up_on, vet_name, vet_contact
     FROM animal_health_records WHERE animal_record_id = ? AND author_user_id = ? ORDER BY recorded_at DESC, id DESC`,
    [animal.id, user.id],
  );
  const vaccinations = await query(
    `SELECT public_id AS id, vaccine_name, DATE_FORMAT(administered_on, '%Y-%m-%d') AS administered_on,
            DATE_FORMAT(next_due_on, '%Y-%m-%d') AS next_due_on, notes, source, verification_status
     FROM animal_vaccinations WHERE animal_record_id = ? AND author_user_id = ? ORDER BY administered_on DESC, id DESC`,
    [animal.id, user.id],
  );
  const documents = await query(
    `SELECT public_id AS id, kind, original_name, mime_type, source, notes, verification_status, created_at
     FROM animal_documents WHERE animal_record_id = ? AND uploaded_by = ? ORDER BY id DESC`,
    [animal.id, user.id],
  );
  return { records, vaccinations, documents };
}

async function saveHealth(user, animalId, input, entryId) {
  const fields = healthInput(input);
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    if (!entryId) {
      const publicId = uuid();
      await run(
        `INSERT INTO animal_health_records
          (public_id, animal_record_id, kind, recorded_at, summary, details, follow_up_on, vet_name, vet_contact, source, verification_status, author_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unverified', ?)`,
        [publicId, animal.id, fields.kind, `${fields.recorded} 00:00:00`, fields.summary, fields.details, fields.followUp, fields.vetName, fields.vetContact, fields.source, user.id],
      );
      await recordActivity(run, animal.id, user.id, 'health_added', `Health record added: ${fields.summary}`, { entryId: publicId, kind: fields.kind, source: fields.source });
      return { id: publicId };
    }
    const rows = await run('SELECT id FROM animal_health_records WHERE public_id = ? AND animal_record_id = ? AND author_user_id = ? FOR UPDATE', [entryId, animal.id, user.id]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That health record could not be found.');
    await run(
      `UPDATE animal_health_records SET kind=?, recorded_at=?, summary=?, details=?, follow_up_on=?, vet_name=?, vet_contact=?, source=?, verification_status='unverified' WHERE id=?`,
      [fields.kind, `${fields.recorded} 00:00:00`, fields.summary, fields.details, fields.followUp, fields.vetName, fields.vetContact, fields.source, rows[0].id],
    );
    await recordActivity(run, animal.id, user.id, 'health_updated', `Health record updated: ${fields.summary}`, { entryId, kind: fields.kind });
    return { id: entryId };
  });
}

async function deleteHealth(user, animalId, entryId) {
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    const removed = await run('DELETE FROM animal_health_records WHERE public_id = ? AND animal_record_id = ? AND author_user_id = ?', [entryId, animal.id, user.id]);
    if (!removed.affectedRows) throw new AppError(404, 'not_found', 'That health record could not be found.');
    await recordActivity(run, animal.id, user.id, 'health_removed', 'A health record was removed', { entryId });
    return { deleted: true };
  });
}

async function saveVaccination(user, animalId, input, entryId) {
  const name = required(input.vaccineName, 160, 'the vaccine name');
  const given = requireDay(input.administeredOn, 'the date given');
  const due = input.nextDueOn ? requireDay(input.nextDueOn, 'the next date') : null;
  const source = input.source === 'veterinarian' ? 'veterinarian' : 'owner';
  const notes = text(input.notes, 1000, 'Notes');
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    if (!entryId) {
      const publicId = uuid();
      await run(
        `INSERT INTO animal_vaccinations (public_id, animal_record_id, vaccine_name, administered_on, next_due_on, notes, source, verification_status, author_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'unverified', ?)`,
        [publicId, animal.id, name, given, due, notes, source, user.id],
      );
      await recordActivity(run, animal.id, user.id, 'vaccination_added', `Vaccination recorded: ${name}`, { entryId: publicId, source });
      return { id: publicId };
    }
    const rows = await run('SELECT id FROM animal_vaccinations WHERE public_id = ? AND animal_record_id = ? AND author_user_id = ? FOR UPDATE', [entryId, animal.id, user.id]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That vaccination could not be found.');
    await run('UPDATE animal_vaccinations SET vaccine_name=?, administered_on=?, next_due_on=?, notes=?, source=?, verification_status=\'unverified\' WHERE id=?', [name, given, due, notes, source, rows[0].id]);
    await recordActivity(run, animal.id, user.id, 'vaccination_updated', `Vaccination updated: ${name}`, { entryId });
    return { id: entryId };
  });
}

async function deleteVaccination(user, animalId, entryId) {
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    const removed = await run('DELETE FROM animal_vaccinations WHERE public_id = ? AND animal_record_id = ? AND author_user_id = ?', [entryId, animal.id, user.id]);
    if (!removed.affectedRows) throw new AppError(404, 'not_found', 'That vaccination could not be found.');
    await recordActivity(run, animal.id, user.id, 'vaccination_removed', 'A vaccination record was removed', { entryId });
    return { deleted: true };
  });
}

async function saveDocument(user, animalId, file, input) {
  const storage = require('./storageService');
  if (!file) throw new AppError(400, 'invalid_file', 'Choose a PDF or image.');
  const mime = storage.detectMime(file.buffer);
  if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(mime)) throw new AppError(400, 'invalid_file', 'Choose a JPEG, PNG, WebP, or PDF file.');
  const source = input.source === 'veterinarian' ? 'veterinarian' : 'owner';
  const saved = await storage.saveBuffer(file.buffer, 'animal-documents');
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    const publicId = uuid();
    const name = text(file.originalname, 255, 'File name') || 'document';
    await run(
      `INSERT INTO animal_documents (public_id, animal_record_id, kind, storage_key, original_name, mime_type, storage_driver, notes, source, verification_status, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unverified', ?)`,
      [publicId, animal.id, text(input.kind, 64, 'Document type') || 'record', saved.key, name, saved.mime, saved.driver, text(input.notes, 500, 'Notes'), source, user.id],
    );
    await recordActivity(run, animal.id, user.id, 'document_added', `Document added: ${name}`, { documentId: publicId, source });
    return { id: publicId };
  });
}

async function documentFile(user, animalId, documentId) {
  const animal = await owned(query, user.id, animalId);
  const rows = await query(
    'SELECT storage_key, mime_type, storage_driver, original_name FROM animal_documents WHERE public_id = ? AND animal_record_id = ? AND uploaded_by = ?',
    [documentId, animal.id, user.id],
  );
  if (!rows.length) throw new AppError(404, 'not_found', 'That document could not be found.');
  return rows[0];
}

async function deleteDocument(user, animalId, documentId) {
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    const removed = await run('DELETE FROM animal_documents WHERE public_id = ? AND animal_record_id = ? AND uploaded_by = ?', [documentId, animal.id, user.id]);
    if (!removed.affectedRows) throw new AppError(404, 'not_found', 'That document could not be found.');
    await recordActivity(run, animal.id, user.id, 'document_removed', 'A document was removed', { documentId });
    return { deleted: true };
  });
}

function nextAfter(isoDate, time, recurrence, interval, zone) {
  let cursor = isoDate;
  if (recurrence === 'once') return null;
  if (recurrence === 'daily') cursor = addDays(isoDate, 1);
  else if (recurrence === 'weekly') cursor = addDays(isoDate, 7);
  else if (recurrence === 'monthly') {
    const [year, month, date] = isoDate.split('-').map(Number);
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const last = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
    cursor = `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(Math.min(date, last)).padStart(2, '0')}`;
  } else if (recurrence === 'custom') cursor = addDays(isoDate, Number(interval) || 1);
  else return null;
  return zonedTimeToUtc(cursor, time, zone);
}

function reminderInput(input, zone) {
  const kind = REMINDER_KINDS.includes(input.kind) ? input.kind : null;
  if (!kind) throw new AppError(400, 'invalid_kind', 'Choose a reminder type.');
  const recurrence = ['once', 'daily', 'weekly', 'monthly', 'custom'].includes(input.recurrence) ? input.recurrence : 'once';
  const date = requireDay(input.date, 'a date');
  const time = timeValue(input.time || '09:00');
  let interval = null;
  if (recurrence === 'custom') {
    interval = Number(input.intervalDays);
    if (!Number.isInteger(interval) || interval < 1 || interval > 365) throw new AppError(400, 'invalid_recurrence', 'Enter how many days are between reminders.');
  }
  return {
    kind,
    title: required(input.title, 180, 'a title'),
    notes: text(input.notes, 1000, 'Notes'),
    zone,
    fire: zonedTimeToUtc(date, time, zone),
    date,
    time,
    recurrence,
    interval,
    inApp: input.notifyInApp === false ? 0 : 1,
    email: input.notifyEmail === true ? 1 : 0,
  };
}

async function listReminders(user, animalId) {
  const animal = await owned(query, user.id, animalId);
  const rows = await query(
    `SELECT public_id AS id, kind, title, notes, timezone, next_fire_at, recurrence, interval_days, notify_in_app, notify_email, status, snoozed_until, last_fired_at
     FROM owner_care_reminders WHERE animal_record_id = ? AND owner_user_id = ? ORDER BY status, next_fire_at`,
    [animal.id, user.id],
  );
  return rows;
}

async function saveReminder(user, animalId, input, reminderId) {
  const zone = await zoneFor(user.id, input.timezone);
  const fields = reminderInput(input, zone);
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    if (!reminderId) {
      const publicId = uuid();
      await run(
        `INSERT INTO owner_care_reminders
          (public_id, animal_record_id, owner_user_id, kind, title, notes, timezone, next_fire_at, recurrence, interval_days, notify_in_app, notify_email)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [publicId, animal.id, user.id, fields.kind, fields.title, fields.notes, fields.zone, fields.fire, fields.recurrence, fields.interval, fields.inApp, fields.email],
      );
      await recordActivity(run, animal.id, user.id, 'reminder_created', `Reminder added: ${fields.title}`, { reminderId: publicId });
      return { id: publicId };
    }
    const rows = await run('SELECT id FROM owner_care_reminders WHERE public_id = ? AND animal_record_id = ? AND owner_user_id = ? FOR UPDATE', [reminderId, animal.id, user.id]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That reminder could not be found.');
    await run(
      `UPDATE owner_care_reminders SET kind=?, title=?, notes=?, timezone=?, next_fire_at=?, recurrence=?, interval_days=?, notify_in_app=?, notify_email=?, status='active', snoozed_until=NULL, schedule_version=schedule_version+1 WHERE id=?`,
      [fields.kind, fields.title, fields.notes, fields.zone, fields.fire, fields.recurrence, fields.interval, fields.inApp, fields.email, rows[0].id],
    );
    await recordActivity(run, animal.id, user.id, 'reminder_rescheduled', `Reminder rescheduled: ${fields.title}`, { reminderId });
    return { id: reminderId };
  });
}

async function reminderAction(user, animalId, reminderId, action, input = {}) {
  return withTransaction(async (connection) => {
    const run = (sql, params) => exec(connection, sql, params);
    const animal = await owned(run, user.id, animalId, true);
    const rows = await run('SELECT * FROM owner_care_reminders WHERE public_id = ? AND animal_record_id = ? AND owner_user_id = ? FOR UPDATE', [reminderId, animal.id, user.id]);
    if (!rows.length) throw new AppError(404, 'not_found', 'That reminder could not be found.');
    const row = rows[0];
    if (action === 'pause' || action === 'resume') {
      const status = action === 'pause' ? 'paused' : 'active';
      await run('UPDATE owner_care_reminders SET status = ?, schedule_version=schedule_version+1 WHERE id = ?', [status, row.id]);
      return { id: reminderId, status };
    }
    if (action === 'dismiss') {
      await run("UPDATE owner_care_reminders SET status = 'dismissed', schedule_version=schedule_version+1 WHERE id = ?", [row.id]);
      await recordActivity(run, animal.id, user.id, 'reminder_dismissed', `Reminder dismissed: ${row.title}`, { reminderId });
      return { id: reminderId, status: 'dismissed' };
    }
    if (action === 'complete') {
      await run("UPDATE owner_care_reminders SET status = 'completed', last_fired_at = CURRENT_TIMESTAMP(3), schedule_version=schedule_version+1 WHERE id = ?", [row.id]);
      await recordActivity(run, animal.id, user.id, 'reminder_completed', `Reminder completed: ${row.title}`, { reminderId });
      return { id: reminderId, status: 'completed' };
    }
    if (action === 'snooze') {
      const minutes = Number(input.minutes);
      if (![15, 60, 180, 1440].includes(minutes)) throw new AppError(400, 'invalid_snooze', 'Choose 15 minutes, 1 hour, 3 hours, or 1 day.');
      const until = new Date(Date.now() + minutes * 60000);
      await run("UPDATE owner_care_reminders SET status = 'active', next_fire_at = ?, snoozed_until = ?, schedule_version=schedule_version+1 WHERE id = ?", [until, until, row.id]);
      return { id: reminderId, snoozedUntil: until.toISOString() };
    }
    throw new AppError(400, 'invalid_action', 'That reminder action is not available.');
  });
}

async function advanceReminder(row, run = query) {
  const fired = new Date(row.next_fire_at);
  const local = zonedParts(fired, row.timezone || 'UTC');
  const time = `${String(Math.floor(local.minutes / 60)).padStart(2, '0')}:${String(local.minutes % 60).padStart(2, '0')}`;
  let next = nextAfter(local.date, time, row.recurrence, row.interval_days, row.timezone);
  const now = Date.now();
  let guard = 0;
  while (next && next.getTime() <= now && guard < 400) {
    const parts = zonedParts(next, row.timezone || 'UTC');
    const clock = `${String(Math.floor(parts.minutes / 60)).padStart(2, '0')}:${String(parts.minutes % 60).padStart(2, '0')}`;
    next = nextAfter(parts.date, clock, row.recurrence, row.interval_days, row.timezone);
    guard += 1;
  }
  if (!next) await run("UPDATE owner_care_reminders SET status = 'completed', last_fired_at = ?, snoozed_until = NULL WHERE id = ?", [fired, row.id]);
  else await run('UPDATE owner_care_reminders SET next_fire_at = ?, last_fired_at = ?, snoozed_until = NULL WHERE id = ?', [next, fired, row.id]);
}

async function dispatchCareReminders() {
  const candidates = await query(`SELECT r.id FROM owner_care_reminders r
    JOIN animal_owners o ON o.animal_record_id=r.animal_record_id AND o.user_id=r.owner_user_id AND o.is_current=1 AND o.current_marker=r.animal_record_id
    WHERE r.status='active' AND r.next_fire_at<=UTC_TIMESTAMP(3) ORDER BY r.next_fire_at LIMIT 25`);
  let sent=0;
  for(const candidate of candidates){
    await withTransaction(async connection=>{
      const run=(sql,params)=>exec(connection,sql,params);
      const [row]=await run("SELECT * FROM owner_care_reminders WHERE id=? AND status='active' AND next_fire_at<=UTC_TIMESTAMP(3) FOR UPDATE",[candidate.id]);
      if(!row)return;
      const [animal]=await run("SELECT a.public_id,a.name FROM animal_records a JOIN animal_owners o ON o.animal_record_id=a.id WHERE a.id=? AND o.user_id=? AND o.is_current=1 AND o.current_marker=a.id",[row.animal_record_id,row.owner_user_id]);
      if(!animal)return;
      const key='care-reminder:'+row.id+':'+row.schedule_version+':'+new Date(row.next_fire_at).toISOString();
      const [fire]=await run('SELECT id FROM owner_care_reminder_fires WHERE dedupe_key=?',[key]);
      if(!fire){
        const noteId=await notify(connection,{userId:row.owner_user_id,kind:'care_reminder',title:row.title,body:'A care reminder for '+(animal.name||'your companion')+' is due. Sign in to manage your care schedule.',data:{reminderId:row.public_id,animalId:animal.public_id,version:row.schedule_version},dedupeKey:key,email:Boolean(row.notify_email),inApp:Boolean(row.notify_in_app)});
        await run("INSERT INTO owner_care_reminder_fires(reminder_id,dedupe_key,scheduled_for,notification_id,status) VALUES(?,?,?,?,'sent')",[row.id,key,row.next_fire_at,noteId]);
        sent++;
      }
      await advanceReminder(row,run);
    });
  }
  return sent;
}

const ACTIVITY_CATEGORY_KINDS = {
  profile: ['registered','profile_updated','photo_changed','ownership_transfer'],
  care: ['care_task_created','care_task_updated','care_task_paused','care_task_resumed','care_task_deleted','care_completed','care_undone'],
  health: ['health_added','health_updated','health_removed','vaccination_added','vaccination_updated','vaccination_removed','document_added','document_removed'],
  growth: ['weight_recorded','weight_updated','weight_removed','milestone_recorded','milestone_updated','milestone_removed'],
  reminders: ['reminder_created','reminder_rescheduled','reminder_completed','reminder_dismissed'],
};
async function listActivity(user, animalId, kind, before) {
  const animal = await owned(query, user.id, animalId);
  const params = [animal.id, user.id];
  let sql = `SELECT id, kind, summary, detail_json, created_at FROM animal_activity
             WHERE animal_record_id = ? AND (actor_user_id = ? OR kind = 'ownership_transfer')`;
  if (kind && String(kind).startsWith('category:')) {
    const category=String(kind).slice(9);
    if (!Object.hasOwn(ACTIVITY_CATEGORY_KINDS,category)) throw new AppError(400,'invalid_category','Choose an activity category.');
    const kinds=ACTIVITY_CATEGORY_KINDS[category];
    sql += ' AND kind IN ('+kinds.map(()=>'?').join(',')+')';
    params.push(...kinds);
  } else if (kind) { sql += ' AND kind = ?'; params.push(kind); }
  if (before) {
    if (!/^\d+$/.test(String(before))) throw new AppError(400,'invalid_cursor','Invalid activity page.');
    sql += ' AND id < ?'; params.push(String(before));
  }
  sql += ' ORDER BY id DESC LIMIT 31';
  const rows = await query(sql, params);
  const items=rows.slice(0,30);
  return { items, next: rows.length>30 ? String(items[items.length-1].id) : null };
}

function mixRank(key) {
  let hash = 2166136261;
  for (const char of String(key)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function chooseEssentials(rows, animalKey) {
  const bySlug = new Map();
  for (const row of rows) {
    const current = bySlug.get(row.slug);
    const better = !current || (Number(row.available) > 0 && (Number(current.available) <= 0 || Number(row.price_minor) < Number(current.price_minor)));
    if (better) bySlug.set(row.slug, row);
  }
  const unique = [...bySlug.values()].filter((row, index, list) => !row.photo || list.findIndex((item) => item.photo === row.photo) === index);
  unique.sort((a, b) => mixRank(`${animalKey}:${a.slug}`) - mixRank(`${animalKey}:${b.slug}`));
  const picked = [];
  const categories = new Set();
  for (const row of unique) {
    if (categories.has(row.category) || picked.length >= 5) continue;
    categories.add(row.category);
    picked.push(row);
  }
  return picked.map((row) => ({
    slug: row.slug,
    name: row.name,
    currency: row.currency_code,
    price: String(row.price_minor),
    sku: row.sku,
    photo: row.photo,
    available: Number(row.available),
    kit: Boolean(row.is_kit),
  }));
}

async function essentials(user, animalId) {
  const animal = await owned(query, user.id, animalId);
  const grams = animal.weight_milligrams ? Math.round(Number(animal.weight_milligrams) / 1000) : Number(animal.weight_grams) || null;
  const day = new Date().toISOString().slice(0, 10);
  const rows = await query(
    `SELECT p.slug, p.name, p.currency_code, p.is_kit, cat.name AS category, v.sku, v.price_minor,
            (SELECT storage_key FROM product_media m WHERE m.product_id = p.id ORDER BY m.sort_order, m.id LIMIT 1) AS photo,
            COALESCE((SELECT SUM(i.quantity - i.reserved) FROM inventory i WHERE i.variant_id = v.id), 0) AS available
     FROM animal_records a
     JOIN animal_species own ON own.id = a.species_id
     JOIN animal_species kin ON kin.category_id = own.category_id
     JOIN product_species_compatibility c ON c.species_id = kin.id
     JOIN products p ON p.id = c.product_id
     JOIN product_categories cat ON cat.id = p.category_id
     JOIN product_variants v ON v.product_id = p.id
     WHERE a.id = ? AND p.status = 'published' AND p.is_sample = 0
       AND (c.min_weight_grams IS NULL OR ? IS NULL OR c.min_weight_grams <= ?)
       AND (c.max_weight_grams IS NULL OR ? IS NULL OR c.max_weight_grams >= ?)
     LIMIT 240`,
    [animal.id, grams, grams, grams, grams],
  );
  return chooseEssentials(rows, `${animal.public_id}:${day}`);
}

async function overview(user, animalId) {
  const [tasks, health, weights, reminders, activity, supplies] = await Promise.all([
    listTasks(user, animalId),
    listHealth(user, animalId),
    listWeights(user, animalId),
    listReminders(user, animalId),
    listActivity(user, animalId),
    essentials(user, animalId),
  ]);
  const now = Date.now();
  return {
    progress: tasks.progress,
    outstanding: [...tasks.overdue, ...tasks.today.filter((item) => item.late && !item.completed)].slice(0, 5),
    today: tasks.today,
    reminders: reminders.filter((item) => item.status === 'active').slice(0, 4),
    upcomingReminders: reminders.filter((item) => item.status === 'active' && new Date(item.next_fire_at).getTime() >= now).slice(0, 4),
    health: health.records.slice(0, 3),
    vaccinations: health.vaccinations.slice(0, 3),
    activity: activity.items.slice(0, 5),
    weight: weights.latest,
    supplies,
  };
}

module.exports = {
  occursOn, toMilligrams, formatWeight, zonedNow, zonedTimeToUtc, suggestionsFor, chooseEssentials, recordActivity, dispatchCareReminders,
  listTasks, saveTask, setTaskStatus, deleteTask, completeTask,
  listWeights, saveWeight, deleteWeight, saveMilestone, deleteMilestone,
  listHealth, saveHealth, deleteHealth, saveVaccination, deleteVaccination, saveDocument, documentFile, deleteDocument,
  listReminders, saveReminder, reminderAction, listActivity, essentials, overview,
};
