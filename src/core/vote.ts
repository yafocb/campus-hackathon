import type { PlanTask } from './types'

/**
 * 팀 동의.
 * 작업을 지우거나 고치고 날짜를 바꾸는 일은 모두에게 영향을 줘서 혼자 정하지 못한다. 제안하고 찬반을 묻는다.
 * 과반이 찬성해야 바뀌고, 제안한 사람 말고도 한 명은 찬성해야 한다.
 */
export type Change =
  | { kind: 'remove' | 'restore' | 'handover'; taskId: string }
  /** 고친 뒤의 이름, 시간, 완료 조건 */
  | { kind: 'edit'; taskId: string; title: string; hours: number; doneWhen: string[] }
  | { kind: 'day'; taskId: string; day: string }
  /** 팀원이 빠지거나 들어와서 남은 일을 다시 나눈다. 이름은 기록에 그때 그대로 남긴다 */
  | { kind: 'leave' | 'join'; who: string; name: string }
  /** 최종 제출일과 시각 */
  | { kind: 'due'; day: string; time: string }
  | { kind: 'scrap' }

export interface Motion {
  id: string
  by: string
  at: number
  why: string
  change: Change
  /** 팀원 id → 찬성인지 */
  votes: Record<string, boolean>
  /** 결정된 때와 결과. 없으면 아직 묻는 중 */
  end?: { at: number; passed: boolean }
}

const short = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`

/** 화면과 기록에 적는 이름 */
export const changeText = (c: Change): string => {
  switch (c.kind) {
    case 'remove': return '작업 지우기'
    case 'edit': return '작업 고치기'
    case 'restore': return '지운 작업 되살리기'
    case 'handover': return '다른 사람에게 넘기기'
    case 'day': return `목표일을 ${short(c.day)}로 바꾸기`
    case 'leave': return `${c.name}님이 빠지고 남은 일 다시 나누기`
    case 'join': return `${c.name}님이 들어오고 남은 일 다시 나누기`
    case 'due': return `최종 제출을 ${short(c.day)} ${c.time}으로 바꾸기`
    case 'scrap': return '프로젝트 지우기'
  }
}

export type Edit = Extract<Change, { kind: 'edit' }>

/** 고치면 무엇이 달라지는지. 달라지는 것이 없으면 빈 글자 */
export const editText = (t: Pick<PlanTask, 'title' | 'hours' | 'doneWhen'>, c: Edit): string => {
  const [more, less] = [c.doneWhen.filter((x) => !t.doneWhen.includes(x)), t.doneWhen.filter((x) => !c.doneWhen.includes(x))]
  return [
    t.title !== c.title && `이름 ${t.title} → ${c.title}`,
    t.hours !== c.hours && `${t.hours}시간 → ${c.hours}시간`,
    more.length && `조건 더하기: ${more.join(', ')}`,
    less.length && `조건 빼기: ${less.join(', ')}`,
  ].filter((x) => !!x).join(' · ')
}

const DAY = 86_400_000

/** 이만큼 답이 없으면 더 기다리지 않는다. 투표, 결과물 확인, 늦은 작업에 모두 같은 기준을 쓴다 */
export const WAIT_DAYS = 2

export const daysSince = (at: number, now: number): number => Math.floor((now - at) / DAY)
export const waitedOut = (at: number, now: number): boolean => daysSince(at, now) >= WAIT_DAYS

/** 답이 없는 담당자의 작업을 넘기는 일은 그 담당자를 빼고 정한다. 팀에서 빠질 사람도 마찬가지다 */
export const votersOf = (c: Change, team: string[], doerOf: (taskId: string) => string | undefined): string[] =>
  c.kind === 'leave' ? team.filter((id) => id !== c.who) : c.kind === 'handover' ? team.filter((id) => id !== doerOf(c.taskId)) : team

/** true 통과, false 부결, null 아직. 기한이 지나면 답하지 않은 사람은 기권으로 본다 */
export const decide = (m: Pick<Motion, 'by' | 'at' | 'votes'>, voters: string[], now: number): boolean | null => {
  const yes = voters.filter((id) => m.votes[id] === true)
  const no = voters.filter((id) => m.votes[id] === false).length
  const backed = yes.some((id) => id !== m.by) || voters.every((id) => id === m.by)
  if (backed && yes.length * 2 > voters.length) return true
  if (no * 2 >= voters.length) return false
  return waitedOut(m.at, now) ? backed && yes.length > no : null
}

/** 통과하려면 필요한 찬성 수. 화면에 보여 줄 때 쓴다 */
export const needed = (voters: string[]): number => Math.floor(voters.length / 2) + 1
