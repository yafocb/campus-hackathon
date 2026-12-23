/*
 * Web Audio의 중심. 오디오 컨텍스트와 버스(음악/효과음)를 한 번만 만들고, 소리 켜짐/꺼짐과
 * 브라우저의 '첫 클릭 전 소리 차단'을 여기서 다룬다.
 *
 *   source ─▶ musicBus(음악) ─┐
 *   source ─▶ sfxBus(효과음) ─┼─▶ master ─▶ destination
 *
 * 꺼짐은 master를 0으로 줄인다 (음악·날씨 효과음이 함께 꺼진다). 효과음 버스는 음악보다 작게 둔다.
 */
import { createToggle } from './toggle'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let musicBus: GainNode | null = null
let sfxBus: GainNode | null = null

/** 효과음은 음악보다 작게 (천둥 같은 큰 소리도 놀랄 만큼 커지지 않도록 전체를 눌러 둔다) */
const SFX_LEVEL = 0.55
const MUSIC_LEVEL = 0.85

/** 저장되는 소리 켜짐/꺼짐. 기본은 켜짐. 선택은 새로고침해도 유지된다 */
export const soundOn = createToggle(typeof localStorage === 'undefined' ? null : localStorage, 'mogak.sound', true)

/** 컨텍스트를 아직 안 만들었으면 만든다. (첫 사용 때 불린다) */
const ensure = (): AudioContext | null => {
  if (ctx) return ctx
  const Ctor = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
    (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    ctx = new Ctor()
  } catch {
    return null
  }
  master = ctx.createGain()
  master.gain.value = soundOn.get() ? 1 : 0
  master.connect(ctx.destination)
  musicBus = ctx.createGain()
  musicBus.gain.value = MUSIC_LEVEL
  musicBus.connect(master)
  sfxBus = ctx.createGain()
  sfxBus.gain.value = SFX_LEVEL
  sfxBus.connect(master)
  return ctx
}

export const audioCtx = (): AudioContext | null => ensure()
export const musicOut = (): GainNode | null => (ensure(), musicBus)
export const sfxOut = (): GainNode | null => (ensure(), sfxBus)

/** 지금 시각(초). 컨텍스트가 없으면 0 */
export const now = (): number => ctx?.currentTime ?? 0

/** 브라우저가 멈춰 둔 컨텍스트를 깨운다. 막혀 있으면 조용히 실패한다 */
export const unlock = (): void => {
  const c = ensure()
  if (c && c.state === 'suspended') void c.resume().catch(() => {})
}

/** 소리 켜짐/꺼짐을 master 음량에 부드럽게 반영한다 */
const applySound = (on: boolean): void => {
  const c = ensure()
  if (!c || !master) return
  if (on) unlock()
  const t = c.currentTime
  master.gain.cancelScheduledValues(t)
  master.gain.setValueAtTime(master.gain.value, t)
  master.gain.linearRampToValueAtTime(on ? 1 : 0, t + 0.25)
}

soundOn.subscribe(applySound)

/**
 * 첫 사용자 입력에 컨텍스트를 깨운다. (브라우저는 첫 클릭 전에는 소리를 막는다)
 * 한 번만 건다. 소리가 꺼져 있어도 깨워 두면, 켜는 순간 바로 난다.
 */
let armed = false
export const armAutoStart = (): void => {
  if (armed || typeof window === 'undefined') return
  armed = true
  const go = () => unlock()
  for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) {
    window.addEventListener(ev, go, { passive: true })
  }
}
