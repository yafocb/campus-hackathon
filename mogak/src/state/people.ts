import { state } from './store.js'

/** 시연용으로 만들어 둔 팀원의 id. 실제로 접속하지 않고 화면 속에서만 움직인다. */
const DEMO = new Set(['m2', 'm3', 'm4'])

/** 가상 팀원인지. '보는 사람'으로 고른 동안에는 내가 움직이므로 가상으로 보지 않는다. */
export const isDemo = (id: string) => DEMO.has(id) && !(state.members as { id: string; isMe?: boolean }[]).find((m) => m.id === id)?.isMe
