import * as THREE from 'three'
import type { World } from '../core/worlds'
import { ROLES } from '../state/roles'
import type { RoleKey } from '../state/types'
import { HALL, SEATS } from './layouts'
import { buildRoom, type Room } from './tiles'

/** 팀 작업실 책상 하나: 어떤 역할이 쓰는지와 앉는 자리 */
export interface Desk {
  role: RoleKey
  seat: THREE.Vector3
}

export interface Office extends Room {
  /** 역할 7개의 책상 */
  desks: Desk[]
}

/** 팀 작업실 한 채를 세우고 역할마다 책상을 놓는다 */
export const buildOffice = (world: World): Office => {
  const room = buildRoom(world.id, HALL)
  const desks = ROLES.map((role, i) => {
    const [x, z] = SEATS[i]
    room.desk(x, z, x === 0)
    return { role: role.key, seat: new THREE.Vector3(x, 0, z) }
  })
  return { ...room, desks }
}
