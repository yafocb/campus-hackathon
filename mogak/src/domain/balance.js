export const BALANCE_GAP = 4

export const suggestBalance = (n, e) => {
  const t = n
    .map((f) => ({ ...f, points: e.filter((l) => l.ownerId === f.id).reduce((l, c) => l + c.points, 0) }))
    .sort((f, l) => l.points - f.points)
  if (t.length < 2) return null
  const i = t[0]
  const s = t[t.length - 1]
  const r = i.points - s.points
  if (r < BALANCE_GAP) return null
  const a = e
    .filter((f) => f.ownerId === i.id && !f.done && f.points < r)
    .sort((f, l) => Math.abs(r - 2 * f.points) - Math.abs(r - 2 * l.points))[0]
  if (!a) return null
  const o = (f) => Math.round(f * 10) / 10
  return {
    fromId: i.id,
    toId: s.id,
    taskId: a.taskId,
    taskTitle: a.title,
    reason: `끝낸 일까지 합쳐 ${i.name}님은 ${o(i.points)}점, ${s.name}님은 ${o(s.points)}점을 맡고 있어요. 한 건 옮기면 비슷해져요`,
  }
}
