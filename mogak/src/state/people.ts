import { state } from './store.js'

/** 시연용으로 만들어 둔 팀원의 id. 이 사람들은 실제로 접속하지 않는다. */
const DEMO = new Set(['m2', 'm3', 'm4'])

/** 지금 다른 창에서 실제로 접속해 움직이고 있는 팀원 */
export const online = new Set<string>()

/** 가상 팀원인지. 누군가 그 사람으로 접속하면 실제 팀원으로 본다. */
export const isDemo = (id: string) => DEMO.has(id) && !online.has(id) && !(state.members as { id: string; isMe?: boolean }[]).find((m) => m.id === id)?.isMe
