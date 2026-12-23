import * as THREE from 'three'
import type { Profile } from '../core/growth'
import type { Size } from '../core/room'
import type { World } from '../core/worlds'
import { loadTrophySheet } from '../ui/trophyArt'
import { dispose } from './kit'
import { CELL, roomShape } from './layouts'
import { buildItem, buildRoom, type Block } from './tiles'
import { buildTrophyBlock, pruneTrophyCache, trophyCached, trophySignature, TROPHY_YAW } from './trophyBlock'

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
  /** 트로피 블록을 만들 파츠 시트 (처음 한 번만 읽는다) */
  private sheet: HTMLImageElement | null = null
  private loading = false
  /** 시트가 늦게 읽혔을 때 같은 입력으로 다시 그리기 위해 마지막 sync 인자를 들고 있는다 */
  private last?: { profile: Profile; size: Size; world: World }
  /** 아직 안 만든 트로피 모형. 방을 먼저 보여 주려고 한 프레임에 하나씩 만든다 */
  private queue: { parts: readonly string[]; x: number; z: number; turn: number }[] = []
  /** 지금 방에 쓰인 조합. 다 만든 뒤 이 조합만 캐시에 남긴다 */
  private used = new Set<string>()

  /** 가구에 막히는 이동 */
  move(x: number, z: number, dx: number, dz: number) {
    return slide(x, z, dx, dz, this.blocks)
  }

  /**
   * 대기열의 트로피 모형을 만든다. 캐시에 이미 있는 것은 즉시 만들고, 처음 만드는(무거운) 것은
   * allowExpensive일 때 한 프레임에 하나만 만들어 멈춤을 나눈다. 다 만들면 안 쓰는 캐시를 지운다.
   */
  private drainQueue(allowExpensive: boolean) {
    const sheet = this.sheet
    if (!sheet) return
    while (this.queue.length) {
      const t = this.queue[0]
      const cached = trophyCached(t.parts)
      if (!cached && !allowExpensive) return // 방을 먼저 보여 주려고 무거운 건 다음 프레임으로 미룬다
      this.queue.shift()
      const model = buildTrophyBlock(sheet, t.parts)
      model.position.set(t.x, 0, t.z)
      model.rotation.y = TROPHY_YAW[t.turn % 4]
      this.group.add(model)
      this.used.add(trophySignature(t.parts))
      if (!cached) allowExpensive = false // 처음 만드는(무거운) 모형은 한 프레임에 하나까지만
    }
    pruneTrophyCache(this.used)
  }

  /** 트로피 시트를 한 번 읽어 두고, 읽히면 (sync가 다시 불리지 않아도) 방을 다시 만든다 */
  private ensureSheet() {
    if (this.sheet || this.loading) return
    this.loading = true
    loadTrophySheet().then((img) => {
      this.sheet = img
      this.loading = false
      this.sig = '' // 시트 유무가 바뀌었으니 다음 sync에서 반드시 다시 그린다
      if (this.last) this.sync(this.last.profile, this.last.size, this.last.world)
    }).catch(() => { this.loading = false })
  }

  /** 배치나 세계관이 바뀌었을 때만 다시 만든다 */
  sync(profile: Profile, size: Size, world: World) {
    this.last = { profile, size, world }
    const { room, trophies } = profile
    const byItem = new Map(trophies.map((t) => [`trophy:${t.id}`, t]))
    const hasTrophy = room.some((r) => byItem.has(r.id))
    if (hasTrophy) this.ensureSheet()
    // 조합(parts)이 채워지면 모형이 바뀌므로 시그니처에 포함한다
    const tsig = trophies.map((t) => [t.id, t.title, trophySignature(t.parts)])
    const sig = JSON.stringify([room, size, tsig, world.id, !!this.sheet])
    if (sig === this.sig) return
    this.sig = sig
    dispose(this.group)
    this.group.clear()
    this.queue = []
    this.used = new Set<string>()

    const built = buildRoom(world.id, roomShape(size), false)
    this.exit = built.exit
    this.blocks = [...blocksFrom(room, size), ...built.blocks]
    const labels: { x: number; z: number; label: THREE.Sprite }[] = []
    this.tick = (player, time) => {
      built.tick(player, time)
      this.drainQueue(true) // 남은 트로피 모형을 한 프레임에 하나씩 마저 만든다
      // 가까이 간 트로피 하나만 제목을 보여 준다 (평소엔 모두 숨김, 나란히 놓아도 안 겹침)
      // 트로피와 같은 깊이나 뒤에 서면 캐릭터 이름표가 제목표를 가리니, 트로피보다 앞에 섰을 때만 보여 준다
      let best = -1, bestD = Infinity
      for (let i = 0; i < labels.length; i++) {
        const { x, z } = labels[i]
        const dx = Math.abs(x - player.x), dz = Math.abs((player.z - z) * 0.643 - 0.48)
        if (dx < 1.5 && dz < 1.1 && player.z - z > 0.1) { const d = dx * dx + dz * dz; if (d < bestD) { bestD = d; best = i } }
      }
      for (let i = 0; i < labels.length; i++) labels[i].label.visible = i === best
    }
    this.group.add(built.group)

    for (const item of room) {
      if (item.x >= size.w || item.z >= size.d) continue
      const tro = byItem.get(item.id)
      const { x, z } = cellToWorld(item, size)
      // 타일 그림으로 그릴 수 있는 가구면 그걸로 (양옆에 붙은 가구가 있으면 좁게)
      if (!tro && built.furniture(item.id, x, z, item.turn, room.some((o) => o.z === item.z && Math.abs(o.x - item.x) === 1))) continue
      if (tro) {
        built.contact(x, z, 0.94) // 모형이 늦게 올라와도 바닥 자리는 먼저 비워 둔다
        if (this.sheet) {
          // 무거운 복셀 모형은 대기열에 넣어 방이 먼저 보이게 하고, 한 프레임에 하나씩 만든다
          this.queue.push({ parts: tro.parts ?? [], x, z, turn: item.turn })
        } else {
          const box = buildItem('trophy')
          box.scale.setScalar(0.78)
          box.position.set(x, 0, z)
          box.rotation.y = (-item.turn * Math.PI) / 2
          this.group.add(box)
        }
        // 제목표는 방 그룹에 바로 달아(모형 그룹은 작게 줄어 있어서) 모형 위에 띄운다.
        // 모형이 커졌으니 캐릭터 이름표(머리 위)보다 높게 두어 바로 앞·양옆에 서도 안 겹치게 한다
        const label = titleSprite(tro.title)
        label.position.set(x, 3.4, z)
        label.visible = false
        this.group.add(label)
        labels.push({ x, z, label })
      } else {
        const thing = buildItem(item.id)
        thing.position.set(x, 0, z)
        thing.rotation.y = (-item.turn * Math.PI) / 2
        this.group.add(thing)
      }
    }
    // 이미 캐시에 있는 모형은 이번 프레임에 바로 올려 방과 함께 보이게 한다 (무거운 건 tick이 마저)
    this.drainQueue(false)
  }
}
