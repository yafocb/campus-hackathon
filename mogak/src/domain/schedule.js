import { addDays, daysBetween } from './dates.js'

export const planDays = (n, e, t, i) => {
  const s = Math.max(0, daysBetween(i, t))
  const r = s > 1 ? s - 1 : s
  const a = new Map()
  const o = new Map()
  const f = [...n]
  for (; f.length;) {
    const c = f.findIndex((v) => v.after.every((A) => !f.some((m) => m.id === A)))
    const [h] = f.splice(Math.max(0, c), 1)
    const p = e[h.id]
    const d = Math.max(o.get(p) ?? 0, ...h.after.map((v) => a.get(v) ?? 0)) + h.hours
    a.set(h.id, d)
    o.set(p, d)
  }
  const l = Math.max(1, ...a.values())
  return Object.fromEntries([...a].map(([c, h]) => [c, addDays(t, Math.ceil((h / l) * r))]))
}
