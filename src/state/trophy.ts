/**
 * 트로피 조합을 저장 데이터에 맞춰 손보고, 획득 장면을 한 번만 보여 주도록 돕는다.
 * 뽑기·검증 규칙은 core/trophy.ts에 있고, 그림은 ui/trophyArt.ts가 그린다.
 */
import type { Trophy } from '../core/growth'
import { fixParts, freshParts, TROPHY_CATALOG_VERSION, TROPHY_SLOTS } from '../core/trophy'
import { emit, me, profileOf, state } from './store'

/** 새로 받는 트로피에 넣을 조합과 카탈로그 버전. 획득하는 그 시점에 한 번 뽑는다 */
export const drawTrophyParts = (): Pick<Trophy, 'parts' | 'cat'> => ({ parts: freshParts(), cat: TROPHY_CATALOG_VERSION })

/** 부위 순서대로 쓸 무작위 바이트 */
const bytes = () => crypto.getRandomValues(new Uint8Array(TROPHY_SLOTS.length))

/**
 * 모든 사람의 트로피를 손본다. 저장 데이터가 이 기능보다 먼저 만들어졌거나 깨졌을 때를 메운다.
 *  - 조합이 아예 없던 예전/예시 트로피: 한 번 뽑아 넣고, 이미 받은 것이라 장면은 보여 주지 않는다.
 *  - 부위가 빠졌거나 id가 틀린 자리: 그 자리만 다시 뽑는다.
 * 기존 기록(제목, 날짜 등)은 건드리지 않는다. 하나라도 고쳤으면 저장한다.
 */
export const normalizeTrophies = (): void => {
  let changed = false
  for (const profile of Object.values(state.profiles)) {
    for (const t of profile.trophies) {
      const legacy = !Array.isArray(t.parts)
      const { parts, changed: fixed } = fixParts(t.parts, bytes())
      if (fixed) {
        t.parts = parts
        changed = true
      }
      if (!t.cat) {
        t.cat = TROPHY_CATALOG_VERSION
        changed = true
      }
      // 조합이 없던 트로피는 이미 받아 둔 것이므로 장면 없이 본 것으로 둔다
      if (legacy && t.revealed !== true) {
        t.revealed = true
        changed = true
      }
    }
  }
  if (changed) emit()
}

/** 아직 획득 장면을 보여 주지 않은 내 트로피 중 가장 먼저 받은 것. 없으면 undefined */
export const pendingReveal = (): Trophy | undefined =>
  profileOf(me().id).trophies.find((t) => Array.isArray(t.parts) && t.parts.length === TROPHY_SLOTS.length && !t.revealed)

/** 획득 장면을 본 것으로 표시한다. 다시 그리거나 새로고침해도 다시 뜨지 않는다 */
export const markRevealed = (id: string): void => {
  const t = profileOf(me().id).trophies.find((x) => x.id === id)
  if (t && !t.revealed) {
    t.revealed = true
    emit()
  }
}
