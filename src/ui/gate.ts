import { h } from './dom'
import { scrubShort } from '../core/safety'
import { goHome, state } from '../state/store'

/**
 * 닉네임 로그인 화면(관문). 앱을 처음 열면 이 화면이 뜬다.
 * 닉네임은 팀의 첫 사람(나)의 이름으로 저장되고, [시작하기]를 누르면 대시보드로 간다.
 * 배경은 벚꽃 캠퍼스 그림(public/campus/gate.webp), 오른쪽 아래 친구 셋은 초상화 스프라이트다.
 */
export const renderGate = (): HTMLElement => {
  const main = h(
    'main',
    { class: 'gate' },
    `
    <div class="gate-front"><h1><span>모각</span>팀플</h1>
    <p>함께 만드는 우리 팀의 캠퍼스</p>
    <form class="gate-form">
      <label for="nick"><i class="ico house"></i>캠퍼스 로그인<small>GUEST</small></label>
      <input id="nick" aria-label="닉네임" autocomplete="nickname" maxlength="10" required placeholder="닉네임을 입력하세요">
      <button class="btn primary">시작하기</button><small>닉네임으로 체험하기 · 이 기기에 저장</small>
    </form></div>
    <div class="friends" aria-hidden="true"><span>오늘도 같이 힘내자!</span><i></i><i></i><i></i></div>`,
  )

  const input = main.querySelector('input')!
  const first = state.people[0]
  // 기본값은 지금 이름. 아직 기본 이름("나")이면 예시 닉네임을 보여 준다
  input.value = first.name === '나' ? '김환' : first.name
  input.oninput = () => input.setCustomValidity('')

  main.querySelector('form')!.onsubmit = (e) => {
    e.preventDefault()
    const nick = input.value.trim()
    const taken = state.people.some((m) => m !== first && m.name === nick)
    const secret = scrubShort(nick).text !== nick
    if (!nick || taken || secret) {
      input.setCustomValidity(taken ? '같은 이름의 팀원이 있어요. 다른 닉네임을 적어 주세요.' : secret ? '학번이나 연락처 대신 닉네임을 적어 주세요.' : '닉네임을 입력해 주세요.')
      input.reportValidity()
      return
    }
    first.name = nick
    for (const m of state.people) m.isMe = m === first
    state.host = first.id
    state.panel = null
    goHome()
  }
  return main
}
