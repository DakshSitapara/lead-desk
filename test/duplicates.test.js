import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, openDbAt } from './helpers.js';
import { migrate } from '../server/db.js';

const body = { name: 'A', email: 'a@mail.example', message: 'Hi', submission_id: 'abc-123' };

test('a repeated submission creates one lead and one email, even across API copies', async (ctx) => {
  const first = await startTestServer();
  ctx.after(first.close);
  const second = await startTestServer({ db: first.db });
  ctx.after(second.close);

  const results = await Promise.all(
    [first, second, first].map((copy) => copy.request('/api/leads', { method: 'POST', body })),
  );

  assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 201]);
  assert.equal(new Set(results.map((r) => r.body.id)).size, 1);
  assert.equal(first.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
  assert.equal(first.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
});

test('the unique index applies to a database that already holds duplicates', (ctx) => {
  const db = openDbAt(ctx, '007'); // before the new migration
  const insert = db.prepare(
    "INSERT INTO leads (name, email, message, submission_id) VALUES ('A', 'a@mail.example', 'Hi', 'abc')",
  );
  insert.run();
  insert.run();

  migrate(db);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 2); // nothing deleted
  assert.throws(() => insert.run(), /UNIQUE/);
});