import { h } from './dom'
import { scrubShort } from '../core/safety'
import { enterAccount } from '../state/account'
import {
  auth, cleanNick, naverReady, naverStatusText, registerNaverNickname, signInNaver, signOutNaver,
} from '../state/auth'

/**
 * 로그인 화면(관문). 포크 design/mogak-landing (be018b7) 디자인·문구를 그대로 쓴다.
 *  - 전체 화면 일러스트(public/campus/login-wide.webp / login-portrait.webp) 위에 반투명 카드.
 *  - 네이버로 로그인 (실제 Supabase 연동) / 또는 / 게스트 닉네임으로 시작.
 *  - 네이버로 처음 들어온 사람은 닉네임 등록 화면을 본다.
 *
 * 닉네임에 학번·연락처가 들어가면(scrubShort) 막는다. 정한 닉네임 하나를 앱 전체가 쓴다.
 */
export const renderGate = (): HTMLElement => {
  const main = h('main', { class: 'gate world' })
  main.innerHTML = `<section class="scene login" data-screen="login"><div class="login-content">
    <div class="login-logo"><h1 class="brand">모각팀플</h1><p class="tagline">함께 만드는 우리 팀의 캠퍼스</p></div>
    ${auth.needNickname ? registerForm() : loginOptions()}
  </div></section>`

  if (auth.needNickname) bindRegister(main)
  else bindLogin(main)
  return main
}

/* ---------------- 로그인 (네이버 + 게스트) ---------------- */

const loginOptions = (): string => `
  <div class="login-form login-options">
    <button type="button" class="naver-action" ${naverReady() ? '' : 'disabled'}>
      <span class="naver-mark" aria-hidden="true">N</span>네이버로 로그인</button>
    <p class="auth-status" role="status">${naverStatusText()}</p>
    <div class="guest-divider"><span>또는</span></div>
    <form data-guest>
      <label for="nick">게스트 닉네임</label>
      <input class="field" id="nick" maxlength="24" required autocomplete="nickname" placeholder="닉네임을 입력하세요">
      <button class="gold-action" type="submit">게스트로 시작하기 →</button>
      <p class="note">게스트 프로젝트는 이 브라우저에 저장됩니다.</p>
    </form>
  </div>`

const bindLogin = (main: HTMLElement) => {
  main.querySelector<HTMLButtonElement>('.naver-action')!.onclick = () => void signInNaver()

  const form = main.querySelector<HTMLFormElement>('[data-guest]')!
  const input = form.querySelector('input')!
  input.oninput = () => input.setCustomValidity('')
  form.onsubmit = (e) => {
    e.preventDefault()
    const nick = cleanNick(input.value)
    const problem = nickProblem(nick)
    if (problem) {
      input.setCustomValidity(problem)
      input.reportValidity()
      return
    }
    enterAccount('guest', nick, nick)
  }
}

/* ---------------- 닉네임 등록 (네이버 첫 로그인) ---------------- */

const registerForm = (): string => `
  <form class="login-form" data-register>
    <label for="nick">사용할 닉네임</label>
    <input class="field" id="nick" maxlength="24" required autocomplete="nickname" placeholder="닉네임을 입력하세요">
    <button class="gold-action" type="submit">등록하고 시작하기 →</button>
    <p class="auth-status" role="status"></p>
    <button type="button" class="guest-action" data-cancel-register>다른 계정으로 로그인</button>
  </form>`

const bindRegister = (main: HTMLElement) => {
  const form = main.querySelector<HTMLFormElement>('[data-register]')!
  const input = form.querySelector('input')!
  const btn = form.querySelector<HTMLButtonElement>('.gold-action')!
  const status = form.querySelector<HTMLElement>('.auth-status')!
  input.oninput = () => input.setCustomValidity('')
  form.onsubmit = async (e) => {
    e.preventDefault()
    const nick = cleanNick(input.value)
    const problem = nickProblem(nick)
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
  form.querySelector<HTMLButtonElement>('[data-cancel-register]')!.onclick = () => void signOutNaver()
}

/* ---------------- 공통 ---------------- */

/** 닉네임이 비었는지·학번/연락처가 들었는지 검사하고, 문제가 있으면 안내 문구를 돌려준다 */
const nickProblem = (nick: string): string | null => {
  if (!nick) return '닉네임을 입력해 주세요.'
  if (scrubShort(nick).text !== nick) return '학번이나 연락처 대신 닉네임을 적어 주세요.'
  return null
}
