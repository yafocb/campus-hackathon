import * as THREE from 'three'
import type { Action, Emote } from '../../room-client/index'
import { aiReady } from '../ai/client'
import { isReal } from '../core/shared'
import { team, teamDrawList, onlineTeamIds, inSharedOffice, ownUid } from '../net/team'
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
import { assignSeats } from './seats'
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
  let officeSeated: ((positions: THREE.Vector3[]) => void) | undefined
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
  /** 장소·주인 등 "크게" 바뀌면(arrive 다시) 쓰는 표식. 사람 목록은 여기 넣지 않는다(그건 reflow로). */
  let where = ''
  /** 지금 자리 잡힌 팀원 목록 표식. 이것만 바뀌면 나·기존 사람은 그대로 두고 새 사람만 더한다(reflow). */
  let seated = ''
  /** 진짜 팀원마다 지금 그리는 연결(peerId). 처음 보이거나 다른 기기로 바뀌면 걷지 않고 그 자리에 바로 세운다 */
  const placed = new Map<string, string>()
  /** 레벨이 오른 소식이 떠 있는 동안 */
  let cheering = false
  /** 팀원마다 지금 하는 일을 바꾸기까지 남은 시간 */
  const rest = new Map<string, number>()

  /** 팀원마다 쓰는 책상. 역할이 같은 사람이 있으면 빈 책상을 쓴다 */
  const seats = new Map<string, Desk>()
  /** 내가 지금 앉아 있는 책상 (일어나기·책상 안 가림에 쓴다) */
  let myDesk: Desk | undefined
  const roleOf = (id: string) => state.people.find((m) => m.id === id)?.role
  const giveSeats = () => {
    // 함께 쓰는 프로젝트에서는 나까지 팀 순서(quest().team)대로 배정해, 어느 기기에서나 같은 사람이
    // 같은 책상을 쓰게 한다. 혼자 쓰는 프로젝트에서는 지금처럼 나를 빼고(아무 빈 책상에나 앉는다).
    const order = quest().shared ? quest().team : state.members.filter((m) => !m.isMe).map((m) => m.id)
    const map = assignSeats(order, roleOf, desks)
    seats.clear()
    for (const [id, d] of map) seats.set(id, d)
  }
  /** 함께 쓰는 프로젝트에서 내(이 기기 주인) 자리 */
  const myAssignedDesk = (): Desk | undefined => seats.get(me().id)
  const progressOf = (d: Desk) => {
    const subs = state.project.topics.flatMap((t) => t.subs).filter((s) => s.role === d.role)
    return subs.length ? subs.reduce((a, s) => a + subProgress(s.id), 0) / subs.length : null
  }
  const hasWork = (m: Member) => allTasks().some((t) => t.ownerId === m.id && !t.done)

  /**
   * 함께 쓰는 프로젝트에서 작업실 들어오는 자리. 책상 고리 안쪽, 포탈(0,10.2) 앞 넓은 바닥에 둔다.
   * 가구는 "앞(z 큰 쪽)에서 가로로 겹치고(그림 반폭+0.43) 가까우면(깊이차 < 높이÷tan40°)" 투명해진다. 이를 모두 피한다.
   * |x|≤4.9라 어느 책상(±8.5·±10.6)과도 안 겹치고, 앞 난간·간판·등(z 9~12, 키 큼)과는 z 6.8 이하로 깊이를 벌려 안 가린다.
   * 가운데 조형물(반지름 3.3)에도 밀리지 않게 모두 hypot>4로 띄운다.
   * 핵심은 "앞사람이 뒷사람 얼굴·이름표를 덮지 않게" 둔다는 것. 같은 x에 앞뒤로 두면 아무리 떼어도(z 범위 안에선) 앞사람
   * 이름표가 뒷사람 얼굴 높이에 걸린다(화면 세로 1칸 19px, 키 76px이라 z를 5칸 넘게 못 벌림). 그래서 x를 7개 모두 다르게 하고
   * 세 깊이 줄(앞 z6.8·중 z5.2·뒤 z3.8, 줄 간격 1.5칸>이름표 높이)로 나눈다. 앞줄 이름표만 뒷줄 얼굴 높이에 닿을 수 있어,
   * 뒷줄(2·3번)은 가운데(|x|≤2.3)에 몰고 앞줄(0·1번)은 바깥(±4.9)에 둬 가로로 2.5칸 넘게 벌린다. 중줄(4번)은 가운데 하나뿐이라 안 겹친다.
   * 5·6번째(마지막 둘)는 앞줄과 같은 x에 앞뒤로 겹쳐 얼굴이 완전히 가려지던 탓에, 가운데 조형물(반지름 3.3) 뒤 빈 바닥(±4.4, z −3.4)으로 내린다(hypot>5라 조형물·책상·스피커와 안 겹침).
   * 보통 3~4명이라 앞 번호(0~3=앞 좌우+뒤 좌우)가 가장 중요하다. 6개 콘셉트 모두 투명 가구 0, 얼굴·이름표 안 겹침으로 확인.
   */
  const ENTRY_SLOTS: [number, number][] = [
    [4.9, 6.8], [-4.9, 6.8], [2.3, 3.8], [-2.3, 3.8], [0, 5.2], [4.4, -3.4], [-4.4, -3.4],
  ]
  const entrySpot = (): THREE.Vector3 => {
    if (!quest().shared) return new THREE.Vector3(4.9, 0, 7.4)
    const i = quest().team.indexOf(ownUid())
    const [x, z] = ENTRY_SLOTS[(i >= 0 ? i : 0) % ENTRY_SLOTS.length]
    return new THREE.Vector3(x, 0, z)
  }

  /** 작업실 안에서 한 사람을 제자리에 세운다(arrive·reflow 공용). i는 here에서의 자리(겹치지 않게 흩뜨리는 데 쓴다) */
  const seatInOffice = (m: Member, av: Avatar, i: number, shared: boolean) => {
    av.bounds = { x: HALL.w / 2 - 1.2, z: HALL.d / 2 - 1.3, flat: HALL.w / 2 - HALL.back[0], slope: HALL.back[1] / HALL.back[0] }
    av.block = 3.3
    av.group.scale.setScalar(0.79)
    const desk = seats.get(m.id)
    if (desk && officeSitOffset) av.sitOffset = officeSitOffset(desk.seat)
    if (shared) {
      // 나: 들어오는 자리에서 시작. 가상 팀원: 자기 책상에 앉아 있다.
      // 진짜 팀원: 책상이 아니라 매 프레임 syncOffice가 네트워크 자리에 바로 세운다(여기 값은 곧 덮인다).
      if (m.isMe) {
        av.busy = false
        av.warp(entrySpot())
      } else if (isReal(m.id)) {
        av.busy = false
        av.warp(desk ? desk.seat.clone() : new THREE.Vector3(4.9, 0, 7.4))
      } else {
        av.busy = !!desk
        av.warp(desk ? desk.seat.clone() : new THREE.Vector3(Math.cos(((i + 0.5) / here.length) * Math.PI * 2) * 5.4, 0, Math.sin(((i + 0.5) / here.length) * Math.PI * 2) * 5.4))
      }
    } else {
      // 혼자 쓰는 프로젝트: 지금 그대로. 나는 앞쪽 가운데, 할 일 남은 팀원은 자기 자리에서 일한다
      av.busy = !!desk && hasWork(m)
      rest.set(m.id, 6 + Math.random() * 12)
      const a = ((i + 0.5) / here.length) * Math.PI * 2
      av.warp(m.isMe ? new THREE.Vector3(4.9, 0, 7.4) : av.busy ? desk!.seat.clone() : new THREE.Vector3(Math.cos(a) * 5.4, 0, Math.sin(a) * 5.4))
    }
  }

  /** 장소를 옮기면 모두를 그 자리에 세운다(카메라도 다시 맞춘다). 작업실 안에서 사람만 바뀐 때는 reflow가 맡는다 */
  const arrive = () => {
    const inOffice = state.place === 'office'
    // 장소를 옮기거나 작업실에 새로 들어오면 앉은 상태를 깨끗이 푼다
    // (안 그러면 내 방·섬에서도 '일어나기'가 뜨거나 E가 책상으로 보낸다)
    myDesk = undefined
    giveSeats()
    placed.clear()
    const size = roomSizeOf(state.host)
    here = inOffice ? state.members : state.people.filter((m) => m.isMe || m.id === state.host)
    office.visible = inOffice
    myRoom.group.visible = !inOffice
    const shared = inOffice && !!quest().shared
    // 함께 쓰는 프로젝트면 지금 접속해 있는 진짜 팀원만 보인다(그래야 매 프레임 syncOffice 전에도 안 깜빡인다)
    const online = shared ? onlineTeamIds() : null
    for (const [id, av] of avatars) {
      const i = here.findIndex((m) => m.id === id)
      const m = i >= 0 ? here[i] : undefined
      // 함께 쓰는 프로젝트에서 접속하지 않은 진짜 팀원은 그리지 않는다(책상은 비워 둔다)
      const hidden = !!(shared && m && !m.isMe && isReal(m.id) && !online!.has(m.id))
      av.group.visible = i >= 0 && !hidden
      if (i < 0 || !m) continue
      if (inOffice) {
        seatInOffice(m, av, i, shared)
      } else {
        av.block = 0
        av.busy = false
        av.group.scale.setScalar(0.59)
        const shape = roomShape(size)
        av.bounds = { x: shape.w / 2 - 0.9, z: shape.d / 2 - 0.9, flat: shape.w / 2 - shape.back[0], slope: shape.back[1] / shape.back[0] }
        av.warp(new THREE.Vector3(i * 1.72 - 0.72, 0, (size.d * CELL) / 2 - 0.9))
      }
    }
    seated = state.members.map((m) => m.id).join()
  }

  /**
   * 작업실에 있는 동안 팀원 목록만 바뀐 때(새로 들어옴·나감). 나와 이미 있던 사람의 자리·앉은 상태·카메라는 그대로 두고,
   * 책상만 다시 나누고, 새 사람만 제자리에 세우고, 나간 사람은 숨긴다. (arrive처럼 전체를 다시 세우면 내가 입구로 튕긴다)
   */
  const reflow = () => {
    seated = state.members.map((m) => m.id).join()
    if (state.place !== 'office') {
      here = state.people.filter((m) => m.isMe || m.id === state.host)
      return
    }
    giveSeats()
    const was = new Set(here.map((m) => m.id))
    here = state.members
    const shared = !!quest().shared
    const online = shared ? onlineTeamIds() : null
    for (const [id, av] of avatars) {
      const i = here.findIndex((m) => m.id === id)
      const m = i >= 0 ? here[i] : undefined
      if (!m) {
        av.group.visible = false // 프로젝트를 나간 사람: 숨긴다
        continue
      }
      if (was.has(id)) continue // 이미 있던 사람(나 포함): 자리·앉은 상태 그대로 둔다
      const hidden = !!(shared && !m.isMe && isReal(m.id) && !online!.has(m.id))
      av.group.visible = !hidden
      seatInOffice(m, av, i, shared) // 새로 들어온 사람만 제자리에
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
      officeSeated = o.setSeated
      officeSitOffset = o.sitOffsetAt
      officeBlocks = o.blocks
      officeExit = o.exit
      world.scene.add(office)
      built = land.id
      giveSeats()
    }
    // 크게 바뀌면(장소·주인·나·연 프로젝트·방 크기) 모두 다시 세운다(카메라도). 사람 목록만 바뀌면 reflow로 새 사람만 더한다.
    const next = [state.place, state.host, me().id, state.current, roomSizeOf(state.host).w].join()
    if (next !== where) {
      where = next
      input.reset()
      snap = true
      arrive()
    } else if (state.members.map((m) => m.id).join() !== seated) {
      reflow()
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

  /** 내가 바라보는 쪽(-1 왼쪽, 1 오른쪽)과 마지막으로 네트워크에 보낸 감정표현 때 */
  let myFace = 1
  let lastEmoteUntil = 0

  /**
   * 함께 쓰는 프로젝트의 작업실에서만: 접속한 진짜 팀원을 네트워크가 준 자리·동작으로 그리고,
   * 가상 팀원은 자기 책상에 앉혀 둔다(돌아다니지 않는다). 접속하지 않은 진짜 팀원은 숨긴다(책상은 비워 둔다).
   * 받은 감정표현은 로컬 emotes 표로 옮겨, 포즈와 이름표에 함께 뜨게 한다.
   */
  const syncOffice = (now: number) => {
    const draw = teamDrawList()
    const byMember = new Map(draw.map((d) => [d.member.id, d]))
    for (const d of draw) {
      // 감정표현은 벽시계(Date.now)로 견준다. 네트워크가 적은 until도 벽시계다(roomNet.emoteUntil).
      const em = team.emotes.get(d.peerId)
      if (em && em.until > Date.now()) emotes.set(d.member.id, { text: em.e, until: em.until })
    }
    for (const m of state.members) {
      if (m.id === me().id) continue
      const av = avatars.get(m.id)
      if (!av) continue
      if (isReal(m.id)) {
        const d = byMember.get(m.id)
        if (d) {
          av.group.visible = true
          const s = d.peer.interp.sample(now) ?? { x: d.peer.state.x, y: d.peer.state.y }
          const pos = new THREE.Vector3(s.x, 0, s.y)
          // 처음 보이거나(또는 같은 사람의 다른 기기로 바뀌면) 걷지 않고 그 자리에 바로 세운다.
          // 그 뒤로는 moveTo로 부드럽게 따라간다. (안 그러면 책상에서 걸어오는 것처럼 보인다)
          if (placed.get(m.id) !== d.peerId) {
            av.warp(pos)
            placed.set(m.id, d.peerId)
          } else {
            av.moveTo(pos)
          }
          av.speed = d.peer.state.a === 'run' ? 8 : 4.5
          av.busy = d.peer.state.a === 'work'
        } else {
          av.group.visible = false // 접속하지 않은 진짜 팀원: 숨기고 책상은 비워 둔다
          placed.delete(m.id) // 다시 들어오면 그 자리에 바로 세우도록 잊는다
        }
      } else {
        // 가상 팀원: 자기 책상에 앉아 있고 돌아다니지 않는다 (기기마다 다른 자리에 보이지 않게)
        av.group.visible = true
        const desk = seats.get(m.id)
        av.busy = !!desk
        if (desk) av.moveTo(desk.seat)
      }
    }
  }

  /** 지금 내 자리·동작과 방금 낸 감정표현을 다른 팀원에게 보낸다 (작업실에서만) */
  const sendMe = () => {
    const av = avatars.get(me().id)
    if (!av) return
    const p = av.group.position
    const moving = !!(input.x || input.z)
    const running = input.run && canUse('run')
    if (input.x) myFace = input.x < 0 ? -1 : 1
    const a: Action = myDesk ? 'work' : moving ? (running ? 'run' : 'walk') : 'idle'
    team.sendPose(p.x, p.z, myFace, a)
    // emote() (1~4 키·버튼)가 내 머리 위에 띄운 감정표현을 그대로 다른 사람에게 보낸다
    const mine = emotes.get(me().id)
    // 로컬 emotes 표도 Date.now로 적는다(growth.emote). now(performance.now)와 섞으면 늘 참이 되어,
    // 작업실에 들어올 때 예전 감정표현이 한 번 잘못 나간다.
    if (mine && mine.until > Date.now() && mine.until !== lastEmoteUntil && (EMOTES as string[]).includes(mine.text)) {
      lastEmoteUntil = mine.until
      team.sendEmote(mine.text as Emote)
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
    // 함께 쓰는 프로젝트: 어느 기기에서나 같은 사람이 같은 책상을 쓰도록, 내 자리에만 앉을 수 있다
    if (quest().shared) {
      const mine = myAssignedDesk()
      return mine && mine.seat.distanceTo(av.group.position) < 3.4 ? mine : undefined
    }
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
  /** '내 자리' 표시를 띄울 자리 */
  const tagPos2 = new THREE.Vector3()
  /** 카메라 위치(이즈), 바라보는 지점(이즈/원본), 아이소메트릭 오프셋 */
  const camPos = new THREE.Vector3(0, 9.6, 20)
  const look = new THREE.Vector3()
  const lookRaw = new THREE.Vector3()
  const isoOffset = new THREE.Vector3(0, Math.sin(ISO) * 24, Math.cos(ISO) * 24)

  world.onFrame((dt) => {
    const now = performance.now()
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

    // 함께 쓰는 작업실: 다른 팀원을 네트워크 위치로 그리고(가상 팀원은 제자리), 내 자리·감정표현을 보낸다
    if (inSharedOffice()) {
      syncOffice(now)
      if (myAvatar) sendMe()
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
      // 앉아 있는 사람(나·팀원·가상 팀원)의 책상은 투명해지지 않게, 그 자리들을 작업실에 넘긴다.
      // 내가 그 뒤를 지나가도 앉은 사람이 떠 보이지 않는다. 혼자 쓰는 작업실에도 똑같이 적용된다.
      if (!inRoom) {
        const seatedSeats: THREE.Vector3[] = []
        if (myDesk) seatedSeats.push(myDesk.seat)
        for (const [id, av] of avatars) {
          if (id === me().id || !av.busy || av.group.visible === false) continue
          const d = seats.get(id)
          if (d) seatedSeats.push(d.seat)
        }
        officeSeated?.(seatedSeats)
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

    // 함께 쓰는 프로젝트에서 서 있을 때, 내 책상 위에 '내 자리'를 띄운다(어느 책상이 내 것인지 알게).
    // 가까이 가면 위의 '작업 시작' 안내로 바뀐다(그때는 near가 내 책상이라 숨긴다). 혼자 쓰는 프로젝트엔 없다.
    const mineDesk = quest().shared && !quest().finishedAt ? myAssignedDesk() : undefined
    if (!myDesk && mineDesk && mineDesk !== near) {
      tagPos2.set(mineDesk.seat.x, 2.3 * lean, mineDesk.seat.z)
      tagLayer.mark(tagPos2, '내 자리')
    } else tagLayer.mark(null)

    // 접속하지 않은 진짜 팀원은 이름표도 숨긴다(캐릭터와 함께)
    const shownHere = inSharedOffice() ? here.filter((m) => avatars.get(m.id)?.group.visible !== false) : here
    tagLayer.update(shownHere, anchors)
    // 혼자 쓰는 프로젝트에서만 가상 팀원이 돌아다닌다. 함께 쓰면 syncOffice가 제자리에 앉혀 둔다
    if (!inSharedOffice()) routine(dt)
  })

  const setShown = (on: boolean) => {
    if (!on) {
      input.reset()
      snap = true
      where = ''
      seated = ''
      placed.clear()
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
