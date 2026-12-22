import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('team access is scoped for managers and members while admins can see all leads', async (ctx) => {
  const t = await startTestServer();
  ctx.after(t.close);
  addUser(t.db, { id: 1, role: 'manager', team: 'sales' });
  addUser(t.db, { id: 2, role: 'member', team: 'sales' });
  addUser(t.db, { id: 3, role: 'manager', team: 'accounts' });
  addUser(t.db, { id: 4, role: 'admin', team: 'sales' });
  t.db
    .prepare(
      "INSERT INTO leads (name, email, message, team) VALUES ('S', 's@mail.example', 'Hi', 'sales'), ('A', 'a@mail.example', 'Hi', 'accounts')",
    )
    .run();

  for (const userId of [1, 2]) {
    const list = await t.request('/api/leads', { userId });
    assert.deepEqual(list.body.map((l) => l.name), ['S']);
    assert.equal((await t.request('/api/leads/1', { userId })).status, 200);
    assert.equal((await t.request('/api/leads/2', { userId })).status, 404);
    const note = await t.request('/api/leads/2/notes', { method: 'POST', userId, body: { text: 'x' } });
    assert.equal(note.status, 404);
  }

  const accountsManagerList = await t.request('/api/leads', { userId: 3 });
  assert.deepEqual(accountsManagerList.body.map((l) => l.name), ['A']);
  assert.equal((await t.request('/api/leads/2', { userId: 3 })).status, 200);
  assert.equal((await t.request('/api/leads/1', { userId: 3 })).status, 404);

  const adminList = await t.request('/api/leads', { userId: 4 });
  assert.deepEqual(adminList.body.map((l) => l.name).sort(), ['A', 'S']);
  assert.equal((await t.request('/api/leads/1', { userId: 4 })).status, 200);
  assert.equal((await t.request('/api/leads/2', { userId: 4 })).status, 200);
});