export const roomSize = (n) => (n ? { w: 8, d: 6 } : { w: 6, d: 4 })

export const itemAt = (n, e, t) => n.find((i) => i.x === e && i.z === t)

export const placeItem = (n, e, t, i, s) => {
  if (t < 0 || i < 0 || t >= s.w || i >= s.d) throw new Error('방 밖에는 놓을 수 없어요')
  const r = itemAt(n, t, i)
  if (r && r.id !== e) throw new Error('다른 물건이 있는 칸이에요')
  const a = n.find((f) => f.id === e)?.turn ?? 0
  return [...n.filter((f) => f.id !== e), { id: e, x: t, z: i, turn: a }]
}

export const turnItem = (n, e) => n.map((t) => (t.id === e ? { ...t, turn: (t.turn + 1) % 4 } : t))

export const removeItem = (n, e) => n.filter((t) => t.id !== e)
