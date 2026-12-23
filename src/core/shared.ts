import type { Member, Quest } from '../state/types'
import { fillTopics } from './adapter'
import type { Profile } from './growth'
import { release } from './help'
import { isDict, merge3, same } from './merge'
import { dropTask } from './plan'
import { isLink, newWork, type Work } from './progress'

/**
 * 여러 창과 여러 기기가 같은 프로젝트를 쓸 때의 규칙. 화면도 서버도 모르는 계산만 있다.
 * 합치는 법은 merge.ts에 있고, 여기에는 이 앱의 약속(사람, 자리, 작업, 제안)이 있다.
 */

/* ---------------- 초대 코드와 사람 ---------------- */

/** 헷갈리는 글자(0과 O, 1과 I·L)는 뺐다. api/room.js도 같은 글자만 받는다 */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6

export const newCode = (): string =>
  [...crypto.getRandomValues(new Uint32Array(CODE_LENGTH))].map((n) => LETTERS[n % LETTERS.length]).join('')

/** 적은 글이나 붙여 넣은 초대 링크에서 코드를 읽는다. 코드가 아니면 빈 글자 */
export const readCode = (text: string): string => {
  const code = (/[?&]join=([^&#\s]+)/.exec(text)?.[1] ?? text).replace(/[\s-]/g, '').toUpperCase()
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : ''
}

const REAL = 'u-'
export const newPersonId = (): string => REAL + [...crypto.getRandomValues(new Uint8Array(6))].map((n) => n.toString(16).padStart(2, '0')).join('')

/** 자기 기기로 들어온 진짜 팀원인지. 가상 팀원은 누구나 대신 움직여 볼 수 있지만 진짜 팀원은 그럴 수 없다 */
export const isReal = (id: string): boolean => id.startsWith(REAL)

/** 서버에 올리는 결과물 파일의 이름. 올린 때로 붙여서, 두 기기의 기록을 합쳐 순서가 바뀌어도 어긋나지 않는다 */
export const fileName = (taskId: string, at: number): string => `${taskId}-${Math.round(at)}`

/** 사람이 적은 글. 우연히 id와 같은 글자여도 바꾸지 않고, 화면에서는 늘 esc()를 거친다. 글을 담는 칸을 새로 만들면 여기에 더한다 */
const WORDS = new Set([
  'text', 'title', 'name', 'what', 'why', 'own', 'note', 'notes', 'memo', 'where', 'link', 'brief', 'evidence', 'doneWhen', 'missing', 'warnings',
  'task', 'topic', 'sub', 'project', 'strengths', 'weaknesses', 'comment', 'reason', 'desc', 'summary', 'answer', 'label', 'place',
])

const isWords = (key: string, v: unknown): boolean => WORDS.has(key) && [v].flat().every((x) => typeof x === 'string')

/** 사람의 id를 바꾼다. 값과 칸 이름에 나오는 곳을 모두 그 자리에서 고친다 */
export const renameIn = (node: unknown, from: string, to: string): void => {
  if (Array.isArray(node)) node.forEach((x, i) => (x === from ? (node[i] = to) : renameIn(x, from, to)))
  if (!isDict(node)) return
  for (const [k, v] of Object.entries(node)) {
    if (isWords(k, v)) continue
    if (v === from) node[k] = to
    else renameIn(v, from, to)
    if (k !== from) continue
    node[to] = node[k]
    delete node[k]
  }
}

/* ---------------- 함께 고치는 묶음 ---------------- */

/** 지금 연 프로젝트에 따라 기기마다 다시 계산하는 것과, 본인만 보는 설문 답은 보내지 않는다 */
type Person = Omit<Member, 'isMe' | 'role' | 'bonus' | 'status' | 'quiz'>

/** 서버에 올려 함께 고치는 묶음: 프로젝트 하나와 그 팀원. 사람은 순서가 없어서 기기마다 목록이 달라도 같은 내용이면 같다 */
export interface Pack {
  quest: Quest
  people: Record<string, Person>
  profiles: Record<string, Profile>
}

/** 서버와 마지막으로 맞춘 것. base와 견주면 그 뒤로 이 기기에서 바꾼 것을 알 수 있다 */
export interface Room {
  /** 서버에 있는 판의 번호. 0이면 아직(또는 이제) 서버에 없다 */
  v: number
  base: Pack
  /** 팀이 지우기로 해서 이 기기에서는 뺀 프로젝트의 마지막 모습. 다른 기기에 알리고 나면 지운다 */
  last?: Quest
}

/** 이 브라우저에 저장하는 것 전부. 첫 사람이 이 기기의 주인이다 */
export interface Saved {
  quests: Quest[]
  current: string
  people: Member[]
  profiles: Record<string, Profile>
  /** 처음 상태로 되돌린 때. 큰 쪽이 나중이라, 되돌린 것을 다른 창이 옛 내용으로 되살리지 않는다 */
  era?: number
  /** 초대 코드 → 서버와 맞춘 것 */
  rooms?: Record<string, Room>
}

const copy = <T>(x: T): T => structuredClone(x)

const personOf = ({ isMe: _, role: _r, bonus: _b, status: _s, quiz: _q, ...rest }: Member): Person => rest

/** 지금 팀원과 중간에 나간 사람. 나간 사람도 끝낸 일과 이름은 남아야 한다 */
const crewOf = (q: Quest): string[] => [...q.team, ...(q.gone ?? []).map((g) => g.id)]

/** 저장한 것에서 프로젝트 하나와 그 팀원을 꺼낸다 */
export const pickPack = (s: Pick<Saved, 'quests' | 'people' | 'profiles'>, questId: string): Pack | undefined => {
  const quest = s.quests.find((q) => q.id === questId)
  if (!quest) return undefined
  const team = s.people.filter((p) => crewOf(quest).includes(p.id))
  return copy({
    quest,
    people: Object.fromEntries(team.map((p) => [p.id, personOf(p)])),
    profiles: Object.fromEntries(team.flatMap((p) => (s.profiles[p.id] ? [[p.id, s.profiles[p.id]]] : []))),
  })
}

/** 묶음을 저장한 것에 넣는다. 처음 보는 사람은 뒤에 더해서, 이 기기의 주인은 늘 첫 사람으로 남는다 */
export const putPack = (s: Saved, pack: Pack): void => {
  const { quest, people, profiles } = copy(pack)
  const i = s.quests.findIndex((q) => q.id === quest.id)
  if (i < 0) s.quests.push(quest)
  else s.quests[i] = quest
  for (const p of Object.values(people)) {
    const known = s.people.find((x) => x.id === p.id)
    if (known) Object.assign(known, { relief: undefined }, p)
    else s.people.push({ ...p, bonus: 0, status: '' })
  }
  Object.assign(s.profiles, profiles)
}

/* ---------------- 자리 ---------------- */

/** 들어온 사람. 가상 팀원의 자리면 그 사람이 하던 일을 이어받는다 */
const enter = (pack: Pack, me: Member, profile: Profile, what: string, now: number) => {
  pack.people[me.id] = personOf(me)
  pack.profiles[me.id] = profile
  // 나갔던 사람이 돌아오면 나간 사람에서 뺀다. 두 곳에 다 있으면 마칠 때 경험치를 두 번 받는다
  if (pack.quest.gone) pack.quest.gone = pack.quest.gone.filter((g) => g.id !== me.id)
  pack.quest.log.push({ at: now, who: me.id, what })
  return pack
}

/** 가상 팀원의 자리로 들어간다. 이미 진짜 팀원이 앉은 자리는 받을 수 없다 */
export const takeSeat = (from: Pack, seat: string, me: Member, profile: Profile, now = Date.now()): Pack => {
  const name = from.people[seat]?.name
  if (isReal(seat) || !name || !from.quest.team.includes(seat)) throw new Error('방금 다른 사람이 들어간 자리예요. 다른 자리를 골라 주세요')
  const pack = copy(from)
  renameIn(pack.quest, seat, me.id)
  pack.quest.shared!.seats[seat] = me.id
  delete pack.people[seat]
  delete pack.profiles[seat]
  return enter(pack, me, profile, `${name} 자리로 들어왔어요`, now)
}

/** 아직 시작하지 않은 프로젝트에는 새 팀원으로 들어간다 */
export const addSeat = (from: Pack, me: Member, profile: Profile, max: number, now = Date.now()): Pack => {
  if (from.quest.startedAt) throw new Error('이미 시작한 프로젝트예요. 빈자리를 골라 주세요')
  if (from.quest.team.length >= max) throw new Error(`한 프로젝트는 ${max}명까지 함께할 수 있어요`)
  const pack = copy(from)
  pack.quest.team.push(me.id)
  return enter(pack, me, profile, '팀에 들어왔어요', now)
}

/** 팀이 지우기로 정한 프로젝트인지 */
export const isScrapped = (q: Quest): boolean => q.motions.some((m) => m.change.kind === 'scrap' && m.end?.passed)

/* ---------------- 합치기 ---------------- */

/** 처음부터 있던 몫은 어느 쪽에서 봐도 같다. 그 위에 프로젝트마다 받은 것을 한 번씩만 더한다 */
export const mergeProfile = (base: Profile | undefined, mine: Profile, theirs: Profile): Profile => {
  const got = (p: Profile) => Object.values(p.earned ?? {}).reduce((a, n) => a + n, 0)
  const merged = merge3(base, mine, theirs)
  // 둘이 거의 같이 마치면 같은 트로피가 서로 다른 모양으로 뽑힌다. 획득 장면으로 이미 본 모양을 남긴다
  const seen = [...(mine.trophies ?? []), ...(theirs.trophies ?? [])].filter((t) => t.revealed && !base?.trophies?.some((x) => x.id === t.id))
  const out = { ...merged, trophies: (merged.trophies ?? []).map((t) => seen.find((x) => x.id === t.id) ?? t) }
  return got(mine) + got(theirs) ? { ...out, xp: Math.max(mine.xp - got(mine), theirs.xp - got(theirs)) + got(out) } : out
}

const mergeProfiles = (base: Saved['profiles'], mine: Saved['profiles'], theirs: Saved['profiles']): Saved['profiles'] =>
  Object.fromEntries(Object.entries(merge3(base, mine, theirs)).map(([id, p]) => [id, mine[id] && theirs[id] ? mergeProfile(base[id], mine[id], theirs[id]) : p]))

/** 가상 팀원의 자리에 누가 들어왔으면, 아직 모르는 쪽이 그 사이에 옛 id로 적은 것을 먼저 고쳐 준다 */
const seatRenames = (base: Quest, ...sides: Quest[]): [string, string][] =>
  sides.flatMap((q) => Object.entries(q.shared?.seats ?? {})).filter(([from]) => !base.shared?.seats[from])

/** 배정은 시작한 순간에 정해진다. 아직 만들던 쪽의 고침은 버리고, 둘 다 시작했으면 먼저 저장된 쪽(theirs)을 따른다 */
const followStart = (base: Quest, mine: Quest, theirs: Quest): void => {
  if (base.startedAt || !(mine.startedAt || theirs.startedAt)) return
  const late = theirs.startedAt ? mine : theirs
  late.plan = copy(base.plan)
  late.project.topics = copy(base.project.topics)
  delete late.startedAt
}

/** 따로따로는 맞는 답도 합치면 어긋날 수 있다. 한 사람씩 차례로 했다면 되었을 모습으로 바로잡는다 */
const settleWork = (w: Work, base: Work | undefined, mine: Work, theirs: Work): void => {
  const moved = (x: Work) => x.doer !== base?.doer
  // 맡을 사람을 찾는 작업에 둘이 함께 나섰으면 먼저 나선 사람이 맡는다
  if (moved(mine) && moved(theirs)) w.doer = theirs.doer || mine.doer
  const last = w.rounds.at(-1)
  // 어느 쪽도 상태를 바꾸지 않았으면 그대로 둔다. 결과물이 있어도 다른 사람이 이어받아 다시 하는 중일 수 있다
  if (last && !(mine.status === base?.status && theirs.status === base?.status)) {
    /** 다른 팀원에게 판단을 맡기기 전에 나온 의견 */
    const old = (at: number) => !!w.judges && at <= w.judges.at
    // 한 사람은 확인하고 한 사람은 되돌렸으면 먼저 답한 쪽을 따른다
    if (last.ok && last.back && !old(last.back.at)) delete last[last.ok.at <= last.back.at ? 'back' : 'ok']
    w.status = last.ok ? 'done' : last.back && !old(last.back.at) ? 'todo' : 'submitted'
    // 결과물은 올린 사람의 일이다. 그사이 담당자가 바뀌었다고 두면 올린 사람이 스스로 확인할 수 있게 된다.
    // 되돌아온 것을 이어받아 다른 팀원에게 판단을 맡긴 작업만 담당자와 올린 사람이 다르다
    if (w.status !== 'todo') w.doer = (last.back && w.doer) || last.by
  }
  if (w.doer) delete w.left
  if (w.status !== 'todo' || !w.doer) delete w.help
  if (w.help) w.help.offers = w.help.offers.filter((id) => id !== w.doer && !w.help!.declined.includes(id))
}

/**
 * 마친 프로젝트는 잠겨서 고칠 수 없고, 경험치도 마친 순간의 모습으로 나눠 줬다. 그래서 계획과 팀은 마친 쪽(done)을 통째로 따른다.
 * 그사이 다른 쪽이 더한 작업은 버리지 않고 지운 작업에 넣어 둔다.
 */
const followFinish = (out: Quest, done: Quest): void => {
  const { plan } = out
  const known = [...done.plan.tasks, ...done.plan.removed.map((r) => r.task)].map((x) => x.id)
  const extra = plan.tasks.filter((x) => !known.includes(x.id)).map((task) => ({ task, work: plan.works[task.id], day: plan.days[task.id] ?? '', next: [] }))
  Object.assign(out, { plan: { ...copy(done.plan), removed: [...copy(done.plan.removed), ...extra] }, team: [...done.team] })
  if (done.gone) out.gone = copy(done.gone)
  else delete out.gone
}

/** 같은 프로젝트를 두 곳에서 고친 것을 합친다. theirs는 먼저 저장된 쪽이다 */
export const mergeQuest = (base: Quest, mine: Quest, theirs: Quest): Quest => {
  if (same(base, mine)) return theirs
  if (same(base, theirs)) return mine
  const [b, m, t] = copy([base, mine, theirs])
  for (const [from, to] of seatRenames(b, m, t)) for (const q of [b, m, t]) renameSeat(q, from, to)
  followStart(b, m, t)
  const out = merge3(b, m, t)
  const { plan } = out

  // 지우기로 정한 작업에 그사이 올라온 결과물은 지운 작업에 넣어 둔다. 되살리면 함께 돌아온다
  for (const r of plan.removed) {
    if (plan.works[r.task.id]) r.work = plan.works[r.task.id]
    delete plan.works[r.task.id]
    delete plan.days[r.task.id]
    plan.tasks = dropTask(plan.tasks, r.task.id)
  }
  for (const id of out.startedAt ? plan.tasks.map((x) => x.id) : []) {
    plan.works[id] ??= newWork(plan.result?.owner[id] ?? '')
    plan.days[id] ??= ''
    const [x, y, z] = [b, m, t].map((q) => q.plan.works[id])
    if (y && z && !same(x, y) && !same(x, z) && !same(y, z)) settleWork(plan.works[id], x, y, z)
  }
  // 한쪽에서 팀을 나가는 사이 다른 쪽에서 그 사람에게 일이 갔으면, 맡을 사람을 새로 찾는다
  if (out.startedAt) {
    for (const [id, w] of Object.entries(plan.works)) {
      if (w.status === 'todo' && w.doer && !out.team.includes(w.doer)) plan.works[id] = release(w)
      else if (w.help) w.help.offers = w.help.offers.filter((x) => out.team.includes(x))
    }
  }
  if (!b.finishedAt && out.finishedAt) followFinish(out, m.finishedAt ? m : t)
  // 같은 제안이 양쪽에서 다르게 정해졌으면 통과한 쪽을 따른다. 통과한 쪽은 이미 바꿨고, 표도 더 많이 모였다
  for (const v of out.motions) {
    const ends = [m, t].map((q) => q.motions.find((x) => x.id === v.id)?.end)
    if (v.end && ends.some((e) => e?.passed)) v.end.passed = true
  }
  if (out.startedAt) fillTopics(out.project.topics, out.plan.tasks, out.plan.works)
  return out
}

/** 자리의 옛 주인 이름은 seats에만 남긴다 */
const renameSeat = (q: Quest, from: string, to: string): void => {
  const { shared } = q
  delete q.shared
  renameIn(q, from, to)
  if (shared) q.shared = shared
}

export const mergePack = (base: Pack, mine: Pack, theirs: Pack): Pack => {
  const quest = mergeQuest(base.quest, mine.quest, theirs.quest)
  /** 자리를 물려준 가상 팀원은 더 보내지 않는다 */
  const inTeam = <T>(all: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([id]) => crewOf(quest).includes(id)))
  return {
    quest,
    people: inTeam(merge3(base.people, mine.people, theirs.people)),
    profiles: inTeam(mergeProfiles(base.profiles, mine.profiles, theirs.profiles)),
  }
}

const mergeRooms = (base: Record<string, Room>, mine: Record<string, Room>, theirs: Record<string, Room>): Record<string, Room> => {
  const out: Record<string, Room> = {}
  for (const code of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const [b, m, t] = [base[code], mine[code], theirs[code]]
    // 번호와 base는 짝이라 칸마다 섞지 않는다. 나중 판을 가진 쪽을 통째로 쓴다
    const pick = same(b, m) ? t : same(b, t) ? m : !m || !t ? (m ?? t) : m.v > t.v ? m : t
    if (pick) out[code] = pick
  }
  return out
}

/** 같은 브라우저의 다른 창이 저장한 것(theirs)과 이 창의 것(mine)을 합친다. 보고 있는 프로젝트(current)는 창마다 다르다 */
export const mergeSaved = (base: Saved, mine: Saved, theirs: Saved): Saved => {
  const later = (theirs.era ?? 0) - (mine.era ?? 0)
  if (later) return later > 0 ? theirs : mine
  const [b, m, t] = copy([base, mine, theirs])
  const own = b.people[0].id
  const now = [m, t].map((s) => s.people[0].id).find((id) => id !== own)
  if (now) for (const s of [b, m, t]) renameIn(s, own, now)

  const quests = merge3(b.quests, m.quests, t.quests).map((q) => {
    const [x, y, z] = [b, m, t].map((s) => s.quests.find((k) => k.id === q.id))
    return x && y && z ? mergeQuest(x, y, z) : q
  })
  return {
    quests,
    current: [m.current, t.current].find((id) => quests.some((q) => q.id === id)) ?? quests[0].id,
    people: merge3(b.people, m.people, t.people),
    profiles: mergeProfiles(b.profiles, m.profiles, t.profiles),
    era: m.era,
    rooms: mergeRooms(b.rooms ?? {}, m.rooms ?? {}, t.rooms ?? {}),
  }
}

/* ---------------- 받은 것 거르기 ---------------- */

/**
 * 초대 코드를 아는 사람은 누구나 서버에 쓸 수 있다. 화면에 그대로 들어가는 id, 색, 숫자 칸에
 * 태그나 따옴표가 섞여 오지 못하게 걸러서 받는다. 모양이 다르면 null
 */
export const readPack = (x: unknown): Pack | null => {
  const clean = (v: unknown, key: string): unknown => {
    if (Array.isArray(v)) return v.map((y) => clean(y, key))
    if (isDict(v)) return Object.fromEntries(Object.entries(v).filter(([k]) => !/[<>"]|^__proto__$/.test(k)).map(([k, y]) => [k, clean(y, k)]))
    if (typeof v !== 'string') return v
    if (key === 'link') return isLink(v) ? v : undefined
    if (key === 'avatarColor') return /^#[\da-f]{3,8}$/i.test(v) ? v : '#8ab4ff'
    return WORDS.has(key) ? v : v.replace(/[<>"]/g, '')
  }
  const pack = clean(x, '')
  if (!isDict(pack) || !isDict(pack.quest) || !isDict(pack.people) || !isDict(pack.profiles)) return null
  const { quest, people } = pack
  const { plan, project, shared, team } = quest
  const lists = (o: unknown, ...keys: string[]) => isDict(o) && keys.every((k) => Array.isArray(o[k]))
  const dicts = (o: unknown, ...keys: string[]) => isDict(o) && keys.every((k) => isDict(o[k]))
  const known = (id: unknown) => typeof id === 'string' && dicts(people[id], 'skill', 'taste') && typeof (people[id] as Member).name === 'string'
  const { startedAt } = quest
  const working = (t: unknown) => isDict(t) && (!startedAt || (lists((plan as Quest['plan']).works[String(t.id)], 'rounds')))
  const ok = typeof quest.id === 'string' && dicts(quest, 'shared') && dicts(shared, 'seats') && lists(shared, 'files')
    && lists(quest, 'team', 'chat', 'motions', 'log') && lists(project, 'dates', 'topics')
    && lists(plan, 'tasks', 'terms', 'auctions', 'refusals', 'removed', 'notes') && dicts(plan, 'works', 'days', 'vetoes', ...(startedAt ? ['result'] : []))
    && (quest.gone === undefined || Array.isArray(quest.gone)) && (team as unknown[]).every(known) && (plan as Quest['plan']).tasks.every(working)
  return ok ? (pack as unknown as Pack) : null
}
