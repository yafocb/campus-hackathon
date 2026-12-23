export const PITCH = (40 * Math.PI) / 180

export function viewHeight(n, e, t, i, s, r) {
  if (r === 2) {
    const f = t ? i + 6.4 : 33
    const l = t ? s + 4 : 27
    return (Math.max((f + 2.5) / n, l * Math.sin(PITCH) + 7.5) * e) / Math.max(140, e - 208)
  }
  const a = t ? (r === 1 ? 9.4 : 13.4 + (s - 6.4) * 0.81) : r === 1 ? 12.2 : 19.7
  const o = Math.max(e * 0.38, e - 265)
  return Math.max(a, (t ? (r === 1 ? 6.7 : 9.1) : 7.5) / n, ((t ? 4 : 5) * e) / o)
}

export function roomViewTarget(n, e, t, i, s, r) {
  if (r === 2) return [0, 1.64, 0]
  if (r === 1) return [n, 1.27, e]
  const a = Math.min(1, Math.max(0.13, 1.42 - t))
  const o = i < 525 ? 0.84 : 1.16
  return [n * a, o, e * (s > 7 ? 0.24 : 0.16)]
}

export const FLAT = Math.cos(PITCH)
