import type { WorldId } from '../core/worlds'
import type { RoleKey } from '../state/types'

/**
 * 조교가 읽는 프로젝트 자료의 읽기용 복사본. store의 Quest에서 한 번에 떠서 만든다.
 * 조교는 이 복사본만 보고 답을 만들며, 원본을 바꾸지 않는다. (화면 이동만 허용)
 */

export interface TaTask {
  id: string
  title: string
  topic: string
  sub: string
  /** 역할 카테고리. "발표 담당 누구?"처럼 역할로 묻는 질문에 쓴다 */
  role: RoleKey
  /** 담당자 id. 비어 있으면 맡을 사람을 찾는 중 */
  doer: string
  doerName: string
  status: 'todo' | 'submitted' | 'done'
  /** 먼저 끝나야 하는 작업 id와 그중 아직 안 끝난 작업 */
  after: string[]
  waitingOn: { id: string; title: string; doerName: string }[]
  /** 이 작업을 기다리는(이어받는) 작업 id */
  nextIds: string[]
  /** doer 담당자 차례, review 확인 차례, before 앞 작업 대기, open 맡을 사람 찾음, done 완료 */
  turn: 'doer' | 'review' | 'before' | 'open' | 'done'
  turnWho: string[]
  /** 이 작업의 결과물을 확인할 수 있는 사람 */
  reviewers: string[]
  day: string
  /** 늦은 날수. 0이면 늦지 않음 */
  late: number
  doneWhen: string[]
  /** 이 작업을 확인할 때 하나씩 보는 완료·제출 조건 */
  checks: string[]
  /** 마지막으로 올린 결과물의 메모 (round 원본으로 읽을 때) */
  lastMemo: string
}

export interface TaMotion {
  id: string
  /** remove/restore/handover/day/due/scrap */
  kind: string
  text: string
  taskId?: string
  taskTitle?: string
  /** due 제안이면 바꾸려는 날짜·시각 */
  due?: TaDate
  /** 아직 결정되지 않았는지 */
  open: boolean
}

export interface TaDate {
  day: string
  time: string
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']

/** 날짜를 "1/3(일) 18:00"처럼 요일을 넣어 적는다 */
export const fmtDate = (d?: TaDate): string => {
  if (!d) return ''
  const [y, m, day] = d.day.split('-').map(Number)
  const wd = Number.isFinite(y) ? WEEKDAY[new Date(Date.UTC(y, m - 1, day)).getUTCDay()] : ''
  return `${m}/${day}(${wd}) ${d.time}`
}

export interface Snapshot {
  userId: string
  questId: string
  projectName: string
  world: WorldId
  /** 팀 기준일 (YYYY-MM-DD) */
  today: string
  finalDue?: TaDate
  talk?: TaDate
  mid?: TaDate
  brief: string
  /** 안내문에서 뽑은 제출 조건 (배점 제외) */
  terms: { id: string; name: string; text: string; taskId: string }[]
  /** 최종 제출 때 한 번에 확인하는 조건 글 */
  finalChecks: string[]
  tasks: TaTask[]
  motions: TaMotion[]
  members: { id: string; name: string }[]
}

/** 아주 작은 문자열 해시(djb2). 버전 비교용이라 보안 용도가 아니다 */
const hash = (s: string): string => {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

/**
 * 내용 버전. 조건·상태·선택 자료·기준일이 바뀌면 달라진다. 장소(세계관)는 제외한다.
 * 파일 읽기 뒤와 응답 직전에 이 값을 비교해, 그사이 자료가 바뀌었으면 결과를 버린다.
 */
export const revisionOf = (s: Snapshot): string =>
  'r' +
  hash(
    JSON.stringify([
      s.questId,
      s.today,
      s.finalDue,
      s.talk,
      s.mid,
      s.terms.map((t) => [t.id, t.text, t.taskId]),
      s.tasks.map((t) => [t.id, t.title, t.role, t.doer, t.status, t.day, t.after, t.checks, t.lastMemo]),
      s.motions.map((m) => [m.id, m.kind, m.open, m.taskId, m.due]),
    ]),
  )
