import { DEFAULT_TIMEZONE } from "./constants";

export interface LocalTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateKey: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
}

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimeZone(tz?: string | null): string {
  if (!tz) return DEFAULT_TIMEZONE;
  return isValidTimeZone(tz) ? tz : DEFAULT_TIMEZONE;
}

export function getLocalParts(input: Date | string, timeZone = DEFAULT_TIMEZONE): LocalTimeParts {
  const date = typeof input === "string" ? new Date(input) : input;
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const tz = normalizeTimeZone(timeZone);

  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(safeDate);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const second = Number(map.second);

  const yyyy = String(year).padStart(4, "0");
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateKey: `${yyyy}-${mm}-${dd}`,
    monthKey: `${yyyy}-${mm}`,
  };
}

export function getLocalDateKey(input: Date | string, timeZone = DEFAULT_TIMEZONE): string {
  return getLocalParts(input, timeZone).dateKey;
}

export function getLocalMonthKey(input: Date | string, timeZone = DEFAULT_TIMEZONE): string {
  return getLocalParts(input, timeZone).monthKey;
}

export function parseDateKeyToUtc(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 0, 0, 0, 0));
}

export function formatUtcDateKey(utcDate: Date): string {
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const utc = parseDateKeyToUtc(dateKey);
  utc.setUTCDate(utc.getUTCDate() + deltaDays);
  return formatUtcDateKey(utc);
}

export function diffDaysDateKeys(startDateKey: string, endDateKey: string): number {
  const start = parseDateKeyToUtc(startDateKey).getTime();
  const end = parseDateKeyToUtc(endDateKey).getTime();
  return Math.round((end - start) / 86_400_000);
}

export function getMonthStartKey(monthKey: string): string {
  return `${monthKey}-01`;
}

export function getDaysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function getMonthEndKey(monthKey: string): string {
  const days = getDaysInMonth(monthKey);
  return `${monthKey}-${String(days).padStart(2, "0")}`;
}

export function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function getWeekRangeForDateKey(dateKey: string): {
  weekStartKey: string;
  weekEndKey: string;
  weekKey: string;
} {
  const utc = parseDateKeyToUtc(dateKey);
  // getUTCDay(): 0=Sun, 1=Mon ... 6=Sat -> convert to Mon=0..Sun=6
  const dayIndex = (utc.getUTCDay() + 6) % 7;
  const weekStartKey = addDaysToDateKey(dateKey, -dayIndex);
  const weekEndKey = addDaysToDateKey(weekStartKey, 6);

  // ISO week number using Thursday of the week
  const thursday = parseDateKeyToUtc(addDaysToDateKey(weekStartKey, 3));
  const isoYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4DayIndex = (jan4.getUTCDay() + 6) % 7;
  const week1Monday = new Date(jan4.getTime() - jan4DayIndex * 86_400_000);
  const weekNum = Math.round((thursday.getTime() - week1Monday.getTime()) / (7 * 86_400_000)) + 1;

  return {
    weekStartKey,
    weekEndKey,
    weekKey: `${isoYear}-W${String(weekNum).padStart(2, "0")}`,
  };
}

export function formatDateTimeLocalInput(input: Date | string, timeZone = DEFAULT_TIMEZONE): string {
  const p = getLocalParts(input, timeZone);
  const yyyy = String(p.year).padStart(4, "0");
  const mm = String(p.month).padStart(2, "0");
  const dd = String(p.day).padStart(2, "0");
  const hh = String(p.hour).padStart(2, "0");
  const min = String(p.minute).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function parseDateTimeInputInTimeZone(localDateTime: string, timeZone = DEFAULT_TIMEZONE): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(localDateTime.trim());
  if (!match) {
    const parsed = new Date(localDateTime);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] || "0");

  const tz = normalizeTimeZone(timeZone);
  // Treat target wall-clock time as UTC first, then refine offset in two iterations
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  let guess = targetAsUtc;
  for (let i = 0; i < 2; i++) {
    const actual = getLocalParts(new Date(guess), tz);
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second
    );
    const diff = targetAsUtc - actualAsUtc;
    guess += diff;
    if (diff === 0) break;
  }
  return new Date(guess);
}

export function getMsUntilLocalMidnight(now = new Date(), timeZone = DEFAULT_TIMEZONE): number {
  const tz = normalizeTimeZone(timeZone);
  const todayKey = getLocalDateKey(now, tz);
  const tomorrowKey = addDaysToDateKey(todayKey, 1);
  const nextMidnight = parseDateTimeInputInTimeZone(`${tomorrowKey}T00:00:00`, tz);
  return Math.max(1000, nextMidnight.getTime() - now.getTime());
}

export function formatReadableDateKey(dateKey: string, todayKey?: string, yesterdayKey?: string): string {
  if (todayKey && dateKey === todayKey) return "Today";
  if (yesterdayKey && dateKey === yesterdayKey) return "Yesterday";
  const d = parseDateKeyToUtc(dateKey);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function formatShortTime(input: Date | string, timeZone = DEFAULT_TIMEZONE): string {
  const date = typeof input === "string" ? new Date(input) : input;
  const tz = normalizeTimeZone(timeZone);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}
