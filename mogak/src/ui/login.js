import { goHome, state } from '../state/store.js'
import { el } from './dom.js'

export function loginView() {
  const n = el(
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
  const e = n.querySelector('input')
  const t = state.members[0]
  e.value = t.name === '나' ? '김환' : t.name
  e.oninput = () => e.setCustomValidity('')
  n.querySelector('form').onsubmit = (i) => {
    i.preventDefault()
    if (!e.value.trim()) {
      e.setCustomValidity('닉네임을 입력해 주세요.')
      e.reportValidity()
      return
    }
    t.name = e.value.trim()
    for (const s of state.members) {
      s.isMe = s === t
    }
    state.host = t.id
    state.panel = null
    goHome()
  }
  return n
}
