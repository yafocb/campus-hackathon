// 실행: npx tsx --test tests/weather.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ensure, nextSegment, pickType, sampleAt, TIMING, WEATHER_IDS, type Segment, type WeatherId,
} from '../src/weather/config'
import { createToggle, type Store } from '../src/audio/toggle'
import { buildLoop } from '../src/audio/synth'

/** 시드가 있는 난수 (core.test.ts와 같은 방식) */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 2 ** 32
}

const inRange = (ms: number, [lo, hi]: [number, number]) => ms >= lo * 1000 - 1 && ms <= hi * 1000 + 1

test('첫 구간은 맑음이고, 첫 날씨는 10~40초 안에 켜진다', () => {
  for (let s = 1; s < 40; s++) {
    const segs: Segment[] = []
    ensure(segs, seeded(s), 0, 1, TIMING)
    assert.equal(segs[0].kind, 'clear')
    assert.ok(inRange(segs[0].end - segs[0].start, TIMING.firstClear), `첫 맑음 ${segs[0].end}`)
    assert.equal(segs[0].fade, 0)
  }
})

test('맑음과 날씨가 번갈아 나오고, 길이와 페이드가 범위 안이다', () => {
  const segs: Segment[] = []
  ensure(segs, seeded(7), 0, 60 * 60 * 1000, TIMING) // 1시간 분량
  assert.ok(segs.length > 20)
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    // 시각이 끊김 없이 이어진다
    if (i > 0) assert.equal(s.start, segs[i - 1].end)
    if (s.kind === 'clear') {
      assert.ok(inRange(s.end - s.start, i === 0 ? TIMING.firstClear : TIMING.clear))
    } else {
      assert.ok(WEATHER_IDS.includes(s.kind))
      assert.ok(inRange(s.end - s.start, TIMING.weather))
      assert.ok(inRange(s.fade, TIMING.fade))
    }
    // 번갈아: 맑음 다음은 날씨, 날씨 다음은 맑음
    if (i > 0) assert.notEqual(s.kind === 'clear', segs[i - 1].kind === 'clear')
  }
})

test('같은 날씨가 연달아 나오지 않는다', () => {
  const segs: Segment[] = []
  ensure(segs, seeded(13), 0, 3 * 60 * 60 * 1000, TIMING)
  const weathers = segs.filter((s) => s.kind !== 'clear').map((s) => s.kind as WeatherId)
  for (let i = 1; i < weathers.length; i++) assert.notEqual(weathers[i], weathers[i - 1])
})

test('pickType은 바로 앞 종류를 피한다', () => {
  const rnd = seeded(99)
  for (const last of WEATHER_IDS) {
    for (let i = 0; i < 50; i++) assert.notEqual(pickType(rnd, last), last)
  }
})

test('sampleAt: 맑으면 0, 가운데면 1, 페이드 구간은 0~1', () => {
  const segs: Segment[] = []
  // 맑음 20s → 날씨(fade 4s) 100s
  const rnd = seeded(5)
  ensure(segs, rnd, 0, 1, TIMING)
  const clear = segs[0]
  const mid = (clear.start + clear.end) / 2
  assert.equal(sampleAt(segs, mid).intensity, 0)
  assert.equal(sampleAt(segs, mid).type, null)
  ensure(segs, rnd, 0, clear.end + 1, TIMING)
  const w = segs[1]
  assert.notEqual(w.kind, 'clear')
  // 켜지는 중간(페이드 절반)
  const half = sampleAt(segs, w.start + w.fade / 2)
  assert.ok(half.intensity > 0.2 && half.intensity < 0.8, `fade in ${half.intensity}`)
  // 한가운데는 1
  assert.equal(sampleAt(segs, (w.start + w.fade + w.end - w.fade) / 2).intensity, 1)
  assert.equal(sampleAt(segs, (w.start + w.fade + w.end) / 2).type, w.kind)
  // 꺼지는 중간
  const out = sampleAt(segs, w.end - w.fade / 2)
  assert.ok(out.intensity > 0.2 && out.intensity < 0.8, `fade out ${out.intensity}`)
})

test('nextSegment는 순수 함수다 (같은 입력 → 같은 결과)', () => {
  const a = nextSegment([], seeded(3), 0)
  const b = nextSegment([], seeded(3), 0)
  assert.deepEqual(a, b)
})

test('소리 토글: 기본 켜짐, 저장·복원, 구독', () => {
  const mem: Record<string, string> = {}
  const store: Store = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => void (mem[k] = v) }
  const t = createToggle(store, 'k', true)
  assert.equal(t.get(), true) // 기본 켜짐
  let seen: boolean | null = null
  const off = t.subscribe((v) => (seen = v))
  t.set(false)
  assert.equal(t.get(), false)
  assert.equal(seen, false)
  assert.equal(mem['k'], '0') // 저장됨
  // 새로고침: 같은 저장소로 다시 만들면 꺼짐이 유지된다
  assert.equal(createToggle(store, 'k', true).get(), false)
  t.set(true)
  assert.equal(mem['k'], '1')
  off()
  const before = seen
  t.set(false) // 구독 끊은 뒤에는 안 불린다
  assert.equal(seen, before)
})

test('소리 토글: 저장소가 없거나 값이 이상하면 기본값', () => {
  assert.equal(createToggle(null, 'k', true).get(), true)
  assert.equal(createToggle(null, 'k', false).get(), false)
  const bad: Store = { getItem: () => 'nonsense', setItem: () => {} }
  assert.equal(createToggle(bad, 'k', true).get(), true)
})

test('합성 반복음: 유한하고, 반복 이음새의 음량 차가 작다', () => {
  const sr = 44100
  for (const id of WEATHER_IDS) {
    const { left, right, sampleRate } = buildLoop(id, sr)
    assert.equal(sampleRate, sr)
    assert.ok(left.length > sr && left.length === right.length)
    // 모두 유한하고 [-1,1] 근처
    for (const ch of [left, right]) {
      for (let i = 0; i < ch.length; i += 97) {
        assert.ok(Number.isFinite(ch[i]) && Math.abs(ch[i]) < 4, `${id} 샘플 ${ch[i]}`)
      }
    }
    // 이음새(끝→처음) 근처 RMS 비교: 크로스페이드 덕에 음량이 꺼지거나 튀지 않아야 한다
    const win = Math.floor(sr * 0.05)
    const rms = (ch: Float32Array, from: number) => {
      let s = 0
      for (let i = 0; i < win; i++) s += ch[(from + i + ch.length) % ch.length] ** 2
      return Math.sqrt(s / win)
    }
    const head = rms(left, 0)
    const tail = rms(left, left.length - win)
    if (head > 1e-4 && tail > 1e-4) {
      const ratio = head / tail
      assert.ok(ratio > 0.4 && ratio < 2.5, `${id} 이음새 음량비 ${ratio.toFixed(2)}`)
    }
  }
})
