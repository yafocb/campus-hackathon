import { parseBrief } from '../domain/brief.js'
import { dayKey, daysBetween } from '../domain/dates.js'
import { acceptOffer, askHelp, closeHelp, declineOffer, offerHelp, withdrawOffer } from '../domain/help.js'
import {
  DEFAULT_SUITS,
  TROPHY_RULE,
  TROPHY_TITLE_MAX,
  TROPHY_XP,
  UNLOCKS,
  XP_PER_POINT,
  isUnlocked,
  levelFrom,
  newProfile,
  trophyChecks,
  unlockById,
  unlockedBetween,
} from '../domain/levels.js'
import { newPlan, solvePlan } from '../domain/plan.js'
import { placeItem, removeItem, roomSize, turnItem } from '../domain/room.js'
import { planDays } from '../domain/schedule.js'
import { applyRoles, topicsFrom } from '../domain/topics.js'
import {
  confirmWork,
  contribution,
  newWorks,
  reviewersOf,
  sendBackWork,
  statusLine,
  submitWork,
} from '../domain/works.js'
import { worldOf } from '../domain/worlds.js'
import { extras, recordChange, recordUpload } from './extras.ts'
import { demoMembers, demoProfiles, demoProject } from './seed.js'
import { clearSaved, dropFile, getFile, loadSaved, persist, putFile, saveHealth } from './storage.js'

export const listeners = new Set()

export const uid = (n) => n + Math.random().toString(36).slice(2, 8)

export const newQuest = () => ({
  id: uid('q'),
  mode: 'ai',
  project: { ...demoProject(), dueAt: '', topics: [] },
  plan: newPlan(),
  chat: [
    {
      id: 'c1',
      authorId: 'm2',
      text: '작업실 들어왔어요. 저는 먼저 레퍼런스부터 모을게요',
      at: Date.now() - 1e3 * 60 * 12,
    },
    {
      id: 'c2',
      authorId: 'm3',
      text: '결과물은 자료실에 올려두면 각자 받아가는 걸로 🙆',
      at: Date.now() - 1e3 * 60 * 6,
    },
  ],
  files: [],
  log: [],
})

export const saved = loadSaved()

export const firstQuest = newQuest()

export const isFirstVisit = !saved

export const quest = () => state.quests.find((n) => n.id === state.current) ?? state.quests[0]

export const state = {
  screen: 'home',
  page: 'mine',
  place: 'office',
  host: 'm1',
  panel: null,
  view: 0,
  quests: saved?.quests ?? [firstQuest],
  current: saved?.current ?? firstQuest.id,
  members: saved?.members ?? demoMembers(),
  profiles: saved?.profiles ?? demoProfiles(),
  get mode() {
    return quest().mode
  },
  set mode(n) {
    quest().mode = n
  },
  get project() {
    return quest().project
  },
  set project(n) {
    quest().project = n
  },
  get plan() {
    return quest().plan
  },
  set plan(n) {
    quest().plan = n
  },
  get chat() {
    return quest().chat
  },
  set chat(n) {
    quest().chat = n
  },
  get files() {
    return quest().files
  },
  set files(n) {
    quest().files = n
  },
}

export const subscribe = (n) => {
  listeners.add(n)
  return () => listeners.delete(n)
}

export let batching = false

/** 화면은 그대로 두고 저장만 한다 (글을 입력하는 동안) */
export const saveQuietly = () => {
  const { quests, current, members, profiles } = state
  const before = saveHealth.failed
  persist({ quests, current, members, profiles })
  return before !== saveHealth.failed
}

export const commit = () => {
  if (batching) return
  saveQuietly()
  listeners.forEach((s) => s(state))
}

export const batch = (n) => {
  batching = true
  try {
    return n()
  } finally {
    batching = false
    commit()
  }
}

export const me = () => state.members.find((n) => n.isMe) ?? state.members[0]

export const memberById = (n) => state.members.find((e) => e.id === n)

export const startedQuests = () => state.quests.filter((n) => n.startedAt)

export const isLocked = () => !quest().startedAt || !!quest().finishedAt

export const tasksOf = (n) => n.project.topics.flatMap((e) => e.subs.flatMap((t) => t.tasks))

export const allTasks = () => tasksOf(quest())

export const progressOf = (n = quest()) => {
  const e = tasksOf(n)
  const t = e.reduce((i, s) => i + s.hours, 0)
  return t ? e.filter((i) => i.done).reduce((i, s) => i + s.hours, 0) / t : 0
}

export const subProgress = (n) => {
  const e = state.project.topics.flatMap((i) => i.subs).find((i) => i.id === n)
  const t = e?.tasks.reduce((i, s) => i + s.hours, 0) ?? 0
  return !e || !t ? 0 : e.tasks.filter((i) => i.done).reduce((i, s) => i + s.hours, 0) / t
}

export const memberProgress = (n) => {
  const e = allTasks().filter((t) => t.ownerId === n)
  return { done: e.filter((t) => t.done).length, total: e.length }
}

export const contributionIn = (n, e) => {
  const { tasks: t, works: i, result: s } = n.plan
  return s && n.startedAt ? contribution(e, t, i, s) : { assigned: 0, finished: 0, helped: 0, passed: 0 }
}

export const contributionOf = (n) => contributionIn(quest(), n)

export const reviewersFor = (n, e = quest()) => {
  const { tasks: t, works: i } = e.plan
  const s = t.find((r) => r.id === n)
  return s ? reviewersOf(s, t, i, state.members) : []
}

export const blockersOf = (n, e = quest()) => {
  const { tasks: t, works: i } = e.plan
  const s = t.find((a) => a.id === n)?.after ?? []
  return t.filter((a) => s.includes(a.id) && i[a.id].status !== 'done').map((a) => a.title)
}

export const isLate = (n, e = quest()) => {
  const { works: t, days: i } = e.plan
  return t[n].status !== 'done' && !!i[n] && i[n] < dayKey()
}

export const dueDay = (n = quest()) => (n.project.dueAt ? dayKey(new Date(n.project.dueAt)) : '')

export const daysLeft = (n = quest()) => (dueDay(n) ? daysBetween(dueDay(n), dayKey()) : 0)

export const openQuests = () => state.quests.filter((n) => n.startedAt && !n.finishedAt)

export const inboxOf = (n = me().id) => {
  const e = openQuests().flatMap((i) =>
    i.plan.tasks.flatMap((s) => {
      const r = i.plan.works[s.id]
      return r.status === 'submitted'
        ? reviewersFor(s.id, i).includes(n)
          ? [{ kind: 'review', quest: i, task: s, who: r.doer }]
          : []
        : r.help
          ? r.doer === n
            ? r.help.offers.map((a) => ({ kind: 'offer', quest: i, task: s, who: a }))
            : [...r.help.offers, ...r.help.declined].includes(n)
              ? []
              : [{ kind: 'help', quest: i, task: s, who: r.doer }]
          : []
    }),
  )
  const t = ['offer', 'review', 'help']
  return e.sort((i, s) => t.indexOf(i.kind) - t.indexOf(s.kind))
}

export const todoOf = (n = me().id) =>
  openQuests()
    .flatMap((e) =>
      e.plan.tasks
        .filter((t) => e.plan.works[t.id].doer === n && e.plan.works[t.id].status === 'todo')
        .map((t) => ({ quest: e, task: t, day: e.plan.days[t.id] ?? '', waiting: blockersOf(t.id, e) })),
    )
    .sort((e, t) => +!!e.waiting.length - +!!t.waiting.length || e.day.localeCompare(t.day))

export const recentLog = (n) =>
  startedQuests()
    .flatMap((e) => [...e.log].reverse().map((t) => ({ ...t, quest: e })))
    .sort((e, t) => t.at - e.at)
    .slice(0, n)

export const go = (n) => {
  state.screen = n
  commit()
}

export const pickDraft = () => {
  let n = state.quests.find((e) => !e.startedAt)
  if (!n) {
    state.quests.push((n = newQuest()))
    for (const e of state.members) {
      e.relief = undefined
    }
  }
  state.current = n.id
}

export const newProject = () => {
  pickDraft()
  go('landing')
}

export const goHome = () => {
  if (!quest().startedAt) {
    state.current = startedQuests().at(-1)?.id ?? state.current
  }
  refresh()
  go('home')
}

export const openProject = (n = state.current) => {
  state.current = n
  refresh()
  go('project')
}

export const deleteProject = () => {
  for (const e of [...state.files, ...extras().materials]) {
    dropFile(fileKey(e.id))
  }
  const n = state.quests.filter((e) => e.id !== state.current)
  state.quests = n.length ? n : [newQuest()]
  state.current = (startedQuests().at(-1) ?? state.quests[0]).id
  goHome()
}

export const enterSpace = (n = quest().startedAt ? 'office' : 'room', e = me().id) => {
  if (state.screen !== 'workspace') {
    state.screen
  }
  if (state.screen !== 'workspace' || state.place !== n) {
    state.panel = null
  }
  state.place = n
  state.host = e
  go('workspace')
}

export const switchQuest = (n) => {
  state.current = n
  refresh()
  commit()
}

export const currentWorld = () => worldOf(state.place === 'room' ? profileOf(state.host).world : state.project.world)

export const setOfficeWorld = (n) => {
  state.project.world = n
  commit()
}

export const setRoomWorld = (n) => {
  profileOf(me().id).world = n
  commit()
}

export const readBrief = (n) => {
  const e = parseBrief(n)
  state.plan = newPlan(e)
  setDueDay(e.dueOn ?? '')
}

export const setDueDay = (n) => {
  state.project.dueAt = n ? new Date(`${n}T23:59:00`).toISOString() : ''
  if (n && !isLocked()) {
    replanDays()
  }
}

export const replanDays = () => {
  const { tasks: n, works: e, days: t } = state.plan
  const i = n.filter((s) => e[s.id].status !== 'done')
  Object.assign(t, planDays(i, Object.fromEntries(i.map((s) => [s.id, e[s.id].doer])), dayKey(), dueDay()))
}

export const assignRoles = () => {
  state.plan.result = solvePlan(state.plan, state.members)
  applyRoles(state.members, state.plan.tasks, state.plan.result)
}

export const startProject = () => {
  const { plan: n } = state
  if (n.result) {
    n.works = newWorks(n.tasks, n.result)
    state.project.topics = topicsFrom(n.tasks, n.works)
    quest().startedAt = Date.now()
    replanDays()
    addLog('프로젝트를 시작했어요')
    state.page = 'mine'
    openProject()
  }
}

export const addLog = (n, e, t = me().id) => {
  const i = state.plan.tasks.find((r) => r.id === e)?.title
  quest().log = [...quest().log, { at: Date.now(), who: t, what: n, task: i }].slice(-50)
}

export const fileKey = (n) => `${state.current}/${n}`

export const readFile = (n) => getFile(fileKey(n))

export const refresh = () => {
  const { tasks: n, works: e, result: t } = state.plan
  if (!(!t || !quest().startedAt)) {
    for (const i of allTasks()) {
      i.done = e[i.id].status === 'done'
      i.ownerId = e[i.id].doer
    }
    applyRoles(state.members, n, t)
    for (const i of state.members) {
      i.status = statusLine(i.id, n, e)
    }
  }
}

/** 업무 이름 (이력에 남긴다) */
export const titleOf = (id) => state.plan.tasks.find((t) => t.id === id)?.title ?? ''

export const attachFile = (n, e, t) => {
  const { works: i } = state.plan
  i[n] = submitWork(i[n], e, { name: t.name, size: t.size })
  putFile(fileKey(n), t).then(() => saveHealth.files && commit())
  const s = t.size < 1e6 ? `${Math.max(1, Math.round(t.size / 1e3))}KB` : `${(t.size / 1e6).toFixed(1)}MB`
  state.files = [...state.files.filter((r) => r.id !== n), { id: n, name: t.name, byId: e, size: s, at: Date.now() }]
  const title = titleOf(n)
  recordUpload({ taskId: n, task: title, name: t.name, size: s, by: e })
  recordChange(n, title, 'submit', `결과물 올림: ${t.name}`, e)
}

export const detachFile = (n) => {
  dropFile(fileKey(n))
  state.files = state.files.filter((e) => e.id !== n)
}

export const submitResult = (n, e) => {
  if (!isLocked()) {
    attachFile(n, me().id, e)
    addLog('결과물을 올렸어요', n)
    refresh()
    commit()
  }
}

/** 상태·담당자·도움 요청이 바뀐 만큼 이력을 남긴다 */
const recordWork = (id, before, after, who) => {
  const task = titleOf(id)
  const name = (m) => memberById(m)?.name ?? '?'
  if (before.doer !== after.doer) recordChange(id, task, 'doer', `담당자 ${name(before.doer)} → ${name(after.doer)}`, who)
  if (before.status === 'submitted' && after.status === 'done') recordChange(id, task, 'confirm', '검토 완료', who)
  if (before.status === 'submitted' && after.status === 'todo') recordChange(id, task, 'fix', `다시 부탁: ${after.note}`, who)
  if (!before.help && after.help) recordChange(id, task, 'help', after.help.note ? `도움 요청: ${after.help.note}` : '도움 요청', who)
}

/** 팀이 의논해서 담당자를 바꾼다. 아직 결과물이 올라오지 않은 업무만 바꿀 수 있다. */
export const reassignTask = (id, to) => {
  const work = state.plan.works[id]
  if (isLocked() || !work || work.status !== 'todo' || work.doer === to || !memberById(to)) return false
  changeWork(id, (w) => ({ ...w, doer: to, help: undefined }), '담당자를 바꿨어요')
  return true
}

export const changeWork = (n, e, t = '', i = me().id) => {
  if (!isLocked()) {
    const before = state.plan.works[n]
    state.plan.works[n] = e(before)
    recordWork(n, before, state.plan.works[n], i)
    if (t) {
      addLog(t, n, i)
    }
    refresh()
    commit()
  }
}

export const confirmResult = (n) => {
  changeWork(n, (e) => confirmWork(e, me().id, reviewersFor(n)), '결과물을 확인했어요')
  if (state.plan.works[n].status === 'done') {
    bubbles.set(state.plan.works[n].doer, { text: DONE_BUBBLE, until: Date.now() + 4e3 })
  }
}

export const requestFix = (n, e) =>
  changeWork(n, (t) => sendBackWork(t, me().id, reviewersFor(n), e), '다시 부탁했어요')

export const requestHelp = (n, e = '') => changeWork(n, (t) => askHelp(t, me().id, e), '도움을 요청했어요')

export const cancelHelp = (n) => changeWork(n, (e) => closeHelp(e, me().id))

export const offerToHelp = (n) => changeWork(n, (e) => offerHelp(e, me().id), '돕겠다고 했어요')

export const cancelOffer = (n) => changeWork(n, (e) => withdrawOffer(e, me().id))

export const answerOffer = (n, e, t) =>
  t
    ? changeWork(n, (i) => acceptOffer(i, me().id, e), '이어서 맡았어요', e)
    : changeWork(n, (i) => declineOffer(i, me().id, e))

export const pointsHeld = (n) => {
  const { tasks: e, works: t, result: i } = state.plan
  return e.reduce((s, r) => s + (t[r.id].doer === n ? (i?.points[r.id] ?? 0) : 0), 0)
}

export const losesTrophyIf = (n) => {
  const { works: e, result: t } = state.plan
  const i = e[n].doer
  return pointsHeld(i) - (t?.points[n] ?? 0) < contributionOf(i).assigned * TROPHY_RULE.share
}

export const lookAs = (n) => {
  for (const e of state.members) {
    e.isMe = e.id === n
  }
  state.host = n
  commit()
}

/** 업무를 추가한다. 담당자를 고르지 않으면 몫이 가장 적은 사람이 맡는다. */
export const addTask = (n, e, { to, day, hours } = {}) => {
  const { plan: t } = state
  const i = state.project.topics.find((f) => f.subs.some((l) => l.id === n))
  const s = i?.subs.find((f) => f.id === n)
  if (!i || !s || !e.trim() || !t.result || isLocked()) return
  const r = (memberById(to) ?? state.members.reduce((f, l) => (pointsHeld(l.id) < pointsHeld(f.id) ? l : f))).id
  const a = uid('t')
  const o = Math.min(40, Math.max(0.5, Number(hours) || 2))
  t.tasks.push({
    id: a,
    topic: i.title,
    sub: s.title,
    title: e.trim(),
    role: s.role,
    hours: o,
    after: [],
    doneWhen: ['결과물 파일', '이어받는 사람이 바로 쓸 수 있음'],
    evidence: '팀이 직접 추가함',
  })
  t.result.owner[a] = r
  t.result.points[a] = o
  t.works[a] = { status: 'todo', doer: r }
  t.days[a] = day || dueDay()
  s.tasks.push({ id: a, title: e.trim(), done: false, hours: o, ownerId: r })
  recordChange(a, e.trim(), 'add', `업무 추가 · 담당 ${memberById(r)?.name ?? ''}`)
  refresh()
  commit()
  return a
}

export const removeTask = (n) => {
  if (isLocked()) return
  recordChange(n, titleOf(n), 'remove', '업무 삭제')
  const { plan: e } = state
  for (const t of state.project.topics.flatMap((i) => i.subs)) {
    t.tasks = t.tasks.filter((i) => i.id !== n)
  }
  e.tasks = e.tasks.filter((t) => t.id !== n).map((t) => ({ ...t, after: t.after.filter((i) => i !== n) }))
  delete e.works[n]
  delete e.days[n]
  detachFile(n)
  refresh()
  commit()
}

export const setTaskDay = (n, e) => {
  if (!(isLocked() || !e)) {
    const before = state.plan.days[n]
    if (before === e) return
    state.plan.days[n] = e
    recordChange(n, titleOf(n), 'day', `목표일 ${before || '없음'} → ${e}`)
    commit()
  }
}

export const addSubTopic = (n, e, t) => {
  const i = state.project.topics.find((s) => s.id === n)
  if (!(!i || !e.trim() || isLocked())) {
    i.subs.push({ id: uid('s'), title: e.trim(), role: t, tasks: [] })
    commit()
  }
}

export const addTopic = (n) => {
  if (!n.trim() || isLocked()) return
  const e = { id: uid('g'), title: n.trim(), subs: [] }
  state.project.topics.push(e)
  commit()
}

export const sendChat = (n) => {
  if (n.trim()) {
    state.chat.push({ id: uid('c'), authorId: me().id, text: n.trim(), at: Date.now() })
    commit()
  }
}

export const setStatus = (n) => {
  me().status = n
  commit()
}

export const VIEW_NAMES = ['기본', '가까이', '전체']

export const nextView = () => {
  state.view = (state.view + 1) % VIEW_NAMES.length
  commit()
}

export const togglePanel = (n) => {
  state.panel = state.panel === n ? null : n
  commit()
}

export const trophyChecksFor = (n = me().id) => {
  const { assigned: e, finished: t } = contributionOf(n)
  return trophyChecks({
    people: state.members.length,
    tasks: state.plan.tasks.length,
    progress: progressOf(),
    assigned: e,
    finished: t,
  })
}

export const trophyMembers = () => state.members.filter((n) => trophyChecksFor(n.id).every((e) => e.ok))

export const finishProject = (n) => {
  const e = quest()
  if (isLocked() || progressOf() < 1 - 1e-9) return
  const t = (n.trim() || e.project.name).slice(0, TROPHY_TITLE_MAX)
  const i = trophyMembers()
  for (const s of state.members) {
    const r = profileOf(s.id)
    r.xp += contributionOf(s.id).finished * XP_PER_POINT + (i.includes(s) ? TROPHY_XP : 0)
    if (i.includes(s)) {
      r.trophies.push({ id: e.id, title: t, project: e.project.name, at: Date.now() })
    }
  }
  addLog('프로젝트를 마쳤어요')
  e.finishedAt = Date.now()
  commit()
}

export const renameTrophy = (n, e) => {
  const t = profileOf(me().id).trophies.find((i) => i.id === n)
  if (t && e.trim()) {
    t.title = e.trim().slice(0, TROPHY_TITLE_MAX)
  }
  commit()
}

export const profileOf = (n) => {
  var e
  return (e = state.profiles)[n] ?? (e[n] = newProfile())
}

export const levelOf = (n) => {
  const e = profileOf(n)
  const t = state.quests.filter((s) => !s.finishedAt).reduce((s, r) => s + contributionIn(r, n).finished, 0)
  const i = Math.round(e.xp + t * XP_PER_POINT)
  return { xp: i, ...levelFrom(i) }
}

export const hasUnlock = (n, e = me().id) => {
  const t = unlockById(n)
  return !!t && isUnlocked(t, levelOf(e).level, profileOf(e).trophies.length)
}

export const newLevel = () => {
  const { level: n } = levelOf(me().id)
  const { seen: e } = profileOf(me().id)
  return n > e ? { level: n, items: unlockedBetween(e, n) } : null
}

export const acknowledgeLevel = () => {
  profileOf(me().id).seen = levelOf(me().id).level
  commit()
}

export const wear = (n) => {
  const e = unlockById(n)
  if (!e || e.kind === 'power' || e.kind === 'furniture' || !hasUnlock(n)) return
  const t = e.kind
  const i = profileOf(me().id)
  i.wear[t] = t !== 'suit' && i.wear[t] === n ? undefined : n
  commit()
}

export const suitOf = (n) =>
  profileOf(n).wear.suit ??
  DEFAULT_SUITS[
    Math.max(
      0,
      state.members.findIndex((e) => e.id === n),
    ) % DEFAULT_SUITS.length
  ]

export const badgeOf = (n) => {
  return unlockById(profileOf(n).wear.badge ?? '')?.name.split(' ')[0] ?? ''
}

export const roomSizeOf = (n) => roomSize(hasUnlock('bigroom', n))

export const furnitureOf = (n = me().id) => [
  ...UNLOCKS.filter((e) => e.kind === 'furniture' && hasUnlock(e.id, n)).map((e) => ({ id: e.id, name: e.name })),
  ...profileOf(n).trophies.map((e) => ({ id: `trophy:${e.id}`, name: `🏆 ${e.title}` })),
]

export const putItem = (n, e, t) => {
  if (!furnitureOf().some((s) => s.id === n)) return
  const i = profileOf(me().id)
  i.room = placeItem(i.room, n, e, t, roomSizeOf(me().id))
  commit()
}

export const rotateItem = (n) => {
  const e = profileOf(me().id)
  e.room = turnItem(e.room, n)
  commit()
}

export const takeItem = (n) => {
  const e = profileOf(me().id)
  e.room = removeItem(e.room, n)
  commit()
}

export const EMOTES = ['👋', '👏', '❤️', '☕']

export const DONE_BUBBLE = '⭐ 작업 완료'

export const bubbles = new Map()

export const emote = (n) => {
  if (hasUnlock('emote')) {
    bubbles.set(me().id, { text: n, until: Date.now() + 3e3 })
  }
}

export const resetDemo = async () => {
  await clearSaved()
  location.reload()
}

export const startEmpty = () => {
  state.quests = [newQuest()]
  state.current = state.quests[0].id
  state.members = demoMembers()
  state.profiles = demoProfiles()
  goHome()
}
