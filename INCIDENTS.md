# Incidents

## 1. Late-night leads missing from the morning summary

**How I found it:** I read `digestWindow` in `server/lib/digest.js`. The `end` time had a `+05:30` offset but the `start` time did not. I checked how JavaScript reads a date with no offset by running `new Date('2026-03-10T00:00:00')` under `TZ=UTC` and `TZ=Asia/Kolkata`. On UTC it gave `2026-03-10T00:00:00Z`, which is 05:30 AM in India. On IST it gave `2026-03-09T18:30:00Z`, which is India midnight.

**Cause:** Without an offset, JavaScript uses the server's own time zone. The code and README assumed the Mumbai server runs in IST, but AWS Lambda runs in UTC by default in every region. So on the live site the summary window started at 05:30 IST, and leads received between 00:00 and 05:30 IST were never included in any summary. It worked on a laptop set to IST.

**Fix:** The `start` time now carries the `+05:30` offset, so the window no longer depends on the server's time zone. I also made `end` the next midnight (`start` + 24 hours) and changed the query to `created_at < end`. A window that includes its start and excludes the next midnight puts every moment in exactly one day, instead of depending on a hand-typed `23:59:59.999`. I corrected the README, which had the wrong assumption about the clock.

**Test:** `test/digest.test.js` sets `TZ=UTC` to behave like Lambda. It inserts leads just before and after each midnight and checks that only the leads on March 10 IST are in the summary. Before the fix it failed because "just after midnight" was missing:

    actual: [ 'late night' ]
    expected: [ 'just after midnight', 'late night' ]

After the fix it passes.
