import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('listing leads does not run extra queries for each lead', async (ctx) => {
  const t = await startTestServer();
  ctx.after(t.close);
  addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
  for (let i = 0; i < 50; i++) {
    t.db.prepare("INSERT INTO leads (name, email, message, owner_id) VALUES ('A', 'a@mail.example', 'Hi', 1)").run();
  }
  t.db.prepare("INSERT INTO notes (lead_id, author_id, body) VALUES (1, 1, 'x'), (1, 1, 'y')").run();

  // Each prepared statement here is one round trip to the hosted database.
  const prepare = t.db.prepare.bind(t.db);
  let queries = 0;
  t.db.prepare = (sql) => (queries++, prepare(sql));

  const res = await t.request('/api/leads', { userId: 1 });
  const lead = res.body.find((l) => l.id === 1);
  assert.equal(res.body.length, 50);
  assert.equal(lead.notes_count, 2);
  assert.equal(lead.owner_name, 'User 1');
  // One to look up the signed-in user, one for the list.
  assert.ok(queries <= 2, `expected at most 2 queries, got ${queries}`);
});