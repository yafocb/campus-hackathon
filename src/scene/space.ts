import * as THREE from 'three'
import { roleMeta } from '../state/roles'
import { canUse, DONE_TEXT, emote, EMOTES, emotes, levelNews, roomSizeOf, suitOf } from '../state/growth'
import { setStatus } from '../state/project'
import { allTasks, me, profileOf, quest, state, subProgress, worldHere } from '../state/store'
import type { Member } from '../state/types'
import { pct } from '../ui/dom'
import { TagLayer } from '../ui/tags'
import { Avatar } from './avatar'
import { createInput } from './controls'
import { dispose } from './kit'
import type { Pose } from './people'
import { CELL, MyRoom } from './myRoom'
import { buildOffice, type Desk } from './room'
import { createWorld } from './world'
import { moodOf, ROOM_HALF } from './worlds'

/** 발밑 고리 색. id는 core/growth.ts와 같다 */
const COLORS: Record<string, string> = { sky: '#8ad4ff', peach: '#ffc2a1', violet: '#b08bff', gold: '#ffd23f' }

export interface Space {
  /** 보이게 하고 지금 상태(장소, 옷, 방 배치)를 맞춘다 */
  show: () => void
  hide: () => void
  attachJoystick: (el: HTMLElement) => void
}

/** 아이소메트릭 기울기 (카메라 각도와 같다) */
const ISO = (40 * Math.PI) / 180

/** 감정 표현마다 하는 동작 */
const MOODS: Record<string, Pose> = { '👋': 'wave', '👏': 'joy', '❤️': 'joy', [DONE_TEXT]: 'joy' }

/**
 * 직교 카메라가 보여줄 세로 높이(월드 단위). 시점(0 기본·1 가까이·2 전체)과 방 크기·화면비로 정한다.
 * 전체 시점은 방이 다 들어오게, 기본/가까이는 캐릭터 주변을 적당히 본다.
 */
const zoomFor = (aspect: number, h: number, isRoom: boolean, roomW: number, roomD: number, view: number): number => {
  if (view === 2) {
    const needW = isRoom ? roomW + 6.4 : 33
    const needD = isRoom ? roomD + 4 : 27
    return (Math.max((needW + 2.5) / aspect, needD * Math.sin(ISO) + 7.5) * h) / Math.max(140, h - 208)
  }
  const base = isRoom ? (view === 1 ? 9.4 : 13.4 + (roomD - 6.4) * 0.81) : view === 1 ? 12.2 : 19.7
  const tall = Math.max(h * 0.38, h - 265)
  return Math.max(base, (isRoom ? (view === 1 ? 6.7 : 9.1) : 7.5) / aspect, (isRoom ? 4 : 5) * h / tall)
}

/** 카메라가 바라보는 지점 [x, y, z]. 전체는 한가운데, 기본은 캐릭터를 살짝 따라간다 */
const lookFor = (x: number, z: number, aspect: number, h: number, roomD: number, view: number): [number, number, number] => {
  if (view === 2) return [0, 1.64, 0]
  if (view === 1) return [x, 1.27, z]
  const fx = Math.min(1, Math.max(0.13, 1.42 - aspect))
  const fy = h < 525 ? 0.84 : 1.16
  return [x * fx, fy, z * (roomD > 7 ? 0.24 : 0.16)]
}

/** 3D 공간 전체: 팀 작업실과 내 방, 캐릭터, 카메라. [3D 공간 입장]을 처음 누를 때 한 번 만든다 */
export const createSpace = (stage: HTMLElement, tagsEl: HTMLElement): Space => {
  const world = createWorld(stage)
  let office: THREE.Group = new THREE.Group()
  let desks: Desk[] = []
  let officeTick: ((player: THREE.Vector3, time: number) => void) | undefined
  let built = ''
  const myRoom = new MyRoom()
  world.scene.add(myRoom.group)
  let shown = false
  const input = createInput(() => shown && !state.panel)
  const tagLayer = new TagLayer(tagsEl, world)

  const avatars = new Map<string, Avatar>()
  const anchors = new Map<string, THREE.Vector3>()
  /** 새로 더한 팀원까지 캐릭터와 이름표를 만든다 */
  const addPeople = () => {
    for (const m of state.people) {
      if (avatars.has(m.id)) continue
      const av = new Avatar(m.avatarColor, new THREE.Vector3())
      world.scene.add(av.group)
      avatars.set(m.id, av)
      anchors.set(m.id, av.anchor)
    }
    tagLayer.sync(state.people)
  }

  /** 지금 이 장소에 있는 사람 */
  let here: Member[] = []
  /** 첫 프레임엔 카메라를 바로 맞춘다(스냅) */
  let snap = true
  let where = ''
  /** 레벨이 오른 소식이 떠 있는 동안 */
  let cheering = false
  /** 팀원마다 지금 하는 일을 바꾸기까지 남은 시간 */
  const rest = new Map<string, number>()

  /** 팀원마다 쓰는 책상. 역할이 같은 사람이 있으면 빈 책상을 쓴다 */
  const seats = new Map<string, Desk>()
  const giveSeats = () => {
    seats.clear()
    for (const m of state.members) {
      if (m.isMe) continue
      const free = desks.filter((d) => ![...seats.values()].includes(d))
      const desk = free.find((d) => d.role === m.role) ?? free[0]
      if (desk) seats.set(m.id, desk)
    }
  }
  const progressOf = (d: Desk) => {
    const subs = state.project.topics.flatMap((t) => t.subs).filter((s) => s.role === d.role)
    return subs.length ? subs.reduce((a, s) => a + subProgress(s.id), 0) / subs.length : null
  }
  const hasWork = (m: Member) => allTasks().some((t) => t.ownerId === m.id && !t.done)

  /** 장소를 옮기면 캐릭터를 그 자리에 세운다 */
  const arrive = () => {
    const inOffice = state.place === 'office'
    giveSeats()
    const size = roomSizeOf(state.host)
    here = inOffice ? state.members : state.people.filter((m) => m.isMe || m.id === state.host)
    office.visible = inOffice
    myRoom.group.visible = !inOffice
    for (const [id, av] of avatars) {
      const i = here.findIndex((m) => m.id === id)
      av.group.visible = i >= 0
      if (i < 0) continue
      if (inOffice) {
        av.bounds = { x: ROOM_HALF - 1.65, z: ROOM_HALF - 3.7 }
        av.block = 3.3
        av.group.scale.setScalar(0.79)
        // 나는 앞쪽 가운데에서 시작하고, 할 일이 남은 팀원은 자기 자리에서 일하고 있다
        const m = here[i]
        const desk = seats.get(m.id)
        av.busy = !!desk && hasWork(m)
        rest.set(m.id, 6 + Math.random() * 12)
        const a = ((i + 0.5) / here.length) * Math.PI * 2
        av.warp(m.isMe ? new THREE.Vector3(1.75, 0, 4.65) : av.busy ? desk!.seat.clone() : new THREE.Vector3(Math.cos(a) * 5.4, 0, Math.sin(a) * 5.4))
      } else {
        av.block = 0
        av.busy = false
        av.group.scale.setScalar(0.59)
        av.bounds = { x: (size.w * CELL) / 2 - 0.94, z: (size.d * CELL) / 2 - 0.94 }
        av.warp(new THREE.Vector3(i * 1.72 - 0.72, 0, (size.d * CELL) / 2 - 1.22))
      }
    }
  }

  const sync = () => {
    addPeople()
    if (state.panel) input.reset()
    const land = worldHere()
    world.setMood(moodOf(land), state.place === 'room')
    if (state.place === 'office' && built !== land.id) {
      world.scene.remove(office)
      dispose(office)
      const o = buildOffice(land)
      office = o.group
      desks = o.desks
      officeTick = o.tick
      world.scene.add(office)
      built = land.id
      giveSeats()
    }
    const next = [state.place, state.host, me().id, state.current, roomSizeOf(state.host).w].join()
    if (next !== where) {
      where = next
      input.reset()
      snap = true
      arrive()
    }
    for (const m of here) {
      avatars.get(m.id)?.wear(COLORS[profileOf(m.id).wear.color ?? ''] ?? m.avatarColor, suitOf(m.id))
    }
    cheering = !!levelNews()
    if (state.place === 'room') myRoom.sync(profileOf(state.host), roomSizeOf(state.host), land)
  }

  /** 팀원(NPC)은 자리에서 일하다가 가끔 일어나 돌아다닌다. 맡은 일을 다 끝낸 사람은 앉지 않는다 */
  const routine = (dt: number) => {
    if (state.place !== 'office') return
    for (const m of state.members) {
      if (m.isMe) continue
      const av = avatars.get(m.id)
      if (!av) continue
      const left = (rest.get(m.id) ?? 0) - dt
      rest.set(m.id, left)
      if (left > 0) continue
      const desk = seats.get(m.id)
      av.busy = !av.busy && !!desk && hasWork(m)
      const a = Math.random() * Math.PI * 2
      const r = 5 + Math.random() * 3.5
      av.moveTo(av.busy ? desk!.seat.clone() : new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r))
      rest.set(m.id, (av.busy ? 14 : 5) + Math.random() * 8)
    }
  }

  addEventListener('keydown', (e) => {
    if (!shown || state.panel || e.repeat || e.isComposing || (e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return
    const mood = EMOTES[Number(e.key) - 1]
    if (mood) emote(mood)
  })

  /** 지금 앉을 수 있는 가장 가까운 책상. 팀원의 책상은 건너뛴다 */
  const nearDesk = (): Desk | undefined => {
    const av = avatars.get(me().id)
    if (!av || av.busy || state.place !== 'office' || quest().finishedAt) return
    const taken = [...seats.values()]
    return desks
      .map((d) => ({ d, dist: d.seat.distanceTo(av.group.position) }))
      .filter(({ d, dist }) => dist < 3.4 && !taken.includes(d))
      .sort((a, b) => a.dist - b.dist)[0]?.d
  }

  /** 가까운 책상에 앉아 일을 시작한다. 책상이 멀면 쉬는 중이 된다 */
  const sit = () => {
    const av = avatars.get(me().id)
    const desk = nearDesk()
    if (!av || av.busy) return
    if (!desk) return setStatus('잠깐 쉬는 중 ☕')
    av.busy = true
    av.moveTo(desk.seat)
    const task = allTasks().find((t) => !t.done && t.ownerId === me().id)
    setStatus(task ? `${task.title} 하는 중` : `${roleMeta(desk.role).label} 자리에서 작업 중`)
  }
  tagLayer.onSit = sit

  const tagPos = new THREE.Vector3()
  /** 카메라 위치(이즈), 바라보는 지점(이즈/원본), 아이소메트릭 오프셋 */
  const camPos = new THREE.Vector3(0, 9.6, 20)
  const look = new THREE.Vector3()
  const lookRaw = new THREE.Vector3()
  const isoOffset = new THREE.Vector3(0, Math.sin(ISO) * 24, Math.cos(ISO) * 24)

  world.onFrame((dt) => {
    const myAvatar = avatars.get(me().id)

    if (myAvatar) {
      const running = input.run && canUse('run')
      myAvatar.speed = running ? 8 : 4.5
      const speed = (running ? 11 : 6) / Math.max(1, Math.hypot(input.x, input.z))
      if (input.x || input.z) {
        myAvatar.busy = false
        if (state.place === 'room') {
          const at = myAvatar.group.position
          const step = (dt * myAvatar.speed) / Math.max(1, Math.hypot(input.x, input.z))
          const to = myRoom.move(at.x, at.z, input.x * step, input.z * step)
          myAvatar.moveBy(to.x - at.x, to.z - at.z)
        } else {
          myAvatar.moveBy(input.x * speed * dt * 2.2, input.z * speed * dt * 2.2)
        }
      }
      if (input.consumeInteract() && state.place === 'office' && !quest().finishedAt) sit()
    }

    if (myAvatar) {
      const at = myAvatar.group.position
      const cam = world.camera
      const w = stage.clientWidth || innerWidth
      const h = stage.clientHeight || innerHeight
      const aspect = w / h
      const wide = state.view === 2
      const inRoom = state.place === 'room'
      const size = roomSizeOf(state.host)
      const zoom = zoomFor(aspect, h, inRoom, size.w * CELL, size.d * CELL, state.view)
      if (cam.top !== zoom / 2 || cam.right !== (zoom * aspect) / 2) {
        cam.top = zoom / 2
        cam.bottom = -cam.top
        cam.right = cam.top * aspect
        cam.left = -cam.right
        cam.updateProjectionMatrix()
      }
      const near = state.view === 0
      if (inRoom) {
        lookRaw.set(...lookFor(at.x, at.z, aspect, h, size.d * CELL, state.view))
      } else {
        const fx = near ? Math.min(1, 0.75 / aspect) : 1
        const fz = near ? Math.max(-6, at.z * 0.61 - 3.8) : at.z
        lookRaw.set(wide ? 0 : at.x * fx, 1.85, wide ? 0 : fz)
      }
      const tick = inRoom ? myRoom.tick : officeTick
      tick?.(at, performance.now() / 1e3)
      if (snap || wide) look.copy(lookRaw)
      else look.lerp(lookRaw, 1 - Math.exp(-11 * dt))
      snap = false
      camPos.copy(look).add(isoOffset)
      cam.position.copy(camPos)
      cam.lookAt(look)
      cam.updateMatrixWorld()
    }

    const lean = Math.hypot(camPos.y - look.y, camPos.z - look.z) / (camPos.z - look.z)
    for (const [id, av] of avatars) {
      const mood = emotes.get(id)
      av.mood = mood && mood.until > Date.now() ? MOODS[mood.text] : cheering && id === me().id ? 'joy' : undefined
      av.update(dt, lean)
      anchors.set(id, av.anchor)
    }

    const near = nearDesk()
    if (near) {
      const role = roleMeta(near.role)
      const done = progressOf(near)
      tagPos.set(near.seat.x, 2.3 * lean, near.seat.z)
      tagLayer.offer(tagPos, `${role.emoji} ${role.label}${done === null ? '' : ` ${pct(done)}`}`)
    } else tagLayer.offer(null)

    tagLayer.update(here, anchors)
    routine(dt)
  })

  const setShown = (on: boolean) => {
    if (!on) {
      input.reset()
      snap = true
      where = ''
    }
    shown = on
    stage.hidden = !on
    tagsEl.hidden = !on
    if (on) world.start()
    else world.stop()
  }

  return {
    show: () => {
      sync()
      setShown(true)
    },
    hide: () => setShown(false),
    attachJoystick: input.attachJoystick,
  }
}
