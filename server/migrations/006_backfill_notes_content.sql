-- 003 filtered on `content IS NOT NULL`, which matched no rows, so nothing was copied.
UPDATE notes SET content = body WHERE content IS NULL;