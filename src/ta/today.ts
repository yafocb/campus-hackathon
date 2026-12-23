import type { Context, Item } from './contract'
import type { Snapshot, TaTask } from './snapshot'

/**
 * 오늘 우선순위의 "규칙으로 만든 답".
 * turnOf의 doer/review 중 본인이 든 것만 뽑아 기한 초과 → 오늘 → 이후 → 미정 순,
 * 동률은 후속 작업 수 내림차순과 ID 순으로 최대 3개를 고른다.
 * before(앞 작업 대기)는 대기 사유로 분리하고 open·done은 제외한다.
 * 규칙이 순서를 정하고, 설명만 덧붙인다. (장애가 나도 이 목록은 그대로 나온다)
 */

export const TODAY_MAX = 3

const shortDay = (day: string) => `${+day.slice(5, 7)}/${+day.slice(8)}`

/** 내가 할 차례이거나 내가 확인할 차례인 작업 */
const minePicks = (s: Snapshot): TaTask[] =>
  s.tasks.filter((t) => (t.turn === 'doer' || t.turn === 'review') && t.turnWho.includes(s.userId))

/** 기한 초과 0 → 오늘 1 → 이후 2 → 미정 3 */
const bucket = (s: Snapshot, t: TaTask): number => {
  if (t.late > 0) return 0
  if (t.turn === 'review') return 1
  if (!t.day) return 3
  return t.day < s.today ? 0 : t.day === s.today ? 1 : 2
}

export const rankToday = (s: Snapshot): TaTask[] =>
  minePicks(s)
    .map((t) => ({ t, b: bucket(s, t) }))
    .sort((a, z) => a.b - z.b || z.t.nextIds.length - a.t.nextIds.length || a.t.id.localeCompare(z.t.id))
    .slice(0, TODAY_MAX)
    .map((x) => x.t)

/** 내가 담당이지만 앞 작업을 기다리는 작업 (대기 사유) */
export const waitingToday = (s: Snapshot): TaTask[] => s.tasks.filter((t) => t.turn === 'before' && t.doer === s.userId)

const reason = (s: Snapshot, t: TaTask): string => {
  const tail = t.nextIds.length ? ` 뒤 작업 ${t.nextIds.length}개가 이 작업을 기다려요.` : ''
  if (t.turn === 'review') return `결과물 확인이 기다리고 있어요${t.late ? `. ${t.late}일째예요` : ''}.${tail}`
  if (t.late > 0) return `기한이 ${t.late}일 지났어요. 바로 손봐 주세요.${tail}`
  if (t.day === s.today) return `오늘 목표예요.${tail}`
  if (!t.day) return `목표일이 아직 없어요. 오늘 시작할 수 있어요.${tail}`
  return `목표일은 ${shortDay(t.day)}이에요.${tail}`
}

export const todayContext = (s: Snapshot): Context => {
  const picks = rankToday(s)
  return {
    mode: 'today',
    targets: picks.map((t) => ({ id: t.id, text: t.title })),
    facts: picks.map((t) => ({ id: t.id, text: t.title })),
  }
}

export const todayItems = (s: Snapshot): Item[] =>
  rankToday(s).map((t): Item => ({ id: t.id, status: 'answer', message: reason(s, t).slice(0, 240), refs: [{ id: t.id, quote: t.title.slice(0, 120) }] }))

export const todayLocations = (s: Snapshot): Record<string, string> =>
  Object.fromEntries(rankToday(s).map((t) => [t.id, `${t.topic} · ${t.title}`]))
