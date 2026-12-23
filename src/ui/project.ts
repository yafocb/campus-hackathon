import { dday, esc, h, pct } from './dom'
import { TITLE_MAX } from '../core/growth'
import { worldOf } from '../core/worlds'
import { demoDay, demoFinish } from '../state/demo'
import {
  allTasks, daysLeft, dueDay, emit, finishProject, inbox, isLate, locked, me, overallProgress, profileOf, quest, removeProject,
  setDue, setWorld, state, trophyStatus, winners,
} from '../state/store'
import type { AppState, Task } from '../state/types'
import { topBar } from './dashboard'
import { paint, worldPicker } from './worlds'
import { chatInput, chatLog, filesPanel, minePanel, nudgeBox, taskPanel, teamPanel } from './workspace'

const PAGES: [AppState['page'], string][] = [
  ['mine', '내 할 일'],
  ['all', '전체 작업'],
  ['team', '팀'],
  ['files', '자료실'],
  ['chat', '토론'],
]

/** 접어 둔 시연 도구가 다시 그릴 때 닫히지 않게 */
let toolsOpen = false
let toolsNote = ''
let worldOpen = false

/** 프로젝트 하나를 관리하는 화면. 3D, 캐릭터, 트로피 꾸미기는 여기서 다루지 않는다 */
export const renderProject = (): HTMLElement => {
  const root = h('div', { class: 'home' })
  paint(root, worldOf(state.project.world))
  root.append(topBar(), projectPage(), demoTools())
  return root
}

const projectPage = (): HTMLElement => {
  const main = h('main')
  const q = quest()
  const tasks = allTasks()
  const count = (keep: (t: Task) => boolean) => tasks.filter(keep).length
  const progress = overallProgress()

  const world = worldOf(q.project.world)
  const head = h('section', { class: 'card pad banner' })
  head.innerHTML = `
    <span class="pic w-${world.id}"></span>
    <h1>${esc(q.project.name)}</h1>
    <p class="where">${esc(world.place)}</p>
    <div class="bar"><i style="width:${pct(progress)}"></i></div>
    <dl class="stats">
      <div><dt>진척도</dt><dd id="progress">${pct(progress)}</dd></div>
      <div><dt>끝난 작업</dt><dd>${count((t) => t.done)}/${tasks.length}</dd></div>
      <div><dt>확인 대기</dt><dd>${count((t) => q.plan.works[t.id].status === 'submitted')}</dd></div>
      <div><dt>목표일 지남</dt><dd class="${count((t) => isLate(t.id)) ? 'late' : ''}">${count((t) => isLate(t.id))}</dd></div>
      <div><dt>마감 ${q.finishedAt ? '' : `<b class="mono">${dday(daysLeft())}</b>`}</dt>
        <dd><input type="date" id="due" value="${dueDay()}" aria-label="마감일" ${locked() ? 'disabled' : ''} /></dd></div>
      <div><dt>초대 코드</dt><dd class="mono">${q.project.inviteCode}</dd></div>
    </dl>`
  head.querySelector<HTMLInputElement>('#due')!.onchange = (e) => {
    const day = (e.target as HTMLInputElement).value
    if (day) setDue(day)
    emit()
  }
  main.appendChild(head)

  if (q.finishedAt) main.appendChild(finishedNote())
  else if (progress > 1 - 1e-9) main.appendChild(finishForm())
  const nudge = nudgeBox()
  if (nudge) main.appendChild(nudge)

  const tabs = h('nav', { class: 'tabs' })
  const waiting = inbox().filter((a) => a.quest === q).length
  tabs.innerHTML = PAGES.map(([k, label]) => `<button data-page="${k}" aria-selected="${state.page === k}">${label}${k === 'mine' && waiting ? ` <b class="count">${waiting}</b>` : ''}</button>`).join('')
  tabs.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = () => {
      state.page = b.dataset.page as AppState['page']
      emit()
    }
  })
  main.appendChild(tabs)

  const page = h('section', { class: 'page' })
  if (state.page === 'mine') page.appendChild(minePanel(true))
  else if (state.page === 'all') page.appendChild(taskPanel(true))
  else if (state.page === 'team') page.appendChild(teamPanel())
  else if (state.page === 'files') page.appendChild(filesPanel())
  else page.append(chatLog(), chatInput())
  main.appendChild(page)

  const worlds = h('details', { class: 'fold' }, '<summary>작업실 세계관 바꾸기</summary>')
  worlds.open = worldOpen
  worlds.ontoggle = () => (worldOpen = worlds.open)
  worlds.appendChild(worldPicker(world.id, setWorld))
  main.appendChild(worlds)

  const remove = h('button', { class: 'link muted' }, '이 프로젝트 지우기')
  remove.onclick = () => {
    const kept = q.finishedAt ? ' 받은 경험치와 트로피는 남아요.' : ''
    if (confirm(`‘${q.project.name}’의 작업, 파일, 토론을 모두 지울까요?${kept}`)) removeProject()
  }
  main.appendChild(remove)
  return main
}

/* ---------------- 프로젝트 마치기 ---------------- */

const checkList = () =>
  `<ul class="checks">${trophyStatus().map((c) => `<li class="${c.ok ? 'ok' : ''}">${c.ok ? '✓' : '✕'} ${esc(c.text)}</li>`).join('')}</ul>`

const finishForm = (): HTMLElement => {
  const box = h('form', { class: 'card pad finish' })
  box.innerHTML = `
    <h2>모든 작업이 끝났어요</h2>
    <p class="muted">프로젝트를 마치면 기록이 남고 더는 고칠 수 없어요. 아래 조건을 모두 채운 팀원은 트로피를 받아요.</p>
    ${checkList()}
    <p>지금 조건을 채운 팀원: ${winners().map((m) => esc(m.name)).join(', ') || '없음'}</p>
    <label class="field"><span>트로피 제목 (${TITLE_MAX}자까지)</span>
      <input name="title" maxlength="${TITLE_MAX}" value="${esc(state.project.name.slice(0, TITLE_MAX))}" /></label>
    <button class="btn primary">프로젝트 마치기</button>`
  box.onsubmit = (e) => {
    e.preventDefault()
    finishProject(box.querySelector<HTMLInputElement>('[name=title]')!.value)
  }
  return box
}

const finishedNote = (): HTMLElement => {
  const q = quest()
  const trophy = profileOf(me().id).trophies.find((t) => t.id === q.id)
  const day = new Date(q.finishedAt!).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
  return h('section', { class: 'card pad finish' }, `
    <h2>${day}에 마친 프로젝트예요</h2>
    ${trophy
      ? `<p>🏆 <b>${esc(trophy.title)}</b> 트로피를 받았어요. 3D 공간의 내 방에 놓을 수 있어요.</p>`
      : `<p>${esc(me().name)}님은 트로피 조건을 채우지 못했어요.</p>${checkList()}`}`)
}

/* ---------------- 시연용 ---------------- */

const demoTools = (): HTMLElement => {
  const box = h('details', { class: 'fold tools' })
  box.open = toolsOpen
  const off = locked() ? 'disabled' : ''
  box.innerHTML = `
    <summary>시연 도구</summary>
    <p class="muted">가상 팀원은 스스로 일하지 않아서 이 버튼으로 움직여요. 실제 서비스에서는 뺄 부분이에요.</p>
    <div class="row">
      <button class="btn sm" id="day" ${off}>가상 팀원 한 걸음 진행</button>
      <button class="btn sm" id="all" ${off}>남은 작업 모두 끝내기</button>
    </div>
    <p class="muted" role="status">${esc(toolsNote)}</p>`
  toolsNote = ''
  box.ontoggle = () => (toolsOpen = box.open)
  box.querySelector<HTMLButtonElement>('#day')!.onclick = () => {
    if (demoDay()) return
    toolsNote = '가상 팀원이 할 수 있는 일은 끝났어요. 내 작업이나 확인할 것을 먼저 해 주세요.'
    emit()
  }
  box.querySelector<HTMLButtonElement>('#all')!.onclick = demoFinish
  return box
}
