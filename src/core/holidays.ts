// Days off in Norway, worked out from Easter. Christmas Eve and New Year's Eve are
// not public holidays by law, but nobody wants a study session there.

import { addDays } from './time'

/** Easter Sunday (Gregorian), by the anonymous algorithm of Meeus, Jones and Butcher. */
function easter(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return `${year}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`
}

const years = new Map<number, Map<string, string>>()

function holidaysOf(year: number): Map<string, string> {
  let days = years.get(year)
  if (!days) {
    const from = (n: number) => addDays(easter(year), n)
    days = new Map([
      [`${year}-05-17`, 'Constitution Day'],
      [from(-3), 'Maundy Thursday'],
      [from(-2), 'Good Friday'],
      [from(0), 'Easter Sunday'],
      [from(1), 'Easter Monday'],
      [from(39), 'Ascension Day'],
      [from(49), 'Whit Sunday'],
      [from(50), 'Whit Monday'],
      [`${year}-01-01`, 'New Year’s Day'],
      [`${year}-05-01`, 'Labour Day'],
      [`${year}-12-24`, 'Christmas Eve'],
      [`${year}-12-25`, 'Christmas Day'],
      [`${year}-12-26`, 'Boxing Day'],
      [`${year}-12-31`, 'New Year’s Eve']
    ])
    years.set(year, days)
  }
  return days
}

/** The name of the holiday on that day, or null. */
export const holidayOn = (day: string): string | null => holidaysOf(Number(day.slice(0, 4))).get(day) ?? null
