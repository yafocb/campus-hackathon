import { Vector3 } from 'three'
import { ROLES } from '../domain/roles.js'
import { buildHall } from './hall.js'

export const HALL_HALF = 13

export const buildOffice = (n) => {
  const e = buildHall(n.id)
  const t = [
    [-6.5, 6.1],
    [-9, 1.3],
    [-7, -4.45],
    [0, -8.4],
    [7, -4.45],
    [9, 1.3],
    [6.5, 6.1],
  ]
  const i = ROLES.map((s, r) => {
    const [a, o] = t[r]
    e.desk(a, o)
    return { role: s.key, seat: new Vector3(a, 0, o) }
  })
  return { ...e, desks: i }
}
