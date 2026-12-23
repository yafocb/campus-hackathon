import { addDays, LAST_TIME, type Deadline } from './dates'

/** 날짜별 보기의 계산: 어느 주를 펼칠지, 무엇이 급하고 어디에 몰렸는지. 한 주는 월요일에 시작한다 */

const mondayOf = (day: string): string => addDays(day, -((new Date(`${day}T12:00:00`).getDay() + 6) % 7))

/** from이 든 주부터 to가 든 주까지. 한 주는 월요일부터 일요일까지 7일이다 */
export const weeksOf = (from: string, to: string): string[][] => {
  const weeks: string[][] = []
  for (let day = mondayOf(from); day <= to; day = addDays(day, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)))
  return weeks
}

/** 달력에 놓을 날짜들. 마친 프로젝트에는 today를 비워 둔다 */
export interface Span {
  done: string[]
  left: string[]
  /** 제출, 중간 일정, 발표 */
  marks: string[]
  today: string
}

/**
 * 오늘이 든 주부터, 오늘보다 먼저 끝냈어야 하는 일이 남아 있으면 그 주부터 제출과 발표가 든 주까지 펼친다.
 * 그보다 앞서 끝낸 주는 past로 나눠 접어 둔다. 마친 프로젝트는 접을 것 없이 모두 펼친다.
 */
export const calendarWeeks = ({ done, left, marks, today }: Span): { past: string[][]; weeks: string[][] } => {
  const all = [...done, ...left, ...marks, today].filter((d) => !!d).sort()
  if (!all.length) return { past: [], weeks: [] }
  const from = today ? [today, ...left].sort()[0] : all[0]
  const weeks = weeksOf(from, all.at(-1)!)
  const old = [...done].sort()[0] ?? ''
  return { past: old && old < weeks[0][0] ? weeksOf(old, addDays(weeks[0][0], -1)) : [], weeks }
}

/** 달력에 적을 시각. 안내문에 없으면 제출은 그날 끝까지로 보고, 발표는 비워 둔다. 밤 11시 59분에 발표한다고 적으면 틀린 약속이 된다 */
export const timeOf = (d: Deadline): string => d.time || (d.kind === 'talk' ? '' : LAST_TIME)

/** 하루에 이만큼 남아 있으면 그날에 몰렸다고 적는다 */
export const CROWD = 3

export interface Load {
  late: number
  /** 늦은 것을 빼고 이번 주 일요일까지 끝낼 일 */
  week: number
  /** 그다음 주부터 가장 먼저 오는 목표일. 없으면 빈 글자 */
  next: string
  /** 오늘부터 둘 넘게 겹친 날 중 가장 많이 겹친 날 */
  peak?: { day: string; count: number }
}

/** 남은 일의 목표일을 보고 제목에 적을 것을 센다 */
export const loadOf = (left: { day: string; late: boolean }[], today: string): Load => {
  const sunday = weeksOf(today, today)[0][6]
  const count = (day: string) => left.filter((t) => t.day === day).length
  const ahead = [...new Set(left.map((t) => t.day))].filter((d) => d >= today).sort()
  const day = ahead.reduce((a, b) => (count(b) > count(a) ? b : a), '')
  return {
    late: left.filter((t) => t.late).length,
    week: left.filter((t) => !t.late && t.day <= sunday).length,
    next: ahead.find((d) => d > sunday) ?? '',
    ...(count(day) > 1 && { peak: { day, count: count(day) } }),
  }
}
