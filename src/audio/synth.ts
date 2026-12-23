/*
 * 날씨 효과음을 '직접 합성'한다. CC0 음원이나 외부 파일을 쓰지 않으므로 공개 레포에서도 재배포가 자유롭다.
 *
 * 여기서는 '이어지는 소리'(비·바람·풀벌레)의 반복용 샘플만 순수하게 만든다. (천둥·새·물방울 같은
 * 한 번씩 나는 소리는 weatherSound.ts에서 Web Audio 노드로 그때그때 만든다.)
 *
 * 이음새 없는 반복
 *  - 소음(noise)에 필터를 걸어 음색을 만들고, '정수 배수 주기'의 사인들로만 음량을 흔들어(gust)
 *    버퍼 길이에 딱 맞게 되돌아오게 한다.
 *  - 끝의 fade초를 처음 fade초에 '등파워 크로스페이드'로 겹쳐, 반복 지점에서 음량이 꺼지거나 튀지 않게 한다.
 *  - 그래서 이 샘플은 Web Audio의 loop=true 만으로 영원히 매끄럽게 돈다 (타이머가 필요 없다).
 *
 * 이 모듈은 Float32Array만 다루고 Web Audio를 쓰지 않는다. 브라우저는 결과를 AudioBuffer에 복사하고,
 * 테스트(Node)는 같은 함수를 불러 이음새를 숫자로 잰다.
 */
import type { WeatherId } from '../weather/config'

export interface StereoLoop {
  left: Float32Array
  right: Float32Array
  sampleRate: number
}

/** 되돌릴 수 있는 난수 (mulberry32) */
export const prng = (seed: number): (() => number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const fillNoise = (n: number, rnd: () => number): Float32Array => {
  const b = new Float32Array(n)
  for (let i = 0; i < n; i++) b[i] = rnd() * 2 - 1
  return b
}

/** 1차 저역통과 (높은 음을 깎아 '웅웅/쉬이' 쪽으로) */
const lowpass = (b: Float32Array, sr: number, hz: number): void => {
  const a = Math.exp((-2 * Math.PI * hz) / sr)
  let y = 0
  for (let i = 0; i < b.length; i++) {
    y = a * y + (1 - a) * b[i]
    b[i] = y
  }
}

/** 1차 고역통과 (낮은 음을 깎아 '쏴아' 쪽으로) */
const highpass = (b: Float32Array, sr: number, hz: number): void => {
  const a = Math.exp((-2 * Math.PI * hz) / sr)
  let yPrev = 0
  let xPrev = 0
  for (let i = 0; i < b.length; i++) {
    const x = b[i]
    const y = a * (yPrev + x - xPrev)
    b[i] = y
    yPrev = y
    xPrev = x
  }
}

/** 2차 공진 대역통과 (풀벌레의 또렷한 음높이용) */
const bandpass = (b: Float32Array, sr: number, freq: number, q: number): void => {
  const w0 = (2 * Math.PI * freq) / sr
  const alpha = Math.sin(w0) / (2 * q)
  const b0 = alpha
  const b2 = -alpha
  const a0 = 1 + alpha
  const a1 = -2 * Math.cos(w0)
  const a2 = 1 - alpha
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  for (let i = 0; i < b.length; i++) {
    const x0 = b[i]
    const y0 = (b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2) / a0
    b[i] = y0
    x2 = x1
    x1 = x0
    y2 = y1
    y1 = y0
  }
}

/** 버퍼 길이에 딱 맞게 반복되는 음량 흔들림 (정수 주기 사인의 합). 0~1 */
const gustEnv = (n: number, comps: [cycles: number, depth: number, phase: number][]): Float32Array => {
  const env = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let v = 1
    for (const [cycles, depth, phase] of comps) {
      v += depth * Math.sin((i / n) * cycles * 2 * Math.PI + phase)
    }
    env[i] = v < 0 ? 0 : v
  }
  return env
}

/** 끝 fade초를 처음 fade초에 등파워로 겹쳐, n+fade 길이를 n 길이의 '이음새 없는' 버퍼로 만든다 */
const crossfadeWrap = (buf: Float32Array, fade: number): Float32Array => {
  const n = buf.length - fade
  const out = new Float32Array(n)
  out.set(buf.subarray(0, n))
  for (let i = 0; i < fade; i++) {
    const t = (i + 1) / (fade + 1)
    const gHead = Math.cos((1 - t) * 0.5 * Math.PI) // 처음이 커짐
    const gTail = Math.cos(t * 0.5 * Math.PI) // 끝이 작아짐
    out[i] = out[i] * gHead + buf[n + i] * gTail
  }
  return out
}

interface Shape {
  seconds: number
  seed: number
  gain: number
  /** 음색 필터 (순서대로 적용) */
  hp?: number
  lp?: number
  /** 공진(풀벌레 음높이) */
  res?: [freq: number, q: number]
  /** 음량 흔들림 성분들 */
  gust?: [cycles: number, depth: number, phase: number][]
  /** 빠른 울림(풀벌레 트릴 등)을 곱한다: [주기, 날카로움 0~1] */
  trill?: [cycles: number, sharp: number]
}

/** 한 겹(mono) 소리를 만든다. 반복 fade 몫(fadeN)을 더 만들어 두고, 아직 crossfade는 안 한다 */
const layer = (sr: number, totalN: number, s: Shape): Float32Array => {
  const b = fillNoise(totalN, prng(s.seed))
  if (s.res) bandpass(b, sr, s.res[0], s.res[1])
  if (s.hp) highpass(b, sr, s.hp)
  if (s.lp) lowpass(b, sr, s.lp)
  const env = gustEnv(totalN, s.gust ?? [])
  let trill: Float32Array | null = null
  if (s.trill) {
    const [cycles, sharp] = s.trill
    trill = new Float32Array(totalN)
    for (let i = 0; i < totalN; i++) {
      const p = Math.sin((i / totalN) * cycles * 2 * Math.PI)
      // sharp이 1에 가까울수록 더 뾰족한 on/off (풀벌레 트릴)
      trill[i] = Math.max(0, (p - (1 - sharp)) / sharp) ** 1.5
    }
  }
  for (let i = 0; i < totalN; i++) {
    b[i] *= s.gain * env[i] * (trill ? trill[i] : 1)
  }
  return b
}

/** 여러 겹을 섞은 스테레오 반복 버퍼를 만든다 */
const build = (sr: number, seconds: number, layers: Shape[]): StereoLoop => {
  const n = Math.round(sr * seconds)
  const fade = Math.round(sr * 0.5)
  const total = n + fade
  const mixL = new Float32Array(total)
  const mixR = new Float32Array(total)
  for (const s of layers) {
    const l = layer(sr, total, s)
    const r = layer(sr, total, { ...s, seed: s.seed * 2654435761 + 12345 })
    for (let i = 0; i < total; i++) {
      mixL[i] += l[i]
      mixR[i] += r[i]
    }
  }
  return { left: crossfadeWrap(mixL, fade), right: crossfadeWrap(mixR, fade), sampleRate: sr }
}

/**
 * 날씨별 '이어지는 소리'의 반복 버퍼를 만든다. 세기(소리 크기)는 재생 쪽에서 조절한다.
 * 종류마다 음색과 바람의 흔들림만 다르다.
 */
export const buildLoop = (id: WeatherId, sr: number): StereoLoop => {
  switch (id) {
    case 'rain': // 잔잔한 빗소리: 가는 쏴아 + 옅은 저음
      return build(sr, 6, [
        { seconds: 6, seed: 101, gain: 0.5, hp: 900, lp: 8000, gust: [[2, 0.12, 0]] },
        { seconds: 6, seed: 202, gain: 0.18, hp: 300, lp: 1800, gust: [[1, 0.1, 1]] },
      ])
    case 'storm': // 굵은 빗소리 + 낮은 우르릉
      return build(sr, 6, [
        { seconds: 6, seed: 111, gain: 0.62, hp: 600, lp: 7000, gust: [[2, 0.18, 0]] },
        { seconds: 6, seed: 222, gain: 0.34, hp: 120, lp: 900, gust: [[1, 0.22, 0.5]] },
        { seconds: 6, seed: 333, gain: 0.14, lp: 180, gust: [[1, 0.5, 0]] },
      ])
    case 'snow': // 낮은 겨울바람 + 아주 옅은 높은 휘파람
      return build(sr, 8, [
        { seconds: 8, seed: 141, gain: 0.34, lp: 320, gust: [[1, 0.55, 0], [2, 0.2, 1.1]] },
        { seconds: 8, seed: 242, gain: 0.05, hp: 2600, lp: 6000, gust: [[1, 0.7, 0.3]] },
      ])
    case 'fog': // 낮은 공기 소리 + 멀리서 들리는 물소리(아주 느린 일렁임)
      return build(sr, 8, [
        { seconds: 8, seed: 151, gain: 0.26, lp: 200, gust: [[1, 0.25, 0]] },
        { seconds: 8, seed: 252, gain: 0.12, hp: 250, lp: 1200, gust: [[1, 0.5, 2.0], [2, 0.15, 0]] },
      ])
    case 'petals': // 산들바람 (부드럽고 가벼움)
      return build(sr, 8, [
        { seconds: 8, seed: 161, gain: 0.3, hp: 180, lp: 900, gust: [[1, 0.4, 0], [3, 0.12, 0.7]] },
      ])
    case 'gale': // 세기가 오르내리는 바람
      return build(sr, 8, [
        { seconds: 8, seed: 171, gain: 0.46, lp: 700, gust: [[1, 0.7, 0], [2, 0.3, 1.3], [3, 0.12, 0]] },
        { seconds: 8, seed: 272, gain: 0.1, hp: 1500, lp: 5000, gust: [[1, 0.8, 0.2]] },
      ])
    case 'sunshower': // 비 갠 햇살: 아주 옅은 공기 바닥 (새소리는 한 번씩 따로)
      return build(sr, 7, [
        { seconds: 7, seed: 181, gain: 0.12, hp: 300, lp: 2500, gust: [[1, 0.3, 0]] },
      ])
    case 'firefly': // 반딧불 밤: 풀벌레 트릴 + 낮은 밤공기
      return build(sr, 7, [
        { seconds: 7, seed: 191, gain: 0.16, res: [4600, 18], trill: [28, 0.6], gust: [[1, 0.3, 0]] },
        { seconds: 7, seed: 292, gain: 0.12, res: [3200, 14], trill: [21, 0.55], gust: [[1, 0.3, 2]] },
        { seconds: 7, seed: 393, gain: 0.14, lp: 240, gust: [[1, 0.2, 0]] },
      ])
  }
}
