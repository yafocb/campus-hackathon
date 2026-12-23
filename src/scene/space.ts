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
import { CELL, MyRoom } from './myRoom'
import { stand, type Pose } from './people'
import { buildOffice, type Desk } from './room'
import { COLORS } from './shapes'
import { createWorld } from './world'
import { moodOf, ROOM_HALF } from './worlds'

export interface Space {
  /** 보이게 하고 지금 상태(장소, 옷, 방 배치)를 맞춘다 */
  show: () => void
  hide: () => void
  attachJoystick: (el: HTMLElement) => void
}

/** 감정 표현마다 하는 동작 */
const MOODS: Record<string, Pose> = { '👋': 'wave', '👏': 'joy', '❤️': 'joy', [DONE_TEXT]: 'joy' }

type Eye = [up: number, back: number]
/** 시점(기본, 가까이, 전체)마다 카메라의 높이와 거리. 전체는 방 한가운데를 본다 */
const VIEWS: Record<'office' | 'room', Eye[]> = {
  office: [[10.4, 12.4], [5.6, 8.4], [19, 23]],
  room: [[7.4, 11], [4.6, 6.8], [10.5, 13.5]],
}

/** 3D 공간 전체: 팀 작업실과 내 방, 캐릭터, 카메라. [3D 공간 입장]을 처음 누를 때 한 번 만든다 */
export const createSpace = (stage: HTMLElement, tagsEl: HTMLElement): Space => {
  const world = createWorld(stage)
  let office = new THREE.Group()
  let desks: Desk[] = []
  let built = ''
  const myRoom = new MyRoom()
  world.scene.add(myRoom.group)
  const input = createInput()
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

  let shown = false
  /** 지금 이 장소에 있는 사람 */
  let here: Member[] = []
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
        av.bounds = { x: ROOM_HALF - 1.2, z: ROOM_HALF - 1.2 }
        av.block = 3.7
        av.group.scale.setScalar(1)
        // 나는 앞쪽 가운데에서 시작하고, 할 일이 남은 팀원은 자기 자리에서 일하고 있다
        const m = here[i]
        const desk = seats.get(m.id)
        av.busy = !!desk && hasWork(m)
        rest.set(m.id, 6 + Math.random() * 12)
        const a = ((i + 0.5) / here.length) * Math.PI * 2
        av.warp(m.isMe ? new THREE.Vector3(0, 0, 6) : av.busy ? desk!.seat.clone() : new THREE.Vector3(Math.cos(a) * 5.4, 0, Math.sin(a) * 5.4))
      } else {
        av.block = 0
        av.busy = false
        av.group.scale.setScalar(0.78)
        av.bounds = { x: (size.w * CELL) / 2 - 0.4, z: (size.d * CELL) / 2 - 0.4 }
        av.warp(new THREE.Vector3(i * 1.8 - (size.w * CELL) / 2 + 2.2, 0, (size.d * CELL) / 2 - 1))
      }
    }
  }

  const sync = () => {
    addPeople()
    const land = worldHere()
    world.setMood(moodOf(land), state.place === 'room')
    if (state.place === 'office' && built !== land.id) {
      world.scene.remove(office)
      dispose(office)
      ;({ group: office, desks } = buildOffice(land))
      world.scene.add(office)
      built = land.id
      giveSeats()
    }
    const next = [state.place, state.host, me().id, state.current, roomSizeOf(state.host).w].join()
    if (next !== where) {
      where = next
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
    if (!shown || (e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return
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
  const deskTop = new THREE.Vector3()

  /** 카메라는 내 캐릭터를 비스듬히 따라간다 */
  const camera = new THREE.Vector3(0, 9.6, 20)
  const look = new THREE.Vector3()

  world.onFrame((dt) => {
    const myAvatar = avatars.get(me().id)

    if (myAvatar) {
      const running = input.run && canUse('run')
      myAvatar.speed = running ? 8 : 4.5
      const speed = running ? 11 : 6
      if (input.x || input.z) {
        myAvatar.busy = false
        myAvatar.moveBy(input.x * speed * dt * 2.2, input.z * speed * dt * 2.2)
      }

      if (input.consumeInteract() && state.place === 'office' && !quest().finishedAt) sit()
    }

    if (myAvatar) {
      const at = myAvatar.group.position
      const [up, back] = VIEWS[state.place][state.view]
      // 방은 작아서 가운데에 두고 조금만 따라간다. 전체 시점은 움직이지 않는다
      const follow = state.view === 2 ? 0 : state.place === 'room' && state.view === 0 ? 0.3 : 1
      const x = at.x * follow
      const z = at.z * follow
      const ease = 1 - Math.pow(0.001, dt)
      look.lerp(new THREE.Vector3(x, follow ? 1.7 : 0, follow ? z - (state.place === 'room' ? 0.6 : 2) : 0), ease)
      camera.lerp(new THREE.Vector3(x, up, z + back), ease)
      world.camera.position.copy(camera)
      world.camera.lookAt(look.x, look.y, look.z)
    }

    const lean = Math.hypot(camera.y - look.y, camera.z - look.z) / (camera.z - look.z)
    for (const [id, av] of avatars) {
      const mood = emotes.get(id)
      av.mood = mood && mood.until > Date.now() ? MOODS[mood.text] : cheering && id === me().id ? 'joy' : undefined
      av.update(dt, lean)
      anchors.set(id, av.anchor)
    }

    // 앉은 사람의 그림에는 책상이 함께 있어서 빈 책상은 숨긴다
    for (const d of desks) {
      stand(d.empty, lean)
      d.empty.visible = !!d.empty.material.map && !here.some((m) => avatars.get(m.id)!.working && avatars.get(m.id)!.group.position.distanceTo(d.seat) < 0.5)
    }
    const near = nearDesk()
    if (near) {
      const role = roleMeta(near.role)
      const done = progressOf(near)
      deskTop.set(near.seat.x, 2.3 * lean, near.seat.z)
      tagLayer.offer(deskTop, `${role.emoji} ${role.label}${done === null ? '' : ` ${pct(done)}`}`)
    } else tagLayer.offer(null)

    tagLayer.update(here, anchors)

    routine(dt)
  })

  const setShown = (on: boolean) => {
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
