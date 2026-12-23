import * as THREE from 'three'
import type { Profile } from '../core/growth'
import type { Size } from '../core/room'
import type { World } from '../core/worlds'
import { dispose, Kit } from './kit'
import { buildShape } from './shapes'
import { mix, moodOf } from './worlds'

/** 한 칸의 크기 */
export const CELL = 1.6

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
    c.font = '48px Pixelroborobo, Pretendard, sans-serif'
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

/** 개인 공간. 저장된 칸 배치를 고른 세계관의 색으로 옮긴다 */
export class MyRoom {
  group = new THREE.Group()
  private sig = ''

  /** 배치나 세계관이 바뀌었을 때만 다시 만든다 */
  sync({ room, trophies }: Profile, size: Size, world: World) {
    const titles = new Map(trophies.map((t) => [`trophy:${t.id}`, t.title]))
    const sig = JSON.stringify([room, size, [...titles], world.id])
    if (sig === this.sig) return
    this.sig = sig
    dispose(this.group)
    this.group.clear()

    const { floor, wall, trim, pane } = moodOf(world).room
    const w = size.w * CELL
    const d = size.d * CELL
    const k = new Kit()
    for (let x = 0; x < size.w; x++)
      for (let z = 0; z < size.d; z++)
        k.add('box', floor[(x + z) % 2], [CELL - 0.05, 0.2, CELL - 0.05], [(x + 0.5) * CELL - w / 2, -0.1, (z + 0.5) * CELL - d / 2])
    k.add('box', mix(wall, '#000000', 0.4), [w + 0.8, 0.9, d + 0.8], [0, -0.66, 0])
    // 뒷벽과 옆벽, 창 두 개
    k.add('box', wall, [w + 0.6, 3.6, 0.3], [0, 1.8, -d / 2 - 0.15]).add('box', trim, [w + 0.7, 0.2, 0.4], [0, 3.65, -d / 2 - 0.15]).add('box', trim, [w, 0.22, 0.1], [0, 0.12, -d / 2 + 0.03])
    for (const s of [-1, 1]) {
      k.add('box', wall, [0.3, 3.6, d], [s * (w / 2 + 0.15), 1.8, 0]).add('box', trim, [0.4, 0.2, d + 0.1], [s * (w / 2 + 0.15), 3.65, 0]).add('box', trim, [0.1, 0.22, d], [s * (w / 2 - 0.03), 0.12, 0])
      const x = (s * w) / 4
      k.add('box', trim, [2.3, 1.7, 0.12], [x, 2.2, -d / 2 + 0.04]).add('box', pane, [2, 1.4, 0.1], [x, 2.2, -d / 2 + 0.08], 'glow')
      k.add('box', trim, [0.1, 1.4, 0.14], [x, 2.2, -d / 2 + 0.1]).add('box', trim, [2, 0.1, 0.14], [x, 2.2, -d / 2 + 0.1])
    }
    this.group.add(k.build())

    for (const p of room) {
      if (p.x >= size.w || p.z >= size.d) continue
      const title = titles.get(p.id)
      const thing = buildShape(title === undefined ? p.id : 'trophy')
      thing.position.set((p.x + 0.5) * CELL - w / 2, 0, (p.z + 0.5) * CELL - d / 2)
      thing.rotation.y = (-p.turn * Math.PI) / 2
      if (title !== undefined) {
        const label = titleSprite(title)
        label.position.y = 1.55
        thing.add(label)
      }
      this.group.add(thing)
    }
  }
}
