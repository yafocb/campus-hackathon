/*
 * 섬 날씨의 설정과 일정(스케줄) 로직. 그림·소리·DOM과 무관한 순수 모듈이라 그대로 테스트한다.
 *
 * 켜고 끄는 규칙
 *  - 섬에 들어오면 맑음으로 시작하고, 첫 날씨는 FIRST(10~40초) 안에 켜진다.
 *  - 날씨는 WEATHER(40~150초) 동안 이어지고, 그 뒤 맑음이 CLEAR(30~120초) 이어진다. 이를 번갈아 반복.
 *  - 종류는 무작위로 고르되 바로 앞 날씨와 같은 종류는 피한다.
 *  - 각 날씨는 FADE(3~6초)에 걸쳐 서서히 켜지고 꺼진다. (그림 세기와 소리 음량이 함께 따라간다)
 *  - 모든 계산은 '프레임 수'가 아니라 '시각(ms)' 기준이라, 탭을 숨겼다 돌아와도 꼬이지 않는다.
 */

/** 날씨 8종. id는 그림(paint)·소리(weatherSound)·주소 override에서 그대로 쓴다 */
export type WeatherId =
  | 'rain' // 비
  | 'storm' // 뇌우
  | 'snow' // 눈
  | 'fog' // 안개
  | 'petals' // 꽃바람
  | 'gale' // 돌풍과 낙엽
  | 'sunshower' // 비 갠 햇살
  | 'firefly' // 반딧불 밤

export const WEATHER_IDS: WeatherId[] = ['rain', 'storm', 'snow', 'fog', 'petals', 'gale', 'sunshower', 'firefly']

/** 사람에게 보여 줄 한국어 이름 (안내·보고용. UI에는 드러내지 않는다) */
export const WEATHER_NAMES: Record<WeatherId, string> = {
  rain: '비',
  storm: '뇌우',
  snow: '눈',
  fog: '안개',
  petals: '꽃바람',
  gale: '돌풍과 낙엽',
  sunshower: '비 갠 햇살',
  firefly: '반딧불 밤',
}

/** 모든 시간 값은 초 단위다. 여기 한곳에서만 바꾼다 */
export interface WeatherTiming {
  /** 섬에 들어온 뒤 첫 날씨까지의 맑은 시간 (초) */
  firstClear: [min: number, max: number]
  /** 날씨와 날씨 사이의 맑은 시간 (초) */
  clear: [min: number, max: number]
  /** 날씨가 이어지는 시간 (초) */
  weather: [min: number, max: number]
  /** 켜지고 꺼지는 데 걸리는 시간 (초) */
  fade: [min: number, max: number]
}

export const TIMING: WeatherTiming = {
  firstClear: [10, 40],
  clear: [30, 120],
  weather: [40, 150],
  fade: [3, 6],
}

/** 한 구간: 맑음이거나 한 날씨. 시각은 ms (성능 타임라인 기준) */
export interface Segment {
  kind: 'clear' | WeatherId
  /** 시작·끝 시각 (ms) */
  start: number
  end: number
  /** 켜지고 꺼지는 시간 (ms). 맑음은 0 */
  fade: number
}

const sec = (n: number) => n * 1000
const lerp = (rnd: () => number, [a, b]: [number, number]) => a + rnd() * (b - a)
const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n)

/** 바로 앞 날씨(last)와 다른 종류를 무작위로 고른다. last가 없으면 아무거나 */
export const pickType = (rnd: () => number, last: WeatherId | null, ids: WeatherId[] = WEATHER_IDS): WeatherId => {
  const pool = last && ids.length > 1 ? ids.filter((w) => w !== last) : ids
  return pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))]
}

/**
 * 지금까지의 구간 목록 뒤에 올 다음 구간 하나를 만든다 (순수 함수).
 * segs가 비어 있으면 t0에서 '첫 맑음'으로 시작한다.
 */
export const nextSegment = (
  segs: Segment[],
  rnd: () => number,
  t0: number,
  timing: WeatherTiming = TIMING,
): Segment => {
  if (segs.length === 0) {
    return { kind: 'clear', start: t0, end: t0 + sec(lerp(rnd, timing.firstClear)), fade: 0 }
  }
  const prev = segs[segs.length - 1]
  if (prev.kind === 'clear') {
    // 맑음 다음에는 날씨. 바로 앞 날씨 종류는 피한다
    let last: WeatherId | null = null
    for (let i = segs.length - 1; i >= 0; i--) {
      if (segs[i].kind !== 'clear') {
        last = segs[i].kind as WeatherId
        break
      }
    }
    return {
      kind: pickType(rnd, last),
      start: prev.end,
      end: prev.end + sec(lerp(rnd, timing.weather)),
      fade: sec(lerp(rnd, timing.fade)),
    }
  }
  // 날씨 다음에는 맑음
  return { kind: 'clear', start: prev.end, end: prev.end + sec(lerp(rnd, timing.clear)), fade: 0 }
}

/** now(ms) 까지 덮이도록 구간을 이어 붙인다. segs를 직접 늘린다 */
export const ensure = (
  segs: Segment[],
  rnd: () => number,
  t0: number,
  now: number,
  timing: WeatherTiming = TIMING,
): void => {
  let guard = 0
  while ((segs.length === 0 || segs[segs.length - 1].end <= now) && guard++ < 10000) {
    segs.push(nextSegment(segs, rnd, t0, timing))
  }
}

export interface WeatherSample {
  /** 지금 켜져 있는 날씨. 맑으면 null */
  type: WeatherId | null
  /** 그림 세기·소리 음량 0~1 */
  intensity: number
}

/** now(ms) 시점의 날씨와 세기를 구한다 (순수 함수) */
export const sampleAt = (segs: Segment[], now: number): WeatherSample => {
  for (const s of segs) {
    if (now < s.start || now >= s.end) continue
    if (s.kind === 'clear') return { type: null, intensity: 0 }
    const f = s.fade
    const up = f <= 0 ? 1 : clamp01((now - s.start) / f)
    const down = f <= 0 ? 1 : clamp01((s.end - now) / f)
    return { type: s.kind, intensity: Math.min(up, down) }
  }
  return { type: null, intensity: 0 }
}
