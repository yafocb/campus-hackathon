import { splitFairly } from './split.js'

export const REFUSAL_LIMIT = 2

export const newPlan = (n) => ({
  brief: n?.safeText ?? '',
  notes: n?.notes ?? [],
  tasks: n?.tasks ?? [],
  vetoes: {},
  auctions: [],
  refusals: [],
  result: null,
  works: {},
  days: {},
})

export const multByTask = (n) => Object.fromEntries(n.auctions.map((e) => [e.taskId, e.mult]))

export const solvePlan = (n, e) =>
  splitFairly({
    people: e,
    tasks: n.tasks,
    mult: multByTask(n),
    fixed: Object.fromEntries(
      n.auctions.flatMap((t) => (t.winner && t.by ? [[t.taskId, { personId: t.winner, by: t.by }]] : [])),
    ),
    blocked: [...Object.entries(n.vetoes).map(([t, i]) => ({ personId: t, taskId: i })), ...n.refusals],
  })

export const wouldOverload = (n, e, t, i) => {
  const s = new Map(n.tasks.map((f) => [f.id, f.hours]))
  const r = multByTask(n)
  const a = n.tasks.reduce((f, l) => f + l.hours * (r[l.id] ?? 1), 0)
  return (
    n.auctions
      .filter((f) => f.winner === t && f.taskId !== i.taskId)
      .reduce((f, l) => f + (s.get(l.taskId) ?? 0) * l.mult, 0) +
      (s.get(i.taskId) ?? 0) * i.mult >
    a / e.length + 1
  )
}
