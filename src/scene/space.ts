import * as THREE from 'three'
import { aiReady } from '../ai/client'
import { roleMeta } from '../state/roles'
import { canUse, DONE_TEXT, emote, EMOTES, emotes, levelNews, lookFor as memberLook, roomSizeOf, suitOf } from '../state/growth'
import { setStatus } from '../state/project'
import { allTasks, emit, me, profileOf, quest, setPanel, state, subProgress, worldHere } from '../state/store'
import type { Member } from '../state/types'
import { pct } from '../ui/dom'
import { TagLayer } from '../ui/tags'
import { Avatar } from './avatar'
import { createInput } from './controls'
import { dispose } from './kit'
import type { Pose } from './people'
import { CELL, HALL, roomShape } from './layouts'
import { MyRoom, slide } from './myRoom'
import { buildOffice, type Desk } from './room'
import { COLORS } from './shapes'
import { createWorld } from './world'
import type { Block } from './tiles'
import { moodOf } from './worlds'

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
  if (view === 2) return (Math.max((roomW + 2) / aspect, roomD * Math.sin(ISO) + (isRoom ? 5.5 : 7.5)) * h) / Math.max(140, h - (isRoom ? 208 : 150))
  const base = isRoom ? (view === 1 ? 9.4 : 14 + (roomD - 13) * 0.6) : view === 1 ? 12.2 : 26
  const tall = Math.max(h * 0.38, h - 265)
  return Math.max(base, (isRoom ? (view === 1 ? 6.7 : 9.1) : 7.5) / aspect, (isRoom ? 4 : 5) * h / tall)
}

/** 카메라가 바라보는 지점 [x, y, z]. 전체는 한가운데, 기본은 캐릭터를 살짝 따라간다 */
const lookFor = (x: number, z: number, aspect: number, h: number, roomD: number, view: number): [number, number, number] => {
  if (view === 2) return [0, 1.64, 0]
  if (view === 1) return [x, 1.27, z]
  const fx = Math.min(1, Math.max(0.13, 1.42 - aspect))
  const fy = h < 525 ? 0.84 : 1.16
  return [x * fx, fy, z * (roomD > 14 ? 0.36 : 0.3) - 0.4]
}

/** 3D 공간 전체: 팀 작업실과 내 방, 캐릭터, 카메라. [3D 공간 입장]을 처음 누를 때 한 번 만든다. onExit은 포탈로 나갈 때 부른다 */
export const createSpace = (stage: HTMLElement, tagsEl: HTMLElement, onExit: () => void): Space => {
  const world = createWorld(stage)
  let office: THREE.Group = new THREE.Group()
  let desks: Desk[] = []
  let officeTick: ((player: THREE.Vector3, time: number) => void) | undefined
  let officeSit: ((pos: THREE.Vector3 | null) => void) | undefined
  let officeSitOffset: ((pos: THREE.Vector3) => { x: number; y: number }) | undefined
  let officeBlocks: Block[] = []
  let officeExit = new THREE.Vector3()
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
  /** 내가 지금 앉아 있는 책상 (일어나기·책상 안 가림에 쓴다) */
  let myDesk: Desk | undefined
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
    // 장소를 옮기거나 작업실에 새로 들어오면 앉은 상태를 깨끗이 푼다(안 그러면 다른 곳에서도 '일어나기'가 뜨거나 E가 책상으로 보낸다)
    myDesk = undefined
    officeSit?.(null)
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
        av.bounds = { x: HALL.w / 2 - 1.2, z: HALL.d / 2 - 1.3, flat: HALL.w / 2 - HALL.back[0], slope: HALL.back[1] / HALL.back[0] }
        av.block = 3.3
        av.group.scale.setScalar(0.79)
        // 나는 앞쪽 가운데에서 시작하고, 할 일이 남은 팀원은 자기 자리에서 일하고 있다
        const m = here[i]
        const desk = seats.get(m.id)
        // 나는 앞쪽 가운데에 서서 시작한다(앉은 채 표시되면 안 됨). 팀원만 자리에서 일하는 모습으로 둔다
        av.busy = !m.isMe && !!desk && hasWork(m)
        if (desk && officeSitOffset) av.sitOffset = officeSitOffset(desk.seat)
        rest.set(m.id, 6 + Math.random() * 12)
        const a = ((i + 0.5) / here.length) * Math.PI * 2
        av.warp(m.isMe ? new THREE.Vector3(4.9, 0, 7.4) : av.busy ? desk!.seat.clone() : new THREE.Vector3(Math.cos(a) * 5.4, 0, Math.sin(a) * 5.4))
      } else {
        av.block = 0
        av.busy = false
        av.group.scale.setScalar(0.59)
        const shape = roomShape(size)
        av.bounds = { x: shape.w / 2 - 0.9, z: shape.d / 2 - 0.9, flat: shape.w / 2 - shape.back[0], slope: shape.back[1] / shape.back[0] }
        av.warp(new THREE.Vector3(i * 1.72 - 0.72, 0, (size.d * CELL) / 2 - 0.9))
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
      officeSit = o.sitAt
      officeSitOffset = o.sitOffsetAt
      officeBlocks = o.blocks
      officeExit = o.exit
      world.scene.add(office)
      built = land.id
      giveSeats()
    }
    const next = [state.place, state.host, me().id, state.current, roomSizeOf(state.host).w, state.members.map((m) => m.id)].join()
    if (next !== where) {
      where = next
      input.reset()
      snap = true
      arrive()
    }
    for (const m of here) {
      avatars.get(m.id)?.wear(COLORS[profileOf(m.id).wear.color ?? ''] ?? m.avatarColor, memberLook(m.id), suitOf(m.id))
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
      const r = 4.8 + Math.random() * 2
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

  /** 내가 맡은, 아직 끝나지 않은 할 일 하나 (없으면 undefined) */
  const myTask = () => allTasks().find((t) => !t.done && t.ownerId === me().id)

  /** 앉으며 연 "내 할 일" 창에서 지금 하는 작업이 보이게 내려가고, 잠깐 강조해 짚어 준다 (마우스·터치·자판 모두) */
  const showMyTask = (task?: ReturnType<typeof myTask>) => {
    if (!task) return
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches
    /** 창이 다 그려진 뒤에 그 작업 줄을 찾는다 */
    const later = (then: (row: HTMLElement) => void) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const row = document.querySelector<HTMLElement>(`.window [data-task="${task.id}"]`)
          if (row) then(row)
        }),
      )
    const center = (row: HTMLElement) => row.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
    later((row) => {
      center(row)
      row.classList.remove('lit')
      void row.offsetWidth // 강조 애니메이션을 다시 시작시킨다
      row.classList.add('lit')
      setTimeout(() => row.classList.remove('lit'), 1800)
    })
    // 들어와서 처음 앉으면 AI 단추가 조금 늦게 끼어들어 줄이 아래로 밀린다. 아직 짚어 주는 중이면 다시 가운데로 맞춘다
    void aiReady().then(() =>
      later((row) => {
        if (row.classList.contains('lit')) center(row)
      }),
    )
  }

  /** 가까운 책상에 앉는다. 앉으면 이미 있는 "내 할 일" 화면에서 그 작업을 연다. 책상이 멀면 쉬는 중 */
  const sit = () => {
    const av = avatars.get(me().id)
    const desk = nearDesk()
    if (!av || av.busy) return
    if (!desk) return setStatus('잠깐 쉬는 중 ☕')
    av.busy = true
    myDesk = desk
    av.sitOffset = officeSitOffset?.(desk.seat) ?? av.sitOffset
    av.moveTo(desk.seat)
    officeSit?.(desk.seat)
    const task = myTask()
    setStatus(task ? `${task.title} 하는 중` : `${roleMeta(desk.role).label} 자리에서 작업 중`)
    // 팀 규칙에서는 앉기만으로 진행이 오르지 않는다. 대신 이미 있는 "내 할 일" 화면을 그 작업에 맞춰 연다
    state.page = 'mine'
    if (state.panel !== 'tasks') setPanel('tasks') // setPanel은 토글이라, 열려 있지 않을 때만 연다
    showMyTask(task)
  }

  /**
   * 책상 앞 빈자리를 찾는다. 누른 방향(px,pz)이 있으면 그쪽을 먼저, 없으면 사방이 트인 자리를 고른다.
   * 책상·가구에 막히지 않는 자리라야 네 방향 모두로 걸어 나갈 수 있다.
   */
  const standSpot = (seat: THREE.Vector3, px = 0, pz = 0): THREE.Vector3 => {
    const free = (x: number, z: number) =>
      Math.hypot(x, z) < 11.2 && !officeBlocks.some((b) => ((x - b.x) / (b.rx + 0.35)) ** 2 + ((z - b.z) / (b.rz + 0.35)) ** 2 < 1)
    // 그 자리에서 한 방향으로 실제로 걸어 나갈 수 있는 거리(2.4로 상한)
    const reach = (x: number, z: number, dx: number, dz: number) => {
      const to = slide(x, z, dx * 2.6, dz * 2.6, officeBlocks)
      return Math.min(2.4, Math.hypot(to.x - x, to.z - z))
    }
    const pressed = px || pz ? Math.atan2(pz, px) : null
    const base = pressed ?? Math.atan2(-seat.z, -seat.x) // 누른 방향, 없으면 방 안쪽으로
    const R = 2.5
    let best: { x: number; z: number; s: number } | undefined
    for (const off of [0, 30, -30, 60, -60, 90, -90, 125, -125, 160, -160, 180]) {
      const a = base + (off * Math.PI) / 180
      const x = seat.x + Math.cos(a) * R
      const z = seat.z + Math.sin(a) * R
      if (!free(x, z)) continue
      // 사방으로 걸어 나갈 수 있는 거리의 합(트인 자리일수록 크다)
      const open = ([[0, 1], [0, -1], [-1, 0], [1, 0]] as const).reduce((s, [dx, dz]) => s + reach(x, z, dx, dz), 0)
      const go = pressed === null ? 0 : reach(x, z, px, pz) * 2 // 누른 방향으로 멀리 갈 수 있으면 가점
      const s = open + go - Math.abs(off) / 120
      if (!best || s > best.s) best = { x, z, s }
      if (pressed !== null && off === 0 && reach(x, z, px, pz) > 2) break // 누른 방향이 활짝 트였으면 그대로 간다
    }
    return new THREE.Vector3(best ? best.x : seat.x, 0, best ? best.z : seat.z)
  }

  /** 책상에서 일어나 빈자리에 선다. 누른 방향이 있으면 그쪽 빈자리로, 없으면 사방이 트인 자리로 세운다 */
  const leaveDesk = (px = 0, pz = 0) => {
    const av = avatars.get(me().id)
    if (!av || !myDesk) return
    const spot = standSpot(myDesk.seat, px, pz)
    av.busy = false
    myDesk = undefined
    officeSit?.(null)
    av.warp(spot)
    setStatus('잠깐 쉬는 중 ☕')
    emit()
  }
  const stand = () => leaveDesk()
  /** 섬으로 나가는 포탈 바로 앞인지 */
  const atExit = (): THREE.Vector3 | undefined => {
    const av = avatars.get(me().id)
    const exit = state.place === 'office' ? officeExit : myRoom.exit
    return av && av.group.position.distanceTo(exit) < (state.place === 'office' ? 2.6 : 2.3) ? exit : undefined
  }

  /** E 키나 버튼: 앉아 있으면 일어나고, 포탈 앞이면 섬으로 나가고, 아니면 책상에 앉는다 */
  const act = () => {
    if (myDesk) stand()
    else if (atExit()) onExit()
    else if (state.place === 'office' && !quest().finishedAt) sit()
  }
  tagLayer.onAct = act

  // 앉아서 "내 할 일" 창이 떠 있는 동안 E나 이동 키를 누르면 창을 닫는다.
  // 그러면 그 눌림이 이어서 게임 입력(일어나기·걷기)으로 처리된다. 입력창에 글을 쓰는 중이면 건드리지 않는다.
  const FIELDS = 'input, textarea, select, [contenteditable=true]'
  const MOVE_KEYS = ['KeyE', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
  addEventListener(
    'keydown',
    (e) => {
      if (!shown || !myDesk || state.panel !== 'tasks') return
      if (e.isComposing || e.metaKey || e.altKey || e.ctrlKey) return
      if ((e.target as HTMLElement | null)?.closest?.(FIELDS)) return
      if (MOVE_KEYS.includes(e.code)) setPanel('tasks') // 열려 있으니 토글로 닫힌다
    },
    true, // 갈무리 단계: 게임 입력이 이 눌림을 받기 전에 창을 먼저 닫는다
  )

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
        // 앉아 있었으면 누른 방향 빈자리에 먼저 일어나 세운 뒤 이어서 걷는다 (책상에 끼지 않게)
        if (myDesk) leaveDesk(input.x, input.z)
        else myAvatar.busy = false
        if (state.place === 'room') {
          const at = myAvatar.group.position
          const step = (dt * myAvatar.speed) / Math.max(1, Math.hypot(input.x, input.z))
          const to = myRoom.move(at.x, at.z, input.x * step, input.z * step)
          myAvatar.moveBy(to.x - at.x, to.z - at.z)
        } else {
          const at = myAvatar.group.position
          const to = slide(at.x, at.z, input.x * speed * dt * 2.2, input.z * speed * dt * 2.2, officeBlocks)
          myAvatar.moveBy(to.x - at.x, to.z - at.z)
        }
      }
      if (input.consumeInteract()) return act()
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
      const shape = inRoom ? roomShape(size) : HALL
      const zoom = zoomFor(aspect, h, inRoom, shape.w, shape.d, state.view)
      if (cam.top !== zoom / 2 || cam.right !== (zoom * aspect) / 2) {
        cam.top = zoom / 2
        cam.bottom = -cam.top
        cam.right = cam.top * aspect
        cam.left = -cam.right
        cam.updateProjectionMatrix()
      }
      const near = state.view === 0
      if (inRoom) {
        lookRaw.set(...lookFor(at.x, at.z, aspect, h, shape.d, state.view))
      } else {
        // 방이 화면보다 넓을 때만, 방 밖이 보이지 않을 만큼 따라간다
        const fx = near ? Math.min(1, Math.max(0, 1 - (zoom * aspect - 3) / HALL.w)) : 1
        const fz = near ? at.z * 0.4 - 2.2 : at.z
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
      // 앉아 있으면 그 자리 책상 높이에 맞춰 띄울 높이를 맞춘다 (책상 그림이 늦게 읽혀도 맞게)
      if (av.busy) {
        const deskSeat = id === me().id ? myDesk?.seat : seats.get(id)?.seat
        if (deskSeat) av.sitOffset = officeSitOffset?.(deskSeat) ?? av.sitOffset
      }
      av.update(dt, lean)
      anchors.set(id, av.anchor)
    }

    const near = nearDesk()
    const exit = atExit()
    if (myDesk) {
      // 앉아 있는 동안: 머리 위에 "○○ 하는 중 · E 일어나기"
      const role = roleMeta(myDesk.role)
      const task = myTask()
      // 앉은 그림을 옮긴 만큼 안내도 옮겨, 캐릭터 머리를 가리지 않고 그 위에 뜨게 한다
      const at = myAvatar?.sitOffset ?? { x: 0, y: 0 }
      tagPos.set(myDesk.seat.x + at.x * (myAvatar?.group.scale.x ?? 1), (2.6 + at.y * 0.45) * lean, myDesk.seat.z)
      tagLayer.offer(tagPos, task ? `${task.title} 하는 중` : `${role.emoji} ${role.label} 작업 중`, '일어나기')
    } else if (exit) {
      tagPos.set(exit.x, (state.place === 'office' ? 4.6 : 3.6) * lean, exit.z)
      tagLayer.offer(tagPos, '섬으로 가는 포탈', '나가기')
    } else if (near) {
      const role = roleMeta(near.role)
      const done = progressOf(near)
      tagPos.set(near.seat.x, 2.3 * lean, near.seat.z)
      tagLayer.offer(tagPos, `${role.emoji} ${role.label}${done === null ? '' : ` ${pct(done)}`}`, '작업 시작')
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
