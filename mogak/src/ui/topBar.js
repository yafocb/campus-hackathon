import { enterSpace, go, goHome, lookAs, newLevel, state } from '../state/store.js'
import { enterCampus } from './campus.js'
import { el, esc } from './dom.js'

export const topBar = () => {
  const n = el('header', { class: 'home-top' })
  const e = newLevel()
  n.innerHTML = `
    ${state.screen === 'home' ? '<span class="logo">모각팀플</span>' : '<button class="btn sm" id="home">← 대시보드</button>'}
    <span class="spacer"></span>
    <label class="pill"><span class="wide">보는 사람</span> <select id="lookAs" aria-label="보는 사람">${state.members.map((i) => `<option value="${i.id}" ${i.isMe ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>
    <button class="btn sm" id="logout">로그아웃</button>
    <button class="btn primary" id="space">${state.screen === 'home' ? '캠퍼스 입장' : '작업실 입장'}${e ? ` · 레벨 ${e.level} 달성` : ''}</button>
  `
  n.querySelector('#home')?.addEventListener('click', goHome)
  n.querySelector('#space').onclick = state.screen === 'home' ? enterCampus : () => enterSpace()
  n.querySelector('#logout').onclick = () => go('login')
  n.querySelector('#lookAs').onchange = (i) => lookAs(i.target.value)
  return n
}
