export const topicsFrom = (n, e) => {
  const t = []
  for (const i of n) {
    let s = t.find((o) => o.title === i.topic)
    if (!s) {
      t.push((s = { id: `g${t.length + 1}`, title: i.topic, subs: [] }))
    }
    let r = s.subs.find((o) => o.title === i.sub)
    if (!r) {
      s.subs.push((r = { id: `${s.id}-s${s.subs.length + 1}`, title: i.sub, role: i.role, tasks: [] }))
    }
    const a = e[i.id]
    r.tasks.push({ id: i.id, title: i.title, hours: i.hours, ownerId: a.doer, done: a.status === 'done' })
  }
  return t
}

export const applyRoles = (n, e, t) => {
  for (const s of n) {
    const r = e.filter((o) => t.owner[o.id] === s.id)
    const a = new Map()
    for (const o of r) {
      a.set(o.role, (a.get(o.role) ?? 0) + t.points[o.id])
    }
    s.role = [...a].sort((o, f) => f[1] - o[1])[0]?.[0]
    s.bonus = t.hours[s.id] ? Number((t.load[s.id] / t.hours[s.id] - 1).toFixed(2)) : 0
  }
}
