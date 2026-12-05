const dateTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** "Dec 1, 2026, 14:00 UTC". Always UTC so every viewer sees the same time. */
export function formatUtc(ms: number): string {
  return `${dateTime.format(new Date(ms))} UTC`
}
