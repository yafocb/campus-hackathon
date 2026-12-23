export const MULT_STEP = 0.1

export const MULT_MAX = 1.3

export const dreadedTasks = (n) => {
  const e = new Map()
  for (const t of Object.values(n)) {
    if (t) {
      e.set(t, (e.get(t) ?? 0) + 1)
    }
  }
  return [...e]
    .filter(([, t]) => t >= 2)
    .sort((t, i) => i[1] - t[1])
    .map(([t]) => t)
}

export const newAuction = (n) => ({ taskId: n, mult: 1 })

export const raiseMult = (n) => ({ ...n, mult: Math.min(MULT_MAX, Math.round((n.mult + MULT_STEP) * 10) / 10) })

export const handUp = (n, e) => ({ ...n, winner: e, by: 'hand' })

export const drawPool = (n, e, t) => {
  const i = e.filter((s) => t[s.id] !== n)
  return i.length ? i : e
}

export const drawLots = (n, e, t = Math.random) => ({ ...n, winner: e[Math.floor(t() * e.length)].id, by: 'draw' })

export const wantedMult = (n, e) => 1 + Math.min(3, Math.max(0, 5 - n.taste[e])) * MULT_STEP

export const willingPeople = (n, e, t, i) =>
  t.filter((s) => i[s.id] !== n.taskId && wantedMult(s, e) <= n.mult + 1e-9).sort((s, r) => r.skill[e] - s.skill[e])

export const runAuction = (n, e, t, i, s = Math.random) => {
  for (let r = n; ; r = raiseMult(r)) {
    const a = willingPeople(r, e, t, i)
    if (a.length) return handUp(r, a[0].id)
    if (r.mult >= MULT_MAX - 1e-9) return drawLots(r, drawPool(n.taskId, t, i), s)
  }
}
