/**
 * Display formatting. Dates and times are always shown in Lithuanian time
 * (`Europe/Vilnius`), independent of the server's or the browser's own zone, so
 * the server and the client render exactly the same string.
 */
const TIME_ZONE = 'Europe/Vilnius';

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const wallClockFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const INVALID = '—';

function toDate(value: string | Date): Date | null {
  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function partValue(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): string {
  return parts.find((part) => part.type === type)?.value ?? '';
}

/** `2026-11-14` in Lithuanian time. */
export function formatDate(value: string | Date): string {
  const date = toDate(value);

  if (date === null) {
    return INVALID;
  }

  const parts = dateFormatter.formatToParts(date);

  return [
    partValue(parts, 'year'),
    partValue(parts, 'month'),
    partValue(parts, 'day'),
  ].join('-');
}

/** `20:34` (24-hour) in Lithuanian time. */
export function formatTime(value: string | Date): string {
  const date = toDate(value);

  if (date === null) {
    return INVALID;
  }

  const parts = timeFormatter.formatToParts(date);

  return `${partValue(parts, 'hour')}:${partValue(parts, 'minute')}`;
}

/** `2026-11-14 20:34` in Lithuanian time. */
export function formatDateTime(value: string | Date): string {
  const date = toDate(value);

  if (date === null) {
    return INVALID;
  }

  return `${formatDate(date)} ${formatTime(date)}`;
}

/** Milliseconds Europe/Vilnius is ahead of UTC at the given instant. */
function vilniusOffsetMs(instant: Date): number {
  const parts = wallClockFormatter.formatToParts(instant);
  const wallClockAsUtc = Date.UTC(
    Number(partValue(parts, 'year')),
    Number(partValue(parts, 'month')) - 1,
    Number(partValue(parts, 'day')),
    Number(partValue(parts, 'hour')),
    Number(partValue(parts, 'minute')),
    Number(partValue(parts, 'second')),
  );

  return wallClockAsUtc - instant.getTime();
}

const DATE_TIME_LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/;

/**
 * Interprets an explicit `YYYY-MM-DD HH:mm` (or `YYYY-MM-DDTHH:mm`) wall clock
 * as Europe/Vilnius time and returns the corresponding UTC instant.
 *
 * The UI renders every date in Vilnius time regardless of the browser zone, so
 * the schedule input must be interpreted in the same zone. The two-pass offset
 * resolution handles the summer/winter change; a nonexistent spring-forward
 * wall clock resolves to the first valid instant after the gap.
 */
export function parseVilniusDateTime(value: string): Date | null {
  const match = DATE_TIME_LOCAL_PATTERN.exec(value.trim());

  if (match === null) {
    return null;
  }

  const [, year, month, day, hour, minute] = match;
  const utcGuess = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  );

  if (Number.isNaN(utcGuess)) {
    return null;
  }

  const first = utcGuess - vilniusOffsetMs(new Date(utcGuess));
  const second = utcGuess - vilniusOffsetMs(new Date(first));

  return new Date(second);
}

/** Shortens a cuid for display: `cm3k9x2b10000…`. */
export function shortenId(id: string, length = 8): string {
  return id.length > length ? `${id.slice(0, length)}…` : id;
}
