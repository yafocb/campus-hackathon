import { h } from './dom'
import { scrubShort } from '../core/safety'
import { applyNickname, state } from '../state/store'
import {
  auth, cleanNick, naverConfigured, naverStatusText, registerNaverNickname, signInNaver, signOutNaver,
} from '../state/auth'

/**
 * 로그인 화면(관문). 앱을 처음 열면 이 화면이 뜬다.
 *
 * 포크 design/mogak-landing 의 로그인 모양·문구를 따른다:
 *  - 네이버로 로그인 (설정이 있을 때만 켜짐. 없으면 "준비 중"으로 비활성)
 *  - 또는
 *  - 게스트 닉네임으로 시작하기 (설정이 없어도 끝까지 쓸 수 있는 기본 길)
 *
 * 배경·캐릭터 그림·글꼴은 main 그대로 둔다(public/campus/gate.webp, 초상화 스프라이트).
 * 정한 닉네임은 팀의 첫 사람(나)의 이름으로 저장되고, 앱 전체와 공용 서버가 같은 이름을 쓴다.
 * 닉네임에 학번·연락처가 들어가면(scrubShort) 막는다.
 */
export const renderGate = (): HTMLElement => {
  const main = h('main', { class: 'gate' })
  // 네이버로 들어왔지만 닉네임이 아직 없으면 닉네임 등록 화면을 보여 준다
  main.innerHTML = auth.needNickname ? registerMarkup() : loginMarkup()
  main.append(friends())

  if (auth.needNickname) bindRegister(main)
  else bindLogin(main)
  return main
}

/** 닉네임이 비었는지·PII가 들었는지 검사하고, 문제가 있으면 안내 문구를 돌려준다 */
const nickProblem = (nick: string, first: { name: string }): string | null => {
  const taken = state.people.some((m) => m !== first && m.name === nick)
  const secret = scrubShort(nick).text !== nick
  if (!nick) return '닉네임을 입력해 주세요.'
  if (taken) return '같은 이름의 팀원이 있어요. 다른 닉네임을 적어 주세요.'
  if (secret) return '학번이나 연락처 대신 닉네임을 적어 주세요.'
  return null
}

/* ---------------- 로그인 (네이버 + 게스트) ---------------- */

const loginMarkup = (): string => `
  <div class="gate-front"><h1><span>모각</span>팀플</h1>
  <p>함께 만드는 우리 팀의 캠퍼스</p>
  <div class="gate-form login-options">
    <button type="button" class="naver-action" ${naverReady() ? '' : 'disabled'}>
      <span class="naver-mark" aria-hidden="true">N</span>네이버로 로그인</button>
    <p class="auth-status" role="status">${naverStatusText()}</p>
    <div class="guest-divider"><span>또는</span></div>
    <form class="guest-form">
      <label for="nick"><i class="ico house"></i>게스트 닉네임</label>
      <input id="nick" aria-label="닉네임" autocomplete="nickname" maxlength="20" required placeholder="닉네임을 입력하세요">
      <button class="btn primary">게스트로 시작하기 →</button>
      <small class="note">게스트 프로젝트는 이 브라우저에 저장됩니다.</small>
    </form>
  </div></div>`

const bindLogin = (main: HTMLElement) => {
  const naver = main.querySelector<HTMLButtonElement>('.naver-action')!
  naver.onclick = () => void signInNaver()

  const form = main.querySelector<HTMLFormElement>('.guest-form')!
  const input = form.querySelector('input')!
  const first = state.people[0]
  // 기본값은 지금 이름. 아직 기본 이름("나")이면 예시 닉네임을 보여 준다
  input.value = first.name === '나' ? '김환' : first.name
  input.oninput = () => input.setCustomValidity('')

  form.onsubmit = (e) => {
    e.preventDefault()
    const nick = cleanNick(input.value)
    const problem = nickProblem(nick, first)
    if (problem) {
      input.setCustomValidity(problem)
      input.reportValidity()
      return
    }
    auth.mode = 'guest'
    applyNickname(nick)
  }
}

/* ---------------- 닉네임 등록 (네이버 첫 로그인) ---------------- */

const registerMarkup = (): string => `
  <div class="gate-front"><h1><span>모각</span>팀플</h1>
  <p>함께 만드는 우리 팀의 캠퍼스</p>
  <form class="gate-form guest-form" data-register>
    <label for="nick">사용할 닉네임</label>
    <input id="nick" aria-label="닉네임" autocomplete="nickname" maxlength="20" required placeholder="닉네임을 입력하세요">
    <button class="btn primary">등록하고 시작하기 →</button>
    <p class="auth-status" role="status"></p>
    <button type="button" class="btn ghost" data-cancel>다른 계정으로 로그인</button>
  </form></div>`

const bindRegister = (main: HTMLElement) => {
  const form = main.querySelector<HTMLFormElement>('[data-register]')!
  const input = form.querySelector('input')!
  const btn = form.querySelector<HTMLButtonElement>('.btn.primary')!
  const status = form.querySelector<HTMLElement>('.auth-status')!
  input.oninput = () => input.setCustomValidity('')
  form.onsubmit = async (e) => {
    e.preventDefault()
    const nick = cleanNick(input.value)
    const problem = nickProblem(nick, state.people[0])
    if (problem) {
      input.setCustomValidity(problem)
      input.reportValidity()
      return
    }
    btn.disabled = true
    try {
      await registerNaverNickname(nick)
    } catch {
      status.textContent = '닉네임을 저장하지 못했습니다. 다시 시도해 주세요.'
      btn.disabled = false
    }
  }
  form.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = () => void signOutNaver()
}

/* ---------------- 공통 ---------------- */

/** 네이버 버튼을 누를 수 있는지 (설정이 있고, 연결이 준비됐고, 요청 중이 아님) */
const naverReady = (): boolean => naverConfigured && auth.ready && !auth.busy

/** 오른쪽 아래 친구 셋 (초상화 스프라이트) — main 그대로 */
const friends = (): HTMLElement =>
  h('div', { class: 'friends', 'aria-hidden': 'true' }, '<span>오늘도 같이 힘내자!</span><i></i><i></i><i></i>')
