// 초당 4번 오는 위치를 부드럽게 잇는 계산을 본다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Interpolator } from '../../../room-client/interpolate.ts'

test('샘플 두 개 사이를 선형으로 잇는다', () => {
  const it = new Interpolator({ renderDelayMs: 100, teleportDist: 1000 })
  it.push(0, 0, 1000)
  it.push(100, 0, 1200) // 200ms 동안 0→100
  // 지금이 1300이면 재생 시각은 1200. 그 사이(1000~1200)의 끝 쪽
  const p = it.sample(1300)
  assert.ok(p)
  assert.ok(Math.abs(p.x - 100) < 1e-6, `x=${p.x}`)
})

test('재생 시각이 두 샘플 사이면 비례해서 섞는다', () => {
  const it = new Interpolator({ renderDelayMs: 100, teleportDist: 1000 })
  it.push(0, 0, 1000)
  it.push(100, 0, 1200)
  // 지금 1250 → 재생 1150 → (1000,0)와 (1200,100) 사이 75% 지점
  const p = it.sample(1250)!
  assert.ok(Math.abs(p.x - 75) < 1e-6, `x=${p.x}`)
})

test('아주 먼 거리는 잇지 않고 바로 옮긴다(순간이동)', () => {
  const it = new Interpolator({ renderDelayMs: 100, teleportDist: 400 })
  it.push(0, 0, 1000)
  it.push(5000, 5000, 1200) // 멀리 점프
  const p = it.sample(1250)!
  // 과거 샘플을 버리고 새 위치로 바로 간다
  assert.ok(Math.abs(p.x - 5000) < 1, `x=${p.x}`)
  assert.ok(Math.abs(p.y - 5000) < 1, `y=${p.y}`)
})

test('샘플이 하나뿐이면 그 위치', () => {
  const it = new Interpolator()
  it.push(42, 7, 1000)
  assert.deepEqual(it.sample(2000), { x: 42, y: 7 })
})

test('샘플이 없으면 null', () => {
  const it = new Interpolator()
  assert.equal(it.sample(1000), null)
})

test('새 샘플이 늦으면 마지막 위치에서 멈춰 기다린다 (앞질러 가지 않는다)', () => {
  const it = new Interpolator({ renderDelayMs: 100 })
  it.push(0, 0, 1000)
  it.push(100, 0, 1200)
  const p = it.sample(5000)! // 한참 뒤, 새 샘플 없음
  assert.equal(p.x, 100)
})
