import { BASE_SUITS, SUITS } from '../core/growth'
import { same } from '../core/merge'
import {
  addSeat, fileName, isReal, isScrapped, mergePack, mergeProfile, newCode, pickPack, putPack, readPack, renameIn, takeSeat, type Pack, type Room, type Saved,
} from '../core/shared'
import { suitOf } from './growth'
import { fileKey, TEAM_MAX } from './project'
import { FILE_MAX, getRoom, isReady, postRoom, sendFile, type Reply } from './remote'
import { getFile, ownerId } from './save'
import { alertsWanted } from './seen'
import { emit, go, lookAs, openProject, profileOf, quest, state, subscribe, teamOf } from './store'
import { hide } from './hide'
import { freshNames } from './mock'
import { edit, stored } from './sync'

/**
 * 초대 코드로 여러 기기가 프로젝트 하나를 함께 쓴다.
 * 고친 것은 언제나 이 브라우저에 먼저 저장되고, 여기서 저장된 것을 서버와 맞춘다. 서버가 없거나 끊겨도 앱은 그대로 돌아가고,
 * 다시 이어지면 마지막으로 맞춘 모습(Room.base)과 견주어 양쪽에서 바꾼 것을 합친다.
 */

/** ready 서버를 쓸 수 있는지(아직 모르면 null), linked 지금 이어져 있는지, at 마지막으로 맞춘 때 */
export const online = { ready: null as boolean | null, linked: true, at: 0 }

const POLL = 4000
/** 다른 창을 보는 동안 묻는 간격. 알림을 켜 둔 사람만 묻는다 */
const AWAY = 60_000
const SOON = 500

/* ---------------- 이 기기의 주인 ---------------- */

/** 사람의 id를 모든 프로젝트와 기록에서 바꾼다 */
export const renamePerson = (from: string, to: string): void => {
  renameIn([state.quests, state.people, state.profiles], from, to)
  if (state.host === from) state.host = to
}

/** 어느 기기에서나 첫 사람은 'm1'이다. 함께 쓰기 전에 기기마다 하나뿐인 id로 한 번만 바꾼다 */
const beReal = (): void => {
  const { id } = state.people[0]
  if (!isReal(id)) renamePerson(id, ownerId())
  emit()
}

/** 옷을 고르지 않은 사람은 기기마다 다른 옷으로 보인다. 함께 쓰기 전에 지금 보이는 옷으로 정해 둔다 */
const fixSuits = (): void => {
  for (const m of teamOf(quest())) profileOf(m.id).wear.suit ??= suitOf(m.id)
}

const TINTS = ['#ff9db5', '#9fe06e', '#f5d76e', '#6fd8e8', '#e79bff', '#ff8f6b', '#b8c4e0']

/** 어느 기기에서나 주인은 같은 모습으로 시작한다. 들어갈 팀이나 내 팀원과 겹치면 다른 색과 옷으로 바꿔 구별되게 한다 */
const lookDifferent = ({ quest: q, people, profiles }: Pack, seat: string): void => {
  const own = state.people[0]
  const { wear } = profileOf(own.id)
  const others = q.team.filter((id) => id !== seat && id !== own.id)
  const mates = state.people.slice(1)
  const suits = [...others.map((id) => profiles[id]?.wear.suit), ...mates.map((m) => suitOf(m.id))]
  const colors = [...others.map((id) => people[id].avatarColor), ...mates.map((m) => m.avatarColor)]
  if (!wear.suit || others.some((id) => profiles[id]?.wear.suit === wear.suit)) wear.suit = [...BASE_SUITS, ...SUITS].find((s) => !suits.includes(s)) ?? suitOf(own.id)
  if (others.some((id) => people[id].avatarColor === own.avatarColor)) own.avatarColor = TINTS.find((c) => !colors.includes(c)) ?? own.avatarColor
}

/* ---------------- 함께 쓰기 시작 · 들어가기 ---------------- */

const BROKEN = '지금은 연결이 안 돼요. 잠시 뒤에 다시 해 주세요'
/** 끊기거나 늦어지면 0번 답으로 본다 */
const quiet = (r: Promise<Reply>): Promise<Reply> => r.catch(() => ({ status: 0 }))

const setRoom = (s: Saved, code: string, room: Room): void => {
  s.rooms = { ...s.rooms, [code]: room }
}

/** 지금 연 프로젝트를 초대 코드로 함께 쓰기 시작한다. 안 되면 까닭을 담아 오류를 던진다 */
export const share = async (): Promise<void> => {
  fixSuits()
  beReal()
  const q = quest()
  for (let i = 0; i < 5; i++) {
    const code = q.project.inviteCode
    const mine = pickPack(stored()!, q.id)!
    mine.quest.shared ??= { seats: {}, files: [] }
    const r = await quiet(postRoom(code, 0, mine))
    // 보낸 것은 받아졌는데 답만 못 받았으면, 다시 눌렀을 때 이미 있는 내 방이 돌아온다
    const already = r.status === 409 ? readPack(r.data) : null
    if (r.status === 200 || already?.quest.id === q.id) {
      const base = already ?? mine
      edit((s) => {
        const saved = s.quests.find((x) => x.id === q.id)
        if (saved) saved.shared = base.quest.shared
        setRoom(s, code, { v: r.v!, base })
      })
      Object.assign(online, { linked: true, at: Date.now() })
      emit()
      void sync('send')
      return
    }
    if (r.status !== 409) throw new Error(BROKEN)
    // 다른 팀이 쓰는 코드와 겹쳤다
    q.project.inviteCode = newCode()
    emit()
  }
  throw new Error(BROKEN)
}

/** 이 기기의 주인이 이미 들어가 있는 프로젝트인지 */
export const isInside = (pack: Pack): boolean => pack.quest.team.includes(state.people[0].id) || pack.quest.team.includes(ownerId())

/** 초대 코드로 프로젝트를 찾는다. 들어갈 수 없으면 까닭을 담아 오류를 던진다 */
export const lookUp = async (code: string): Promise<{ v: number; pack: Pack }> => {
  const r = await quiet(getRoom(code))
  if (r.status === 404) throw new Error('그런 초대 코드가 없어요. 다시 확인해 주세요')
  if (r.status === 429) throw new Error('너무 여러 번 찾았어요. 1분 뒤에 다시 해 주세요')
  const pack = r.status === 200 ? readPack(r.data) : null
  if (!pack) throw new Error(BROKEN)
  freshNames(Object.values(pack.people))
  if (isScrapped(pack.quest)) throw new Error('팀이 지운 프로젝트예요')
  // 끝난 기록의 이름이 나중에 바뀌지 않게, 마친 뒤에는 새로 들어올 수 없다
  if (pack.quest.finishedAt && !isInside(pack)) throw new Error('이미 마친 프로젝트라 들어갈 수 없어요')
  return { v: r.v!, pack }
}

/** 초대받은 프로젝트에 들어간다. seat는 이어받을 가상 팀원이고, 비어 있으면 새 팀원으로 들어간다. 안 되면 까닭을 담아 오류를 던진다 */
export const join = async (code: string, seat: string, nick: string): Promise<void> => {
  beReal()
  const own = state.people[0]
  if (nick) own.name = hide(nick)
  const profile = profileOf(own.id)
  for (let i = 0; i < 5; i++) {
    const { v, pack } = await lookUp(code)
    const inside = isInside(pack)
    if (!inside) lookDifferent(pack, seat)
    const next = inside ? pack : seat ? takeSeat(pack, seat, own, profile) : addSeat(pack, own, profile, TEAM_MAX)
    const r = inside ? { status: 200, v } : await quiet(postRoom(code, v, next))
    // 그사이 누가 먼저 들어왔다. 고른 자리가 아직 비어 있는지 다시 본다
    if (r.status === 409) continue
    if (r.status !== 200) throw new Error(BROKEN)
    edit((s) => {
      const { name } = own
      const mine = structuredClone(s.profiles[own.id] ?? profile)
      const known = structuredClone(s.profiles)
      putPack(s, next)
      // 가상 팀원은 어느 기기에서나 id가 같고, 진짜 팀원도 다른 프로젝트에서 이미 만났을 수 있다. 이 기기에 쌓인 기록을 덮지 않고 합친다
      for (const id of Object.keys(next.profiles)) if (id !== own.id && known[id]) s.profiles[id] = mergeProfile(undefined, s.profiles[id], known[id])
      setRoom(s, code, { v: r.v!, base: next })
      if (!inside) return
      // 처음 상태로 되돌렸다가 돌아온 사람은 서버에 남은 내 기록을 되찾는다
      s.people[0].name = name
      s.profiles[own.id] = mergeProfile(undefined, mine, s.profiles[own.id])
    })
    Object.assign(online, { linked: true, at: Date.now() })
    const { id, startedAt } = next.quest
    lookAs(own.id)
    state.current = id
    if (startedAt) openProject(id, 'mine')
    else go('landing')
    return
  }
  throw new Error('여럿이 한꺼번에 들어오고 있어요. 다시 눌러 주세요')
}

/* ---------------- 서버와 맞추기 ---------------- */

/** 끊겼거나 서버가 지금 받지 못한다. 고친 것은 이 기기에 있으니 다음 차례에 이어서 한다 */
class Lost extends Error {}

/** 서버에 보낼 이 기기의 내용. 목록에서 뺀 프로젝트는 마지막 모습만 남아 있다. 남은 것이 없으면 undefined */
const packOf = (s: Saved, room: Room): Pack | undefined =>
  room.last ? { ...room.base, quest: room.last } : pickPack(s, room.base.quest.id)

/** 초대 코드 하나를 서버와 맞춘다. 보낼 것이 있으면 보내고, 그사이 다른 기기가 바꿨으면 합쳐서 다시 보낸다 */
const meet = async (code: string, poll: boolean): Promise<void> => {
  for (let i = 0; i < 6; i++) {
    const s = stored()
    const room = s?.rooms?.[code]
    if (!s || !room) return
    const mine = packOf(s, room)
    if (!mine) return edit((x) => delete x.rooms?.[code])

    const dirty = !room.v || !same(mine, room.base)
    if (!dirty && room.last) return edit((x) => delete x.rooms?.[code])
    if (!dirty && (i || !poll)) return
    const r = await quiet(dirty ? postRoom(code, room.v, mine) : getRoom(code, room.v))
    const theirs = r.data ? readPack(r.data) : null
    if (![200, 404, 409].includes(r.status) || (r.data && !theirs)) throw new Lost()
    Object.assign(online, { linked: true, at: Date.now() })
    if (r.status === 200 && !dirty && !r.data) return

    edit((x) => {
      const now = x.rooms?.[code]
      // 기다리는 사이에 다른 창이 먼저 맞췄다
      if (!now || now.v !== room.v) return
      if (r.status === 200 && dirty) return void Object.assign(now, { v: r.v, base: mine })
      // 오래 쓰지 않아 서버에서 지워졌다. 이 기기에 있는 것으로 다시 만든다
      if (!theirs) return void (now.v = 0)
      const local = packOf(x, now)
      if (!local) return
      const next = mergePack(now.base, local, theirs)
      if (now.last) now.last = next.quest
      else putPack(x, next)
      Object.assign(now, { v: r.v, base: theirs })
    })
  }
}

/** 이 기기에 없거나 서버가 받지 않는 파일. 볼 때마다 다시 찾지 않는다 */
const skipped = new Set<string>()

/** 올린 결과물을 서버에도 올려서, 다른 기기에서 확인하는 사람이 열 수 있게 한다 */
const sendFiles = async (code: string): Promise<void> => {
  const q = stored()?.quests.find((x) => x.shared && x.project.inviteCode === code)
  for (const [taskId, w] of Object.entries(q?.plan.works ?? {}))
    for (const [i, { at, file: info }] of w.rounds.entries()) {
      const name = fileName(taskId, at)
      if (!info || info.size > FILE_MAX || q!.shared!.files.includes(name) || skipped.has(name)) continue
      const file = (await getFile(fileKey(taskId, at, q!.id))) ?? (await getFile(`${q!.id}/${taskId}/${i}`))
      const status = file ? await sendFile(code, name, file) : 404
      if (status === 0 || status >= 500) throw new Lost()
      if (status === 200) edit((s) => s.quests.find((x) => x.id === q!.id)?.shared?.files.push(name))
      else skipped.add(name)
    }
}

let busy = false
let timer = 0
let changed = (): void => undefined

/** send 보낼 것만 보낸다, tick 진행 중인 프로젝트에 바뀐 것이 있는지 묻는다, look 화면을 열거나 돌아왔을 때 마친 것까지 모두 묻는다 */
const sync = async (why: 'send' | 'tick' | 'look'): Promise<void> => {
  const codes = Object.keys(stored()?.rooms ?? {})
  if (busy || !codes.length) return
  busy = true
  const all = async () => {
    for (const code of codes) {
      const over = !!stored()?.rooms?.[code]?.base.quest.finishedAt
      await meet(code, why === 'look' || (why === 'tick' && !over))
      await sendFiles(code)
      await meet(code, false)
    }
  }
  try {
    // 창을 여러 개 열어도 한 번에 한 창만 서버와 이야기한다
    await (navigator.locks ? navigator.locks.request('teamquest:room', all) : all())
  } catch (e) {
    if (!(e instanceof Lost)) throw e
    online.linked = false
  } finally {
    busy = false
  }
  changed()
}

/** 고친 것이 이어지면 모아서 한 번에 보낸다 */
const soon = (): void => {
  clearTimeout(timer)
  timer = window.setTimeout(() => (busy ? soon() : void sync('send')), SOON)
}

const check = async (): Promise<void> => {
  const ready = await isReady()
  if (ready === online.ready) return
  online.ready = ready
  changed()
}

/** 앱을 열 때 한 번 부른다. fn은 이어진 상태가 바뀔 때마다 불린다 */
export const startRooms = (fn: () => void): void => {
  changed = fn
  void check()
  void sync('look')
  subscribe(soon)
  let turn = 0
  let asked = Date.now()
  setInterval(() => {
    const away = document.visibilityState !== 'visible'
    if (away && !(alertsWanted() && Date.now() - asked >= AWAY)) return
    asked = Date.now()
    void sync('tick')
    // 처음에 연결이 안 됐으면 가끔 다시 물어본다
    if (!online.ready && ++turn % 8 === 0) void check()
  }, POLL)
  // 화면을 떠날 때는 아직 보내지 못한 것을 바로 보낸다
  document.addEventListener('visibilitychange', () => void sync(document.visibilityState === 'visible' ? 'look' : 'send'))
  addEventListener('online', () => {
    void check()
    void sync('look')
  })
}
