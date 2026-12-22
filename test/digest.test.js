import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

process.env.TZ = 'UTC'; // AWS Lambda's default, in every region

test('summary covers the whole IST day, including just after midnight', async (ctx) => {
  const t = await startTestServer({ clock: () => new Date('2026-03-11T09:00:00+05:30') });
  ctx.after(t.close); // closes the server even if the test fails

  const insert = t.db.prepare(
    "INSERT INTO leads (name, email, message, created_at) VALUES (?, 'a@mail.example', 'Hi', ?)",
  );
  const at = (name, time) => insert.run(name, new Date(time).toISOString());
  at('day before', '2026-03-09T23:59:59.999+05:30');
  at('just after midnight', '2026-03-10T00:00:00.000+05:30');
  at('late night', '2026-03-10T23:59:59.999+05:30');
  at('next day', '2026-03-11T00:00:00.000+05:30');

  const res = await t.request('/api/internal/digest', { method: 'POST' });
  assert.deepEqual(res.body.leads.map((l) => l.name), ['just after midnight', 'late night']);
});