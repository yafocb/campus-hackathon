import * as THREE from 'three'
import type { Profile } from '../core/growth'
import type { Size } from '../core/room'
import type { World } from '../core/worlds'
import { dispose } from './kit'
import { CELL, roomShape } from './layouts'
import { buildItem, buildRoom, type Block } from './tiles'

/** 칸 좌표를 방 한가운데를 원점으로 하는 월드 좌표로 */
const cellToWorld = (p: { x: number; z: number }, size: Size) => ({
  x: (p.x + 0.5 - size.w / 2) * CELL,
  z: (p.z + 0.5 - size.d / 2) * CELL,
})

/** 배치된 가구를 충돌용 타원 목록으로 바꾼다 */
const blocksFrom = (room: Profile['room'], size: Size): Block[] =>
  room
    .filter((t) => t.id !== 'carpet' && t.x < size.w && t.z < size.d)
    .map((t) => {
      const big = ['desk', 'shelf', 'piano', 'sofa', 'tank'].includes(t.id)
      const turned = t.turn % 2 === 1 && ['tank', 'piano'].includes(t.id)
      const r = big ? 0.95 : t.id === 'lamp' ? 0.4 : 0.61
      return { ...cellToWorld(t, size), rx: turned ? 0.59 : r, rz: turned ? r : big ? 0.59 : 0.48 }
    })

/** (x,z)에서 (dx,dz)만큼 간다. 가구에 닿으면 그 둘레를 따라 미끄러진다. 작은 걸음으로 나눠 검사한다 */
export const slide = (x: number, z: number, dx: number, dz: number, blocks: Block[]) => {
  /** 이 걸음을 막는 가구. 이미 안에 있으면 바깥으로 나가는 걸음은 막지 않는다 */
  const wallAt = (toX: number, toZ: number) =>
    blocks.find((b) => {
      const at = (px: number, pz: number) => ((px - b.x) / b.rx) ** 2 + ((pz - b.z) / b.rz) ** 2
      const d = at(toX, toZ)
      return d < 1 && d <= at(x, z)
    })
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12))
  for (let i = 0; i < steps; i++) {
    let [sx, sz] = [dx / steps, dz / steps]
    const b = wallAt(x + sx, z + sz)
    if (b) {
      const [nx, nz] = [(x - b.x) / b.rx ** 2, (z - b.z) / b.rz ** 2]
      const push = (sx * nx + sz * nz) / (nx * nx + nz * nz || 1)
      sx -= push * nx
      sz -= push * nz
      if (wallAt(x + sx, z + sz)) break
    }
    x += sx
    z += sz
  }
  return { x, z }
}

/** 트로피 위에 띄우는 제목 */
const titleSprite = (text: string): THREE.Sprite => {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 96
  const c = canvas.getContext('2d')
  if (c) {
    c.fillStyle = 'rgba(16, 21, 37, 0.88)'
    c.fillRect(0, 0, 512, 96)
    c.fillStyle = '#fff1da'
    // 화면에서는 작게 보여서 픽셀 글꼴 대신 읽기 쉬운 고딕을 쓴다
    c.font = '600 68px Pretendard, system-ui, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(text, 256, 50, 480)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true }))
  sprite.scale.set(2.4, 0.45, 1)
  return sprite
}

/** 개인 공간(내 방). 저장된 칸 배치를 고른 세계관의 그림 타일로 그린다 */
export class MyRoom {
  group = new THREE.Group()
  tick?: (player: THREE.Vector3, time: number) => void
  private sig = ''
  /** 섬으로 나가는 포탈 자리 */
  exit = new THREE.Vector3()
  private blocks: Block[] = []

  /** 가구에 막히는 이동 */
  move(x: number, z: number, dx: number, dz: number) {
    return slide(x, z, dx, dz, this.blocks)
  }

  /** 배치나 세계관이 바뀌었을 때만 다시 만든다 */
  sync({ room, trophies }: Profile, size: Size, world: World) {
    const titles = new Map(trophies.map((t) => [`trophy:${t.id}`, t.title]))
    const sig = JSON.stringify([room, size, [...titles], world.id])
    if (sig === this.sig) return
    this.sig = sig
    dispose(this.group)
    this.group.clear()

    const built = buildRoom(world.id, roomShape(size), false)
    this.exit = built.exit
    this.blocks = [...blocksFrom(room, size), ...built.blocks]
    const labels: { x: number; z: number; label: THREE.Sprite }[] = []
    this.tick = (player, time) => {
      built.tick(player, time)
      // 내 캐릭터가 트로피 앞에 서면 제목을 잠깐 가린다
      for (const { x, z, label } of labels) {
        const near = Math.abs(x - player.x) < 1.35 && Math.abs((player.z - z) * 0.643 - 0.48) < 0.94
        label.visible = !near
      }
    }
    this.group.add(built.group)

    for (const item of room) {
      if (item.x >= size.w || item.z >= size.d) continue
      const title = titles.get(item.id)
      const { x, z } = cellToWorld(item, size)
      // 타일 그림으로 그릴 수 있는 가구면 그걸로 (양옆에 붙은 가구가 있으면 좁게)
      if (title === undefined && built.furniture(item.id, x, z, item.turn, room.some((o) => o.z === item.z && Math.abs(o.x - item.x) === 1))) continue
      const thing = buildItem(title === undefined ? item.id : 'trophy')
      thing.position.set(x, 0, z)
      if (title !== undefined) {
        thing.scale.setScalar(0.78)
        built.contact(x, z, 0.94)
      }
      thing.rotation.y = (-item.turn * Math.PI) / 2
      if (title !== undefined) {
        const label = titleSprite(title)
        label.position.y = 1.72
        thing.add(label)
        labels.push({ x, z, label })
      }
      this.group.add(thing)
    }
  }
}
