/*
 * What the page says in words wherever it says it: how long ago something
 * was, and why a score could not be taken.
 */

/**
 * How long ago a moment was, counted in days: today, yesterday, so many
 * days, weeks or months ago, or over a year.
 *
 * Days and not hours: a list ordered by when things were last opened is only
 * confusing if it does not say why, and "yesterday" is the whole of what
 * anybody wants to know about a piece they might play next. Counted in
 * calendar days rather than in twenty-four hour blocks, so a score read late
 * last night is yesterday's this morning and not "18 hours ago".
 */
export function describeWhen(atMs: number, nowMs: number): string {
  const startOfDay = (ms: number): number => {
    const day = new Date(ms);
    day.setHours(0, 0, 0, 0);
    return day.getTime();
  };
  const days = Math.round((startOfDay(nowMs) - startOfDay(atMs)) / 86_400_000);
  if (days <= 0) {
    return 'today';
  }
  if (days === 1) {
    return 'yesterday';
  }
  if (days < 7) {
    return `${days} days ago`;
  }
  if (days < 35) {
    const weeks = Math.round(days / 7);
    return weeks === 1 ? 'a week ago' : `${weeks} weeks ago`;
  }
  const months = Math.round(days / 30);
  if (months < 12) {
    return months === 1 ? 'a month ago' : `${months} months ago`;
  }
  return 'over a year ago';
}

/**
 * Why a score could not be taken, in words the reader can act on.
 *
 * Every refusal already carried a reason and the page threw most of them away:
 * one file showed it, several showed only the names, and the reader was left
 * with "could not open" and nothing to do about it. His: "насправді я не знаю
 * в чому проблема" - which is the page's fault, not his.
 *
 * Running out of room is named rather than repeated. A browser says "the quota
 * has been exceeded", which is true and tells nobody what to do; a reader whose
 * device is full needs to know that it is full and that deleting something
 * fixes it. A score is kept as the whole of its printed music, so one long
 * piece is megabytes and a shelf of them reaches a limit that a shelf of short
 * ones never would.
 */
export function whyAScoreWasRefused(error: unknown): string {
  if (isOutOfRoom(error)) {
    return 'There is no room left on this device. Delete a score and try again.';
  }
  if (error instanceof Error && error.message !== '') {
    return error.message;
  }
  return 'It could not be read.';
}

function isOutOfRoom(error: unknown): boolean {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'QuotaExceededError';
  }
  // Not every browser hands back a `DOMException`, and a wrapped one keeps the
  // name and loses the type.
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'QuotaExceededError'
  );
}
