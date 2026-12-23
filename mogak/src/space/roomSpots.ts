import { Vector3 } from 'three'
import { state } from '../state/store.js'
import { useStation } from '../ui/facilities/index.ts'
import { Signs } from './signs.ts'

const CELL = 1.6
/** 이만큼 다가가야 쓸 수 있다 */
const REACH = 1.7

/** 내 방에서 E 로 쓰는 것: 진열장(업적)과 놓아 둔 트로피, 책상 */
export class RoomSpots {
  private signs: Signs
  private near: { kind: 'trophy' | 'desk'; title: string; verb: string; at: Vector3 } | null = null

  constructor(layer: HTMLElement, project: (v: Vector3) => { x: number; y: number; visible: boolean }) {
    this.signs = new Signs(layer, project)
    this.signs.onUse = () => this.use()
  }

  update(me: { x: number; z: number }, size: { w: number; d: number }, stretch: number) {
    const { room } = (state.profiles as Record<string, { room: { id: string; x: number; z: number }[] }>)[state.host] ?? { room: [] }
    // 방 왼쪽 뒤에 늘 있는 큰 책장이 진열장이다
    const spots = [{ kind: 'trophy' as const, title: '진열장', verb: '업적과 트로피 보기', x: (-size.w * CELL) / 2 + 0.94, z: (-size.d * CELL) / 2 + 0.94, up: 2.9, left: 2.4 }]
    for (const item of room) {
      const x = (item.x + 0.5 - size.w / 2) * CELL
      const z = (item.z + 0.5 - size.d / 2) * CELL
      if (item.id.startsWith('trophy:') || item.id === 'shelf' || item.id === 'stand') spots.push({ kind: 'trophy', title: '트로피', verb: '업적과 트로피 보기', x, z, up: 1.9, left: 0 })
    }
    let best = REACH
    this.near = null
    for (const s of spots) {
      const d = Math.hypot(s.x - me.x, s.z - me.z)
      if (d >= best) continue
      best = d
      this.near = { kind: s.kind, title: s.title, verb: s.verb, at: new Vector3(s.x - s.left, s.up * stretch, s.z) }
    }
    if (state.panel) this.near = null
    this.signs.prompt(this.near)
    this.signs.update(!state.panel)
  }

  use() {
    if (this.near && !state.panel) useStation(this.near.kind)
  }

  hide() {
    this.signs.prompt(null)
    this.signs.update(false)
  }
}
