import { daysUntil, todayText } from '../core/dates'

/** 아주 작은 DOM 헬퍼. 프레임워크 없이 화면을 갈아끼우기 위한 최소 도구. */

export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  html = '',
): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (html) el.innerHTML = html
  return el
}

/** HTML에 사용자 입력을 넣을 때 이스케이프 */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export const timeText = (at: number) => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export const pct = (v: number) => `${Math.round(v * 100)}%`

/** 여러 쪽으로 나눈 화면에서 지금 몇 쪽인지 */
export const stepBar = (now: number, all: number) =>
  `<div class="steps"><div class="bar"><i style="width:${pct(now / all)}"></i></div><span class="mono">${now} / ${all}</span></div>`

export const dday = (d: number) => (d < 0 ? `D+${-d}` : `D-${d}`)

/** 지금부터 얼마 전인지 */
export const ago = (at: number): string => {
  const min = Math.round((Date.now() - at) / 60_000)
  if (min < 1) return '방금'
  if (min < 60) return `${min}분 전`
  if (min < 60 * 24) return `${Math.round(min / 60)}시간 전`
  return `${Math.round(min / 60 / 24)}일 전`
}

/** 목표일(YYYY-MM-DD)을 "오늘까지", "12/27까지", "2일 지남"으로. late가 false면 지난 날도 늦었다고 하지 않는다 */
export const dayText = (day: string, late = true): string => {
  if (!day) return ''
  const left = daysUntil(day, todayText())
  if (left < 0 && late) return `${-left}일 지남`
  if (left === 0 || left === 1) return left ? '내일까지' : '오늘까지'
  return `${shortDay(day)}까지`
}

export const shortDay = (day: string): string => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`
