/*
 * 시험 페이지 글쓰기. 실제 연결 코드(room-client)를 그대로 써서, 두 창을 띄우면 서로가 보이는지 확인한다.
 * 그림은 레포의 캐릭터 그림을 고치지 않고, 단순한 도형(동그라미 + 이름표 + 방향 선)으로만 그린다.
 * 남이 보낸 닉네임은 fillText로만 그려서 HTML로 넣지 않는다 (XSS 방지).
 */
import { Interpolator, RoomClient, type Action, type ConnState, type Emote, type Look, type PeerState } from '../../room-client/index'

/** 두 창이 같은 좌표를 쓰도록 세계 크기를 고정하고, 창 크기에 맞춰 늘려 그린다 */
const WORLD = { w: 960, h: 600 }
const SUITS = ['varsity', 'mechanic', 'hoodie', 'pilot', 'elf', 'witch', 'neon', 'cat', 'astro', 'cyborg']

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const nickEl = $<HTMLInputElement>('nick')
const placeEl = $<HTMLSelectElement>('place')
const codeEl = $<HTMLInputElement>('code')
const goEl = $<HTMLButtonElement>('go')
const dressEl = $<HTMLButtonElement>('dress')
const dotEl = $<HTMLSpanElement>('dot')
const statEl = $<HTMLSpanElement>('stat')
const canvas = $<HTMLCanvasElement>('view')
const ctx = canvas.getContext('2d')!

const wsUrl = new URLSearchParams(location.search).get('ws') ?? `ws://${location.hostname || 'localhost'}:8787`

placeEl.onchange = () => {
  codeEl.style.display = placeEl.value === 'team' ? '' : 'none'
}

/* ───────────── 내 상태 ───────────── */
let me = { x: WORLD.w / 2, y: WORLD.h / 2, dir: 0, a: 'idle' as Action, suit: SUITS[0] }
let target: { x: number; y: number } | null = null
const keys = new Set<string>()

interface Peer {
  state: PeerState
  interp: Interpolator
}
const peers = new Map<string, Peer>()
const floats = new Map<string, { e: string; until: number }>() // 머리 위 감정표현

let client: RoomClient | null = null

/** 점검용 숫자. Playwright가 window.__room으로 읽어 끊김·구석 깜빡임·보낸 수를 센다 */
const dbg = { disconnects: 0, cornerHits: 0 }
/** 서버 기본 자리(0,0)로 들어온 것을 센다 — at 수정이 들으면 0이어야 한다 */
const cornerCheck = (p: { x: number; y: number }) => {
  if (p.x === 0 && p.y === 0) dbg.cornerHits++
}
;(window as unknown as { __room: unknown }).__room = {
  get state() {
    return client?.state ?? 'none'
  },
  get peers() {
    return peers.size
  },
  get moves() {
    return client?.stats.moves ?? 0
  },
  get lastCloseCode() {
    return client?.lastCloseCode ?? null
  },
  get disconnects() {
    return dbg.disconnects
  },
  get cornerHits() {
    return dbg.cornerHits
  },
  // 점검용: 화면 잠금·네트워크 깜빡임처럼 "지금 소켓만" 끊는다. client 객체·resume 값은 남아
  // 스스로 다시 붙는다(이어받기). 시험 하네스가 setOffline보다 확실히 끊기 위해 쓴다.
  forceDrop() {
    const sock = (client as unknown as { ws: WebSocket | null })?.ws
    try {
      sock?.close(1001, 'test-drop')
    } catch {
      /* 무시 */
    }
  },
}

/* ───────────── 입장 ───────────── */
goEl.onclick = () => {
  if (client) {
    client.close()
    client = null
  }
  const nick = nickEl.value.trim() || '손님'
  const look: Look = { suit: me.suit }
  const kind = placeEl.value as 'island' | 'team'
  client = new RoomClient({
    url: wsUrl,
    target: kind === 'team' ? { kind: 'team', code: codeEl.value.trim().toUpperCase() } : { kind: 'island' },
    nick,
    look,
  })
  client.on('state', (s: ConnState) => {
    drawStatus(s)
    if (s === 'offline' || s === 'replaced' || s === 'full') dbg.disconnects++
  })
  client.on('ready', ({ peers: ps }) => {
    peers.clear()
    for (const p of ps) {
      cornerCheck(p)
      peers.set(p.id, { state: p, interp: seeded(p) })
    }
    drawStatus(client!.state)
  })
  client.on('join', (p) => {
    cornerCheck(p)
    peers.set(p.id, { state: p, interp: seeded(p) })
    drawStatus(client!.state) // 들어오면 사람 수를 바로 고친다
  })
  client.on('move', (m) => {
    const peer = peers.get(m.id)
    if (!peer) return
    cornerCheck(m)
    peer.state.x = m.x
    peer.state.y = m.y
    peer.state.dir = m.dir
    peer.state.a = m.a
    peer.interp.push(m.x, m.y, performance.now())
  })
  client.on('dress', ({ id, look: lk }) => {
    const peer = peers.get(id)
    if (peer) peer.state.look = lk
  })
  client.on('emote', ({ id, e }) => floats.set(id, { e, until: performance.now() + 2000 }))
  client.on('leave', (id) => {
    peers.delete(id)
    floats.delete(id)
    drawStatus(client!.state) // 나가면 사람 수를 바로 고친다
  })
  // 붙기 전에 지금 자리를 먼저 알려, hello의 at으로 다른 화면에서 제자리에 바로 그려지게 한다
  client.move(Math.round(me.x), Math.round(me.y), Math.round(me.dir * 100) / 100, me.a)
  client.connect()
}

const seeded = (p: PeerState): Interpolator => {
  const it = new Interpolator()
  it.push(p.x, p.y, performance.now())
  return it
}

dressEl.onclick = () => {
  me.suit = SUITS[(SUITS.indexOf(me.suit) + 1) % SUITS.length]
  client?.setLook({ suit: me.suit })
}

for (const b of document.querySelectorAll<HTMLButtonElement>('.emotes button')) {
  b.onclick = () => {
    const e = b.dataset.e as Emote
    client?.emote(e)
    if (client?.id) floats.set(client.id, { e, until: performance.now() + 2000 })
  }
}

function drawStatus(s: ConnState) {
  dotEl.className = `dot ${s}`
  const label: Record<ConnState, string> = {
    offline: '끊김 (혼자 사용 중)',
    connecting: '붙는 중…',
    online: '접속됨',
    replaced: '다른 창이 이어받음',
    full: '가득 참',
  }
  const island = client?.islandNo
  const n = peers.size + (s === 'online' ? 1 : 0)
  statEl.textContent = `${label[s]}${island ? ` · ${island}번 섬` : ''}${s === 'online' ? ` · ${n}명` : ''}`
}

/* ───────────── 입력 ───────────── */
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D', 'Shift'].includes(e.key)) {
    keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key)
    target = null
    e.preventDefault()
  }
})
addEventListener('keyup', (e) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key))

canvas.addEventListener('pointerdown', (e) => {
  const p = toWorld(e.clientX, e.clientY)
  target = p
})

function toWorld(clientX: number, clientY: number): { x: number; y: number } {
  const r = canvas.getBoundingClientRect()
  const s = fit()
  const ox = (r.width - WORLD.w * s) / 2
  const oy = (r.height - WORLD.h * s) / 2
  return {
    x: clamp((clientX - r.left - ox) / s, 0, WORLD.w),
    y: clamp((clientY - r.top - oy) / s, 0, WORLD.h),
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const fit = () => Math.min(canvas.width / devicePixelRatio / WORLD.w, canvas.height / devicePixelRatio / WORLD.h)

/* ───────────── 걷기 + 그리기 루프 ───────────── */
let lastT = performance.now()
function frame(now: number) {
  const dt = Math.min(0.05, (now - lastT) / 1000)
  lastT = now
  step(dt)
  render(now)
  requestAnimationFrame(frame)
}

function step(dt: number) {
  let dx = 0
  let dy = 0
  if (keys.has('ArrowLeft') || keys.has('a')) dx -= 1
  if (keys.has('ArrowRight') || keys.has('d')) dx += 1
  if (keys.has('ArrowUp') || keys.has('w')) dy -= 1
  if (keys.has('ArrowDown') || keys.has('s')) dy += 1

  if (dx === 0 && dy === 0 && target) {
    const tdx = target.x - me.x
    const tdy = target.y - me.y
    if (Math.hypot(tdx, tdy) > 4) {
      dx = tdx
      dy = tdy
    } else {
      target = null
    }
  }

  const moving = dx !== 0 || dy !== 0
  if (moving) {
    const len = Math.hypot(dx, dy) || 1
    const run = keys.has('Shift')
    const speed = run ? 360 : 180
    me.x = clamp(me.x + (dx / len) * speed * dt, 0, WORLD.w)
    me.y = clamp(me.y + (dy / len) * speed * dt, 0, WORLD.h)
    me.dir = Math.atan2(dy, dx)
    me.a = run ? 'run' : 'walk'
  } else {
    me.a = 'idle'
  }

  // 연결 코드가 초당 4번으로 묶고, 멈춤은 바로 보낸다
  client?.move(Math.round(me.x), Math.round(me.y), Math.round(me.dir * 100) / 100, me.a)
}

function render(now: number) {
  const r = canvas.getBoundingClientRect()
  const dpr = devicePixelRatio || 1
  if (canvas.width !== Math.round(r.width * dpr) || canvas.height !== Math.round(r.height * dpr)) {
    canvas.width = Math.round(r.width * dpr)
    canvas.height = Math.round(r.height * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, r.width, r.height)

  const s = fit()
  const ox = (r.width - WORLD.w * s) / 2
  const oy = (r.height - WORLD.h * s) / 2
  ctx.save()
  ctx.translate(ox, oy)
  ctx.scale(s, s)

  // 바닥
  ctx.fillStyle = '#1a1f3d'
  ctx.fillRect(0, 0, WORLD.w, WORLD.h)
  ctx.strokeStyle = '#2a315e'
  ctx.lineWidth = 2
  ctx.strokeRect(1, 1, WORLD.w - 2, WORLD.h - 2)

  // 다른 사람
  for (const [id, peer] of peers) {
    const p = peer.interp.sample(now) ?? { x: peer.state.x, y: peer.state.y }
    drawAvatar(p.x, p.y, peer.state.dir, peer.state.look.suit, peer.state.nick, peer.state.a, false, id, now)
  }
  // 나
  if (client && client.state === 'online') {
    drawAvatar(me.x, me.y, me.dir, me.suit, nickEl.value.trim() || '나', me.a, true, client.id ?? 'me', now)
  } else {
    drawAvatar(me.x, me.y, me.dir, me.suit, nickEl.value.trim() || '나 (오프라인)', me.a, true, 'me', now)
  }

  ctx.restore()
}

const colorOf = (key: string) => {
  let h = 0
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) % 360
  return `hsl(${h} 70% 60%)`
}

function drawAvatar(x: number, y: number, dir: number, suit: string, nick: string, a: Action, isMe: boolean, id: string, now: number) {
  ctx.save()
  ctx.translate(x, y)
  // 몸통 (동그라미)
  const rad = 16
  ctx.beginPath()
  ctx.arc(0, 0, rad, 0, Math.PI * 2)
  ctx.fillStyle = colorOf(suit)
  ctx.fill()
  ctx.lineWidth = isMe ? 4 : 2
  ctx.strokeStyle = isMe ? '#ffffff' : '#0008'
  ctx.stroke()
  // 방향 선
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(Math.cos(dir) * (rad + 8), Math.sin(dir) * (rad + 8))
  ctx.strokeStyle = '#fff9'
  ctx.lineWidth = 3
  ctx.stroke()
  // 걷기/뛰기 표시 (작은 점)
  if (a === 'walk' || a === 'run') {
    ctx.beginPath()
    ctx.arc(0, 0, a === 'run' ? 5 : 3, 0, Math.PI * 2)
    ctx.fillStyle = '#fff'
    ctx.fill()
  }
  // 이름표 (fillText — HTML 아님)
  ctx.font = '13px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.lineWidth = 3
  ctx.strokeStyle = '#000a'
  ctx.strokeText(nick, 0, -rad - 8)
  ctx.fillStyle = '#fff'
  ctx.fillText(nick, 0, -rad - 8)
  // 감정표현
  const f = floats.get(id)
  if (f) {
    if (f.until < now) floats.delete(id)
    else {
      ctx.font = '22px system-ui, sans-serif'
      ctx.fillText(f.e, 0, -rad - 26)
    }
  }
  ctx.restore()
}

drawStatus('offline')
requestAnimationFrame(frame)
