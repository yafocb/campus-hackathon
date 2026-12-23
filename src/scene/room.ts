import * as THREE from 'three'
import type { World } from '../core/worlds'
import { ROLES } from '../state/roles'
import type { RoleKey } from '../state/types'
import { Kit } from './kit'
import { newPaper, sheetOf, show, type Paper } from './people'
import { drawWorld, mix, moodOf } from './worlds'

export interface Desk {
  role: RoleKey
  /** 앉는 자리. 앉으면 책상이 함께 그려진 작업 동작이 이 자리에 선다 */
  seat: THREE.Vector3
  /** 아무도 없을 때 보이는 빈 책상 */
  empty: Paper
}

/** 세계관에 맞는 작업실을 짓고, 역할 수만큼 책상을 둥글게 놓는다. 카메라가 있는 앞쪽은 비워 둔다 */
export const buildOffice = (world: World): { group: THREE.Group; desks: Desk[] } => {
  const kit = new Kit()
  drawWorld(kit, world)
  const { lamp } = moodOf(world)
  const spots: THREE.Group[] = []

  const desks = ROLES.map((role, i): Desk => {
    const a = ((125 + (i * 290) / (ROLES.length - 1)) / 180) * Math.PI
    const seat = new THREE.Vector3(Math.cos(a) * 8, 0, Math.sin(a) * 7.6)
    // 역할 색 깔개
    kit.add('tube', mix(role.color, world.main, 0.35), [4.2, 0.05, 2.5], [seat.x, 0.03, seat.z]).add('tube', mix(role.color, world.main, 0.62), [3.8, 0.05, 2.2], [seat.x, 0.04, seat.z])

    const empty = newPaper()
    sheetOf('desk').then((map) => show(empty, map)).catch((e) => console.warn('책상 그림을 읽지 못했습니다', e))
    const light = new THREE.PointLight(lamp, 9, 6, 2)
    light.position.set(-0.6, 2, 0.8)
    const spot = new THREE.Group()
    spot.position.copy(seat)
    spot.add(empty, light)
    spots.push(spot)
    return { role: role.key, seat, empty }
  })

  const group = kit.build()
  group.add(...spots)
  return { group, desks }
}
