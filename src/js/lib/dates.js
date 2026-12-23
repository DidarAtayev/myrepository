// Calendar dates as bank files write them.

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Is "2026-02-30" a day that exists? Only the form YYYY-MM-DD counts. */
export function isRealDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return day <= (month === 2 && leap ? 29 : DAYS[month - 1]);
}

/** Can "MMDD" be a day of some year? 29 February counts, because the year is not known. */
export function isMonthDay(mmdd) {
  return /^\d{4}$/.test(mmdd) && isRealDate(`2000-${mmdd.slice(0, 2)}-${mmdd.slice(2)}`);
}

/** Is "hhmmss" a time of day? */
export function isTime(hhmmss) {
  return /^\d{6}$/.test(hhmmss) && Number(hhmmss.slice(0, 2)) < 24 && Number(hhmmss.slice(2, 4)) < 60 && Number(hhmmss.slice(4)) < 60;
}
