import { dayKey, daysBetween } from '../domain/dates.js'

export const el = (n, e = {}, t = '') => {
  const i = document.createElement(n)
  for (const [s, r] of Object.entries(e)) {
    i.setAttribute(s, r)
  }
  if (t) {
    i.innerHTML = t
  }
  return i
}

export const esc = (n) =>
  n.replace(/[&<>"']/g, (e) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[e])

export const clockTime = (n) => {
  const e = new Date(n)
  return `${String(e.getHours()).padStart(2, '0')}:${String(e.getMinutes()).padStart(2, '0')}`
}

export const percent = (n) => `${Math.round(n * 100)}%`

export const stepBar = (n, e) =>
  `<div class="steps"><div class="bar"><i style="width:${percent(n / e)}"></i></div><span class="mono">${n} / ${e}</span></div>`

export const dday = (n) => (n < 0 ? `D+${-n}` : `D-${n}`)

export const timeAgo = (n) => {
  const e = Math.round((Date.now() - n) / 6e4)
  return e < 1
    ? '방금'
    : e < 60
      ? `${e}분 전`
      : e < 1440
        ? `${Math.round(e / 60)}시간 전`
        : `${Math.round(e / 60 / 24)}일 전`
}

export const dayLabel = (n) => {
  if (!n) return ''
  const e = daysBetween(n, dayKey())
  return e < 0
    ? `${-e}일 지남`
    : e < 2
      ? e
        ? '내일까지'
        : '오늘까지'
      : `${Number(n.slice(5, 7))}/${Number(n.slice(8))}까지`
}
