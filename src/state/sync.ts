import { pour, same } from '../core/merge'
import { mergeSaved, type Room, type Saved } from '../core/shared'
import { freshNames } from './mock'
import { accountKey, claimLegacy, legacyClaimed, onStored, rawRead, readMe, readText, useKey, writeMe, writeText } from './save'
import type { AppState, Quest } from './types'

/**
 * 같은 브라우저의 창들이 서로를 따라가게 한다.
 * 저장하기 전에 늘 지금 저장된 것을 먼저 읽고, 그사이 다른 창이 바꾼 것이 있으면 합쳐서 저장한다.
 * 다른 기기에서 온 것(room.ts)도 저장된 것을 거쳐 들어와서, 창이 몇 개든 길은 하나다.
 */
type Live = Pick<AppState, 'quests' | 'current' | 'people' | 'profiles'>

/** line은 이 내용이 이어받은 저장의 표시들이고 마지막이 자기 것이다. 두 창이 동시에 저장해서 갈라졌는지 이것으로 안다 */
type Stamped = Saved & { line?: string[] }

const LINE = 20
/** 이 창이 마지막으로 읽거나 쓴 것과, 갈라졌을 때 거슬러 갈 지난 것들 */
let seen: { text: string; data: Stamped } | null = null
const past = new Map<string, Stamped>()
let era = 0
let rooms: Record<string, Room> = {}

const parse = (text: string | null): Stamped | null => {
  try {
    return JSON.parse(text ?? 'null') as Stamped | null
  } catch {
    return null
  }
}

const remember = (text: string, data: Stamped): void => {
  seen = { text, data }
  const id = data.line?.at(-1)
  if (id) past.set(id, data)
  if (past.size > LINE) past.delete(past.keys().next().value!)
}

/** 이 창의 내용을 저장할 모양으로 바꾼다. 누가 '나'인지는 창마다 달라서 넣지 않는다 */
const packed = ({ quests, current, people, profiles }: Live): Saved =>
  JSON.parse(JSON.stringify({ quests, current, people: people.map((p) => ({ ...p, isMe: undefined })), profiles, era, rooms })) as Saved

/** 저장된 것을 연다. 처음 온 브라우저면 null */
export const openSaved = (): Saved | null => {
  const text = readText()
  const data = parse(text)
  if (!data) {
    era = Date.now()
    return null
  }
  remember(text!, data)
  era = data.era ?? 0
  rooms = structuredClone(data.rooms ?? {})
  const live = structuredClone(data)
  freshNames(live.people)
  const me = live.people.find((p) => p.id === readMe()) ?? live.people[0]
  for (const p of live.people) p.isMe = p === me
  return live
}

/**
 * 계정 하나로 들어간다. 저장 키를 그 계정 키로 바꾸고, 저장된 것을 연다.
 * 그 계정 기록이 없고 업데이트 전 기록(teamquest:3)을 아직 아무도 이어받지 않았으면, 이 계정이 이어받는다.
 * 돌려주는 값이 null이면 그 계정은 처음이라 호출 쪽에서 새로 시작한다.
 */
export const openAccount = (mode: string, account: string): Saved | null => {
  const key = accountKey(mode, account)
  useKey(key)
  // 계정이 바뀌었으니 다른 창 따라가기용 기억을 비운다
  seen = null
  past.clear()
  if (rawRead(key) === null && !legacyClaimed()) {
    const legacy = claimLegacy()
    if (legacy !== null) writeText(legacy) // 업데이트 전 기록을 이 계정 키로 옮겨 적는다
  }
  const data = openSaved()
  if (!data) rooms = {} // 새 계정은 이어받은 초대도 없다
  return data
}

const put = (data: Saved): void => {
  const line = seen?.data.line ?? []
  if (seen && same({ ...data, line }, seen.data)) return
  const next: Stamped = { ...data, line: [...line, Math.random().toString(36).slice(2, 10)].slice(-LINE) }
  const text = JSON.stringify(next)
  writeText(text)
  remember(text, next)
}

/** 합친 것을 이 창에 옮겨 담는다. 화면과 버튼이 들고 있는 객체는 그대로 살아 있다 */
const load = (s: Live, next: Saved): void => {
  const { quests, current, people, profiles } = structuredClone(next)
  const [was, now] = [s.people[0].id, people[0].id]
  let me = s.people.find((p) => p.isMe)?.id
  if (me === was) me = now
  if (era === (next.era ?? 0)) s.people[0].id = now
  era = next.era ?? 0
  rooms = structuredClone(next.rooms ?? {})
  pour(s.quests, quests)
  pour(s.people, people)
  pour(s.profiles, profiles)
  s.current = current
  if (!s.people.some((p) => p.id === me)) me = now
  for (const p of s.people) p.isMe = p.id === me
}

/** 다른 창이 저장한 것을 이 창에 합친다. 갈라져 있어서 합친 것을 다시 저장해야 하면 true */
const take = (s: Live, text: string): boolean => {
  const theirs = parse(text)
  const line = theirs?.line ?? []
  if (!theirs || past.has(line.at(-1) ?? '')) return false
  const mine = seen?.data
  const follows = !mine || !mine.line || line.includes(mine.line.at(-1)!)
  // 두 창이 동시에 저장했으면 갈라지기 전으로 거슬러 가서 견준다
  const fork = follows ? undefined : [...line].reverse().map((id) => past.get(id)).find((x) => !!x)
  const next = mergeSaved(fork ?? mine ?? theirs, packed(s), theirs)
  load(s, next)
  remember(text, theirs)
  return !follows && next !== theirs
}

/* ---------------- 다른 창 따라가기 ---------------- */

/** 합친 뒤에 할 일. before는 합치기 전 이 창의 내용이다. 그 결과로 저장할 것이 더 생겼으면 true */
type Arrived = (before: Saved, after: Saved) => boolean

let live: Live | null = null
let arrived: Arrived = () => false
let waiting = 0

/** 다른 창이 모두 지웠다. 곧 새로 시작한 내용이 오니 기다리고, 오지 않으면 이 창도 새로 연다. 옛 내용을 되살리지 않는다 */
const wiped = (): void => {
  clearTimeout(waiting)
  waiting = window.setTimeout(() => readText() === null && location.reload(), 10_000)
}

/** emit()이 부른다. 먼저 저장된 것이 있으면 합친 뒤에 저장한다 */
export const keep = (s: Live): void => {
  writeMe(s.people.find((p) => p.isMe)?.id ?? '')
  const now = readText()
  if (now === null && seen) return wiped()
  if (now !== null && now !== seen?.text) {
    const before = packed(s)
    take(s, now)
    arrived(before, packed(s))
  }
  put(packed(s))
}

const pull = (): void => {
  const now = readText()
  if (!live || now === seen?.text) return
  if (now === null) return wiped()
  const before = packed(live)
  const forked = take(live, now)
  if (arrived(before, packed(live)) || forked) put(packed(live))
}

/** 이 창이 다른 창을 따라가기 시작한다 */
export const follow = (s: Live, fn: Arrived): void => {
  live = s
  arrived = fn
  onStored(pull)
}

/** 저장된 것을 고치고 이 창에도 옮긴다. 화면에 적다 만 것은 함께 저장하지 않는다 */
export const edit = (fn: (s: Saved) => void): void => {
  pull()
  if (!live || !seen) return
  const { data } = seen
  const before = packed(live)
  const next = structuredClone(data)
  fn(next)
  put(next)
  load(live, mergeSaved(data, before, next))
  if (arrived(before, packed(live))) put(packed(live))
}

/** 저장된 것을 읽는다. 받은 쪽에서 고치지 않는다 */
export const stored = (): Saved | null => {
  pull()
  return seen?.data ?? null
}

/** 처음부터 다시 시작한다. 이제부터는 이 창의 내용이 맞고, 다른 창은 따라온다 */
export const startOver = (): void => {
  era = Math.max(Date.now(), era + 1)
  rooms = {}
}

/** 목록에서 뺀 프로젝트는 더 맞추지 않는다. 팀이 지우기로 한 것이면 마지막 모습을 남겨 다른 기기에도 알린다 */
export const forget = (q: Quest): void => {
  const code = q.project.inviteCode
  if (!rooms[code]) return
  if (q.finishedAt) delete rooms[code]
  else rooms[code].last = structuredClone(q)
}
