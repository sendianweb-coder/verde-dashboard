function nextDay(day: string): string {
  const date = new Date(`${day}T12:00:00.000Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw new Error('Choose a valid date')
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

export function accountingDayStart(day: string, timezone: string): number {
  nextDay(day)
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const localDay = (time: number) => {
    const parts = formatter.formatToParts(new Date(time))
    const part = (name: string) => parts.find((item) => item.type === name)!.value
    return `${part('year')}-${part('month')}-${part('day')}`
  }
  const noon = new Date(`${day}T12:00:00.000Z`).getTime()
  let low = noon - 48 * 3600000
  let high = noon + 48 * 3600000
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (localDay(middle) < day) low = middle + 1
    else high = middle
  }
  if (localDay(low) !== day) throw new Error('This calendar date does not exist in the selected timezone')
  return low
}
export function accountingDateRange(from: string, to: string, timezone: string) {
  if (from > to) throw new Error('The end date must not be before the start date')
  return { from: new Date(accountingDayStart(from, timezone)).toISOString(), to: new Date(accountingDayStart(nextDay(to), timezone) - 1).toISOString() }
}
