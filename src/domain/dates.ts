// Implements: NFR-09 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §5
// The shop runs on India time. A date here is a calendar day written as YYYY-MM-DD.
// Never take "today" from toISOString(): until 5:30 am that is still yesterday.

export const todayInIndia = (now: Date = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const addDays = (day: string, days: number) =>
  new Date(new Date(`${day}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

export const monthStart = (day: string) => `${day.slice(0, 7)}-01`;

/** First day of the month `months` before the month of `day`. */
export function monthStartBefore(day: string, months: number) {
  const index = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 - months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
}

export const calendarYearStart = (day: string) => `${day.slice(0, 4)}-01-01`;

/** The Indian financial year starts on 1 April. */
export function financialYearStart(day: string) {
  const year = Number(day.slice(0, 4));
  return `${Number(day.slice(5, 7)) >= 4 ? year : year - 1}-04-01`;
}
