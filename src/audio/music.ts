/*
 * 방(내 방·팀 작업실)의 배경음악. 컨셉(세계관)마다 한 곡을 끊김 없이 무한 반복한다.
 *
 * 끊김 없는 반복
 *  - <audio loop>는 MP3 앞뒤 여백 때문에 틈이 생긴다. 그래서 Web Audio로 디코드한 뒤,
 *    곡의 '본편' 구간[start,end]만 골라 끝 crossfade초를 처음에 등파워로 겹친 '반복용 버퍼'를
 *    미리 만든다. 이걸 AudioBufferSourceNode의 loop로 돌리면 디코더 지연·탭 백그라운드와 무관하게
 *    이음새가 맞는다 (타이머가 필요 없다).
 *  - end는 곡이 서서히 작아지거나 무음으로 끝나는 꼬리 앞에 둔다. 그래서 반복 지점에서 음량이
 *    꺼지는 느낌이 없다. 값은 ffmpeg로 잰 뒤 TRACKS 한곳에 적어 둔다.
 *
 * 전환
 *  - 방에 들어가면 서서히 켜지고, 컨셉이 바뀌면 두 곡이 겹치며 넘어가고, 나가면 서서히 꺼진다.
 *  - 빠르게 드나들거나 연달아 바꿔도, 원하는 곡만 남도록 세대(gen) 번호로 걸러 겹쳐 쌓이지 않게 한다.
 *
 * 메모리
 *  - 곡은 들어갈 때 처음 한 번만 불러온다. 풀어 놓은 버퍼는 크니(스테레오 1분 ≈ 20MB) 최근 2개만 둔다.
 */
import type { WorldId } from '../core/worlds'
import { audioCtx, musicOut, unlock } from './context'

interface Track {
  url: string
  /** 반복에 쓸 본편 구간 (초). 앞 여백과 끝 꼬리(페이드아웃/무음)를 뺀다 */
  start: number
  end: number
  /** 반복 지점 crossfade 길이 (초) */
  crossfade: number
}

/** 컨셉(세계관) → 곡. 구간 값은 ffmpeg로 잰 값이다 (docs/audio-credits.md 참고) */
export const TRACKS: Record<WorldId, Track> = {
  fantasy: { url: '/music/fantasy.mp3', start: 0.2, end: 171.5, crossfade: 5 },
  modern: { url: '/music/modern.mp3', start: 0.1, end: 172.0, crossfade: 5 },
  steam: { url: '/music/steam.mp3', start: 0.9, end: 172.3, crossfade: 5 },
  cyber: { url: '/music/cyber.mp3', start: 0.2, end: 171.8, crossfade: 5 },
  sf: { url: '/music/sf.mp3', start: 0.2, end: 174.3, crossfade: 5 },
  cafe: { url: '/music/cafe.mp3', start: 1.1, end: 167.9, crossfade: 5 },
}

/** 방에 들어가고 나갈 때의 페이드 (초) */
const ENTER_FADE = 1.6
const LEAVE_FADE = 1.2
/** 컨셉이 바뀔 때 두 곡이 겹치는 시간 (초) */
const SWITCH_FADE = 2.2
const LEVEL = 1

/** 본편 구간을 골라 끝을 처음에 겹친 '반복용' 버퍼를 만든다 */
const buildLoopBuffer = (ctx: BaseAudioContext, src: AudioBuffer, t: Track): AudioBuffer => {
  const sr = src.sampleRate
  const s = Math.max(0, Math.floor(t.start * sr))
  const e = Math.min(src.length, Math.floor(t.end * sr))
  const fade = Math.min(Math.floor(t.crossfade * sr), Math.floor((e - s) / 2))
  const n = e - s - fade
  const ch = src.numberOfChannels
  const out = ctx.createBuffer(ch, n, sr)
  for (let c = 0; c < ch; c++) {
    const inp = src.getChannelData(c)
    const o = out.getChannelData(c)
    for (let i = 0; i < n; i++) o[i] = inp[s + i]
    // 끝 fade초를 처음 fade초에 등파워로 겹친다
    for (let i = 0; i < fade; i++) {
      const x = (i + 1) / (fade + 1)
      const gHead = Math.cos((1 - x) * 0.5 * Math.PI)
      const gTail = Math.cos(x * 0.5 * Math.PI)
      o[i] = o[i] * gHead + inp[s + n + i] * gTail
    }
  }
  return out
}

/** 최근 2개만 두는 반복 버퍼 보관함 */
const cache = new Map<string, AudioBuffer>()
const CACHE_MAX = 2
const touch = (key: string, buf: AudioBuffer) => {
  cache.delete(key)
  cache.set(key, buf)
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string)
}

const loading = new Map<string, Promise<AudioBuffer>>()

const loadLoop = (ctx: AudioContext, key: string, t: Track): Promise<AudioBuffer> => {
  const hit = cache.get(key)
  if (hit) {
    touch(key, hit)
    return Promise.resolve(hit)
  }
  const inflight = loading.get(key)
  if (inflight) return inflight
  const p = fetch(t.url)
    .then((r) => r.arrayBuffer())
    .then((buf) => ctx.decodeAudioData(buf))
    .then((decoded) => {
      const loop = buildLoopBuffer(ctx, decoded, t)
      touch(key, loop)
      loading.delete(key)
      return loop
    })
  loading.set(key, p)
  return p
}

interface Voice {
  key: string
  source: AudioBufferSourceNode
  gain: GainNode
}

let voices: Voice[] = []
/** 지금 원하는 곡. 비동기 로드가 끝났을 때 아직 이 곡을 원하면 재생한다 */
let wanted: string | null = null
let gen = 0

/** 한 목소리를 fade초에 걸쳐 줄이고 멈춘다 */
const fadeOut = (v: Voice, ctx: AudioContext, fade: number) => {
  const t = ctx.currentTime
  v.gain.gain.cancelScheduledValues(t)
  v.gain.gain.setValueAtTime(v.gain.gain.value, t)
  v.gain.gain.linearRampToValueAtTime(0, t + fade)
  try {
    v.source.stop(t + fade + 0.05)
  } catch {
    /* 이미 멈췄을 수 있다 */
  }
}

/** 어떤 key의 곡을 fade in으로 재생한다 (이미 로드된 버퍼) */
const start = (ctx: AudioContext, key: string, buf: AudioBuffer, fade: number) => {
  const out = musicOut()
  if (!out) return
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.connect(out)
  const source = ctx.createBufferSource()
  source.buffer = buf
  source.loop = true
  source.loopStart = 0
  source.loopEnd = buf.duration
  source.connect(gain)
  source.start()
  const t = ctx.currentTime
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(LEVEL, t + fade)
  const v: Voice = { key, source, gain }
  source.onended = () => {
    voices = voices.filter((x) => x !== v)
    try {
      gain.disconnect()
    } catch {
      /* noop */
    }
  }
  voices.push(v)
}

/**
 * 한 곡(임의의 url)을 재생한다. 나중에 내 방 LP 플레이어가 곡을 지정할 때 쓰도록 열어 둔다.
 * 지금 나는 곡을 겹치며 넘어간다.
 */
export const playTrack = (track: Track, key = track.url, fade = SWITCH_FADE): void => {
  const ctx = audioCtx()
  if (!ctx) return
  unlock()
  if (wanted === key && voices.some((v) => v.key === key)) return
  wanted = key
  const my = ++gen
  // 다른 곡은 겹치며 사라지게 한다 (같은 곡이 이미 나면 그대로 둔다)
  for (const v of voices) if (v.key !== key) fadeOut(v, ctx, fade)
  if (voices.some((v) => v.key === key)) return
  void loadLoop(ctx, key, track)
    .then((buf) => {
      if (wanted !== key || my !== gen) return // 그새 다른 곡으로 바뀌었다
      start(ctx, key, buf, fade)
    })
    .catch(() => {
      /* 네트워크/디코드 실패 — 조용히 무시 */
    })
}

/** 컨셉(세계관)의 배경음악으로 넘어간다. fade를 주면 처음 켤 때의 길이를 바꾼다 */
export const playConcept = (world: WorldId): void => {
  const first = voices.length === 0
  playTrack(TRACKS[world], world, first ? ENTER_FADE : SWITCH_FADE)
}

/** 방을 나갈 때: 모든 곡을 서서히 끈다 */
export const stopMusic = (): void => {
  const ctx = audioCtx()
  wanted = null
  gen++
  if (!ctx) {
    voices = []
    return
  }
  for (const v of voices) fadeOut(v, ctx, LEAVE_FADE)
}
