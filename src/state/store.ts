import type { AppState, Member, Quest, Screen, Task } from './types'
import { applyToMembers, fillTopics } from '../core/adapter'
import { daysUntil, LAST_TIME, todayText, type DateKind, type Deadline } from '../core/dates'
import { newProfile, type Profile } from '../core/growth'
import { canTake } from '../core/help'
import { planFrom } from '../core/plan'
import { contributionOf, phaseOf, plannedRatio, reviewersOf, statusLine, turnOf, waitingSince, type Contribution, type Phase, type Turn } from '../core/progress'
import { isReal } from '../core/shared'
import type { PlanTask } from '../core/types'
import { daysSince, votersOf, WAIT_DAYS, waitedOut, type Motion } from '../core/vote'
import { worldOf, type World } from '../core/worlds'
import { mockMembers, mockProfiles, newProjectInfo } from './mock'
import { keep, openSaved } from './sync'

/**
 * 지금 상태와 저장, 조회, 화면 이동.
 * 프로젝트를 바꾸는 일은 project.ts, 경험치와 꾸미기는 growth.ts에 있다.
 */
type Listener = (s: AppState) => void

const listeners = new Set<Listener>()

export const uid = (head: string) => head + Math.random().toString(36).slice(2, 8)

export const newQuest = (team: string[]): Quest => ({
  id: uid('q'), mode: 'ai', team, project: newProjectInfo(), plan: planFrom(), chat: [], motions: [], log: [],
})

const saved = openSaved()
const people = saved?.people ?? mockMembers()
const first = newQuest(people.map((p) => p.id))

/** 이 브라우저에서 처음 연 것인지. 처음이면 시연용 프로젝트를 채운다 (demo.ts) */
export const firstVisit = !saved

/** 지금 연 프로젝트 */
export const quest = (): Quest => state.quests.find((q) => q.id === state.current)!

export const teamOf = (q: Quest): Member[] => state.people.filter((p) => q.team.includes(p.id))

/** 나간 팀원 */
export const goneOf = (q: Quest): Member[] => state.people.filter((p) => q.gone?.some((g) => g.id === p.id))

export const state: AppState = {
  screen: 'home',
  page: 'board',
  place: 'office',
  host: 'm1',
  panel: null,
  view: 0,
  quests: saved?.quests ?? [first],
  current: saved?.current ?? first.id,
  people,
  profiles: saved?.profiles ?? mockProfiles(),
  get members() { return teamOf(quest()) },
  get mode() { return quest().mode },
  set mode(v) { quest().mode = v },
  get project() { return quest().project },
  set project(v) { quest().project = v },
  get plan() { return quest().plan },
  set plan(v) { quest().plan = v },
  get chat() { return quest().chat },
  set chat(v) { quest().chat = v },
}

export const subscribe = (fn: Listener) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

let muted = false

export const emit = () => {
  if (muted) return
  keep(state)
  redraw()
}

/** 저장하지 않고 화면만 다시 그린다. 다른 창이나 다른 기기에서 온 것을 보여 줄 때 쓴다 */
export const redraw = () => listeners.forEach((fn) => fn(state))

/** 여러 번 바꾸고 저장과 화면 그리기는 한 번만 한다 */
export const batch = <T>(fn: () => T): T => {
  if (muted) return fn()
  muted = true
  try {
    return fn()
  } finally {
    muted = false
    emit()
  }
}
export const inBatch = (): boolean => muted

/** 다른 프로젝트를 잠깐 열고 돌아온다 */
export const within = <T>(id: string, fn: () => T): T => {
  const was = state.current
  state.current = id
  try {
    return fn()
  } finally {
    if (state.quests.some((q) => q.id === was)) state.current = was
  }
}

/* ---------------- 사람 ---------------- */

export const me = (): Member => state.people.find((m) => m.isMe) ?? state.people[0]

export const memberById = (id: string) => state.people.find((m) => m.id === id)

export const profileOf = (id: string): Profile => (state.profiles[id] ??= newProfile())

/** 이 화면에서 대신 볼 수 있는 사람. 함께 쓰는 프로젝트의 진짜 팀원은 그 사람의 기기에서만 움직인다 */
export const canLookAs = (m: Member): boolean => m === state.people[0] || !isReal(m.id)

/** 다른 사람의 자리에서 본다. 한 화면으로 여러 사람 몫을 시연할 때 쓴다 */
export const lookAs = (id: string) => {
  for (const m of state.people) m.isMe = m.id === id
  state.host = id
  if (state.screen === 'home') pickCurrent()
  emit()
}

/* ---------------- 프로젝트 조회 ---------------- */

/** 내가 함께하는, 시작한 프로젝트. 만드는 중인 것은 뺀다 */
export const startedQuests = (): Quest[] => state.quests.filter((q) => q.startedAt && q.team.includes(me().id))

/** 지금 연 프로젝트가 내가 함께하는, 시작한 프로젝트인지 */
export const joined = (): boolean => startedQuests().includes(quest())

/** 마친 프로젝트는 보기만 하고 고치지 못한다 */
export const locked = (q: Quest = quest()): boolean => !q.startedAt || !!q.finishedAt

export const tasksOf = (q: Quest): Task[] => q.project.topics.flatMap((t) => t.subs.flatMap((s) => s.tasks))

export const allTasks = (): Task[] => tasksOf(quest())

export const planTask = (taskId: string, q: Quest = quest()): PlanTask | undefined => q.plan.tasks.find((t) => t.id === taskId)

const doneRatio = (tasks: Pick<Task, 'done' | 'hours'>[]): number => {
  const sum = (xs: Pick<Task, 'hours'>[]) => xs.reduce((a, t) => a + t.hours, 0)
  return tasks.length ? sum(tasks.filter((t) => t.done)) / sum(tasks) : 0
}

/** 전체 진척도 0~1 (작업 시간 가중) */
export const overallProgress = (q: Quest = quest()): number => doneRatio(tasksOf(q))

/** 모든 작업이 확인까지 끝났는지 */
export const allDone = (q: Quest = quest()): boolean => overallProgress(q) > 1 - 1e-9

export const subProgress = (subId: string): number =>
  doneRatio(state.project.topics.flatMap((t) => t.subs).find((s) => s.id === subId)?.tasks ?? [])

/** 팀원별 진척도 — 본인에게 배정된 작업 기준 */
export const memberProgress = (id: string): { done: number; total: number } => {
  const mine = allTasks().filter((t) => t.ownerId === id)
  return { done: mine.filter((t) => t.done).length, total: mine.length }
}

/** 맡은 일, 끝낸 일, 더 맡은 일을 나눠서 돌려준다. 확인이 끝난 작업만 센다 */
export const contribution = (id: string, q: Quest = quest()): Contribution => {
  const { tasks, works, result } = q.plan
  return result && q.startedAt ? contributionOf(id, tasks, works, result) : { assigned: 0, finished: 0, helped: 0, passed: 0 }
}

/** 이 작업의 결과물을 확인할 수 있는 사람 */
export const reviewers = (taskId: string, q: Quest = quest()): string[] => {
  const task = planTask(taskId, q)
  return task ? reviewersOf(task, q.plan.tasks, q.plan.works, teamOf(q)) : []
}

export const turn = (taskId: string, q: Quest = quest()): Turn => turnOf(planTask(taskId, q)!, q.plan.tasks, q.plan.works, teamOf(q))

/** 아직 끝나지 않은 앞 작업 */
export const waitingFor = (taskId: string, q: Quest = quest()): PlanTask[] => {
  const after = planTask(taskId, q)?.after ?? []
  return q.plan.tasks.filter((t) => after.includes(t.id) && q.plan.works[t.id].status !== 'done')
}

/**
 * 늦은 사람과 날수. 지금 차례인 사람에게만 센다.
 * 담당자는 목표일이 지난 날수, 확인하는 사람은 결과물이 올라온 뒤 기다리게 한 날수다.
 */
export const lateOf = (taskId: string, q: Quest = quest()): { who: string[]; days: number } | null => {
  const { kind, who } = turn(taskId, q)
  const day = q.plan.days[taskId]
  if (kind === 'doer' && day && day < todayText()) return { who, days: daysUntil(todayText(), day) }
  const at = waitingSince(q.plan.works[taskId])
  return kind === 'review' && waitedOut(at, Date.now()) ? { who, days: daysSince(at, Date.now()) } : null
}

/** 이 작업이 지금 어디까지 왔는지 */
export const phase = (taskId: string, q: Quest = quest()): Phase => phaseOf(turn(taskId, q).kind, !!lateOf(taskId, q))

/** 계획대로라면 지금 이만큼 와 있어야 한다. 0~1 */
export const planned = (q: Quest = quest()): number => plannedRatio(q.plan.tasks, q.plan.days, todayText())

/** 지금 움직여야 다음으로 넘어가는 사람과, 그 사람이 확인할 것과 할 일의 수. 팀원 순서대로 */
export const movers = (q: Quest = quest()): { who: string; review: number; work: number }[] => {
  const turns = q.plan.tasks.map((t) => turn(t.id, q))
  const count = (id: string, kind: Turn['kind']) => turns.filter((t) => t.kind === kind && t.who.includes(id)).length
  return q.team.map((who) => ({ who, review: count(who, 'review'), work: count(who, 'doer') })).filter((m) => m.review + m.work > 0)
}

/** 늦은 지 며칠이 지나도록 결과물이 없으면 다른 팀원이 넘기자고 제안할 수 있다 */
export const canHandOver = (taskId: string, q: Quest = quest()): boolean =>
  turn(taskId, q).kind === 'doer' && (lateOf(taskId, q)?.days ?? 0) >= WAIT_DAYS

/* ---------------- 날짜 ---------------- */

export const dateOf = (kind: DateKind, q: Quest = quest()): Deadline | undefined => q.project.dates.find((d) => d.kind === kind)

/** 최종 제출일 (YYYY-MM-DD). 없으면 빈 글자 */
export const dueDay = (q: Quest = quest()): string => dateOf('final', q)?.day ?? ''

export const dueTime = (q: Quest = quest()): string => dateOf('final', q)?.time || LAST_TIME

/** 최종 제출까지 남은 날. 오늘이면 0 */
export const daysLeft = (q: Quest = quest()): number => (dueDay(q) ? daysUntil(dueDay(q), todayText()) : 0)

/* ---------------- 팀 제안 ---------------- */

export const votersIn = (m: Motion, q: Quest = quest()): string[] =>
  votersOf(m.change, q.team, (taskId) => q.plan.works[taskId]?.doer)

/** 이 작업에 아직 결정되지 않은 제안 */
export const openMotions = (taskId: string, q: Quest = quest()): Motion[] =>
  q.motions.filter((m) => !m.end && 'taskId' in m.change && m.change.taskId === taskId)

/** 제안에 나오는 작업의 이름. 지운 작업도 찾는다 */
export const motionTask = (m: Motion, q: Quest = quest()): string | undefined => {
  if (!('taskId' in m.change)) return undefined
  const { taskId } = m.change
  return (planTask(taskId, q) ?? q.plan.removed.find((r) => r.task.id === taskId)?.task)?.title
}

/* ---------------- 대시보드: 모든 프로젝트에서 모은다 ---------------- */

const running = (id: string): Quest[] => state.quests.filter((q) => !locked(q) && q.team.includes(id))

export interface Ask {
  /**
   * offer 내 요청에 누가 나섬, keep 팀이 내 작업을 넘기려 함, review 내가 확인할 결과물,
   * finish 최종 제출 확인, vote 팀 제안, open 맡을 사람을 찾음, help 남의 도움 요청
   */
  kind: 'offer' | 'keep' | 'review' | 'finish' | 'vote' | 'open' | 'help'
  quest: Quest
  /** 나선 사람 · 올린 사람 · 제안한 사람 · 요청한 사람 */
  who: string
  task?: PlanTask
  motion?: Motion
}

const ASKS: Ask['kind'][] = ['offer', 'keep', 'review', 'finish', 'vote', 'open', 'help']

/** 내가 답해야 남이 움직일 수 있는 것. 내 일에 관한 것부터 */
export const inbox = (id = me().id): Ask[] =>
  running(id)
    .flatMap((quest): Ask[] => {
      const { works } = quest.plan
      const byTask = quest.plan.tasks.flatMap((task): Ask[] => {
        const w = works[task.id]
        const ask = (kind: Ask['kind'], who: string): Ask => ({ kind, quest, task, who })
        if (w.status === 'submitted') return reviewers(task.id, quest).includes(id) ? [ask('review', w.doer)] : []
        if (w.status === 'done') return []
        if (!w.doer) return canTake(w, id) ? [ask('open', '')] : []
        if (w.doer !== id) return w.help && ![...w.help.offers, ...w.help.declined].includes(id) ? [ask('help', w.doer)] : []
        const taking = !w.extended && openMotions(task.id, quest).find((m) => m.change.kind === 'handover')
        return [...(w.help?.offers.map((who) => ask('offer', who)) ?? []), ...(taking ? [ask('keep', taking.by)] : [])]
      })
      const votes = quest.motions
        .filter((m) => !m.end && !(id in m.votes) && votersIn(m, quest).includes(id))
        .map((motion): Ask => ({ kind: 'vote', quest, who: motion.by, motion }))
      const { handed } = quest
      return [...byTask, ...votes, ...(handed && handed.by !== id ? [{ kind: 'finish' as const, quest, who: handed.by }] : [])]
    })
    .sort((a, b) => ASKS.indexOf(a.kind) - ASKS.indexOf(b.kind))

export interface Todo {
  quest: Quest
  task: PlanTask
  day: string
  waiting: PlanTask[]
}

/** 내가 할 일. 바로 시작할 수 있는 것을 먼저, 그다음은 목표일 순서 */
export const todos = (id = me().id): Todo[] =>
  running(id)
    .flatMap((q) =>
      q.plan.tasks
        .filter((t) => q.plan.works[t.id].doer === id && q.plan.works[t.id].status === 'todo')
        .map((task) => ({ quest: q, task, day: q.plan.days[task.id] ?? '', waiting: waitingFor(task.id, q) })),
    )
    .sort((a, b) => Number(!!a.waiting.length) - Number(!!b.waiting.length) || a.day.localeCompare(b.day))

/** 최근에 있었던 일. 새것부터 */
export const recent = (n: number) =>
  startedQuests()
    .flatMap((q) => [...q.log].reverse().map((a) => ({ ...a, quest: q })))
    .sort((a, b) => b.at - a.at)
    .slice(0, n)

/* ---------------- 화면 이동 ---------------- */

/** 작업 상태를 목록과 캐릭터 상태창에 옮긴다 */
export const refresh = () => {
  const { tasks, works, result } = state.plan
  if (!result || !quest().startedAt) return
  fillTopics(state.project.topics, tasks, works)
  applyToMembers(state.members, tasks, result)
  for (const m of state.members) m.status = statusLine(m.id, tasks, works)
}

/** 만들던 프로젝트나 함께하지 않는 프로젝트를 보고 있으면, 내가 함께하는 것으로 옮긴다 */
export const pickCurrent = () => {
  if (!joined()) state.current = startedQuests().at(-1)?.id ?? state.current
}

export const go = (screen: Screen) => {
  state.screen = screen
  emit()
}

/** 대시보드로 간다. 만들던 프로젝트는 남겨 둔다 */
export const goHome = () => {
  pickCurrent()
  refresh()
  go('home')
}

/**
 * 로그인에서 정한 닉네임 하나를 앱 전체(나)의 이름으로 삼고 대시보드로 간다.
 * 게스트 로그인과 네이버 로그인이 함께 쓴다. 공용 서버(room-server)도 이 이름(me().name)으로 입장한다.
 */
export const applyNickname = (nick: string) => {
  const first = state.people[0]
  first.name = nick
  for (const m of state.people) m.isMe = m === first
  state.host = first.id
  state.panel = null
  goHome()
}

/** 프로젝트를 연다. 처음에는 진척도를, 할 일을 눌러 들어왔으면 그 할 일을 보여 준다 */
export const openProject = (id = state.current, page: AppState['page'] = 'board') => {
  state.current = id
  state.page = page
  refresh()
  go('project')
}

/** 3D 공간으로 간다. 시작한 프로젝트가 없으면 내 방만 열려 있다 */
export const enterSpace = (place: AppState['place'] = joined() ? 'office' : 'room', host = me().id) => {
  // 장소를 옮기면 창을 닫아 공간부터 보여 준다
  if (state.screen !== 'workspace' || state.place !== place) state.panel = null
  state.place = place
  state.host = host
  go('workspace')
}

/** 3D 작업실에서 다른 프로젝트로 바꾼다 */
export const switchOffice = (id: string) => {
  state.current = id
  refresh()
  emit()
}

/** 지금 있는 곳의 세계관. 작업실은 프로젝트마다, 방은 주인마다 다르다 */
export const worldHere = (): World => worldOf(state.place === 'room' ? profileOf(state.host).world : state.project.world)

/** 3D 공간을 보는 거리를 차례로 바꾼다 */
export const VIEW_NAMES = ['기본', '가까이', '전체']
export const nextView = () => {
  state.view = (state.view + 1) % VIEW_NAMES.length
  emit()
}

export const setPanel = (p: AppState['panel']) => {
  state.panel = state.panel === p ? null : p
  emit()
}
