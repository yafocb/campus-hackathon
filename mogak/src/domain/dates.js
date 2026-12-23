export const pad2 = (n) => String(n).padStart(2, '0')

export const isoDate = (n, e, t) => {
  const i = new Date(Date.UTC(n, e - 1, t))
  return i.getUTCMonth() === e - 1 && i.getUTCDate() === t ? `${n}-${pad2(e)}-${pad2(t)}` : null
}

export const dayKey = (n = new Date()) => `${n.getFullYear()}-${pad2(n.getMonth() + 1)}-${pad2(n.getDate())}`

export const daysBetween = (n, e) => Math.round((Date.parse(n) - Date.parse(e)) / 864e5)

export const addDays = (n, e) => {
  const t = new Date(`${n}T12:00:00`)
  t.setDate(t.getDate() + e)
  return dayKey(t)
}
