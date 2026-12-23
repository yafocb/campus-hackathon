/** 날짜는 'YYYY-MM-DD', 시각은 'HH:MM' 글자로 다룬다. */
const two = (n: number) => String(n).padStart(2, '0')

export const todayText = (now = new Date(Date.now())): string =>
  `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`

export const daysUntil = (day: string, today: string): number =>
  Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000)

export const addDays = (day: string, n: number): string => {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() + n)
  return todayText(d)
}

/* ---------------- 과제의 날짜 ---------------- */

/** final 최종 제출, mid 중간 일정, talk 발표. 빈 글자는 아직 고르지 않은 날짜 */
export type DateKind = 'final' | 'mid' | 'talk' | ''

export const DATE_NAMES: Record<Exclude<DateKind, ''>, string> = { final: '최종 제출', mid: '중간 일정', talk: '발표' }

export interface Deadline {
  kind: DateKind
  day: string
  /** 비어 있으면 안내문에 시각이 없다. 그날 23:59까지로 본다 */
  time: string
  /** 안내문의 근거 문장. 팀이 직접 넣은 날짜는 비어 있다 */
  evidence: string
}

export const LAST_TIME = '23:59'

const validDay = (y: number, m: number, d: number): string => {
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${two(m)}-${two(d)}` : ''
}

/** 2027년 1월 8일, 2027. 1. 8., 2027-01-08, 1월 8일, 1/8 */
const DATE = /(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?|(?<!\d)(\d{1,2})\s*(?:월\s*|\/)(\d{1,2})(?!\d)\s*일?/g

/** 연도가 없는 날짜가 이미 지났으면 내년으로 본다 */
const dayOf = (m: RegExpMatchArray, today: string): string => {
  if (m[1]) return validDay(+m[1], +m[2], +m[3])
  const year = Number(today.slice(0, 4))
  const day = validDay(year, +m[4], +m[5])
  return day && day < today ? validDay(year + 1, +m[4], +m[5]) : day
}

/** 날짜 바로 뒤에 적힌 시각. 오전·오후가 없는 1~7시는 오후로 본다 */
const timeAfter = (text: string): string => {
  const m = /^[\s.(]*(?:[월화수목금토일](?:요일)?)?[)\s,]*(?:(정오|자정)|(오전|오후|새벽|아침|낮|저녁|밤)?\s*(\d{1,2})(?::(\d{2})|\s*시(?!간)(?:\s*(\d{1,2})\s*분|\s*(반))?))/.exec(text)
  if (!m) return ''
  if (m[1]) return m[1] === '정오' ? '12:00' : LAST_TIME
  const [, , part = '', h, colon, minute, half] = m
  const min = Number(colon ?? minute ?? (half ? 30 : 0))
  let hour = Number(h)
  if (hour > 24 || min > 59) return ''
  if (hour === 24 || (part === '밤' && hour === 12)) return LAST_TIME
  if (/오후|낮|저녁|밤/.test(part) || (!part && !colon && hour && hour < 8)) hour = (hour % 12) + 12
  else if (/오전|새벽/.test(part)) hour %= 12
  return `${two(hour)}:${two(min)}`
}

const kindIn = (text: string): DateKind | null =>
  /중간|1차|초안/.test(text) ? 'mid'
  : /발표(?!\s?(?:자료|문|용))/.test(text) ? 'talk'
  : /최종|마감|제출|기한/.test(text) ? 'final'
  : null

/**
 * 안내문에서 날짜를 모두 찾아 무엇의 날짜인지 붙인다.
 * 제출로 보이는 날이 여럿이면 하나를 멋대로 고르지 않고, 비워 두어 팀이 고르게 한다.
 */
export const findDates = (lines: string[], today: string): Deadline[] => {
  const found: Deadline[] = []
  for (const line of lines) {
    const marks = [...line.matchAll(DATE)]
    let from = 0
    marks.forEach((m, i) => {
      // 한 문장에 날짜가 여럿이면 쉼표나 "~하고"에서 나눠 읽는다
      const end = m.index + m[0].length
      const next = marks[i + 1]?.index ?? line.length
      const cut = marks[i + 1] && /[,;]|[하되이]?[고며]\s/.exec(line.slice(end, next))
      const to = cut ? end + cut.index + cut[0].length : next
      const before = line.slice(from, m.index)
      const after = line.slice(end, to)
      from = to
      const day = dayOf(m, today)
      const kind = kindIn(after) ?? kindIn(before) ?? (/까지/.test(after) ? '' : null)
      if (day && kind !== null) found.push({ kind, day, time: timeAfter(after), evidence: line })
    })
  }

  // 같은 날을 두 번 적은 안내문이 많다. 시각이 적힌 쪽을 남긴다
  const dates: Deadline[] = []
  for (const d of found) {
    const same = dates.find((x) => x.day === d.day && (x.kind === d.kind || !d.kind || !x.kind))
    if (!same) dates.push(d)
    else Object.assign(same, { kind: same.kind || d.kind, time: same.time || d.time })
  }
  dates.sort((a, b) => a.day.localeCompare(b.day))

  const finals = dates.filter((d) => d.kind === 'final')
  const named = finals.filter((d) => /최종/.test(d.evidence))
  if (finals.length > 1) for (const d of finals) if (named.length !== 1 || d !== named[0]) d.kind = named.length === 1 ? 'mid' : ''
  const loose = dates.filter((d) => !d.kind)
  if (!finals.length && loose.length === 1) loose[0].kind = 'final'
  return dates
}
