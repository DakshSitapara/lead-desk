import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

process.env.TZ = 'UTC'; // AWS Lambda's default

test('every API copy reports the same count for the current IST day', async (ctx) => {
  const clock = () => new Date('2026-03-10T10:00:00+05:30');
  const first = await startTestServer({ clock });
  ctx.after(first.close);

  const insert = first.db.prepare(
    "INSERT INTO leads (name, email, message, created_at) VALUES ('A', 'a@mail.example', 'Hi', ?)",
  );
  insert.run(new Date('2026-03-09T23:59:00+05:30').toISOString()); // yesterday, not counted
  insert.run(new Date('2026-03-10T00:30:00+05:30').toISOString());
  insert.run(new Date('2026-03-10T09:00:00+05:30').toISOString());

  // A second copy of the API, started later, sharing the same database.
  const second = await startTestServer({ clock, db: first.db });
  ctx.after(second.close);

  for (const copy of [first, second]) {
    assert.equal((await copy.request('/api/stats')).body.leadsToday, 2);
  }
});