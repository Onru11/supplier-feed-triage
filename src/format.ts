const dateTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/**
 * "Dec 1, 2026, 14:00 UTC". Always UTC so every viewer sees the same time.
 * Built from parts because browsers join date and time differently
 * (Safari/WebKit uses " at ", Chrome and Firefox use ", ").
 */
export function formatUtc(ms: number): string {
  const p = Object.fromEntries(dateTime.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
  return `${p.month} ${p.day}, ${p.year}, ${p.hour}:${p.minute} UTC`
}
