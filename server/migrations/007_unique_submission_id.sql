-- Existing duplicates would block the unique index. Keep every row (they may have notes),
-- but leave the submission_id only on the earliest one.
UPDATE leads SET submission_id = NULL
WHERE submission_id IS NOT NULL
  AND id NOT IN (SELECT MIN(id) FROM leads WHERE submission_id IS NOT NULL GROUP BY submission_id);

CREATE UNIQUE INDEX idx_leads_submission_id ON leads(submission_id);