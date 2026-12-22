# Incidents

## 1. Late-night leads missing from the morning summary

**How I found it:** I read `digestWindow` in `server/lib/digest.js`. The `end` time had a `+05:30` offset but the `start` time did not. I checked how JavaScript reads a date with no offset by running `new Date('2026-03-10T00:00:00')` under `TZ=UTC` and `TZ=Asia/Kolkata`. On UTC it gave `2026-03-10T00:00:00Z`, which is 05:30 AM in India. On IST it gave `2026-03-09T18:30:00Z`, which is India midnight.

**Cause:** Without an offset, JavaScript uses the server's own time zone. The code and README assumed the Mumbai server runs in IST, but AWS Lambda runs in UTC by default in every region. So on the live site the summary window started at 05:30 IST, and leads received between 00:00 and 05:30 IST were never included in any summary. It worked on a laptop set to IST.

**Fix:** The `start` time now carries the `+05:30` offset, so the window no longer depends on the server's time zone. I also made `end` the next midnight (`start` + 24 hours) and changed the query to `created_at < end`. A window that includes its start and excludes the next midnight puts every moment in exactly one day, instead of depending on a hand-typed `23:59:59.999`. I corrected the README, which had the wrong assumption about the clock.

**Test:** `test/digest.test.js` sets `TZ=UTC` to behave like Lambda. It inserts leads just before and after each midnight and checks that only the leads on March 10 IST are in the summary. Before the fix it failed because "just after midnight" was missing:

    actual: [ 'late night' ]
    expected: [ 'just after midnight', 'late night' ]

After the fix it passes.

## 2. "Leads today" counter drops back to zero

**How I found it:** In `server/app.js` the counter was a variable (`leadsToday`) inside `createApp`, increased by the lead form and read by `/api/stats`. The README says production runs several copies of the API on Lambda, that requests go to any of them, and that idle copies are frozen and later shut down. A laptop runs a single long-lived process, which is why it never failed there.

**Cause:** The count lived in each copy's memory. A dashboard request that reached a different or newly started copy saw that copy's own count, often zero. When a copy was shut down, its count was lost.

**Fix:** `/api/stats` now counts the leads in the database created since midnight IST, so every copy gives the same answer. I added a small `server/lib/time.js` for the IST date, and an index on `leads.created_at` (migration `004`) so the count stays fast. I removed the in-memory counter.

**Test:** `test/stats.test.js` starts two copies of the API on one database, with `TZ=UTC` to behave like Lambda. It checks that both report only the leads created today in IST. Before the fix it failed:

    expected: 2
    actual: 0

After the fix it passes.

## 3. Leads list takes several seconds to load

**How I found it:** In `server/app.js`, the `GET /api/leads` route fetched the list and then ran two more queries for every lead inside a `.map()`: one for the owner's name and one for the notes count. The README says every query to the production database is a network round trip of about 10 ms.

**Cause:** This is an N+1 query problem. With 400 leads that is about 801 queries, which at 10 ms each is roughly 8 seconds (an estimate based on the README figure, not a measurement). A local database answers each query in microseconds, so it looked fast on a laptop.

**Fix:** The route now runs one query that joins the owner's name and counts the notes, returning the same fields as before. I added an index on `notes(lead_id)` (migration `005`) so the notes count stays fast as notes grow.

**Test:** `test/list-performance.test.js` counts the queries the route runs for 50 leads. I counted queries instead of measuring time because a timing test would be flaky. Before the fix it failed:

    expected at most 2 queries, got 102

After the fix it passes.

## 4. Sales manager can see Accounts leads

**How I found it:** `leadScope` in `server/lib/access.js` decides which leads a user can see. Its comment says managers see "every lead in their team", but the code gave managers the same `1 = 1` filter as admins, so there was no team filter. While checking where else leads are read, I found that the lead detail and add-note routes in `server/app.js` did not use `leadScope` at all.

**Cause:** Managers were not filtered by team. Separately, `GET /api/leads/:id` and `POST /api/leads/:id/notes` looked a lead up by id only, so any signed-in user could read or add notes to any lead, including other teams' leads, by typing its id.

**Fix:** Managers are now limited to their own team in `leadScope`. A small `findLead` helper in `server/app.js` applies the same scope to the detail and add-note routes, so the access rules live in one place. A lead outside the user's scope returns 404, the same as a lead that doesn't exist, so the response doesn't reveal that it exists.

**Test:** `test/access.test.js` checks that sales and accounts managers see only their own team's leads, that members cannot reach another team's lead, and that admins can see both teams. It also checks detail and add-note access. Before the fix it failed because the manager's list included the accounts lead. After the fix it passes.

**Not changed:** Sign-in is just the `x-user-id` header, so anyone can pretend to be any user. These access rules are only as strong as that, and a real login would be needed.

## 5. Notes empty after the latest migration

**How I found it:** The lead detail route reads `notes.content`, which was added by migration `003`. I read `003` and saw it copies `body` into `content` with `WHERE content IS NOT NULL`. The column was only just added, so every value in it is NULL.

**Cause:** The condition matched no rows, so the copy did nothing. Every note written before the migration has its text in `body` and nothing in `content`, and the app reads `content`. The data is not lost.

**Fix:** The README says a migration that has run in production must not be edited, so I left `003` as it is and added migration `006`, which copies `body` into `content` where `content` is still NULL. Notes created after `003` already have `content` and are left alone. I also updated `server/seed.js`, which wrote only `body`, so seeded notes would have shown up empty too.

**Test:** `test/notes-migration.test.js` builds a database with only the early migrations, adds a note, applies the pending migrations and checks the note's `content`. Before the fix it failed:

    expected: 'Called back'
    actual: null

After the fix it passes.

**Deploy note:** Run `npm run migrate` on the production database when releasing.

## 6. Duplicate thank-you emails and duplicate leads

**How I found it:** The README says mobile users on slow connections often tap Send more than once. The form already creates one `submission_id` per submission and sends it with every tap, but in `server/app.js` the id was only stored and never checked. The route also awaited the email before saving the lead.

**Cause:** Nothing rejected a repeat. Because the email was sent before the insert, two quick taps both passed before either lead was saved, so each tap sent an email and created a lead. The Send button also stayed enabled while the request was running. Lambda runs several copies of the API, so a check in memory would not catch taps that reach different copies.

**Fix:** The database now enforces uniqueness: a unique index on `leads.submission_id` (migration `007`), which works across every copy. The route saves the lead first with `ON CONFLICT DO NOTHING` and sends the email only if a new row was inserted. A repeat gets a 200 with the original lead's id, so the visitor still sees success. The migration clears `submission_id` on existing duplicate rows (keeping the earliest) so the index can be created without deleting any lead. The form disables its button while sending as a usability improvement; the database index is the actual protection because clients can retry or bypass the form. If the email fails, the lead is kept and the error is logged, so a visitor never loses an enquiry because of the email service.

**Test:** `test/duplicates.test.js` sends three identical submissions at once through two copies of the API on one database, and checks for one lead, one email and the same id in every response. A second test applies the migration to a database that already has duplicates. Before the fix they failed (three leads instead of one; the second insert was not rejected). After the fix they pass.

**Not changed:** Existing duplicate leads are kept and need to be reviewed by hand, because they may have notes. A form that sends no `submission_id` is not protected.

**Deploy note:** Run `npm run migrate` before the new code serves traffic, because the insert needs the unique index.