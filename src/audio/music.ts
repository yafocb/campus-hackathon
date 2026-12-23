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
  /** 방에 처음 들어갈 때 재생을 시작할 지점 (초). 조용한 도입부를 건너뛴다 */
  firstStart: number
  /** 본편 안의 반복 구간 (초). 화음·박자가 비슷해 돌아도 음량이 꺼지지 않는 두 지점 */
  loopStart: number
  loopEnd: number
  /** loopEnd 앞에서 loopStart 바로 앞 소리를 겹쳐 두는 길이 (초) */
  crossfade: number
  /** 겹치는 곡선. 음색이 다르면 등파워, 비슷하면 직선 */
  curve: 'equal-power' | 'linear'
}

/**
 * 컨셉(세계관) → 곡. loopStart/loopEnd/crossfade/curve는 본편 안에서 화음·박자가 맞는 두 지점을
 * 찾아 쓴다(loops.py로 측정). 예전엔 끝 페이드와 조용한 도입부를 이어 반복마다 음량이 꺼졌는데,
 * 이제 본편 중간끼리 이어 음량이 유지된다 (docs/audio-credits.md 참고).
 */
export const TRACKS: Record<WorldId, Track> = {
  fantasy: { url: '/music/fantasy.mp3', firstStart: 13.5, loopStart: 34.5977, loopEnd: 106.5905, crossfade: 1.2, curve: 'equal-power' },
  modern: { url: '/music/modern.mp3', firstStart: 22.0, loopStart: 30.8593, loopEnd: 143.8005, crossfade: 1.2, curve: 'linear' },
  steam: { url: '/music/steam.mp3', firstStart: 14.5, loopStart: 49.1102, loopEnd: 132.9400, crossfade: 2.4, curve: 'equal-power' },
  cyber: { url: '/music/cyber.mp3', firstStart: 25.0, loopStart: 37.7788, loopEnd: 157.7789, crossfade: 1.2, curve: 'linear' },
  sf: { url: '/music/sf.mp3', firstStart: 25.0, loopStart: 30.3253, loopEnd: 150.3260, crossfade: 1.2, curve: 'equal-power' },
  cafe: { url: '/music/cafe.mp3', firstStart: 13.0, loopStart: 44.5359, loopEnd: 139.2888, crossfade: 2.4, curve: 'equal-power' },
}

/** 방에 들어가고 나갈 때의 페이드 (초) */
const ENTER_FADE = 1.6
const LEAVE_FADE = 1.2
/** 컨셉이 바뀔 때 두 곡이 겹치는 시간 (초) */
const SWITCH_FADE = 2.2
/** 음악 음량. 여섯 곡 모두 최대치가 0dB를 살짝 넘어(클리핑) 조금 낮춰 둔다 */
const LEVEL = 0.86

interface Loop { buffer: AudioBuffer; loopStart: number }

/**
 * [firstStart→loopEnd] 구간을 담되, loopEnd 앞 crossfade초에 loopStart 바로 앞 소리를 겹쳐
 * 이음새를 맞춘 버퍼를 만든다. 재생은 처음 한 번 firstStart부터 흐른 뒤 loopEnd에서 loopStart로
 * 돌아가 무한 반복한다(AudioBufferSourceNode loop/loopStart/loopEnd). loops.py 끝부분과 같은 계산.
 */
const buildLoopBuffer = (ctx: BaseAudioContext, src: AudioBuffer, t: Track): Loop => {
  const sr = src.sampleRate
  const fs = Math.max(0, Math.round(t.firstStart * sr))
  const si = Math.round(t.loopStart * sr)
  const ei = Math.min(src.length, Math.round(t.loopEnd * sr))
  const k = Math.min(Math.round(t.crossfade * sr), si - fs, Math.floor((ei - si) / 2))
  const total = ei - fs
  const ch = src.numberOfChannels
  const out = ctx.createBuffer(ch, total, sr)
  const equal = t.curve === 'equal-power'
  for (let c = 0; c < ch; c++) {
    const inp = src.getChannelData(c)
    const o = out.getChannelData(c)
    // firstStart → (loopEnd - crossfade) 를 그대로 옮긴다
    for (let j = 0; j < total - k; j++) o[j] = inp[fs + j] ?? 0
    // 끝 crossfade초: loopEnd 앞 소리(gTail)와 loopStart 앞 소리(gHead)를 겹친다
    for (let j = 0; j < k; j++) {
      const u = (j + 0.5) / k
      const gHead = equal ? Math.sin(u * 0.5 * Math.PI) : u
      const gTail = equal ? Math.cos(u * 0.5 * Math.PI) : 1 - u
      o[total - k + j] = (inp[ei - k + j] ?? 0) * gTail + (inp[si - k + j] ?? 0) * gHead
    }
  }
  return { buffer: out, loopStart: (si - fs) / sr }
}

/** 최근 2개만 두는 반복 버퍼 보관함 */
const cache = new Map<string, Loop>()
const CACHE_MAX = 2
const touch = (key: string, loop: Loop) => {
  cache.delete(key)
  cache.set(key, loop)
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string)
}

const loading = new Map<string, Promise<Loop>>()

const loadLoop = (ctx: AudioContext, key: string, t: Track): Promise<Loop> => {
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
const start = (ctx: AudioContext, key: string, loop: Loop, fade: number) => {
  const out = musicOut()
  if (!out) return
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.connect(out)
  const source = ctx.createBufferSource()
  source.buffer = loop.buffer
  source.loop = true
  // 처음엔 0(=firstStart)부터 흐르고, loopEnd(버퍼 끝)에서 loopStart로 돌아가 반복한다
  source.loopStart = loop.loopStart
  source.loopEnd = loop.buffer.duration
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
