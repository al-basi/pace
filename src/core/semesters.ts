// Reads when a course runs from the way schools write it: "2026 HØST", "FA26",
// "Spring 2027", "WS 2026/27", "Semester 1 2026", "2026-2027".
//
// The months are wide on purpose: exams and grades come after a semester.

export interface Semester {
  from: number
  to: number
  label: string
  /**
   * Set for "Semester 2 2026": which months those are differs from school to school, so `from` and
   * `to` are only the outer limits. A higher number is a later one.
   */
  order?: number
}

export interface School {
  /** South of the equator, where spring begins in July. */
  south: boolean
  /** The year has a winter term of its own, so spring begins in March. */
  quarters: boolean
  /** "F26" is a semester here, and not section F26. */
  letters: boolean
}

type Season = 'autumn' | 'winter' | 'spring' | 'summer' | 'winterHalf' | 'summerHalf'

const WORDS: Record<Season, string> = {
  winterHalf: 'wintersemester|wise',
  summerHalf: 'sommersemester|sose',
  autumn: 'høst(?:en)?|höst(?:en)?|host|haust(?:en)?|efterår(?:et)?|syksy|herbst(?:semester)?|autumn|fall|najaar|herfst|automne|otoño|outono|autunno',
  winter: 'winter|vinter(?:en)?|talvi|hiver|invierno|inverno',
  spring: 'vår(?:en)?|var|forår(?:et)?|kevät|frühling|frühjahr|spring|voorjaar|lente|printemps|primavera',
  summer: 'sommer(?:en)?|sommar(?:en)?|kesä|summer|zomer|été|verano|verão'
}
const SHORT: Record<string, Season> = { HT: 'autumn', H: 'autumn', FA: 'autumn', AU: 'autumn', F: 'autumn', VT: 'spring', V: 'spring', SP: 'spring', S: 'spring', WI: 'winter', WN: 'winter', W: 'winter', SU: 'summer', WS: 'winterHalf', SS: 'summerHalf' }

const NAME = `(${Object.values(WORDS).join('|')})(?:\\s+(?:semester|term|quarter|session|trimester))?`
const ABBR = `(${Object.keys(SHORT).join('|')})`
const GAP = "[\\s._,'’-]*"
const LONG_YEAR = '(20\\d\\d)(?:\\s*[/–-]\\s*(?:20)?(\\d\\d)(?!\\d))?'
const ANY_YEAR = '(?:20)?(\\d\\d)(?:\\s*[/–-]\\s*(?:20)?(\\d\\d)(?!\\d))?'
const BEFORE = '(?<![\\p{L}\\p{N}])'
const AFTER = '(?![\\p{L}\\p{N}])'
const PART = "(?:semester|semestre|trimester|trimestre|quarter|quadrimestre|termin|term|blokk|block|blok|periode|period|sem|sm|s|t|q|p)[\\s._-]?([1-6])"

const re = (source: string) => new RegExp(`${BEFORE}(?:${source})${AFTER}`, 'giu')
/** `name` on either side of the year. In "CS 2020 Fall 2026" the year is the last one, in "2026 HØST - 2027 VÅR" each has its own. */
const either = (name: string, gap: string) => re(`${name}${gap}${ANY_YEAR}|${LONG_YEAR}${gap}${name}(?!${gap}(?:20)?\\d\\d(?!\\d)(?!${gap}${name}))`)
// A two-digit year stands before the season only when they are one word: "Math 20 Spring 2026" is not 2020.
const SEASONS: { pattern: RegExp; short: boolean }[] = [
  { pattern: either(NAME, GAP), short: false },
  { pattern: re(`(\\d\\d)[-_]?${NAME}(?!${GAP}(?:20)?\\d\\d)`), short: false },
  { pattern: either(ABBR, "[-_'’ ]?"), short: true },
  { pattern: re(`(\\d\\d)-?${ABBR}`), short: true }
]
const PARTS = [re(`${PART}${GAP}${LONG_YEAR}`), re(`${LONG_YEAR}${GAP}${PART}`), re('(20\\d\\d)[-./]([1-4])')]
const SCHOOL_YEAR = /(?<!\d)(20\d\d)\s*[/–-]\s*(?:20)?(\d\d)(?!\d)/g
const YEAR = /(?<![\p{L}\p{N}])20\d\d(?![\p{L}\p{N}])/gu

const seasonOf = (word: string): Season | null => (Object.keys(WORDS) as Season[]).find((s) => new RegExp(`^(?:${WORDS[s]})$`, 'iu').test(word)) ?? null

/** `next` = written as a school year, like "Spring 2026/27". */
function months(season: Season, y: number, next: boolean, { south, quarters }: School): Semester {
  const span = (from: [number, number, number], to: [number, number, number], label: string): Semester => ({ from: Date.UTC(from[0], from[1] - 1, from[2]), to: Date.UTC(to[0], to[1] - 1, to[2]), label })
  if (season === 'winterHalf' || (season === 'winter' && next && !south)) return span([y, 9, 15], [y + 1, 4, 16], `Winter ${y}/${(y + 1) % 100}`)
  if (season === 'summerHalf') return span([y, 3, 15], [y, 10, 1], `Summer ${y}`)
  if (south) {
    if (season === 'summer') return span([next ? y : y - 1, 11, 15], [y + 1, 3, 1], `Summer ${y}`)
    if (season === 'autumn') return span([y, 2, 1], [y, 7, 20], `Autumn ${y}`)
    if (season === 'winter') return span([y, 6, 1], [y, 9, 1], `Winter ${y}`)
    return span([y, 7, 10], [y, 12, 20], `Spring ${y}`)
  }
  if (season === 'autumn') return span([y, 8, 1], [y + 1, 1, 16], `Autumn ${y}`)
  const later = next ? y + 1 : y
  if (season === 'winter') return span([later, 1, 1], [later, 4, 16], `Winter ${later}`)
  if (season === 'spring') return span([later, quarters ? 3 : 1, quarters ? 15 : 1], [later, 7, 1], `Spring ${later}`)
  return span([later, 5, 15], [later, 9, 1], `Summer ${later}`)
}

interface Found {
  season: Season
  year: number
  next: boolean
  letter: boolean
  text: string
}

function seasonsIn(text: string): Found[] {
  let rest = text
  return SEASONS.flatMap(({ pattern, short }, i) => {
    const found: Found[] = []
    rest = rest.replace(pattern, (all: string, ...groups: (string | undefined)[]) => {
      const [name, year, second] = i % 2 ? [groups[1]!, groups[0]!, undefined] : groups[0] ? [groups[0], groups[1]!, groups[2]] : [groups[5]!, groups[3]!, groups[4]]
      // Short forms are capitals: "24h" is a day. One letter stands close to its year.
      const season = short ? SHORT[name] : seasonOf(name.toLowerCase())
      if (!season || (name.length === 1 && /\s/.test(all))) return all
      const y = 2000 + (Number(year) % 100)
      found.push({ season, year: y, next: second !== undefined && Number(second) === (y + 1) % 100, letter: /^[FSW]$/.test(name), text: all })
      return ' | '
    })
    return found
  })
}

/** How a school writes its year, by all the courses at once. */
export function schoolOf(texts: string[], timezone: string): School {
  const found = texts.flatMap(seasonsIn)
  return {
    south: /^(Australia|Antarctica)\/|^Pacific\/(Auckland|Chatham|Fiji|Tongatapu|Noumea)|^Africa\/(Johannesburg|Harare|Lusaka|Maputo|Windhoek|Gaborone|Maseru|Mbabane|Blantyre)|^Indian\/(Mauritius|Reunion|Antananarivo)|^America\/(Sao_Paulo|Argentina|Buenos_Aires|Santiago|Montevideo|Asuncion|La_Paz|Lima|Bahia|Campo_Grande|Cuiaba|Recife|Fortaleza)/.test(timezone),
    quarters: found.some((f) => f.season === 'winter' && !f.next),
    letters: found.filter((f) => f.letter).length > 1
  }
}

/** The semester a text names, or null. From the first to the last when there are several. */
export function readSemester(text: string, now: number, school: School): Semester | null {
  const thisYear = new Date(now).getUTCFullYear()
  // "V12" is a group, not the spring of 2012.
  const near = (y: number) => y >= thisYear - 8 && y <= thisYear + 2
  const found = seasonsIn(text).flatMap((f) => (near(f.year) && (!f.letter || school.letters) ? [months(f.season, f.year, f.next, school)] : []))
  if (!found.length) {
    for (const [i, pattern] of PARTS.entries()) {
      for (const m of text.matchAll(pattern)) {
        const [year, second, n] = i === 0 ? [m[2], m[3], m[1]] : i === 1 ? [m[1], m[2], m[3]] : [m[1], undefined, m[2]]
        const y = Number(year)
        if (!near(y)) continue
        const twoYears = Number(second) === (y + 1) % 100
        const [from, to] = twoYears ? [Date.UTC(y, 7), Date.UTC(y + 1, 8)] : [Date.UTC(y, 0), school.south ? Date.UTC(y + 1, 1) : Date.UTC(y + 1, 7)]
        found.push({ from, to, label: twoYears ? `${y}/${second}` : `${y}`, order: y * 10 + Number(n) })
      }
    }
  }
  if (!found.length) {
    for (const m of text.matchAll(SCHOOL_YEAR)) {
      const y = Number(m[1])
      if ((y + 1) % 100 === Number(m[2])) found.push({ from: Date.UTC(y, 7), to: Date.UTC(y + 1, 7), label: `${y}/${m[2]}` })
    }
  }
  if (!found.length) {
    const years = [...text.matchAll(YEAR)].map((m) => Number(m[0]))
    const last = Math.max(...years)
    if (years.length) found.push({ from: Date.UTC(Math.min(...years), 0), to: Date.UTC(last + 1, school.south ? 1 : 0, school.south ? 1 : 16), label: `${last}` })
  }
  if (!found.length) return null
  const last = found.reduce((a, b) => ((b.order ?? b.to) > (a.order ?? a.to) ? b : a))
  return { ...last, from: Math.min(...found.map((s) => s.from)) }
}

/** The text without the semesters written in it. */
export function withoutSemesters(text: string): string {
  let rest = text
  for (const f of seasonsIn(text)) if (!f.letter) rest = rest.replace(f.text, ' ')
  for (const pattern of PARTS) rest = rest.replace(pattern, ' ')
  return rest
}

/** When a course made at this time is meant to be over. Courses are made shortly before they are used. */
export function semesterFor(made: number, school: School): number {
  const y = new Date(made).getUTCFullYear()
  const starts = [y - 1, y, y + 1].flatMap((year) => [months('spring', year, false, { ...school, quarters: false }), months('autumn', year, false, school)])
  const next = starts.filter((s) => s.from >= made - 75 * 86_400_000).sort((a, b) => a.from - b.from)[0]
  // Some schools are later than others, and here nothing says which this is.
  return next.to + 35 * 86_400_000
}
