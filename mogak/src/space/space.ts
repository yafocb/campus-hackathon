import { Color, Vector3, type Scene } from 'three'
import { Actor } from './actor.js'
import { createInput } from './input.js'
import { moodOf } from './moods.js'
import { Office } from './office.ts'
import { RING_COLORS } from './props.js'
import { CELL, Room } from './room.js'
import { RoomSpots } from './roomSpots.ts'
import { Tags } from './tags.js'
import { PITCH, roomViewTarget, viewHeight } from './view.js'
import { createWorld } from './world.js'
import {
  DONE_BUBBLE,
  EMOTES,
  bubbles,
  currentWorld,
  emote,
  hasUnlock,
  me,
  newLevel,
  profileOf,
  roomSizeOf,
  state,
  suitOf,
} from '../state/store.js'

interface Member {
  id: string
  name: string
  avatarColor: string
  isMe?: boolean
}

const EMOTE_POSES: Record<string, string> = { '👋': 'wave', '👏': 'joy', '❤️': 'joy', [DONE_BUBBLE]: 'joy' }
const STRETCH = 1 / Math.cos(PITCH)

/** 3D 공간. 팀 작업실은 그림 룸(office), 내 방은 기존 꾸미기 방(room)을 쓴다. */
export const createSpace = (mount: HTMLElement, tagLayer: HTMLElement) => {
  const world = createWorld(mount)
  const scene: Scene = world.scene
  const room = new Room()
  scene.add(room.group)

  let running = false
  let shown: Member[] = []
  let snap = true
  let key = ''
  let cheer = false

  const input = createInput(() => running && !state.panel)
  const tags = new Tags(tagLayer, world)
  const actors = new Map<string, any>()
  const anchors = new Map<string, Vector3>()
  const office = new Office(scene, actors, input, tagLayer, world.project)
  const spots = new RoomSpots(tagLayer, world.project)

  /** 팀원이 늘어나도 캐릭터가 생기게 한다 */
  const cast = () => {
    for (const m of state.members as Member[]) {
      if (actors.has(m.id)) continue
      const actor = new Actor(m.avatarColor, new Vector3())
      scene.add(actor.group as any)
      actors.set(m.id, actor)
      anchors.set(m.id, actor.anchor as any)
    }
    tags.sync(state.members)
  }
  cast()

  const inOffice = () => state.place === 'office'

  const placePeople = () => {
    const members = state.members as Member[]
    shown = inOffice() ? members : members.filter((m) => m.isMe || m.id === state.host)
    const size = roomSizeOf(state.host)
    for (const [id, actor] of actors) actor.group.visible = shown.some((m) => m.id === id)
    if (inOffice()) return office.enter(shown)
    shown.forEach((m, i) => {
      const actor = actors.get(m.id)
      actor.sitting = null
      actor.block = 0
      actor.busy = false
      actor.group.scale.setScalar(0.59)
      actor.bounds = { x: (size.w * CELL) / 2 - 0.94, z: (size.d * CELL) / 2 - 0.94 }
      actor.warp(new Vector3(i * 1.72 - 0.72, 0, (size.d * CELL) / 2 - 1.22))
    })
  }

  const sync = () => {
    if (state.panel) input.reset()
    cast()
    const w = currentWorld()
    world.setMood(moodOf(w), !inOffice())
    mount.classList.toggle('plate', inOffice())
    world.renderer.setPixelRatio(inOffice() ? Math.min(2, devicePixelRatio || 1) : 1)
    let moved = false
    if (inOffice()) {
      moved = office.prepare()
      office.refresh()
      scene.fog = null
      scene.background = new Color(office.back)
    }
    office.setVisible(inOffice())
    room.group.visible = !inOffice()
    const next = [state.place, state.host, me().id, state.current, state.members.length, roomSizeOf(state.host).w].join()
    if (next !== key || moved) {
      key = next
      input.reset()
      snap = true
      placePeople()
    }
    for (const m of state.members as Member[])
      actors.get(m.id)?.wear(RING_COLORS[(profileOf(m.id).wear.color ?? '') as keyof typeof RING_COLORS] ?? m.avatarColor, suitOf(m.id))
    cheer = !!newLevel()
    if (!inOffice()) room.sync(profileOf(state.host), roomSizeOf(state.host), w)
  }

  addEventListener('keydown', (e) => {
    const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable=true]')
    if (!running || state.panel || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || typing) return
    if (e.code === 'KeyQ' && inOffice()) office.openDesk()
    const mood = EMOTES[Number(e.key) - 1]
    if (mood) emote(mood)
  })

  // 바닥을 누르거나 클릭하면 그 자리로 걸어간다
  const view = { x: 0, y: 0, height: 1 }
  world.renderer.domElement.addEventListener('pointerdown', (e: PointerEvent) => {
    if (!running || !inOffice() || state.panel || e.button) return
    const box = world.renderer.domElement.getBoundingClientRect()
    const u = view.x + ((e.clientX - box.left) / box.width - 0.5) * view.height * (box.width / box.height)
    const v = view.y + ((e.clientY - box.top) / box.height - 0.5) * view.height
    office.walkTo([u, v])
  })

  const eye = new Vector3()
  const target = new Vector3()
  const aim = new Vector3()
  const offset = new Vector3(0, Math.sin(PITCH) * 24, Math.cos(PITCH) * 24)
  const farOffset = new Vector3(0, Math.sin(PITCH) * 60, Math.cos(PITCH) * 60)

  const frameOffice = (dt: number, w: number, h: number) => {
    if (input.consumeInteract()) office.interact()
    office.frame(dt, STRETCH)
    const next = office.frameView(w, h, state.view)
    const ease = snap ? 1 : 1 - Math.exp(-9 * dt)
    view.x += (next.x - view.x) * ease
    view.y += (next.y - view.y) * ease
    view.height += (next.height - view.height) * ease
    const cam = world.camera
    const top = view.height / office.unit / 2
    cam.top = top
    cam.bottom = -top
    cam.right = (top * w) / h
    cam.left = -cam.right
    cam.updateProjectionMatrix()
    target.copy(office.place([view.x, view.y]))
    eye.copy(target).add(farOffset)
    cam.position.copy(eye as any)
    cam.lookAt(target as any)
    cam.updateMatrixWorld()
    snap = false
  }

  const frameRoom = (dt: number, w: number, h: number) => {
    const mine = actors.get(me().id)
    if (!mine) return
    const run = input.run && hasUnlock('run')
    mine.speed = run ? 8 : 4.5
    if (input.x || input.z) {
      const at = mine.group.position
      const step = (dt * mine.speed) / Math.max(1, Math.hypot(input.x, input.z))
      mine.busy = false
      const next = room.move(at.x, at.z, input.x * step, input.z * step)
      mine.moveBy(next.x - at.x, next.z - at.z)
    }
    if (input.consumeInteract()) spots.use()
    const at = mine.group.position
    const cam = world.camera
    const ratio = w / h
    const size = roomSizeOf(state.host)
    const tall = viewHeight(ratio, h, true, size.w * CELL, size.d * CELL, state.view)
    if (cam.top !== tall / 2 || cam.right !== (tall * ratio) / 2) {
      cam.top = tall / 2
      cam.bottom = -cam.top
      cam.right = cam.top * ratio
      cam.left = -cam.right
      cam.updateProjectionMatrix()
    }
    const [x, y, z] = roomViewTarget(at.x, at.z, ratio, h, size.d * CELL, state.view)
    aim.set(x, y, z)
    room.tick?.(at, performance.now() / 1e3)
    if (snap || state.view === 2) target.copy(aim)
    else target.lerp(aim, 1 - Math.exp(-11 * dt))
    snap = false
    eye.copy(target).add(offset)
    cam.position.copy(eye as any)
    cam.lookAt(target as any)
    cam.updateMatrixWorld()
    for (const [, actor] of actors) if (actor.group.visible) actor.update(dt, STRETCH)
    spots.update(at, size, STRETCH)
  }

  world.onFrame((dt: number) => {
    const w = mount.clientWidth || innerWidth
    const h = mount.clientHeight || innerHeight
    for (const [id, actor] of actors) {
      const b = bubbles.get(id)
      actor.mood = b && b.until > Date.now() ? EMOTE_POSES[b.text] : cheer && id === me().id ? 'joy' : undefined
    }
    if (inOffice()) frameOffice(dt, w, h)
    else frameRoom(dt, w, h)
    tags.flat = inOffice() ? 0.86 : 0
    tags.update(shown, anchors)
  })

  const turn = (on: boolean) => {
    if (!on) {
      input.reset()
      snap = true
      key = ''
      office.setVisible(false)
      spots.hide()
    }
    running = on
    mount.hidden = !on
    tagLayer.hidden = !on
    if (on) world.start()
    else world.stop()
  }

  return {
    show: () => {
      sync()
      turn(true)
    },
    hide: () => turn(false),
    attachJoystick: input.attachJoystick,
    office,
    project: world.project,
  }
}
