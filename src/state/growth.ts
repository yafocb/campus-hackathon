import { tell } from './told'
import {
  BASE_SUITS, isOpen, itemById, ITEMS, levelOf, openedBetween, TITLE_MAX, XP_PER_POINT, type Item, type Slot,
} from '../core/growth'
import { lookOf } from '../core/doll'
import { putItem, roomSize, takeItem, turnItem, type Size } from '../core/room'
import type { WorldId } from '../core/worlds'
import { hide } from './hide'
import { contribution, emit, me, profileOf, state } from './store'

/** 경험치 · 레벨 · 옷 · 내 방 · 감정 표현. 프로젝트가 바뀌어도 사람을 따라간다 */

/** 끝난 프로젝트에서 쌓은 것에, 진행 중인 프로젝트에서 확인까지 끝낸 작업을 더한다 */
export const growthOf = (id: string) => {
  const p = profileOf(id)
  const now = state.quests.filter((q) => !q.finishedAt).reduce((a, q) => a + contribution(id, q).finished, 0)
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

/** 입고 있는 옷. 고르지 않았으면 순서대로 기본 옷을 입는다 */
export const suitOf = (id: string): string =>
  profileOf(id).wear.suit ?? BASE_SUITS[Math.max(0, state.people.findIndex((m) => m.id === id)) % BASE_SUITS.length]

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
  tell('방에 놓았어요')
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
  tell('방에서 치웠어요')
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

export const renameTrophy = (id: string, title: string) => {
  if (title.trim()) tell('트로피 제목을 바꿨어요')
  const t = profileOf(me().id).trophies.find((x) => x.id === id)
  if (t && title.trim()) {
    t.title = hide(title.trim()).slice(0, TITLE_MAX)
    tell('트로피 제목을 바꿨어요')
  }
  emit()
}

export const setRoomWorld = (id: WorldId) => {
  profileOf(me().id).world = id
  emit()
}
