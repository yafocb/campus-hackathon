import type { AppState, Member, Quest, RoleKey, Screen, Task, Topic } from './types'
import { applyToMembers, toTopics } from '../core/adapter'
import { analyzeBrief, daysUntil, todayText } from '../core/brief'
import {
  BASE_SUITS, FINISH_BONUS, isOpen, itemById, ITEMS, levelOf, newProfile, openedBetween, TITLE_MAX, TROPHY, trophyChecks, XP_PER_POINT,
  type Item, type Profile, type Slot,
} from '../core/growth'
import { lookOf } from '../core/doll'
import * as help from '../core/help'
import { assignPlan, planFrom } from '../core/plan'
import {
  accept, contributionOf, reviewersOf, sendBack, startWorks, statusLine, submit, type Contribution, type Work,
} from '../core/progress'
import { putItem, roomSize, takeItem, turnItem, type Size } from '../core/room'
import { targetDays } from '../core/schedule'
import { worldOf, type World, type WorldId } from '../core/worlds'
import type { PlanTask } from '../core/types'
import { mockMembers, mockProfiles, mockProject } from './mock'
import { dropFile, getFile, load, putFile, save, wipe } from './save'

type Listener = (s: AppState) => void

const listeners = new Set<Listener>()

const uid = (head: string) => head + Math.random().toString(36).slice(2, 8)

const newQuest = (): Quest => ({
  id: uid('q'),
  mode: 'ai',
  project: { ...mockProject(), dueAt: '', topics: [] },
  plan: planFrom(),
  chat: [
    { id: 'c1', authorId: 'm2', text: '작업실 들어왔어요. 저는 먼저 레퍼런스부터 모을게요', at: Date.now() - 1000 * 60 * 12 },
    { id: 'c2', authorId: 'm3', text: '결과물은 자료실에 올려두면 각자 받아가는 걸로 🙆', at: Date.now() - 1000 * 60 * 6 },
  ],
  files: [],
  log: [],
})

type Saved = Pick<AppState, 'quests' | 'current' | 'members' | 'profiles'>

const saved = load<Saved>()
const first = newQuest()

/** 이 브라우저에서 처음 연 것인지. 처음이면 시연용 프로젝트를 채운다 (demo.ts) */
export const firstVisit = !saved

/** 지금 연 프로젝트 */
export const quest = (): Quest => state.quests.find((q) => q.id === state.current)!

export const state: AppState = {
  screen: 'home',
  page: 'mine',
  place: 'office',
  host: 'm1',
  panel: null,
  view: 0,
  quests: saved?.quests ?? [first],
  current: saved?.current ?? first.id,
  members: saved?.members ?? mockMembers(),
  profiles: saved?.profiles ?? mockProfiles(),
  get mode() { return quest().mode },
  set mode(v) { quest().mode = v },
  get project() { return quest().project },
  set project(v) { quest().project = v },
  get plan() { return quest().plan },
  set plan(v) { quest().plan = v },
  get chat() { return quest().chat },
  set chat(v) { quest().chat = v },
  get files() { return quest().files },
  set files(v) { quest().files = v },
}

export const subscribe = (fn: Listener) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

let muted = false

export const emit = () => {
  if (muted) return
  const { quests, current, members, profiles } = state
  save({ quests, current, members, profiles } satisfies Saved)
  listeners.forEach((fn) => fn(state))
}

/** 여러 번 바꾸고 저장과 화면 그리기는 한 번만 한다 */
export const batch = <T>(fn: () => T): T => {
  muted = true
  try {
    return fn()
  } finally {
    muted = false
    emit()
  }
}

/* ---------------- 조회 헬퍼 ---------------- */

export const me = (): Member => state.members.find((m) => m.isMe) ?? state.members[0]

export const memberById = (id: string) => state.members.find((m) => m.id === id)

/** 시작한 프로젝트. 만드는 중인 것은 뺀다 */
export const startedQuests = (): Quest[] => state.quests.filter((q) => q.startedAt)

/** 마친 프로젝트는 보기만 하고 고치지 못한다 */
export const locked = (): boolean => !quest().startedAt || !!quest().finishedAt

export const tasksOf = (q: Quest): Task[] => q.project.topics.flatMap((t) => t.subs.flatMap((s) => s.tasks))

export const allTasks = (): Task[] => tasksOf(quest())

/** 전체 진척도 0~1 (작업 시간 가중) */
export const overallProgress = (q: Quest = quest()): number => {
  const tasks = tasksOf(q)
  const total = tasks.reduce((a, t) => a + t.hours, 0)
  if (!total) return 0
  return tasks.filter((t) => t.done).reduce((a, t) => a + t.hours, 0) / total
}

export const subProgress = (subId: string): number => {
  const sub = state.project.topics.flatMap((t) => t.subs).find((s) => s.id === subId)
  const total = sub?.tasks.reduce((a, t) => a + t.hours, 0) ?? 0
  if (!sub || !total) return 0
  return sub.tasks.filter((t) => t.done).reduce((a, t) => a + t.hours, 0) / total
}

/** 팀원별 진척도 — 본인에게 배정된 작업 기준 */
export const memberProgress = (id: string): { done: number; total: number } => {
  const mine = allTasks().filter((t) => t.ownerId === id)
  return { done: mine.filter((t) => t.done).length, total: mine.length }
}

const contributionIn = (q: Quest, id: string): Contribution => {
  const { tasks, works, result } = q.plan
  return result && q.startedAt ? contributionOf(id, tasks, works, result) : { assigned: 0, finished: 0, helped: 0, passed: 0 }
}

/** 맡은 일, 끝낸 일, 대신 한 일을 나눠서 돌려준다. 확인이 끝난 작업만 센다 */
export const contribution = (id: string): Contribution => contributionIn(quest(), id)

/** 이 작업의 결과물을 확인할 수 있는 사람 */
export const reviewers = (taskId: string, q: Quest = quest()): string[] => {
  const { tasks, works } = q.plan
  const task = tasks.find((t) => t.id === taskId)
  return task ? reviewersOf(task, tasks, works, state.members) : []
}

/** 아직 끝나지 않은 앞 작업 */
export const waitingFor = (taskId: string, q: Quest = quest()): string[] => {
  const { tasks, works } = q.plan
  const after = tasks.find((t) => t.id === taskId)?.after ?? []
  return tasks.filter((t) => after.includes(t.id) && works[t.id].status !== 'done').map((t) => t.title)
}

/** 목표일이 지났는데 아직 안 끝난 작업인지 */
export const isLate = (taskId: string, q: Quest = quest()): boolean => {
  const { works, days } = q.plan
  return works[taskId].status !== 'done' && !!days[taskId] && days[taskId] < todayText()
}

/** 마감일 (YYYY-MM-DD). 없으면 빈 글자 */
export const dueDay = (q: Quest = quest()): string => (q.project.dueAt ? todayText(new Date(q.project.dueAt)) : '')

/** 마감까지 남은 날. 오늘이 마감이면 0 */
export const daysLeft = (q: Quest = quest()): number => (dueDay(q) ? daysUntil(dueDay(q), todayText()) : 0)

/* ---------------- 대시보드: 모든 프로젝트에서 모은다 ---------------- */

const running = (): Quest[] => state.quests.filter((q) => q.startedAt && !q.finishedAt)

export interface Ask {
  /** offer: 내 요청에 누가 나섬, review: 내가 확인할 결과물, help: 남의 도움 요청 */
  kind: 'offer' | 'review' | 'help'
  quest: Quest
  task: PlanTask
  /** 나선 사람 · 올린 사람 · 요청한 사람 */
  who: string
}

/** 내가 답해야 남이 움직일 수 있는 것. 내 요청의 답, 확인, 도움 요청 순서 */
export const inbox = (id = me().id): Ask[] => {
  const all = running().flatMap((q) =>
    q.plan.tasks.flatMap((task): Ask[] => {
      const w = q.plan.works[task.id]
      if (w.status === 'submitted') return reviewers(task.id, q).includes(id) ? [{ kind: 'review', quest: q, task, who: w.doer }] : []
      if (!w.help) return []
      if (w.doer === id) return w.help.offers.map((who) => ({ kind: 'offer', quest: q, task, who }))
      return [...w.help.offers, ...w.help.declined].includes(id) ? [] : [{ kind: 'help', quest: q, task, who: w.doer }]
    }),
  )
  const order = ['offer', 'review', 'help']
  return all.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
}

export interface Todo {
  quest: Quest
  task: PlanTask
  day: string
  waiting: string[]
}

/** 내가 할 일. 바로 시작할 수 있는 것을 먼저, 그다음은 목표일 순서 */
export const todos = (id = me().id): Todo[] =>
  running()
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

/* ---------------- 화면 이동과 프로젝트 목록 ---------------- */

export const go = (screen: Screen) => {
  state.screen = screen
  emit()
}

/** 새 프로젝트를 만든다. 만들다 만 것이 있으면 이어서 연다 */
const openDraft = () => {
  let draft = state.quests.find((q) => !q.startedAt)
  if (!draft) {
    state.quests.push((draft = newQuest()))
    for (const m of state.members) m.relief = undefined
  }
  state.current = draft.id
}

export const newProject = () => {
  openDraft()
  go('landing')
}

/** 대시보드로 간다. 만들던 프로젝트는 남겨 두고, 시작한 프로젝트를 지금 것으로 잡는다 */
export const goHome = () => {
  if (!quest().startedAt) state.current = startedQuests().at(-1)?.id ?? state.current
  refresh()
  go('home')
}

export const openProject = (id = state.current) => {
  state.current = id
  refresh()
  go('project')
}

/** 지금 연 프로젝트를 지운다. 마친 프로젝트의 경험치와 트로피는 사람에게 남는다 */
export const removeProject = () => {
  for (const f of state.files) void dropFile(fileKey(f.id))
  const rest = state.quests.filter((q) => q.id !== state.current)
  state.quests = rest.length ? rest : [newQuest()]
  state.current = (startedQuests().at(-1) ?? state.quests[0]).id
  goHome()
}

/** 3D 공간에서 나갈 때 돌아갈 곳 */
let from: Screen = 'home'

/** 3D 공간으로 간다. 시작한 프로젝트가 없으면 내 방만 열려 있다 */
export const enterSpace = (place: AppState['place'] = quest().startedAt ? 'office' : 'room', host = me().id) => {
  if (state.screen !== 'workspace') from = state.screen
  // 장소를 옮기면 창을 닫아 공간부터 보여 준다
  if (state.screen !== 'workspace' || state.place !== place) state.panel = null
  state.place = place
  state.host = host
  go('workspace')
}

export const leaveSpace = () => (from === 'project' && quest().startedAt ? openProject() : goHome())

/** 3D 작업실에서 다른 프로젝트로 바꾼다 */
export const switchOffice = (id: string) => {
  state.current = id
  refresh()
  emit()
}

/* ---------------- 세계관 ---------------- */

/** 지금 있는 곳의 세계관. 작업실은 프로젝트마다, 방은 주인마다 다르다 */
export const worldHere = (): World => worldOf(state.place === 'room' ? profileOf(state.host).world : state.project.world)

export const setWorld = (id: WorldId) => {
  state.project.world = id
  emit()
}

export const setRoomWorld = (id: WorldId) => {
  profileOf(me().id).world = id
  emit()
}

/* ---------------- 안내문 → 배정 → 시작 ---------------- */

/** 안내문을 읽어 할 일을 뽑는다. 원문은 저장하지 않고 가린 글만 남긴다 */
export const readBrief = (text: string) => {
  const a = analyzeBrief(text)
  state.plan = planFrom(a)
  setDue(a.dueOn ?? '')
}

/** 마감일을 바꾼다. 이미 시작했으면 남은 작업의 목표일도 다시 잡는다 */
export const setDue = (day: string) => {
  state.project.dueAt = day ? new Date(`${day}T23:59:00`).toISOString() : ''
  if (day && !locked()) planDays()
}

const planDays = () => {
  const { tasks, works, days } = state.plan
  const rest = tasks.filter((t) => works[t.id].status !== 'done')
  Object.assign(days, targetDays(rest, Object.fromEntries(rest.map((t) => [t.id, works[t.id].doer])), todayText(), dueDay()))
}

export const assignAll = () => {
  state.plan.result = assignPlan(state.plan, state.members)
  applyToMembers(state.members, state.plan.tasks, state.plan.result)
}

export const startProject = () => {
  const { plan } = state
  if (!plan.result) return
  plan.works = startWorks(plan.tasks, plan.result)
  state.project.topics = toTopics(plan.tasks, plan.works)
  quest().startedAt = Date.now()
  planDays()
  note('프로젝트를 시작했어요')
  state.page = 'mine'
  openProject()
}

/** 최근 활동에 남긴다 */
const note = (what: string, taskId?: string, who = me().id) => {
  const task = state.plan.tasks.find((t) => t.id === taskId)?.title
  quest().log = [...quest().log, { at: Date.now(), who, what, task }].slice(-50)
}

/* ---------------- 결과물과 진척도 ---------------- */

const fileKey = (taskId: string) => `${state.current}/${taskId}`

/** 올린 파일의 내용 */
export const fileOf = (taskId: string) => getFile(fileKey(taskId))

/** 작업 상태를 목록과 캐릭터 상태창에 옮긴다 */
const refresh = () => {
  const { tasks, works, result } = state.plan
  if (!result || !quest().startedAt) return
  for (const t of allTasks()) {
    t.done = works[t.id].status === 'done'
    t.ownerId = works[t.id].doer
  }
  applyToMembers(state.members, tasks, result)
  for (const m of state.members) m.status = statusLine(m.id, tasks, works)
}

const attach = (taskId: string, by: string, file: File) => {
  const { works } = state.plan
  works[taskId] = submit(works[taskId], by, { name: file.name, size: file.size })
  void putFile(fileKey(taskId), file)
  const size = file.size < 1_000_000 ? `${Math.max(1, Math.round(file.size / 1000))}KB` : `${(file.size / 1_000_000).toFixed(1)}MB`
  state.files = [...state.files.filter((f) => f.id !== taskId), { id: taskId, name: file.name, byId: by, size, at: Date.now() }]
}

const detach = (taskId: string) => {
  void dropFile(fileKey(taskId))
  state.files = state.files.filter((f) => f.id !== taskId)
}

export const submitTask = (taskId: string, file: File) => {
  if (locked()) return
  attach(taskId, me().id, file)
  note('결과물을 올렸어요', taskId)
  refresh()
  emit()
}

/** 작업 하나의 상태를 규칙에 따라 바꾼다. 규칙에 어긋나면 fn이 오류를 던진다. what은 최근 활동에 남길 말 */
const change = (taskId: string, fn: (w: Work) => Work, what = '', who = me().id) => {
  if (locked()) return
  state.plan.works[taskId] = fn(state.plan.works[taskId])
  if (what) note(what, taskId, who)
  refresh()
  emit()
}

export const acceptTask = (taskId: string) => {
  change(taskId, (w) => accept(w, me().id, reviewers(taskId)), '결과물을 확인했어요')
  // 끝낸 사람이 3D 공간에서 기뻐한다
  if (state.plan.works[taskId].status === 'done') emotes.set(state.plan.works[taskId].doer, { text: DONE_TEXT, until: Date.now() + 4000 })
}

export const sendBackTask = (taskId: string, note: string) =>
  change(taskId, (w) => sendBack(w, me().id, reviewers(taskId), note), '다시 부탁했어요')

/* ---------------- 도움 요청 → 나서기 → 수락 · 거절 ---------------- */

export const askHelp = (taskId: string, text = '') => change(taskId, (w) => help.ask(w, me().id, text), '도움을 요청했어요')

export const closeHelp = (taskId: string) => change(taskId, (w) => help.close(w, me().id))

export const offerHelp = (taskId: string) => change(taskId, (w) => help.offer(w, me().id), '돕겠다고 했어요')

export const withdrawHelp = (taskId: string) => change(taskId, (w) => help.withdraw(w, me().id))

/** 수락하면 도와준 사람이 새 담당자가 되고, 끝냈을 때 점수와 경험치도 그 사람에게 간다 */
export const answerHelp = (taskId: string, helperId: string, yes: boolean) =>
  yes
    ? change(taskId, (w) => help.accept(w, me().id, helperId), '이어서 맡았어요', helperId)
    : change(taskId, (w) => help.decline(w, me().id, helperId))

/** 지금 맡고 있는 부담 점수 */
const burdenOf = (id: string): number => {
  const { tasks, works, result } = state.plan
  return tasks.reduce((a, t) => a + (works[t.id].doer === id ? (result?.points[t.id] ?? 0) : 0), 0)
}

/** 이 작업을 넘기면 남은 일로는 트로피 조건(내 몫의 절반)을 채울 수 없는지 */
export const losesTrophy = (taskId: string): boolean => {
  const { works, result } = state.plan
  const id = works[taskId].doer
  return burdenOf(id) - (result?.points[taskId] ?? 0) < contribution(id).assigned * TROPHY.share
}

/** 다른 팀원의 자리에서 본다. 한 화면으로 여러 사람 몫을 시연할 때 쓴다 */
export const lookAs = (id: string) => {
  for (const m of state.members) m.isMe = m.id === id
  state.host = id
  emit()
}

/* ---------------- 작업 추가 · 삭제 ---------------- */

export const addTask = (subId: string, title: string) => {
  const { plan } = state
  const topic = state.project.topics.find((t) => t.subs.some((s) => s.id === subId))
  const sub = topic?.subs.find((s) => s.id === subId)
  if (!topic || !sub || !title.trim() || !plan.result || locked()) return
  // 지금까지 맡은 점수가 가장 적은 사람에게
  const owner = state.members.reduce((a, b) => (burdenOf(b.id) < burdenOf(a.id) ? b : a)).id
  const id = uid('t')
  const hours = 2
  plan.tasks.push({
    id, topic: topic.title, sub: sub.title, title: title.trim(), role: sub.role, hours, after: [],
    doneWhen: ['결과물 파일', '이어받는 사람이 바로 쓸 수 있음'], evidence: '팀이 직접 추가함',
  })
  plan.result.owner[id] = owner
  plan.result.points[id] = hours
  plan.works[id] = { status: 'todo', doer: owner }
  plan.days[id] = dueDay()
  sub.tasks.push({ id, title: title.trim(), done: false, hours, ownerId: owner })
  refresh()
  emit()
}

export const removeTask = (taskId: string) => {
  if (locked()) return
  const { plan } = state
  for (const sub of state.project.topics.flatMap((t) => t.subs)) sub.tasks = sub.tasks.filter((t) => t.id !== taskId)
  plan.tasks = plan.tasks
    .filter((t) => t.id !== taskId)
    .map((t) => ({ ...t, after: t.after.filter((id) => id !== taskId) }))
  delete plan.works[taskId]
  delete plan.days[taskId]
  detach(taskId)
  refresh()
  emit()
}

export const setDay = (taskId: string, day: string) => {
  if (locked() || !day) return
  state.plan.days[taskId] = day
  emit()
}

export const addSubTopic = (topicId: string, title: string, role: RoleKey) => {
  const topic = state.project.topics.find((t) => t.id === topicId)
  if (!topic || !title.trim() || locked()) return
  topic.subs.push({ id: uid('s'), title: title.trim(), role, tasks: [] })
  emit()
}

export const addTopic = (title: string) => {
  if (!title.trim() || locked()) return
  const topic: Topic = { id: uid('g'), title: title.trim(), subs: [] }
  state.project.topics.push(topic)
  emit()
}

export const say = (text: string) => {
  if (!text.trim()) return
  state.chat.push({ id: uid('c'), authorId: me().id, text: text.trim(), at: Date.now() })
  emit()
}

export const setStatus = (text: string) => {
  me().status = text
  emit()
}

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

/* ---------------- 프로젝트 마치기와 트로피 ---------------- */

/** 이 사람이 트로피 조건을 하나하나 채웠는지 */
export const trophyStatus = (id = me().id) => {
  const { assigned, finished } = contribution(id)
  return trophyChecks({
    people: state.members.length, tasks: state.plan.tasks.length, progress: overallProgress(), assigned, finished,
  })
}

export const winners = (): Member[] => state.members.filter((m) => trophyStatus(m.id).every((c) => c.ok))

/** 모든 작업이 끝난 프로젝트를 마친다. 조건을 채운 사람만 트로피와 완주 보너스를 받는다 */
export const finishProject = (title: string) => {
  const q = quest()
  if (locked() || overallProgress() < 1 - 1e-9) return
  const name = (title.trim() || q.project.name).slice(0, TITLE_MAX)
  const won = winners()
  for (const m of state.members) {
    const p = profileOf(m.id)
    p.xp += contribution(m.id).finished * XP_PER_POINT + (won.includes(m) ? FINISH_BONUS : 0)
    if (won.includes(m)) p.trophies.push({ id: q.id, title: name, project: q.project.name, at: Date.now() })
  }
  note('프로젝트를 마쳤어요')
  q.finishedAt = Date.now()
  emit()
}

export const renameTrophy = (id: string, title: string) => {
  const t = profileOf(me().id).trophies.find((x) => x.id === id)
  if (t && title.trim()) t.title = title.trim().slice(0, TITLE_MAX)
  emit()
}

/* ---------------- 경험치 · 레벨 · 캐릭터 · 방 ---------------- */

export const profileOf = (id: string): Profile => (state.profiles[id] ??= newProfile())

/** 끝난 프로젝트에서 쌓은 것에, 진행 중인 프로젝트에서 확인까지 끝낸 작업을 더한다 */
export const growthOf = (id: string) => {
  const p = profileOf(id)
  const now = state.quests.filter((q) => !q.finishedAt).reduce((a, q) => a + contributionIn(q, id).finished, 0)
  const xp = Math.round(p.xp + now * XP_PER_POINT)
  return { xp, ...levelOf(xp) }
}

export const canUse = (itemId: string, id = me().id): boolean => {
  const item = itemById(itemId)
  return !!item && isOpen(item, growthOf(id).level, profileOf(id).trophies.length)
}

/** 아직 확인하지 않은 레벨업 소식 */
export const levelNews = (): { level: number; items: Item[] } | null => {
  const { level } = growthOf(me().id)
  const { seen } = profileOf(me().id)
  return level > seen ? { level, items: openedBetween(seen, level) } : null
}

export const closeNews = () => {
  profileOf(me().id).seen = growthOf(me().id).level
  emit()
}

/** 걸치거나, 이미 걸친 것이면 벗는다 */
export const wear = (itemId: string) => {
  const item = itemById(itemId)
  if (!item || item.kind === 'power' || item.kind === 'furniture' || !canUse(itemId)) return
  const slot: Slot = item.kind
  const p = profileOf(me().id)
  p.wear[slot] = slot !== 'suit' && p.wear[slot] === itemId ? undefined : itemId
  // 옷을 고르면 파츠로 꾸민 차림은 벗는다. 발밑 고리 색과 이름표 장식은 그대로 둔다
  if (slot === 'suit') p.doll = undefined
  emit()
}

/** 내 캐릭터를 카탈로그 파츠로 꾸민 차림으로 바꾼다. 빈 목록이면 원래 옷으로 돌아간다 */
export const dress = (ids: string[]) => {
  profileOf(me().id).doll = ids.length ? ids : undefined
  emit()
}

/** 입고 있는 옷. 고르지 않았으면 팀원 순서대로 기본 옷을 입는다 */
export const suitOf = (id: string): string =>
  profileOf(id).wear.suit ?? BASE_SUITS[Math.max(0, state.members.findIndex((m) => m.id === id)) % BASE_SUITS.length]

/** 이 사람이 지금 보여 줄 그림 이름. 꾸민 차림이면 doll:…, 아니면 옷 id (scene/people.ts가 읽는다) */
export const lookFor = (id: string): string => lookOf(suitOf(id), profileOf(id).doll)

/** 이름표 앞에 붙는 그림 글자 */
export const badgeOf = (id: string): string => itemById(profileOf(id).wear.badge ?? '')?.name.split(' ')[0] ?? ''

export const roomSizeOf = (id: string): Size => roomSize(canUse('bigroom', id))

/** 방에 놓을 수 있는 것: 열린 가구와 받은 트로피 */
export const belongings = (id = me().id): { id: string; name: string }[] => [
  ...ITEMS.filter((i) => i.kind === 'furniture' && canUse(i.id, id)).map((i) => ({ id: i.id, name: i.name })),
  ...profileOf(id).trophies.map((t) => ({ id: `trophy:${t.id}`, name: `🏆 ${t.title}` })),
]

export const placeItem = (itemId: string, x: number, z: number) => {
  if (!belongings().some((b) => b.id === itemId)) return
  const p = profileOf(me().id)
  p.room = putItem(p.room, itemId, x, z, roomSizeOf(me().id))
  emit()
}

export const rotateItem = (itemId: string) => {
  const p = profileOf(me().id)
  p.room = turnItem(p.room, itemId)
  emit()
}

export const removeItem = (itemId: string) => {
  const p = profileOf(me().id)
  p.room = takeItem(p.room, itemId)
  emit()
}

/** 머리 위에 잠깐 띄우는 감정 표현. 저장하지 않는다 */
export const EMOTES = ['👋', '👏', '❤️', '☕']
/** 작업이 확인까지 끝났을 때 끝낸 사람 머리 위에 잠깐 뜬다 */
export const DONE_TEXT = '⭐ 작업 완료'
export const emotes = new Map<string, { text: string; until: number }>()

export const emote = (text: string) => {
  if (canUse('emote')) emotes.set(me().id, { text, until: Date.now() + 3000 })
}

/* ---------------- 처음 상태로 ---------------- */

/** 저장한 것을 지우고 새로 연다. 처음 온 것과 같아서 시연용 프로젝트가 다시 채워진다 */
export const resetAll = async () => {
  await wipe()
  location.reload()
}

/** 프로젝트도 기록도 없는 상태로 시작한다 */
export const startEmpty = () => {
  state.quests = [newQuest()]
  state.current = state.quests[0].id
  state.members = mockMembers()
  state.profiles = mockProfiles()
  goHome()
}
