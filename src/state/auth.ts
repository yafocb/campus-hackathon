import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { currentAccount, enterAccount, loginMode, logout } from './account'
import { state } from './store'

/**
 * 네이버 로그인. Supabase 가 네이버 OAuth 를 중개한다(앱이 네이버와 직접 토큰을 주고받지 않는다).
 *
 * 접속 정보(URL·publishable 키)는 코드 기본값으로 넣어 바로 켜지게 한다. 이 키는 브라우저에 공개하도록
 * 만들어진 값이라 공개 레포에 두어도 된다(시크릿이 아니다). 네이버 client secret 은 Supabase 대시보드에만 있다.
 * 환경변수(VITE_SUPABASE_*)가 있으면 그 값을 먼저 쓴다.
 *
 * 로그인되면 그 네이버 사용자 id 로 계정 기록을 열고, 닉네임이 없으면 닉네임 등록 화면을 보여 준다.
 * 설정이 어긋나 연결에 실패해도 게스트 로그인은 그대로 된다.
 * 원본: 포크 design/mogak-landing (be018b7).
 */
const URL = (import.meta.env.VITE_SUPABASE_URL || 'https://vmqjwkwyodcbmlbisplx.supabase.co').trim()
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_gXdN9WgdXccWyzWPZVXHAg_yylMx6ka').trim()
/** 네이버 세션을 저장하는 localStorage 키 (정해 두어야 새로고침 때 세션 유무를 바로 확인할 수 있다) */
const STORAGE_KEY = 'teamquest:naver:v2'

/** 이 브라우저에 네이버 세션이 저장돼 있는지 (새로고침 때 세션 확인 전에 미리 안다) */
export const hasNaverSession = (): boolean => {
  try {
    return !!localStorage.getItem(STORAGE_KEY)
  } catch {
    return false
  }
}

interface AuthState {
  /** 네이버 인증 연결이 준비됐는지 */
  ready: boolean
  /** 보여 줄 오류 문구 (비어 있으면 상태에 맞춰 자동 문구) */
  error: string
  /** 로그인 요청 중인지 (버튼 중복 클릭 방지) */
  busy: boolean
  /** 네이버 세션 */
  session: Session | null
  /** 네이버로 들어왔는데 아직 닉네임이 없어 등록이 필요한지 */
  needNickname: boolean
}

export const auth: AuthState = { ready: false, error: '', busy: false, session: null, needNickname: false }

type Changed = () => void
let onChange: Changed = () => {}
/** 로그인 상태가 바뀌면 (로그인 화면을) 다시 그리게 한다 */
export const onAuthChange = (fn: Changed) => (onChange = fn)

let client: SupabaseClient | null = null
const redirect = () => location.origin + location.pathname

/** 닉네임 정리: 앞뒤 공백·제어문자 제거, 24자 이하 (포크와 같다) */
export const cleanNick = (value: string): string =>
  String(value ?? '').trim().normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24)

/** 네이버 사용자 메타데이터에서 닉네임을 꺼낸다 (없으면 빈 글자) */
const nickOf = (session: Session | null): string => {
  const raw = session?.user?.user_metadata?.mogak_nickname
  return typeof raw === 'string' ? cleanNick(raw) : ''
}

/**
 * 네이버 세션을 받아 로그인/닉네임 등록을 정한다 (포크 Xc 함수와 같은 조건).
 *  - 닉네임이 없으면 어느 화면이든 닉네임 등록 화면으로 보낸다.
 *  - 닉네임이 있으면 그 계정으로 입장하되, 이미 그 계정으로 들어와 있고 로그인 화면이 아니면
 *    세션 객체만 갱신하고 화면은 다시 그리지 않는다. (탭을 전환하고 돌아올 때마다 다시 SIGNED_IN 이
 *    와도 대시보드로 튕기지 않고, 새 프로젝트 별명 칸처럼 입력 중인 값도 지워지지 않게 한다.)
 *  - 네이버로 들어온 상태에서 세션이 끝나면 로그인 화면으로 보낸다.
 * 새로고침 뒤 route 복원·처음 입장·닉네임 등록·로그아웃은 alreadyHere 가 아니라서 그대로 다시 그린다.
 */
const applySession = (session: Session | null): void => {
  auth.session = session
  if (session?.user) {
    const nick = nickOf(session)
    if (!nick) {
      auth.needNickname = true
      if (state.screen !== 'login') {
        state.screen = 'login'
        state.panel = null
      }
    } else {
      auth.needNickname = false
      auth.busy = false
      const alreadyHere = loginMode() === 'naver' && currentAccount() === session.user.id && state.screen !== 'login'
      // 이미 들어와 있으면 세션(auth.session)만 갱신하고 onChange 를 부르지 않아 화면을 다시 그리지 않는다.
      if (alreadyHere) return
      enterAccount('naver', session.user.id, nick)
    }
  } else if (loginMode() === 'naver' || auth.needNickname) {
    auth.needNickname = false
    logout()
    state.screen = 'login'
    state.panel = null
  }
  onChange()
}

/** 앱 시작 때 한 번. 네이버 세션이 있으면 바로 입장시킨다 */
export const initNaver = async (): Promise<void> => {
  try {
    client = createClient(URL, KEY, {
      auth: { storageKey: STORAGE_KEY, flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
    const query = new URLSearchParams(location.search)
    const fragment = new URLSearchParams(location.hash.slice(1))
    // 네이버에서 취소하거나 오류로 돌아왔을 때 (포크 문구 그대로)
    if (query.has('error') || fragment.has('error')) {
      auth.error = '네이버 인증이 완료되지 않았습니다. 다시 시도해 주세요.'
      auth.busy = false
      history.replaceState(null, '', location.pathname)
    }
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') applySession(null)
      else if (['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) applySession(session)
    })
    const { data, error } = await client.auth.getSession()
    if (error) auth.error = '네이버 로그인에 연결하지 못했어요. 새로고침해 주세요.'
    auth.ready = true
    applySession(data.session)
    // 콜백으로 붙은 code·토큰은 화면 주소에서 지운다 (기록·노출 금지)
    if (query.has('code') || fragment.has('access_token')) history.replaceState(null, '', location.pathname)
  } catch {
    auth.error = '네이버 로그인에 연결하지 못했어요. 새로고침해 주세요.'
  } finally {
    onChange()
  }
}

/** 네이버 로그인 시작 (나가서 네이버 페이지로 간다) */
export const signInNaver = async (): Promise<void> => {
  if (!client || auth.busy) return
  auth.busy = true
  auth.error = ''
  onChange()
  try {
    const { error } = await client.auth.signInWithOAuth({ provider: 'custom:naver', options: { redirectTo: redirect() } })
    if (error) throw error
  } catch {
    auth.error = '네이버 로그인에 연결하지 못했어요. 새로고침해 주세요.'
    auth.busy = false
    onChange()
  }
}

/** 네이버 사용자의 닉네임을 저장한다. 성공하면 그 계정으로 입장한다 */
export const registerNaverNickname = async (name: string): Promise<void> => {
  if (!client || !auth.session?.user) throw new Error('no session')
  const nick = cleanNick(name)
  if (!nick) throw new Error('empty')
  const { data, error } = await client.auth.updateUser({ data: { mogak_nickname: nick } })
  if (error || !data.user) throw new Error('save failed')
  applySession({ ...auth.session, user: data.user })
}

/** 네이버 로그아웃 (세션 끊기). 게스트는 account.logout 이 맡는다 */
export const signOutNaver = async (): Promise<void> => {
  if (!client) return
  const { error } = await client.auth.signOut({ scope: 'local' })
  if (error) throw error
  applySession(null)
}

/** 버튼 밑 상태 문구 (포크 문구 그대로) */
export const naverStatusText = (): string =>
  auth.error || (auth.ready ? '네이버 계정으로 안전하게 로그인' : '인증 연결 확인 중…')

/** 네이버 버튼을 누를 수 있는지 (연결 준비됨 + 요청 중 아님) */
export const naverReady = (): boolean => auth.ready && !auth.busy

// 네이버에서 뒤로 가기(bfcache 복원)로 돌아오면 버튼이 눌린 채 굳지 않게 풀어 준다.
// 등록되지 않은 사람은 막혀서 돌아오므로, 바로 닉네임을 적어 게스트로 시작할 수 있어야 한다.
addEventListener('pageshow', () => {
  if (auth.busy) {
    auth.busy = false
    onChange()
  }
})
