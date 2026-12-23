// 실행: npx tsx --test tests/*.test.ts
// 프로젝트를 마치면 파츠 5부위가 무작위로 조합된 트로피가 나온다. 뽑기·저장·복원·보여 주기를 확인한다.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import {
  drawOrder, fixParts, freshParts, isValidPart, partId, partInfo, partName, rollParts,
  TROPHY_CATALOG_VERSION, TROPHY_SLOTS, TROPHY_VARIANTS,
} from '../src/core/trophy'
import { SAMPLE_BRIEF } from '../src/core/sample'
import { demoFinish, makeProject } from '../src/state/demo'
import { finishProject, handIn, startEmpty } from '../src/state/project'
import { lookAs, me, profileOf, state } from '../src/state/store'
import { markRevealed, normalizeTrophies, pendingReveal } from '../src/state/trophy'

/* ---------------- 순수 함수: 뽑기 규칙 ---------------- */

test('부위마다 정확히 하나, 모두 올바른 파츠가 나온다', () => {
  const parts = rollParts([0, 1, 2, 3, 4])
  assert.equal(parts.length, TROPHY_SLOTS.length)
  TROPHY_SLOTS.forEach((slot, i) => assert.ok(isValidPart(parts[i], slot), `${slot} 자리의 ${parts[i]}`))
  // 부위마다 서로 다른 slot 하나씩만
  assert.deepEqual(parts.map((id) => partInfo(id)!.slot), [...TROPHY_SLOTS])
})

test('바이트를 8로 나눈 나머지로 고르고, 바이트가 모자라면 막는다', () => {
  assert.deepEqual(rollParts([8, 9, 10, 11, 12]), ['base-01', 'cup-02', 'handles-03', 'badge-04', 'top-05'])
  assert.throws(() => rollParts([0, 1, 2, 3]), /부족/)
})

test('40종이 모두 나오고 한쪽으로 치우치지 않는다', () => {
  // 바이트 0~255를 모두 넣어 보면 부위별 8종이 정확히 32번씩 고르게 나온다 (256 = 8 × 32)
  const count: Record<string, number> = {}
  for (let b = 0; b < 256; b++) for (const id of rollParts([b, b, b, b, b])) count[id] = (count[id] ?? 0) + 1
  const ids = Object.keys(count)
  assert.equal(ids.length, TROPHY_SLOTS.length * TROPHY_VARIANTS, '40종 모두')
  for (const id of ids) assert.equal(count[id], 32, `${id}는 치우치지 않는다`)
})

test('그리는 순서는 layer 오름차순(받침대→손잡이→컵→문장→꼭대기)이고, 틀린 id는 건너뛴다', () => {
  const order = drawOrder(['base-01', 'cup-02', 'handles-03', 'badge-04', 'top-05'])
  assert.deepEqual(order.map((p) => p.slot), ['base', 'handles', 'cup', 'badge', 'top'])
  assert.deepEqual(order.map((p) => p.layer), [10, 20, 30, 40, 50])
  assert.equal(drawOrder(['base-01', '없는것', 'top-05']).length, 2)
})

test('파츠 자리와 이름을 카탈로그에서 바로 읽는다', () => {
  assert.equal(partId('base', 0), 'base-01')
  assert.equal(partId('top', 7), 'top-08')
  assert.equal(partName('base-01'), '흑단명패')
  assert.equal(partName('top-08'), '새싹')
  assert.equal(partName('없는것'), '')
  const info = partInfo('handles-05')!
  assert.deepEqual([info.slot, info.row, info.col, info.layer, info.name], ['handles', 2, 4, 20, '청룡'])
})

/* ---------------- 깨진·빠진 저장값 손보기 ---------------- */

test('조합이 없던 예전 트로피는 다섯 부위를 한 번에 뽑는다', () => {
  const { parts, changed } = fixParts(undefined, [0, 0, 0, 0, 0])
  assert.equal(changed, true)
  assert.deepEqual(parts, ['base-01', 'cup-01', 'handles-01', 'badge-01', 'top-01'])
})

test('올바른 조합은 다시 뽑지 않는다 (한 번만 뽑힘)', () => {
  const good = ['base-03', 'cup-04', 'handles-05', 'badge-06', 'top-07']
  const { parts, changed } = fixParts(good, [1, 1, 1, 1, 1])
  assert.equal(changed, false)
  assert.deepEqual(parts, good)
})

test('빠졌거나 틀린 부위만 다시 뽑고 멀쩡한 자리는 그대로 둔다', () => {
  // cup 자리(index 1)만 틀렸다. 그 자리만 바이트로 다시 뽑고 나머지는 유지
  const broken = ['base-03', 'cup-99', 'handles-05', 'badge-06', 'top-07']
  const { parts, changed } = fixParts(broken, [5, 2, 5, 5, 5])
  assert.equal(changed, true)
  assert.equal(parts[1], 'cup-03', 'cup 자리만 바이트 2로 다시 뽑는다')
  assert.deepEqual([parts[0], parts[2], parts[3], parts[4]], ['base-03', 'handles-05', 'badge-06', 'top-07'])
})

test('길이가 안 맞는 저장값도 다섯 부위로 맞춘다', () => {
  assert.equal(fixParts(['base-01'], [0, 0, 0, 0, 0]).changed, true)
  assert.equal(fixParts(['base-01', 'cup-01', 'handles-01', 'badge-01', 'top-01', '군더더기'], [0, 0, 0, 0, 0]).changed, true)
})

test('이 브라우저에서 바로 뽑아도 올바른 다섯 부위가 나온다', () => {
  const parts = freshParts()
  assert.equal(parts.length, TROPHY_SLOTS.length)
  TROPHY_SLOTS.forEach((slot, i) => assert.ok(isValidPart(parts[i], slot)))
})

/* ---------------- 획득 흐름: 상태 ---------------- */

/** 다른 팀원이 제출을 알리고 내가 확인해 마친다 */
const finishAs = (title: string): void => {
  const id = me().id
  lookAs(state.members.find((m) => m.id !== id)!.id)
  handIn('과제 게시판')
  lookAs(id)
  finishProject(title)
}

beforeEach(() => {
  startEmpty()
  lookAs('m1')
  makeProject('지역 축제', SAMPLE_BRIEF)
})

test('프로젝트를 마치면 조합과 카탈로그 버전이 담긴 트로피를 받는다', () => {
  const id = me().id
  demoFinish()
  finishAs('첫 트로피')
  const trophy = profileOf(id).trophies.at(-1)!
  assert.equal(trophy.parts?.length, TROPHY_SLOTS.length)
  assert.equal(trophy.cat, TROPHY_CATALOG_VERSION)
  TROPHY_SLOTS.forEach((slot, i) => assert.ok(isValidPart(trophy.parts![i], slot)))
})

test('획득 장면은 한 번만 뜬다: 보고 나면 다시 뜨지 않는다', () => {
  const id = me().id
  demoFinish()
  finishAs('장면 한 번')
  const trophy = profileOf(id).trophies.at(-1)!
  const pending = pendingReveal()
  assert.equal(pending?.id, trophy.id, '아직 안 본 내 트로피가 대기한다')
  markRevealed(trophy.id)
  assert.equal(trophy.revealed, true)
  assert.equal(pendingReveal(), undefined, '본 뒤에는 대기가 없다')
  // 다시 그리거나 새로고침(=손보기)해도 조합도 그대로고 다시 뜨지 않는다
  normalizeTrophies()
  assert.equal(pendingReveal(), undefined)
})

test('같은 완료를 다시 처리하거나 손봐도 조합은 그대로다 (한 번만 뽑힘)', () => {
  const id = me().id
  demoFinish()
  finishAs('안 바뀜')
  const trophy = profileOf(id).trophies.at(-1)!
  const parts = [...trophy.parts!]
  finishProject('또 마치기') // 이미 마쳐서 아무 일도 없다
  normalizeTrophies()
  assert.deepEqual(profileOf(id).trophies.at(-1)!.parts, parts)
})

test('저장했다 복원해도 같은 조합을 같은 순서로 그린다', () => {
  const id = me().id
  demoFinish()
  finishAs('복원')
  const trophy = profileOf(id).trophies.at(-1)!
  const restored = JSON.parse(JSON.stringify(trophy))
  assert.deepEqual(restored.parts, trophy.parts)
  assert.deepEqual(drawOrder(restored.parts).map((p) => p.id), drawOrder(trophy.parts!).map((p) => p.id))
})

test('예전 트로피(조합 없음)는 손보며 한 번 뽑고 장면은 띄우지 않는다', () => {
  const id = me().id
  demoFinish()
  finishAs('예전 것')
  const trophy = profileOf(id).trophies.at(-1)!
  // 이 기능 전의 저장 데이터처럼 조합을 지운다
  trophy.parts = undefined
  trophy.cat = undefined
  trophy.revealed = undefined
  normalizeTrophies()
  assert.equal(trophy.parts?.length, TROPHY_SLOTS.length)
  assert.equal(trophy.cat, TROPHY_CATALOG_VERSION)
  assert.equal(trophy.revealed, true, '이미 받아 둔 것이라 장면은 뜨지 않는다')
  assert.equal(pendingReveal(), undefined)
})

test('깨진 저장값은 멈추지 않고 그 부위만 다시 뽑아 고친다', () => {
  const id = me().id
  demoFinish()
  finishAs('깨진 것')
  const trophy = profileOf(id).trophies.at(-1)!
  trophy.revealed = true
  const kept = trophy.parts![0]
  trophy.parts![2] = '없는파츠'
  normalizeTrophies()
  assert.ok(isValidPart(trophy.parts![2], TROPHY_SLOTS[2]), '틀린 자리는 올바른 것으로')
  assert.equal(trophy.parts![0], kept, '멀쩡한 자리는 그대로')
  assert.equal(trophy.revealed, true, '이미 본 트로피는 다시 뜨지 않는다')
})

test('초기화한 뒤 다시 마치면 새 트로피를 새로 뽑는다', () => {
  const id = me().id
  demoFinish()
  finishAs('초기화 전')
  assert.equal(profileOf(id).trophies.length, 1)
  // 처음 상태로 (startEmpty가 저장을 비운다)
  startEmpty()
  lookAs('m1')
  assert.equal(profileOf(me().id).trophies.length, 0)
  makeProject('지역 축제', SAMPLE_BRIEF)
  demoFinish()
  finishAs('초기화 후')
  const fresh = profileOf(me().id).trophies.at(-1)!
  assert.equal(fresh.parts?.length, TROPHY_SLOTS.length)
  assert.equal(fresh.revealed, false, '새로 받은 내 트로피는 아직 안 본 상태')
})
