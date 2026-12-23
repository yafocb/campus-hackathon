import { TROPHY_TITLE_MAX } from '../domain/levels.js'
import { worldOf } from '../domain/worlds.js'
import { demoFinish, demoStep } from '../state/demo.js'
import {
  allTasks,
  commit,
  daysLeft,
  deleteProject,
  dueDay,
  finishProject,
  inboxOf,
  isLate,
  isLocked,
  me,
  profileOf,
  progressOf,
  quest,
  setDueDay,
  setOfficeWorld,
  state,
  trophyChecksFor,
  trophyMembers,
} from '../state/store.js'
import { dday, el, esc, percent } from './dom.js'
import { ask } from './ask.ts'
import { balanceNotice } from './notices.js'
import { chatForm, chatLog } from './panels/chat.js'
import { allTasksPanel, myTasksPanel } from './panels/tasks.js'
import { filesPanel, teamPanel } from './panels/team.js'
import { topBar } from './topBar.js'
import { setWorldColor, worldPicker } from './worldPicker.js'

export const PROJECT_TABS = [
  ['mine', '내 할 일'],
  ['all', '전체 작업'],
  ['team', '팀'],
  ['files', '자료실'],
  ['chat', '토론'],
]

export let toolsOpen = false

export let toolNote = ''

export let worldOpen = false

export const projectView = () => {
  const n = el('div', { class: 'home' })
  setWorldColor(n, worldOf(state.project.world))
  n.append(topBar(), projectMain(), demoTools())
  return n
}

export const projectMain = () => {
  const n = el('main')
  const e = quest()
  const t = allTasks()
  const i = (d) => t.filter(d).length
  const s = progressOf()
  const r = worldOf(e.project.world)
  const a = el('section', { class: 'card pad banner' })
  a.innerHTML = `
    <span class="pic w-${r.id}"></span>
    <h1>${esc(e.project.name)}</h1>
    <p class="where">${esc(r.place)}</p>
    <div class="bar"><i style="width:${percent(s)}"></i></div>
    <dl class="stats">
      <div><dt>진척도</dt><dd id="progress">${percent(s)}</dd></div>
      <div><dt>끝난 작업</dt><dd>${i((d) => d.done)}/${t.length}</dd></div>
      <div><dt>확인 대기</dt><dd>${i((d) => e.plan.works[d.id].status === 'submitted')}</dd></div>
      <div><dt>목표일 지남</dt><dd class="${i((d) => isLate(d.id)) ? 'late' : ''}">${i((d) => isLate(d.id))}</dd></div>
      <div><dt>마감 ${e.finishedAt ? '' : `<b class="mono">${dday(daysLeft())}</b>`}</dt>
        <dd><input type="date" id="due" value="${dueDay()}" aria-label="마감일" ${isLocked() ? 'disabled' : ''} /></dd></div>
      <div><dt>초대 코드 <small>준비 중</small></dt><dd class="mono">${e.project.inviteCode}</dd></div>
    </dl>`
  a.querySelector('#due').onchange = (d) => {
    const v = d.target.value
    if (v) {
      setDueDay(v)
    }
    commit()
  }
  n.appendChild(a)
  if (e.finishedAt) {
    n.appendChild(finishedCard())
  } else if (s > 1 - 1e-9) {
    n.appendChild(finishForm())
  }
  const o = balanceNotice()
  if (o) {
    n.appendChild(o)
  }
  const f = el('nav', { class: 'tabs' })
  const l = inboxOf().filter((d) => d.quest === e).length
  f.innerHTML = PROJECT_TABS.map(
    ([d, v]) =>
      `<button data-page="${d}" aria-selected="${state.page === d}">${v}${d === 'mine' && l ? ` <b class="count">${l}</b>` : ''}</button>`,
  ).join('')
  f.querySelectorAll('button').forEach((d) => {
    d.onclick = () => {
      state.page = d.dataset.page
      commit()
    }
  })
  n.appendChild(f)
  const c = el('section', { class: 'page' })
  if (state.page === 'mine') {
    c.appendChild(myTasksPanel(true))
  } else if (state.page === 'all') {
    c.appendChild(allTasksPanel(true))
  } else if (state.page === 'team') {
    c.appendChild(teamPanel())
  } else if (state.page === 'files') {
    c.appendChild(filesPanel())
  } else {
    c.append(chatLog(), chatForm())
  }
  n.appendChild(c)
  const h = el('details', { class: 'fold' }, '<summary>작업실 세계관 바꾸기</summary>')
  h.open = worldOpen
  h.ontoggle = () => (worldOpen = h.open)
  h.appendChild(worldPicker(r.id, setOfficeWorld))
  n.appendChild(h)
  const p = el('button', { class: 'link muted' }, '이 프로젝트 지우기')
  p.onclick = async () => {
    const d = e.finishedAt ? ' 받은 경험치와 트로피는 남아요.' : ''
    if (await ask(`‘${e.project.name}’의 작업, 파일, 토론을 모두 지울까요?${d}`, '지우기')) {
      deleteProject()
    }
  }
  n.appendChild(p)
  return n
}

export const trophyList = () =>
  `<ul class="checks">${trophyChecksFor()
    .map((n) => `<li class="${n.ok ? 'ok' : ''}">${n.ok ? '✓' : '✕'} ${esc(n.text)}</li>`)
    .join('')}</ul>`

export const finishForm = () => {
  const n = el('form', { class: 'card pad finish' })
  n.innerHTML = `
    <h2>모든 작업이 끝났어요</h2>
    <p class="muted">프로젝트를 마치면 기록이 남고 더는 고칠 수 없어요. 아래 조건을 모두 채운 팀원은 트로피를 받아요.</p>
    ${trophyList()}
    <p>지금 조건을 채운 팀원: ${
      trophyMembers()
        .map((e) => esc(e.name))
        .join(', ') || '없음'
    }</p>
    <label class="field"><span>트로피 제목 (${TROPHY_TITLE_MAX}자까지)</span>
      <input name="title" maxlength="${TROPHY_TITLE_MAX}" value="${esc(state.project.name.slice(0, TROPHY_TITLE_MAX))}" /></label>
    <button class="btn primary">프로젝트 마치기</button>`
  n.onsubmit = (e) => {
    e.preventDefault()
    finishProject(n.querySelector('[name=title]').value)
  }
  return n
}

export const finishedCard = () => {
  const n = quest()
  const e = profileOf(me().id).trophies.find((i) => i.id === n.id)
  const t = new Date(n.finishedAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
  return el(
    'section',
    { class: 'card pad finish' },
    `
    <h2>${t}에 마친 프로젝트예요</h2>
    ${e ? `<p>🏆 <b>${esc(e.title)}</b> 트로피를 받았어요. 3D 공간의 내 방에 놓을 수 있어요.</p>` : `<p>${esc(me().name)}님은 트로피 조건을 채우지 못했어요.</p>${trophyList()}`}`,
  )
}

export const demoTools = () => {
  const n = el('details', { class: 'fold tools' })
  n.open = toolsOpen
  const e = isLocked() ? 'disabled' : ''
  n.innerHTML = `
    <summary>시연 도구</summary>
    <p class="muted">가상 팀원은 스스로 일하지 않아서 이 버튼으로 움직여요. 실제 서비스에서는 뺄 부분이에요.</p>
    <div class="row">
      <button class="btn sm" id="day" ${e}>가상 팀원 한 걸음 진행</button>
      <button class="btn sm" id="all" ${e}>남은 작업 모두 끝내기</button>
    </div>
    <p class="muted" role="status">${esc(toolNote)}</p>`
  toolNote = ''
  n.ontoggle = () => (toolsOpen = n.open)
  n.querySelector('#day').onclick = () => {
    if (!demoStep()) {
      toolNote = '가상 팀원이 할 수 있는 일은 끝났어요. 내 작업이나 확인할 것을 먼저 해 주세요.'
      commit()
    }
  }
  n.querySelector('#all').onclick = demoFinish
  return n
}
