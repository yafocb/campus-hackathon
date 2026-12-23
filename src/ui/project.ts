import { dday, esc, h, pct, shortDay } from './dom'
import { chatInput, chatLog, filesPanel, minePanel, nudgeBox, taskPanel, teamPanel } from './panels'
import { copyButton, noticeText } from './share'
import { miniForm, openIn, proposeForm } from './votes'
import { DATE_NAMES, todayText } from '../core/dates'
import { TITLE_MAX } from '../core/growth'
import { finalChecks } from '../core/terms'
import { worldOf } from '../core/worlds'
import { demoDay, demoFinish } from '../state/demo'
import { cancelHandIn, finishProject, handIn, removeProject, setWorld, trophyStatus, winners } from '../state/project'
import {
  allDone, allTasks, daysLeft, dueDay, dueTime, emit, inbox, lateOf, locked, me, memberById, overallProgress, profileOf, quest, state,
} from '../state/store'
import type { AppState, Task } from '../state/types'
import { topBar } from './dashboard'
import { paint, worldPicker } from './worlds'
import { trophyAlt, trophyUrl } from './trophyArt'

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
  const late = count((t) => !!lateOf(t.id))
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
      <div><dt>늦은 작업</dt><dd class="${late ? 'late' : ''}">${late}</dd></div>
      <div><dt>${DATE_NAMES.final} ${q.finishedAt ? '' : `<b class="mono">${dday(daysLeft())}</b>`}</dt>
        <dd>${shortDay(dueDay())} ${dueTime()} ${locked() ? '' : '<button class="link" id="due">바꾸기</button>'}</dd></div>
      ${q.project.dates.filter((d) => d.kind && d.kind !== 'final').map((d) => `<div><dt>${DATE_NAMES[d.kind as 'mid' | 'talk']}</dt><dd>${shortDay(d.day)} ${d.time}</dd></div>`).join('')}
      <div><dt>초대 코드</dt><dd class="mono">${q.project.inviteCode}</dd></div>
    </dl>
    <div class="slot"></div>`
  head.querySelector<HTMLButtonElement>('#due')?.addEventListener('click', () => openIn(head.querySelector<HTMLElement>('.slot')!, 'due', () => proposeForm(
    (d) => ({ kind: 'due', day: String(d.get('day')), time: String(d.get('time')) }),
    '남은 작업의 목표일도 다시 잡아요.',
    `<div class="line"><input type="date" name="day" value="${dueDay()}" min="${todayText()}" aria-label="새 제출일" /><input type="time" name="time" value="${dueTime()}" aria-label="새 제출 시각" /></div>`,
  )))
  if (!locked() && noticeText(q)) head.appendChild(copyButton('단톡방에 알릴 말 복사', () => noticeText(q)))
  main.appendChild(head)

  if (q.finishedAt) main.appendChild(finishedNote())
  else if (allDone()) main.appendChild(q.handed ? checkHandIn() : handInForm())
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
  if (state.page === 'mine') page.appendChild(minePanel())
  else if (state.page === 'all') page.appendChild(taskPanel())
  else if (state.page === 'team') page.appendChild(teamPanel())
  else if (state.page === 'files') page.appendChild(filesPanel())
  else page.append(chatLog(), chatInput())
  main.appendChild(page)

  const worlds = h('details', { class: 'fold' }, '<summary>작업실 세계관 바꾸기</summary>')
  worlds.open = worldOpen
  worlds.ontoggle = () => (worldOpen = worlds.open)
  worlds.appendChild(worldPicker(world.id, setWorld))
  main.appendChild(worlds)

  main.append(briefBox(), removeArea())
  return main
}

/** 시작한 뒤에도 안내문과 조건을 다시 볼 수 있게 한다 */
const briefBox = (): HTMLElement => {
  const { brief, terms } = state.plan
  return h('details', { class: 'fold' }, `<summary>과제 안내문과 제출 조건 보기</summary>
    ${terms.length ? `<ul class="terms">${terms.map((c) => `<li><span class="pill">${esc(c.name)}</span><span class="grow">${esc(c.text)}</span></li>`).join('')}</ul>` : ''}
    <p class="original">${esc(brief)}</p>`)
}

/** 진행 중인 프로젝트는 팀에 물어보고, 마친 프로젝트는 목록에서 바로 지운다 */
const removeArea = (): HTMLElement => {
  const q = quest()
  const box = h('div', {}, '<button class="link muted">이 프로젝트 지우기</button><div class="slot"></div>')
  box.querySelector('button')!.onclick = () => {
    if (!q.finishedAt) return openIn(box.querySelector<HTMLElement>('.slot')!, 'scrap', () => proposeForm(() => ({ kind: 'scrap' }), '작업, 결과물, 토론이 모두 지워지고 되돌릴 수 없어요.'))
    if (confirm(`‘${q.project.name}’의 작업, 결과물, 토론을 모두 지울까요? 받은 경험치와 트로피는 남아요.`)) removeProject()
  }
  return box
}

/* ---------------- 제출 → 다른 팀원이 확인 → 마치기 ---------------- */

const checkList = () =>
  `<ul class="checks">${trophyStatus().map((c) => `<li class="${c.ok ? 'ok' : ''}">${c.ok ? '✓' : '✕'} ${esc(c.text)}</li>`).join('')}</ul>`

/** 작업이 다 끝나도 실제로 내지 않으면 소용없다. 최종본을 제출 조건과 맞춰 보고, 낸 뒤에 알린다 */
const handInForm = (): HTMLElement => {
  const terms = finalChecks(state.plan.terms)
  const box = h('section', { class: 'card pad finish' }, `<h2>모든 작업이 끝났어요</h2>
    <p class="muted">최종본을 실제로 낸 뒤에 알려 주세요. 다른 팀원이 확인하면 프로젝트를 마쳐요.</p>`)
  const form = miniForm(
    `${terms.length ? `<fieldset class="checklist"><legend>최종본이 조건에 맞는지 확인해 주세요</legend>
       ${terms.map((c) => `<label><input type="checkbox" value="${esc(c)}" /> ${esc(c)}</label>`).join('')}</fieldset>` : ''}
     <div class="line"><input name="where" maxlength="100" placeholder="어디에 냈나요? 예: 과제 게시판" aria-label="낸 곳" /><button class="btn primary">제출했어요</button></div>`,
    (d) => handIn(String(d.get('where')), [...form.querySelectorAll<HTMLInputElement>('.checklist input')].filter((b) => !b.checked).map((b) => b.value)),
  )
  box.appendChild(form)
  return box
}

const checkHandIn = (): HTMLElement => {
  const { by, where } = quest().handed!
  const box = h('section', { class: 'card pad finish' })
  if (by === me().id) {
    box.innerHTML = `<h2>제출했다고 알렸어요</h2>
      <p>${esc(where)}에 냈어요. 다른 팀원이 확인하면 프로젝트를 마쳐요. <button class="link">취소</button></p>`
    box.querySelector('button')!.onclick = cancelHandIn
    return box
  }
  box.innerHTML = `
    <h2>제출을 확인해 주세요</h2>
    <p>${esc(memberById(by)?.name ?? '')}님이 <b>${esc(where)}</b>에 냈다고 했어요. 정말 냈는지 보고 마쳐 주세요.</p>
    <p class="muted">마치면 기록이 남고 더는 고칠 수 없어요. 아래 조건을 모두 채운 팀원은 트로피를 받아요.</p>
    ${checkList()}
    <p>지금 조건을 채운 팀원: ${winners().map((m) => esc(m.name)).join(', ') || '없음'}</p>`
  box.appendChild(miniForm(
    `<label class="field"><span>트로피 제목 (${TITLE_MAX}자까지)</span>
      <input name="title" maxlength="${TITLE_MAX}" value="${esc(state.project.name.slice(0, TITLE_MAX))}" /></label>
     <button class="btn primary">확인하고 마치기</button>`,
    (d) => finishProject(String(d.get('title'))),
  ))
  return box
}

const finishedNote = (): HTMLElement => {
  const q = quest()
  const trophy = profileOf(me().id).trophies.find((t) => t.id === q.id)
  const day = new Date(q.finishedAt!).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
  const box = h('section', { class: 'card pad finish' }, `
    <h2>${day}에 마친 프로젝트예요</h2>
    ${trophy
      ? `<div class="trophy-won"><img class="trophy-pic" alt="${esc(trophyAlt(trophy.parts))}" />
          <p>🏆 <b>${esc(trophy.title)}</b> 트로피를 받았어요. 3D 공간의 내 방에 놓을 수 있어요.</p></div>`
      : `<p>${esc(me().name)}님은 트로피 조건을 채우지 못했어요.</p>${checkList()}`}`)
  if (trophy) {
    const img = box.querySelector<HTMLImageElement>('.trophy-pic')
    if (img) void trophyUrl(trophy.parts).then((u) => (img.src = u)).catch(() => {})
  }
  return box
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
    toolsNote = '가상 팀원이 할 수 있는 일은 끝났어요. 내 작업이나 확인할 것, 넘길 작업을 먼저 봐 주세요.'
    emit()
  }
  box.querySelector<HTMLButtonElement>('#all')!.onclick = demoFinish
  return box
}
