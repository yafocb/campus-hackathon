// 실행: npx tsx --test tests/seats.test.ts
// 책상 배정: 팀 순서대로, 역할이 맞는 빈 책상을 먼저, 어느 기기에서나 같은 결과가 나오는지 본다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assignSeats } from '../src/scene/seats'

const DESKS = [
  { role: 'planning', id: 'd0' },
  { role: 'design', id: 'd1' },
  { role: 'frontend', id: 'd2' },
  { role: 'backend', id: 'd3' },
] as const

const roles: Record<string, string> = { a: 'frontend', b: 'planning', c: 'frontend', d: 'design' }
const roleOf = (id: string) => roles[id]

test('역할이 맞는 책상을 먼저 준다', () => {
  const s = assignSeats(['a'], roleOf, DESKS)
  assert.equal(s.get('a')?.id, 'd2') // frontend 책상
})

test('팀 순서대로: 같은 역할이 겹치면 먼저 온 사람이 역할 책상, 다음은 남은 첫 책상', () => {
  const s = assignSeats(['a', 'c'], roleOf, DESKS)
  assert.equal(s.get('a')?.id, 'd2') // a가 frontend 책상
  assert.equal(s.get('c')?.id, 'd0') // c는 frontend가 찼으니 남은 첫 책상(planning)
})

test('어느 기기에서나 같은 결과 — 같은 순서·같은 책상이면 배정이 같다', () => {
  const s1 = assignSeats(['a', 'b', 'c', 'd'], roleOf, DESKS)
  const s2 = assignSeats(['a', 'b', 'c', 'd'], roleOf, DESKS)
  const dump = (m: Map<string, { id: string }>) => [...m].map(([k, v]) => `${k}:${v.id}`).join(',')
  assert.equal(dump(s1), dump(s2))
  // b(planning)→d0, a(frontend)→d2, c(frontend)→남은 첫(d1), d(design)→남은 첫(d3)
  assert.equal(dump(assignSeats(['b', 'a', 'c', 'd'], roleOf, DESKS)), 'b:d0,a:d2,c:d1,d:d3')
})

test('순서를 바꾸면 자리가 달라질 수 있다 (그래서 모든 기기가 같은 순서=quest().team를 써야 한다)', () => {
  const x = assignSeats(['c', 'a'], roleOf, DESKS) // c가 먼저 frontend 책상
  assert.equal(x.get('c')?.id, 'd2')
  assert.equal(x.get('a')?.id, 'd0')
})

test('책상보다 사람이 많으면 뒤쪽 사람은 자리가 없다', () => {
  const few = [{ role: 'planning', id: 'only' }]
  const s = assignSeats(['a', 'b'], roleOf, few)
  assert.equal(s.get('a')?.id, 'only') // 역할이 안 맞아도 남은 첫 책상
  assert.equal(s.get('b'), undefined) // 자리 없음
})
