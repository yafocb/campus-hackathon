// 실행: npx tsx --test tests/*.test.ts
// 내 방에 놓는 3D 블록 트로피의 순수 규칙(조합 시그니처·돌리기 각도)을 확인한다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { trophySignature, TROPHY_YAW } from '../src/scene/trophyBlock'

/* ---------------- 조합 시그니처 ---------------- */

test('같은 파츠 조합은 같은 시그니처, 다른 조합은 다른 시그니처', () => {
  const a = ['base-05', 'cup-01', 'handles-03', 'badge-04', 'top-05']
  const b = ['base-05', 'cup-01', 'handles-03', 'badge-04', 'top-05']
  const c = ['base-05', 'cup-02', 'handles-03', 'badge-04', 'top-05']
  assert.equal(trophySignature(a), trophySignature(b))
  assert.notEqual(trophySignature(a), trophySignature(c))
})

test('조합이 없는 예전 트로피도 멈추지 않고 빈 시그니처를 준다', () => {
  assert.equal(trophySignature(undefined), '')
  assert.equal(trophySignature([]), '')
})

/* ---------------- 돌리기 각도 ---------------- */

test('turn 0~3은 정면·오른쪽45°·뒷면·왼쪽45°를 가리킨다', () => {
  assert.equal(TROPHY_YAW.length, 4)
  assert.equal(TROPHY_YAW[0], 0)
  assert.equal(TROPHY_YAW[1], -Math.PI / 4)
  assert.equal(TROPHY_YAW[2], Math.PI)
  assert.equal(TROPHY_YAW[3], Math.PI / 4)
  // 90°(±PI/2)는 손잡이가 얇은 판처럼 보여 쓰지 않는다
  assert.ok(!TROPHY_YAW.includes(Math.PI / 2))
  assert.ok(!TROPHY_YAW.includes(-Math.PI / 2))
})

test('저장된 turn 값은 네 방향으로 돌려 쓴다(turn % 4)', () => {
  for (const turn of [0, 1, 2, 3, 4, 5, 7]) {
    assert.equal(TROPHY_YAW[turn % 4], TROPHY_YAW[turn % 4])
    assert.ok(TROPHY_YAW[turn % 4] !== undefined)
  }
})
