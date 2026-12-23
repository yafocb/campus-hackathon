/**
 * 로그인 방식. 기본은 게스트(닉네임만)이고, 네이버 로그인은 "설정이 있을 때만" 켜진다.
 *
 * 왜 이렇게?
 * - 지금 공용 서버는 닉네임으로 입장한다. 네이버는 나중에 서버 입장 확인에만 붙인다(소유자 결정).
 * - 우리 레포는 공개라 어떤 비밀값도 코드에 넣지 않는다. 네이버는 Supabase가 중개하는데,
 *   접속 정보(URL·공개키)는 빌드 환경변수로만 받는다. 환경변수가 없으면 네이버 버튼은 꺼진 채로
 *   두고, 게스트 로그인만으로도 끝까지 쓸 수 있다.
 *
 * 원본: 포크 design/mogak-landing (a7d4b94 "Add landing dashboard and Naver login" 외 2커밋).
 * 포크는 Supabase URL·publishable 키를 HTML에 직접 박아 두었지만(공개 레포에 부적절),
 * 여기서는 import.meta.env 로만 읽는다. 네이버 client_secret 은 HTML에 없고 Supabase 대시보드에 있다.
 *
 * 켜는 법은 docs/naver-login.md 참고.
 */

// Vite 는 VITE_ 로 시작하는 환경변수만 클라이언트에 노출한다.
const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || ''
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || ''

/** 네이버 로그인 설정이 들어와 있는지. 없으면 버튼은 꺼지고 게스트만 쓴다 */
export const naverConfigured = Boolean(URL && KEY)

/** 로그인 방식 — 게스트(닉네임)인지 네이버인지. 앱 전체가 닉네임 하나를 공유한다 */
export type LoginMode = 'guest' | 'naver'

type Session = { user?: { id: string; user_metadata?: Record<string, unknown> } } | null

interface AuthState {
  /** 'guest' | 'naver' | null (아직 로그인 전) */
  mode: LoginMode | null
  /** 네이버 인증 연결이 준비됐는지 */
  ready: boolean
  /** 사용자에게 보여 줄 상태/오류 문구 */
  status: string
  /** 로그인 요청 중인지 (버튼 중복 클릭 방지) */
  busy: boolean
  /** 네이버 세션 */
  session: Session
  /** 네이버로 들어왔는데 아직 닉네임이 없어 등록이 필요한지 */
  needNickname: boolean
}

export const auth: AuthState = {
  mode: null,
  ready: false,
  status: '',
  busy: false,
  session: null,
  needNickname: false,
}

// 설정이 없으면 상태 문구는 "준비 중"으로 고정한다.
if (!naverConfigured) auth.status = '네이버 로그인 준비 중'

type Changed = () => void
let onChange: Changed = () => {}
/** 로그인 상태가 바뀌면 화면을 다시 그리게 한다 (gate 가 등록) */
export const onAuthChange = (fn: Changed) => (onChange = fn)

// ── Supabase 클라이언트 (설정이 있을 때만 CDN에서 가져온다) ──────────────────
// 미리 번들에 넣지 않고, 네이버를 실제로 쓸 때만 동적 import 한다.
type SupabaseClient = {
  auth: {
    getSession(): Promise<{ data: { session: Session }; error: unknown }>
    onAuthStateChange(cb: (event: string, session: Session) => void): void
    signInWithOAuth(opts: { provider: string; options: { redirectTo: string } }): Promise<{ error: unknown }>
    signOut(opts: { scope: string }): Promise<{ error: unknown }>
    updateUser(attrs: { data: Record<string, unknown> }): Promise<{ data: { user: NonNullable<Session>['user'] | null }; error: unknown }>
  }
}
let client: SupabaseClient | null = null

const redirect = () => location.origin + location.pathname

/** 네이버 사용자 메타데이터에서 닉네임을 꺼낸다 (없으면 빈 글자) */
const nickOf = (session: Session): string => {
  const raw = session?.user?.user_metadata?.mogak_nickname
  return typeof raw === 'string' ? cleanNick(raw) : ''
}

/** 닉네임 정리: 앞뒤 공백·제어문자 제거, 24자 이하 */
export const cleanNick = (value: string): string =>
  String(value ?? '').trim().normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24)

/** 네이버 세션을 받아 로그인/닉네임 등록 상태를 정한다. 실제 입장(닉네임 반영)은 gate 가 한다 */
let applySession: (session: Session) => void = () => {}
export const bindNaverApply = (fn: (naverId: string, nickname: string) => void) => {
  applySession = (session: Session) => {
    auth.session = session
    if (session?.user) {
      const nick = nickOf(session)
      if (!nick) {
        auth.needNickname = true
        auth.mode = null
      } else {
        auth.needNickname = false
        auth.mode = 'naver'
        fn(session.user.id, nick)
      }
    } else if (auth.mode === 'naver' || auth.needNickname) {
      auth.mode = null
      auth.needNickname = false
    }
    onChange()
  }
}

/** 앱 시작 때 한 번. 설정이 없으면 아무것도 하지 않는다 (게스트만) */
export const initNaver = async (): Promise<void> => {
  if (!naverConfigured) return
  try {
    if (!/^https?:$/.test(location.protocol)) throw new Error('http')
    // URL 로 가져오므로 TS가 모듈을 찾지 않도록 지정자를 변수에 담는다. 설정이 있을 때만 실행된다.
    const cdn = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'
    const mod = (await import(/* @vite-ignore */ cdn)) as {
      createClient: (url: string, key: string, opts: unknown) => SupabaseClient
    }
    client = mod.createClient(URL, KEY, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
    const query = new URLSearchParams(location.search)
    const fragment = new URLSearchParams(location.hash.slice(1))
    if (query.has('error') || fragment.has('error')) {
      auth.status = '네이버 인증이 완료되지 않았습니다. 다시 시도해 주세요.'
      history.replaceState(null, '', location.pathname)
    }
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') applySession(null)
      else if (['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) applySession(session)
    })
    const { data, error } = await client.auth.getSession()
    if (error) auth.status = '로그인 세션을 읽을 수 없습니다. 다시 로그인해 주세요.'
    auth.ready = true
    applySession(data.session)
    // 콜백으로 붙은 code·토큰은 화면 주소에서 지운다 (기록·노출 금지)
    if (query.has('code') || fragment.has('access_token')) history.replaceState(null, '', location.pathname)
  } catch {
    auth.status =
      location.protocol === 'file:'
        ? '파일을 직접 열지 말고 웹 서버로 실행해 주세요.'
        : '인증 연결을 초기화하지 못했습니다. 연결을 확인하고 새로고침해 주세요.'
  } finally {
    onChange()
  }
}

/** 네이버 로그인 시작 */
export const signInNaver = async (): Promise<void> => {
  if (!client || auth.busy) return
  auth.busy = true
  auth.status = ''
  onChange()
  try {
    const { error } = await client.auth.signInWithOAuth({ provider: 'custom:naver', options: { redirectTo: redirect() } })
    if (error) throw error
  } catch {
    auth.status = '네이버 로그인 요청에 실패했습니다. 다시 시도해 주세요.'
    auth.busy = false
    onChange()
  }
}

/** 네이버 사용자의 닉네임을 저장한다. 성공하면 applySession 이 입장시킨다 */
export const registerNaverNickname = async (name: string): Promise<void> => {
  if (!client || !auth.session?.user) throw new Error('no session')
  const nick = cleanNick(name)
  if (!nick) throw new Error('empty')
  const { data, error } = await client.auth.updateUser({ data: { mogak_nickname: nick } })
  if (error || !data.user) throw new Error('save failed')
  applySession({ ...auth.session, user: data.user })
}

/** 로그아웃. 게스트는 모드만 지우고, 네이버는 세션을 끊는다 */
export const signOutNaver = async (): Promise<void> => {
  if (!client) return
  const { error } = await client.auth.signOut({ scope: 'local' })
  if (error) throw error
  applySession(null)
}

/** 네이버 상태 문구 (버튼 밑에 보여 줌) */
export const naverStatusText = (): string => {
  if (!naverConfigured) return '네이버 로그인 준비 중'
  return auth.status || (auth.ready ? '네이버 계정으로 안전하게 로그인' : '인증 연결 확인 중…')
}
