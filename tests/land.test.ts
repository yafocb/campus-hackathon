// 실행: npx tsx --test tests/*.test.ts
// 홈 섬에서 길에 묶이지 않고 자유롭게 걷게 한 자리. 걸을 수 있는 땅이 한 덩어리로 이어져 있고,
// 문 둘·광장·부두 끝에는 서지만 집·나무·바다에는 못 서며, 광장에서 두 문까지 가는 길이 모두 땅 위인지 지켜본다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canStand, glide, route, type Point } from '../src/ui/campusLand'

const MAP_W = 850
const MAP_H = 567
const ROOM_DOOR: Point = [197, 202]
const OFFICE_DOOR: Point = [661, 202]
const PLAZA: Point = [424, 370]
const DOCK_END: Point = [424, 536]

test('문 둘·광장·부두 끝에는 설 수 있다', () => {
  assert.ok(canStand(...ROOM_DOOR), '내 방 문 앞')
  assert.ok(canStand(...OFFICE_DOOR), '작업실 문 앞')
  assert.ok(canStand(...PLAZA), '광장 가운데')
  assert.ok(canStand(...DOCK_END), '아래 부두 끝')
})

test('집·나무·바다에는 못 선다', () => {
  // 바다: 지도 모서리와 섬 사이 물길
  for (const [x, y, name] of [
    [12, 12, '왼쪽 위 바다'],
    [838, 560, '오른쪽 아래 바다'],
    [160, 300, '내 방–광장 사이 물길'],
    [700, 300, '작업실–광장 사이 물길'],
  ] as [number, number, string][]) {
    assert.ok(!canStand(x, y), name)
  }
  // 집·나무: 그림이 그려진 자리라 그 뒤에 서지 않는다
  assert.ok(!canStand(197, 170), '내 방 집')
  assert.ok(!canStand(545, 180), '작업실 집')
  assert.ok(!canStand(94, 100), '벚나무')
})

test('걸을 수 있는 땅은 한 덩어리로 이어져 있다', () => {
  const STEP = 3
  const COLS = Math.floor(MAP_W / STEP)
  const ROWS = Math.floor(MAP_H / STEP)
  const idx = (c: number, r: number) => r * COLS + c
  const g = new Uint8Array(COLS * ROWS)
  let total = 0
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (canStand((c + 0.5) * STEP, (r + 0.5) * STEP)) {
        g[idx(c, r)] = 1
        total++
      }
    }
  }
  const start = idx(Math.floor(PLAZA[0] / STEP), Math.floor(PLAZA[1] / STEP))
  assert.ok(g[start], '광장이 격자 위에서 걸을 수 있는 칸이다')
  // 광장에서 8방향으로 번져 나가 닿는 칸 수를 센다
  const seen = new Uint8Array(COLS * ROWS)
  const stack = [start]
  seen[start] = 1
  let reached = 1
  while (stack.length) {
    const i = stack.pop()!
    const c = i % COLS
    const r = (i - c) / COLS
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue
        const nc = c + ox
        const nr = r + oy
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue
        const j = idx(nc, nr)
        if (g[j] && !seen[j]) {
          seen[j] = 1
          reached++
          stack.push(j)
        }
      }
    }
  }
  assert.equal(reached, total, '동떨어진 걸을 수 있는 칸이 없다')
})

/** path의 모든 선분이 땅 위를 지나는지 (from에서 시작) */
const onLand = (from: Point, path: Point[]): boolean => {
  let prev = from
  for (const p of path) {
    const n = Math.max(1, Math.ceil(Math.hypot(p[0] - prev[0], p[1] - prev[1])))
    for (let i = 0; i <= n; i++) {
      if (!canStand(prev[0] + ((p[0] - prev[0]) * i) / n, prev[1] + ((p[1] - prev[1]) * i) / n)) return false
    }
    prev = p
  }
  return true
}

test('광장에서 두 문까지 길이 있고, 그 길은 모두 땅 위다', () => {
  for (const [door, name] of [
    [ROOM_DOOR, '내 방 문'],
    [OFFICE_DOOR, '작업실 문'],
  ] as [Point, string][]) {
    const path = route(PLAZA, door)
    assert.ok(path.length > 0, `${name}까지 길이 있다`)
    assert.deepEqual(path[path.length - 1], door, `길의 끝이 ${name} 앞이다`)
    assert.ok(onLand(PLAZA, path), `${name}까지 가는 길이 모두 땅 위다`)
  }
})

test('바다·물건 위를 눌러도 가장 가까운 땅까지만 길을 낸다', () => {
  const path = route(PLAZA, [424, 430]) // 광장 아래 물
  assert.ok(path.length > 0)
  assert.ok(canStand(...path[path.length - 1]), '끝점은 설 수 있는 땅이다')
})

test('막힌 쪽으로 밀어도 가장자리를 따라 땅 위에 머문다', () => {
  // 광장에서 왼쪽 큰 나무·물 쪽으로 계속 밀어도 늘 설 수 있는 자리로만 미끄러진다
  let p: Point = [...PLAZA]
  for (let i = 0; i < 40; i++) {
    p = glide(p[0], p[1], -4, -2)
    assert.ok(canStand(...p), '미끄러진 자리도 땅이다')
  }
})
