import { addChatHelp } from './aiChat'
import { ago, esc, h, timeText } from './dom'
import { teamCompare } from './fair'
import { portrait } from './portrait'
import { gauge } from './progress'
import { tellHidden } from './hidden'
import { copyButton, reportText } from './share'
import { taskRow } from './taskRow'
import { openTa } from './ta'
import { teamChange, teamVotes } from './teamChange'
import { bindFiles, outputText } from './viewer'
import { bindVotes, miniForm, motionText, myVotes, openIn, proposeForm, voteButtons } from './votes'
import { suggestRebalance } from '../ai/assign'
import { round1 } from '../core/fair'
import { canTake } from '../core/help'
import { addSubTopic, addTask, addTopic, askHelp, say } from '../state/project'
import {
  allDone, allTasks, contribution, goneOf, locked, me, memberById, memberProgress, quest, reviewers, state, waitingFor,
} from '../state/store'
import { ROLES, roleMeta } from '../state/roles'
import { oneShare, sharesOf } from '../state/team'
import type { RoleKey, Task } from '../state/types'

/** 2D 프로젝트 화면의 탭과 3D 공간의 창이 함께 쓰는 내용 */

/** 나중에를 누른 도움 요청 권유. 같은 것을 다시 띄우지 않는다 */
const skipped = new Set<string>()

/** 내게 일이 몰렸을 때 도움 요청을 권한다. 넘기는 것은 본인이 정하고, 받을 사람도 스스로 나선다. 없으면 null */
export const nudgeBox = (): HTMLElement | null => {
  if (locked()) return null
  const points = state.plan.result?.points ?? {}
  const [share, usual] = [sharesOf(), oneShare()]
  const nudge = suggestRebalance(
    state.members.map((m) => ({ id: m.id, name: m.name, less: usual - share[m.id] })),
    allTasks().map((t) => ({ taskId: t.id, title: t.title, ownerId: t.ownerId ?? '', points: points[t.id] ?? t.hours, done: t.done })),
  )
  if (!nudge || nudge.fromId !== me().id || state.plan.works[nudge.taskId].help) return null
  const key = `${state.current}|${nudge.taskId}|${nudge.toId}`
  if (skipped.has(key)) return null
  const box = h('div', { class: 'card nudge' })
  box.innerHTML = `
    <h5>⚖️ 도움을 요청해 볼까요?</h5>
    <div>${esc(nudge.reason)}</div>
    <div style="margin-top:6px"><b>${esc(nudge.taskTitle)}</b> 하나를 넘기면 비슷해져요.</div>
    <div class="actions">
      <button class="btn sm primary" id="apply">도움 요청</button>
      <button class="btn sm ghost" id="skip">나중에</button>
    </div>
  `
  box.querySelector<HTMLButtonElement>('#apply')!.onclick = () => askHelp(nudge.taskId)
  box.querySelector<HTMLButtonElement>('#skip')!.onclick = () => {
    skipped.add(key)
    box.remove()
  }
  return box
}

/* ---------------- 내 할 일 ---------------- */

/** 지금 내가 해야 할 일만 모은다. 남이 기다리는 것을 맨 위에 둔다 */
export const minePanel = (): HTMLElement => {
  const { works, days } = state.plan
  const id = me().id
  const tasks = allTasks()
  const mine = tasks.filter((t) => works[t.id].doer === id)
  const offered = mine.filter((t) => works[t.id].help?.offers.length)
  const wrap = h('div')

  // 조교에게 오늘 할 일 순서를 물어보는 버튼. 누르면 조교 창의 '오늘 할 일' 탭이 열린다
  const todayBtn = h('button', { class: 'btn sm ghost ta-today-btn' }, '🧑\u200d🏫 오늘 우선순위')
  todayBtn.onclick = () => openTa('today')
  const top = h('div', { class: 'mine-top' })
  top.appendChild(todayBtn)
  wrap.appendChild(top)

  const votes = locked() ? [] : myVotes()
  if (votes.length) {
    const box = h('section', { class: 'sub' }, `<div class="sub-head"><b>찬반을 골라 주세요</b><span class="pct">${votes.length}</span></div>
      <ul class="feed">${votes.map((m) => `<li><div>${motionText(m)}</div><div class="acts">${voteButtons(m)}</div></li>`).join('')}</ul>`)
    bindVotes(box)
    wrap.appendChild(box)
  }

  const groups: [title: string, tasks: Task[], none?: string][] = [
    ['돕겠다는 사람이 있어요', offered],
    ['확인해 주세요', tasks.filter((t) => works[t.id].status === 'submitted' && reviewers(t.id).includes(id))],
    ['맡을 사람을 찾아요', tasks.filter((t) => canTake(works[t.id], id))],
    ['도움이 필요해요', tasks.filter((t) => works[t.id].doer !== id && works[t.id].help && !works[t.id].help!.declined.includes(id))],
    [
      '할 일',
      mine
        .filter((t) => works[t.id].status === 'todo' && !offered.includes(t))
        .sort((a, b) => waitingFor(a.id).length - waitingFor(b.id).length || days[a.id].localeCompare(days[b.id])),
      offered.length ? '' : '지금 할 일이 없어요.',
    ],
    ['확인 기다리는 중', mine.filter((t) => works[t.id].status === 'submitted')],
    ['끝낸 일', mine.filter((t) => works[t.id].status === 'done')],
  ]
  for (const [title, list, none] of groups) {
    if (!list.length && !none) continue
    const box = h('section', { class: 'sub' }, `<div class="sub-head"><b>${title}</b><span class="pct">${list.length}</span></div>`)
    if (!list.length) box.appendChild(h('p', { class: 'muted' }, none))
    for (const t of list) box.appendChild(taskRow(t))
    wrap.appendChild(box)
  }
  return wrap
}

/* ---------------- 작업 패널: 대주제 > 소주제 > 작업 ---------------- */

/** 누르면 그 자리에 입력 칸이 열리는 링크. 칸을 늘어놓지 않으려고 평소에는 접어 둔다 */
const adder = (label: string, fields: string, add: (d: FormData) => void): HTMLElement => {
  const box = h('div', { class: 'adder' }, `<button class="link">+ ${label}</button><div class="slot"></div>`)
  const slot = box.querySelector<HTMLElement>('.slot')!
  box.querySelector('button')!.onclick = () => openIn(slot, 'add', () => miniForm(fields, add))
  return box
}

export const taskPanel = (): HTMLElement => {
  const wrap = h('div')
  const edit = !locked()

  for (const topic of state.project.topics) {
    const box = h('section', { class: 'topic' }, `<h4>${esc(topic.title)}</h4>`)
    for (const sub of topic.subs) {
      const meta = roleMeta(sub.role)
      const plans = state.plan.tasks.filter((p) => sub.tasks.some((t) => t.id === p.id))
      const el = h('div', { class: 'sub' }, `
        <div class="sub-head">
          <span class="dyed" style="--dye:${meta.color}">${meta.emoji}</span>
          <b>${esc(sub.title)}</b>
          <span class="pct">${sub.tasks.length ? `${sub.tasks.length}개 중 ${sub.tasks.filter((t) => t.done).length}개 끝` : ''}</span>
        </div>
        ${gauge(quest(), plans)}`)
      for (const t of sub.tasks) el.appendChild(taskRow(t, true))
      if (edit) el.appendChild(adder('작업 추가',
        `<div class="line"><input name="title" placeholder="작업 이름" aria-label="추가할 작업 이름" required />
           <label class="hours"><input type="number" name="hours" min="1" max="20" value="2" aria-label="걸리는 시간" /> 시간</label><button class="btn sm primary">추가</button></div>
         <p class="muted">담당자 없이 열리고, 하겠다고 나선 사람이 맡아요.</p>`,
        (d) => addTask(sub.id, String(d.get('title')), Number(d.get('hours')))))
      box.appendChild(el)
    }
    if (edit) box.appendChild(adder('소주제 추가',
      `<div class="line"><input name="title" placeholder="소주제 이름" aria-label="추가할 소주제 이름" required />
         <select name="role" aria-label="분야">${ROLES.map((r) => `<option value="${r.key}">${r.label}</option>`).join('')}</select><button class="btn sm primary">추가</button></div>`,
      (d) => addSubTopic(topic.id, String(d.get('title')), d.get('role') as RoleKey)))
    wrap.appendChild(box)
  }

  if (edit) wrap.appendChild(adder('대주제 추가',
    '<div class="line"><input name="title" placeholder="대주제 이름" aria-label="추가할 대주제 이름" required /><button class="btn sm primary">추가</button></div>',
    (d) => addTopic(String(d.get('title')))))
  const gone = removedList()
  if (gone) wrap.appendChild(gone)
  return wrap
}

/** 팀이 지운 작업. 결과물까지 남아 있어서 되살릴 수 있다 */
const removedList = (): HTMLElement | null => {
  const { removed } = state.plan
  if (!removed.length) return null
  const box = h('details', { class: 'fold' }, `<summary>지운 작업 ${removed.length}개</summary>`)
  for (const { task } of removed) {
    const row = h('div', { class: 'task' }, `<span>${esc(task.title)}</span><span class="owner">${task.hours}h</span>
      ${locked() ? '' : '<button class="link">되살리자고 하기</button>'}<div class="act slot"></div>`)
    const slot = row.querySelector<HTMLElement>('.slot')!
    row.querySelector('button')?.addEventListener('click', () =>
      openIn(slot, 'restore', () => proposeForm(() => ({ kind: 'restore', taskId: task.id }), '담당자와 올렸던 결과물도 함께 돌아와요.')))
    box.appendChild(row)
  }
  return box
}

/* ---------------- 팀 패널: 역할 · 기여 기록 · 활동 기록 ---------------- */

/** 활동 기록을 모두 펼쳐 두었는지 */
let logOpen = false
const LOG_SHORT = 8

/** 맡은 점수와 끝낸 점수를 숫자로 */
const recordText = (id: string): string => {
  const c = contribution(id)
  return `맡은 ${round1(c.assigned)}점 · 끝낸 ${round1(c.finished)}점${c.helped ? ` (더 맡은 일 ${round1(c.helped)}점)` : ''}${c.passed ? ` · 넘긴 ${round1(c.passed)}점` : ''}`
}

export const teamPanel = (): HTMLElement => {
  const wrap = h('div', {}, teamCompare())
  const votes = teamVotes()
  if (votes) wrap.prepend(votes)

  for (const m of state.members) {
    const meta = m.role ? roleMeta(m.role) : undefined
    const mp = memberProgress(m.id)
    wrap.appendChild(h('div', { class: 'member' }, `
      ${portrait(m)}
      <div>
        <div class="top">
          <b>${esc(m.name)}${m.isMe && m.name !== '나' ? ' (나)' : ''}</b>
          ${meta ? `<span class="pill dyed" style="--dye:${meta.color}">${meta.emoji} ${meta.label}</span>` : ''}
          <span class="frac">${mp.total ? `${mp.total}개 중 <b>${mp.done}개</b> 끝` : '맡은 일 없음'}</span>
        </div>
        <div class="muted now">${esc(m.status)}</div>
        <div class="muted nums">${recordText(m.id)}</div>
      </div>`))
  }
  for (const m of goneOf(quest())) {
    const did = allTasks().filter((t) => t.ownerId === m.id)
    wrap.appendChild(h('div', { class: 'member gone' }, `
      ${portrait(m)}
      <div>
        <div class="top"><b>${esc(m.name)}</b><span class="pill">나간 팀원</span><span class="frac">${did.length ? `<b>${did.length}개</b> 끝` : '끝낸 일 없음'}</span></div>
        ${did.length ? `<div class="muted now">${did.map((t) => esc(t.title)).join(', ')}</div>` : ''}
        <div class="muted nums">${recordText(m.id)}</div>
      </div>`))
  }

  const tools = h('div', { class: 'team-tools' })
  if (!locked() && !allDone()) tools.appendChild(teamChange())
  tools.appendChild(copyButton('기여 기록 복사', () => reportText(quest())))
  wrap.appendChild(tools)

  const { log } = quest()
  const shown = [...log].reverse().slice(0, logOpen ? undefined : LOG_SHORT)
  const history = h('section', { class: 'log' }, `<h4 class="mini">활동 기록</h4><ul class="feed small">${shown.map((a) => `<li><div>
    <span>${esc(memberById(a.who)?.name ?? '')}님이 ${esc(a.what)}</span><small>${[a.task, ago(a.at)].filter((x) => !!x).map((x) => esc(x!)).join(' · ')}</small></div></li>`).join('')}</ul>`)
  if (log.length > LOG_SHORT) {
    const more = h('button', { class: 'link' }, logOpen ? '줄여 보기' : `모두 보기 (${log.length}개)`)
    more.onclick = () => {
      logOpen = !logOpen
      wrap.replaceWith(teamPanel())
    }
    history.appendChild(more)
  }
  wrap.appendChild(history)
  return wrap
}

export const filesPanel = (): HTMLElement => {
  const { tasks, works } = state.plan
  const items = tasks
    .flatMap((t) => (works[t.id]?.rounds.length ? [{ t, r: works[t.id].rounds.at(-1)!, i: works[t.id].rounds.length - 1 }] : []))
    .sort((a, b) => b.r.at - a.r.at)
  if (!items.length) return h('p', { class: 'muted' }, '작업에서 결과물을 올리면 여기에 모여요.')
  const list = h('ul', { class: 'files' }, items.map(({ t, r, i }) => `<li>
    <span class="grow">${outputText(t.id, r, i)}<small class="muted">${esc(t.title)} · ${esc(memberById(r.by)?.name ?? '')} · ${ago(r.at)}${works[t.id].status === 'done' ? ' · 확인됨' : ''}</small></span></li>`).join(''))
  bindFiles(list)
  return list
}

/* ---------------- 토론 ---------------- */

export const chatLog = (): HTMLElement => {
  const wrap = h('div', { class: 'chat-log' })
  for (const msg of state.chat) {
    const who = memberById(msg.authorId)
    const el = h('div', { class: 'msg' })
    el.innerHTML = `
      <span class="who dyed" style="--dye:${who?.avatarColor ?? 'var(--text)'}">${esc(who?.name ?? '?')}</span>
      <span>${esc(msg.text)}</span>
      <span class="time">${timeText(msg.at)}</span>
    `
    wrap.appendChild(el)
  }
  const toEnd = () => wrap.parentElement?.scrollTo(0, wrap.parentElement.scrollHeight)
  addChatHelp(wrap, toEnd)
  queueMicrotask(toEnd)
  return wrap
}

export const chatInput = (): HTMLElement => {
  const row = h('form', { class: 'chat-input' })
  row.innerHTML = `<input data-first placeholder="팀에게 한 마디…" aria-label="팀에게 보낼 말" /><button class="btn sm primary">보내기</button>`
  const input = row.querySelector('input')!
  row.onsubmit = (e) => {
    e.preventDefault()
    say(input.value)
    tellHidden()
  }
  return row
}
