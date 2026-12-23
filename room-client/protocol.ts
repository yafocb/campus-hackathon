/**
 * 모각팀플 공용 공간 서버 — 메시지 형식(프로토콜).
 *
 * 이 파일 하나에만 메시지 형식을 정의하고, 앱과 서버와 시험 페이지가 함께 쓴다.
 * DOM도 Workers 타입도 쓰지 않는 순수 TypeScript라 브라우저·Cloudflare Worker·Node에서 모두 돌아간다.
 *
 * 버전(PROTOCOL_VERSION)을 모든 메시지에 담지는 않고, 처음 주고받는 hello/welcome에만 담아
 * 앱과 서버 버전이 다르면 바로 알 수 있게 한다. 버전이 바뀌면 숫자를 올린다.
 *
 * 동작(Action)과 감정표현(Emote) 이름은 main의 것을 그대로 쓴다.
 *  - Action: src/scene/people.ts 의 Pose
 *  - Emote:  src/state/growth.ts 의 EMOTES
 */

export const PROTOCOL_VERSION = 2

/* ──────────────────────────────── 값의 종류 ──────────────────────────────── */

/** 캐릭터 동작. main(src/scene/people.ts)의 Pose와 같다 */
export const ACTIONS = ['idle', 'walk', 'run', 'work', 'wave', 'joy'] as const
export type Action = (typeof ACTIONS)[number]

/** 머리 위에 잠깐 뜨는 감정표현. main(src/state/growth.ts)의 EMOTES와 같다 */
export const EMOTES = ['👋', '👏', '❤️', '☕'] as const
export type Emote = (typeof EMOTES)[number]

/**
 * 겉모습. 다른 사람 화면에서 같은 캐릭터를 그리는 데 필요한 최소한의 id만 담는다.
 * main의 상태 구조(Profile.wear, Profile.doll)를 그대로 따른다.
 *  - suit  : 캐릭터(옷) id. core/growth.ts의 SUITS/BASE_SUITS 중 하나
 *  - color : 발밑 고리 색 id (없으면 생략)
 *  - badge : 이름표 장식 id (없으면 생략)
 *  - doll  : 옷장에서 부위별로 꾸민 파츠 id 목록 (없으면 suit 옷 그대로)
 * 서버는 뜻을 풀지 않고 형식·길이만 본다.
 */
export interface Look {
  suit: string
  color?: string
  badge?: string
  doll?: string[]
}

/** 한 사람의 지금 상태. 다른 사람에게 전달되는 공개 정보 */
export interface PeerState {
  /** 서버가 준 임시 id */
  id: string
  nick: string
  /** 좌표. 단위는 장소마다 다르고 서버는 해석하지 않는다 */
  x: number
  y: number
  /** 방향(숫자 하나). 뜻은 앱이 정한다 */
  dir: number
  a: Action
  look: Look
  /**
   * 팀 작업실에서만: 이 사람이 프로젝트의 어느 팀원인지(바뀌지 않는 팀원 id).
   * 앱이 "진짜 팀원 목록에 있을 때만 그린다 / 한 사람의 여러 기기를 하나로 본다"에 쓴다.
   * 섬에는 모르는 사람이 있고 id가 바뀌지 않는 값이라, 섬에는 절대 담기지 않는다(없으면 undefined).
   * 서버는 뜻을 풀지 않고 형식·길이만 본다(cleanUid). 선택 칸이라 버전을 올리지 않는다.
   */
  uid?: string
}

/* ──────────────────────────────── 한도 ──────────────────────────────── */

export const LIMITS = {
  /** 한 메시지의 최대 바이트 (UTF-8). 넘으면 버린다 */
  MSG_BYTES: 4096,
  /** 닉네임 길이. 새 로그인(최대 24자)이 보내는 닉네임을 그대로 받도록 24자까지 허용한다 */
  NICK_MIN: 1,
  NICK_MAX: 24,
  /** 좌표의 절대값 상한. 유한하고 이 범위 안이어야 한다 */
  COORD_MAX: 1_000_000,
  /** 방향 숫자의 절대값 상한 */
  DIR_MAX: 100_000,
  /** 겉모습 id 하나의 최대 길이 */
  ID_MAX: 48,
  /** doll 파츠 개수 상한 */
  DOLL_MAX: 48,
} as const

/** 겉모습 id에 허용하는 글자 (소문자·숫자·콜론·하이픈). main의 id들이 모두 이 안에 든다 */
const ID_RE = /^[a-z0-9:_-]+$/
/** 초대 코드 형식 — main(src/state/mock.ts)이 만드는 6자리와 같다 */
export const INVITE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/

/* ──────────────────────────────── 속도(클라이언트 권장값) ──────────────────────────────── */

export const TIMING = {
  /** 걷는 동안 위치를 묶어 보내는 간격 (초당 4번) */
  MOVE_INTERVAL_MS: 250,
  /** 살아 있다는 신호(ping)를 보내는 간격. 서버는 자동 응답(pong)으로 받아 방을 깨우지 않는다.
   *  서버가 조용한 끊김으로 보기까지(약 20초)보다 넉넉히 짧아, 느린 연결에서도 잘못 끊기지 않는다 */
  PING_INTERVAL_MS: 5000,
  /** 재접속 대기의 시작값과 상한 (지수 증가 + 흔들기) */
  BACKOFF_MIN_MS: 500,
  BACKOFF_MAX_MS: 15000,
} as const

/** 자동 응답용 신호 글자. 이 글자는 JSON이 아니며 서버가 깨지 않고 pong으로 답한다 */
export const PING = 'ping'
export const PONG = 'pong'

/* ──────────────────────────────── 연결 끊는 코드 ──────────────────────────────── */

/** 1000번대 표준 코드와 겹치지 않는 4000번대 사용자 코드 */
export const CLOSE = {
  /** 스스로 나감 (정상) */
  BYE: 1000,
  /** 다른 창/탭이 같은 자리를 이어받음. 받은 쪽은 비밀값으로 다시 붙지 않는다 */
  TAKEN: 4001,
  /** 방이 가득 참 (팀 작업실) */
  FULL: 4002,
  /** 앱과 서버 버전이 다름 */
  VERSION: 4003,
  /** 잘못된 hello (닉네임·형식 등) */
  BAD_HELLO: 4004,
  /** 규칙 위반(이상·과다 메시지)이 계속됨 */
  POLICY: 4008,
} as const

/* ──────────────────────────────── 메시지 ──────────────────────────────── */

/* 앱 → 서버 */
export interface HelloMsg {
  t: 'hello'
  v: number
  nick: string
  look: Look
  /** 들어올 때의 지금 자리(알면). 서버가 이 값으로 처음 위치를 잡아 다른 사람 화면의 (0,0) 구석 깜빡임을 없앤다 */
  at?: { x: number; y: number; dir: number; a: Action }
  /** 재접속이면 지난 번 받은 id와 비밀값 */
  resume?: { id: string; key: string }
  /**
   * 팀 작업실에서만: 내가 이 프로젝트의 누구인지(팀원 id). 섬에는 넣지 않는다.
   * 없어도 되는 선택 칸이라, 이 칸을 더해도 PROTOCOL_VERSION은 그대로다
   * (옛 앱은 안 보내고, 옛 서버는 무시한다 — 서로 그대로 붙는다).
   */
  uid?: string
}
export interface MoveMsg {
  t: 'move'
  x: number
  y: number
  dir: number
  a: Action
}
export interface EmoteMsg {
  t: 'emote'
  e: Emote
}
export interface DressMsg {
  t: 'dress'
  look: Look
}
export interface ByeMsg {
  t: 'bye'
}
export type ClientMsg = HelloMsg | MoveMsg | EmoteMsg | DressMsg | ByeMsg

/* 서버 → 앱 */
export interface WelcomeMsg {
  t: 'welcome'
  v: number
  /** 이 사람에게 준 임시 id */
  id: string
  /** 재접속 비밀값. 본인에게만 보낸다 */
  key: string
  /** 섬이면 몇 번째 섬인지(1부터), 팀 작업실이면 null */
  island: number | null
  /** 이 방 정원 */
  cap: number
  self: PeerState
  /** 지금 있는 나머지 사람 전원 */
  peers: PeerState[]
}
export interface JoinedMsg {
  t: 'joined'
  peer: PeerState
}
export interface MovesMsg {
  t: 'moves'
  items: { id: string; x: number; y: number; dir: number; a: Action }[]
}
export interface EmoteOutMsg {
  t: 'emote'
  id: string
  e: Emote
}
export interface DressOutMsg {
  t: 'dress'
  id: string
  look: Look
}
export interface LeftMsg {
  t: 'left'
  id: string
}
export interface FullMsg {
  t: 'full'
  /** island이면 앱이 다음 섬으로 넘어가 다시 붙는다. team이면 가득 찬 것이다 */
  kind: 'island' | 'team'
  /** 섬 번호 상한에 닿아 더는 섬을 열 수 없으면 true */
  exhausted?: boolean
}
export interface ErrorMsg {
  t: 'error'
  code: string
  msg?: string
}
export type ServerMsg =
  | WelcomeMsg
  | JoinedMsg
  | MovesMsg
  | EmoteOutMsg
  | DressOutMsg
  | LeftMsg
  | FullMsg
  | ErrorMsg

/* ──────────────────────────────── 검사 (앱·서버·시험 공용) ──────────────────────────────── */

const isFiniteNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const inRange = (n: number, max: number) => Math.abs(n) <= max

/** UTF-8 바이트 수 */
export const byteLength = (s: string): number => {
  // TextEncoder는 브라우저·Worker·Node 모두에 있다
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length
  return s.length
}

/** 제어 문자를 뺀 뒤 양끝 공백을 다듬은 닉네임. 규칙에 맞지 않으면 null */
export const cleanNick = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null
  // 제어 문자(C0, DEL, C1)를 뺀다
  const nick = raw.replace(/[\u0000-\u001F\u007F-\u009F]/g, '').trim()
  if (nick.length < LIMITS.NICK_MIN || nick.length > LIMITS.NICK_MAX) return null
  return nick
}

const isId = (s: unknown, allowEmpty = false): s is string =>
  typeof s === 'string' && (allowEmpty ? s.length === 0 : s.length > 0) && s.length <= LIMITS.ID_MAX && (s.length === 0 || ID_RE.test(s))

/** 겉모습이 형식·길이에 맞으면 다듬은 Look, 아니면 null */
export const cleanLook = (raw: unknown): Look | null => {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (!isId(o.suit)) return null
  const look: Look = { suit: o.suit as string }
  if (o.color !== undefined && o.color !== null) {
    if (!isId(o.color)) return null
    look.color = o.color as string
  }
  if (o.badge !== undefined && o.badge !== null) {
    if (!isId(o.badge)) return null
    look.badge = o.badge as string
  }
  if (o.doll !== undefined && o.doll !== null) {
    if (!Array.isArray(o.doll) || o.doll.length > LIMITS.DOLL_MAX) return null
    if (!o.doll.every((d) => isId(d))) return null
    if (o.doll.length) look.doll = o.doll as string[]
  }
  return look
}

export interface CleanMove {
  x: number
  y: number
  dir: number
  a: Action
}

/** 이동 메시지가 형식·범위에 맞으면 다듬은 값, 아니면 null */
export const cleanMove = (raw: unknown): CleanMove | null => {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (!isFiniteNum(o.x) || !isFiniteNum(o.y) || !isFiniteNum(o.dir)) return null
  if (!inRange(o.x, LIMITS.COORD_MAX) || !inRange(o.y, LIMITS.COORD_MAX) || !inRange(o.dir, LIMITS.DIR_MAX)) return null
  if (typeof o.a !== 'string' || !(ACTIONS as readonly string[]).includes(o.a)) return null
  return { x: o.x, y: o.y, dir: o.dir, a: o.a as Action }
}

export const isEmote = (raw: unknown): raw is Emote =>
  typeof raw === 'string' && (EMOTES as readonly string[]).includes(raw)

/**
 * 팀 작업실에서 함께 오는 팀원 id를 다듬는다. 겉모습 id와 같은 글자·길이 규칙을 쓴다.
 * 없거나(선택 칸) 형식이 틀리면 undefined — 이 값이 틀려도 입장을 막지 않는다(그 사람이 안 그려질 뿐).
 * 섬에서는 애초에 보내지 않으므로 여기 올 일이 없다.
 */
export const cleanUid = (raw: unknown): string | undefined => {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > LIMITS.ID_MAX || !ID_RE.test(raw)) return undefined
  return raw
}
