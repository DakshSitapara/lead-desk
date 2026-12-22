const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

// Calendar date in India (YYYY-MM-DD), whatever the server's time zone is.
export function istDate(date) {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

// The moment that date starts in India.
export function istMidnight(ymd) {
  return new Date(`${ymd}T00:00:00.000+05:30`);
}