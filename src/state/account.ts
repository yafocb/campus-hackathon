import { seedDemo } from './demo'
import { mockMembers, mockProfiles } from './mock'
import { settle } from './project'
import { readGuest, writeGuest } from './save'
import { goHome, newQuest, state } from './store'
import { openAccount } from './sync'

/**
 * 계정으로 들어가기 / 나가기. 포크 design/mogak-landing 처럼 계정마다 기록을 따로 저장한다.
 *  - 게스트: 닉네임별 (teamquest:mogak:v2:guest:<닉네임>)
 *  - 네이버: 사용자 id별 (teamquest:mogak:v2:naver:<id>)
 * 로그인에서 정한 닉네임 하나를 앱 전체(me().name)가 쓰고, 공용 서버도 같은 이름으로 입장한다.
 */
export type LoginMode = 'guest' | 'naver'

let mode: LoginMode | null = null
let account: string | null = null
/** 지금 로그인 방식 (없으면 로그인 전) */
export const loginMode = (): LoginMode | null => mode
/** 지금 로그인한 계정 (게스트=닉네임, 네이버=사용자 id). 없으면 null */
export const currentAccount = (): string | null => account

/** 계정 하나로 들어간다. 기록이 있으면 이어서, 없으면 처음 온 사람처럼 시작한다 */
export const enterAccount = (m: LoginMode, acc: string, nickname: string): void => {
  const data = openAccount(m, acc)
  if (data) {
    state.quests = data.quests
    state.current = data.current
    state.people = data.people
    state.profiles = data.profiles
    settle()
  } else {
    // 새 계정은 지금 main에 처음 온 사람과 똑같이 시작한다 (가상 팀원 + 시연 프로젝트)
    state.people = mockMembers()
    const q = newQuest(state.people.map((p) => p.id))
    state.quests = [q]
    state.current = q.id
    state.profiles = mockProfiles()
    seedDemo()
  }
  mode = m
  account = acc
  // 게스트는 이 탭에 닉네임을 남겨 새로고침해도 로그인이 유지되게 한다. 네이버는 세션으로 유지된다
  writeGuest(m === 'guest' ? acc : '')
  const first = state.people[0]
  first.name = nickname
  for (const p of state.people) p.isMe = p === first
  state.host = first.id
  state.panel = null
  goHome()
}

/** 새로고침 뒤 이 탭에 로그인해 둔 게스트가 있으면 그 계정으로 되돌린다 */
export const restoreGuest = (): boolean => {
  const nick = readGuest()
  if (!nick) return false
  enterAccount('guest', nick, nick)
  return true
}

/** 로그아웃. 기록은 그 계정 키에 그대로 남는다 (네이버 세션 끊기는 호출 쪽에서 한다) */
export const logout = (): void => {
  writeGuest('')
  mode = null
  account = null
}
