/*
 * 날씨 효과음. 모두 직접 합성한다 (외부 파일 없음).
 *  - 이어지는 소리(비·바람·풀벌레)는 synth.ts의 반복 버퍼를 loop로 돌린다 → 이음새 없음.
 *  - 한 번씩 나는 소리(천둥·새·물방울·풍경·풀벌레 울음)는 그때그때 노드로 만든다.
 * 모두 효과음 버스(sfxOut)로 나가므로, 소리 끄기나 음악과의 음량 균형이 한곳에서 적용된다.
 */
import type { WeatherId } from '../weather/config'
import { buildLoop } from './synth'
import { audioCtx, now, sfxOut, unlock } from './context'

/** 이어지는 소리의 전체 크기 (세기 0~1에 곱한다) */
const AMB_LEVEL = 0.9

const loopCache = new Map<WeatherId, AudioBuffer>()

const bufferFor = (ctx: AudioContext, id: WeatherId): AudioBuffer => {
  const hit = loopCache.get(id)
  if (hit) return hit
  const { left, right, sampleRate } = buildLoop(id, ctx.sampleRate)
  // synth는 ctx.sampleRate로 만들므로 그대로 쓴다
  const buf = ctx.createBuffer(2, left.length, sampleRate)
  buf.getChannelData(0).set(left)
  buf.getChannelData(1).set(right)
  loopCache.set(id, buf)
  return buf
}

interface Amb {
  id: WeatherId
  source: AudioBufferSourceNode
  gain: GainNode
}
let amb: Amb | null = null

const stopAmb = (fade = 0.6) => {
  if (!amb) return
  const ctx = audioCtx()
  const old = amb
  amb = null
  if (!ctx) return
  const t = ctx.currentTime
  old.gain.gain.cancelScheduledValues(t)
  old.gain.gain.setValueAtTime(old.gain.gain.value, t)
  old.gain.gain.linearRampToValueAtTime(0, t + fade)
  try {
    old.source.stop(t + fade + 0.05)
  } catch {
    /* noop */
  }
}

/**
 * 이어지는 소리를 지금 날씨에 맞춘다. 엔진이 매 프레임 세기(0~1)와 함께 부른다.
 * 종류가 바뀌면(맑음 사이를 두고) 갈아 끼우고, 같은 종류면 음량만 부드럽게 따라간다.
 */
export const setAmbience = (id: WeatherId | null, intensity: number): void => {
  const ctx = audioCtx()
  if (!ctx) return
  if (id === null || intensity <= 0.001) {
    if (amb) {
      const t = ctx.currentTime
      amb.gain.gain.cancelScheduledValues(t)
      amb.gain.gain.setValueAtTime(amb.gain.gain.value, t)
      amb.gain.gain.linearRampToValueAtTime(0, t + 0.3)
      if (id === null) stopAmb(0.35)
    }
    return
  }
  const out = sfxOut()
  if (!out) return
  if (!amb || amb.id !== id) {
    stopAmb(0.4)
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(out)
    const source = ctx.createBufferSource()
    source.buffer = bufferFor(ctx, id)
    source.loop = true
    source.connect(gain)
    source.start()
    amb = { id, source, gain }
  }
  const t = ctx.currentTime
  amb.gain.gain.cancelScheduledValues(t)
  amb.gain.gain.setValueAtTime(amb.gain.gain.value, t)
  amb.gain.gain.linearRampToValueAtTime(intensity * AMB_LEVEL, t + 0.15)
}

/** 날씨가 꺼질(섬을 떠날) 때: 이어지는 소리를 멈춘다 */
export const stopWeatherSound = (): void => stopAmb(0.4)

/* ── 한 번씩 나는 소리들 ── */

const noiseBurst = (ctx: AudioContext, dur: number): AudioBufferSourceNode => {
  const n = Math.floor(ctx.sampleRate * dur)
  const buf = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource()
  src.buffer = buf
  return src
}

const env = (ctx: AudioContext, peak: number, attack: number, decay: number, delay = 0): GainNode => {
  const g = ctx.createGain()
  const t = now() + delay
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
  return g
}

/**
 * 천둥 (뇌우). 서로 다른 소리가 나오도록 3가지 결(variant)을 무작위로 섞는다.
 * strength 0~1로 세기를 조절한다. 큰 소리도 깨지지 않게 전체 음량을 눌러 둔다.
 */
export const thunder = (strength = 1): void => {
  const ctx = audioCtx()
  const out = sfxOut()
  if (!ctx || !out) return
  unlock()
  const variant = Math.floor(Math.random() * 3)
  const lvl = (0.3 + 0.4 * strength) * [1, 0.85, 1.1][variant]
  // 낮은 우르릉 (긴 꼬리)
  const rumble = noiseBurst(ctx, 2.6)
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = [160, 110, 220][variant]
  const g1 = env(ctx, lvl, 0.04 + 0.04 * Math.random(), 2.2 + Math.random())
  rumble.connect(lp).connect(g1).connect(out)
  rumble.start(now())
  rumble.stop(now() + 2.9)
  // 날카로운 쩌적 (변형 0·2에만, 조금 뒤에)
  if (variant !== 1) {
    const crack = noiseBurst(ctx, 0.5)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1800
    const g2 = env(ctx, lvl * 0.5, 0.005, 0.4, 0.02 + 0.06 * Math.random())
    crack.connect(hp).connect(g2).connect(out)
    crack.start(now())
    crack.stop(now() + 0.6)
  }
}

/** 새소리 (비 갠 햇살): 음높이가 빠르게 오르내리는 짧은 지저귐 */
export const bird = (): void => {
  const ctx = audioCtx()
  const out = sfxOut()
  if (!ctx || !out) return
  const base = 1700 + Math.random() * 1400
  const notes = 2 + Math.floor(Math.random() * 3)
  for (let i = 0; i < notes; i++) {
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    const t0 = now() + i * (0.08 + Math.random() * 0.05)
    const f = base * (0.9 + Math.random() * 0.4)
    osc.frequency.setValueAtTime(f, t0)
    osc.frequency.exponentialRampToValueAtTime(f * 1.5, t0 + 0.05)
    osc.frequency.exponentialRampToValueAtTime(f * 1.1, t0 + 0.1)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11)
    osc.connect(g).connect(out)
    osc.start(t0)
    osc.stop(t0 + 0.14)
  }
}

/** 풍경 소리 (꽃바람): 금속성 울림 */
export const chime = (): void => {
  const ctx = audioCtx()
  const out = sfxOut()
  if (!ctx || !out) return
  const root = 1200 + Math.random() * 500
  for (const [mult, lvl] of [[1, 0.1], [2.76, 0.05], [5.4, 0.03]] as const) {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = root * mult
    const g = env(ctx, lvl, 0.005, 1.6 + Math.random())
    osc.connect(g).connect(out)
    osc.start(now())
    osc.stop(now() + 2.8)
  }
}

/** 작은 방울 소리 (눈): 맑고 짧은 핑 */
export const ding = (): void => {
  const ctx = audioCtx()
  const out = sfxOut()
  if (!ctx || !out) return
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  osc.frequency.value = 2000 + Math.random() * 900
  const g = env(ctx, 0.07, 0.004, 0.5)
  osc.connect(g).connect(out)
  osc.start(now())
  osc.stop(now() + 0.6)
}

/** 풀벌레 울음 한 번 (반딧불 밤): 공진 소음의 짧은 트릴 */
export const cricket = (): void => {
  const ctx = audioCtx()
  const out = sfxOut()
  if (!ctx || !out) return
  const src = noiseBurst(ctx, 0.5)
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 4200 + Math.random() * 800
  bp.Q.value = 22
  const g = ctx.createGain()
  const t0 = now()
  g.gain.setValueAtTime(0.0001, t0)
  for (let i = 0; i < 6; i++) {
    const t = t0 + i * 0.045
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0002, t + 0.035)
  }
  src.connect(bp).connect(g).connect(out)
  src.start(t0)
  src.stop(t0 + 0.4)
}

/** 날씨별 '한 번씩 나는 소리'. 엔진이 무작위로 부른다 (천둥은 번개와 맞춰 따로 부른다) */
export const WEATHER_ONESHOT: Partial<Record<WeatherId, () => void>> = {
  sunshower: bird,
  petals: chime,
  snow: ding,
  firefly: cricket,
}

