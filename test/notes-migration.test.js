import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDbAt } from './helpers.js';
import { migrate } from '../server/db.js';

test('notes written before migration 003 keep their text', (ctx) => {
  const db = openDbAt(ctx, '003'); // before the `content` column existed
  db.exec(`INSERT INTO users VALUES (1, 'U', 'u@test.example', 'admin', 'sales');
    INSERT INTO leads (id, name, email, message) VALUES (1, 'A', 'a@mail.example', 'Hi');
    INSERT INTO notes (lead_id, author_id, body) VALUES (1, 1, 'Called back');`);

  migrate(db); // applies everything that is still pending
  assert.equal(db.prepare('SELECT content FROM notes').get().content, 'Called back');
});