import { dday, esc, h, pct, timeText } from './dom'
import { backToCampus } from './campus'
import { portrait } from './portrait'
import { levelCard, lookPanel, resetLookPanel, roomPanel, trophyPanel } from './growth'
import { ROLES, roleMeta } from '../state/roles'
import { suggestRebalance } from '../ai/assign'
import { round1 } from '../core/fair'
import { TROPHY } from '../core/growth'
import { NOTE_MAX } from '../core/help'
import { paint, worldPicker } from './worlds'
import {
  acceptTask,
  addSubTopic,
  addTask,
  addTopic,
  allTasks,
  answerHelp,
  askHelp,
  canUse,
  closeHelp,
  contribution,
  daysLeft,
  emit,
  emote,
  EMOTES,
  enterSpace,
  fileOf,
  growthOf,
  goHome,
  inbox,
  isLate,
  locked,
  lookAs,
  losesTrophy,
  me,
  memberById,
  memberProgress,
  nextView,
  offerHelp,
  overallProgress,
  quest,
  removeTask,
  reviewers,
  say,
  sendBackTask,
  setDay,
  setPanel,
  setRoomWorld,
  setWorld,
  startedQuests,
  state,
  submitTask,
  subProgress,
  switchOffice,
  VIEW_NAMES,
  waitingFor,
  withdrawHelp,
  worldHere,
} from '../state/store'
import type { AppState, Task } from '../state/types'

/** 나중에를 누른 재분배 제안. 같은 제안을 다시 띄우지 않는다 */
const skipped = new Set<string>()

/** 옷장이 새로 열릴 때(닫혀 있다 열릴 때)만 탭을 처음 상태로 돌린다 */
let lookWasOpen = false

type Panel = NonNullable<AppState['panel']>

/** 창마다 쓰는 아이콘(theme.css의 .ico)과 제목 */
const PANELS: Record<Panel, [icon: string, title: string]> = {
  space: ['house', '공간'],
  tasks: ['tasks', '내 할 일'],
  team: ['team', '팀'],
  chat: ['chat', '채팅'],
  look: ['closet', '옷장'],
  room: ['bag', '꾸미기'],
  trophy: ['star', '트로피'],
}

/** 아래쪽 메뉴. 작업실은 팀이 함께 보는 곳, 내 방은 레벨과 트로피로 꾸미는 곳이다 */
const DOCK: Record<AppState['place'], Panel[]> = {
  office: ['space', 'tasks', 'team', 'chat', 'look'],
  room: ['space', 'room', 'trophy', 'look'],
}

/** 3D 공간 위에 얹는 화면. 상태가 바뀔 때마다 통째로 다시 그린다. 배치는 디자인의 "UI 레퍼런스"를 따른다 */
export const renderWorkspace = (notice = ''): HTMLElement => {
  if (state.panel === 'look' && !lookWasOpen) resetLookPanel()
  lookWasOpen = state.panel === 'look'
  const root = h('div')
  const land = worldHere()
  paint(root, land)
  const started = !!quest().startedAt
  const office = state.place === 'office'
  const d = daysLeft()
  const prog = overallProgress()
  const grown = growthOf(me().id)

  const hud = h('div', { class: 'hud' })
  hud.innerHTML = `
    <div class="hud-l">
      <button class="frame" id="leave">← 나가기 <kbd>Esc</kbd></button>
      <button class="frame" id="toMain">메인 <kbd>H</kbd></button>
      <button class="frame" id="here" aria-label="${esc(land.place)}, 공간 바꾸기"><i class="ico cup"></i>${esc(land.place)}<i class="caret"></i></button>
      ${started && office ? `<label class="frame"><i class="dot"></i><select id="quest" aria-label="프로젝트">${startedQuests()
        .map((q) => `<option value="${q.id}" ${q.id === state.current ? 'selected' : ''}>${esc(q.project.name)}</option>`)
        .join('')}</select></label>` : ''}
    </div>
    ${started && office && !quest().finishedAt ? `<span class="frame due"><i class="ico timer"></i>마감 <b class="dday ${d <= 3 ? 'urgent' : ''}">${dday(d)}</b></span>` : '<span></span>'}
    <div class="hud-r">
      <span class="frame" id="level"><i class="ico star"></i>Lv.${grown.level}
        <span class="bar"><i style="width:${pct(grown.ratio)}"></i></span>
        ${grown.next === null ? '최고 레벨' : `${grown.xp}/${grown.next}`}</span>
      <label class="frame"><select id="lookAs" aria-label="보는 사람">${state.members
        .map((m) => `<option value="${m.id}" ${m.isMe ? 'selected' : ''}>${esc(m.name)}</option>`)
        .join('')}</select></label>
    </div>`
  const click = (el: HTMLElement, q: string, fn: () => void) => el.querySelector<HTMLButtonElement>(q)?.addEventListener('click', fn)
  click(hud, '#leave', backToCampus)
  click(hud, '#toMain', goHome)
  click(hud, '#here', () => setPanel('space'))
  hud.querySelector<HTMLSelectElement>('#lookAs')!.onchange = (e) => lookAs((e.target as HTMLSelectElement).value)
  hud.querySelector<HTMLSelectElement>('#quest')?.addEventListener('change', (e) => switchOffice((e.target as HTMLSelectElement).value))
  root.appendChild(hud)

  if (canUse('emote')) {
    const row = h('div', { class: 'emotes' })
    row.innerHTML = EMOTES.map((t, i) => `<button class="frame" data-emote="${t}" title="숫자 ${i + 1}">${t}</button>`).join('')
    row.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => emote(b.dataset.emote!)))
    hud.appendChild(row)
  }
  const pop = levelCard() ?? (office ? nudgeBox() : null)
  if (pop) hud.appendChild(pop)

  if (started && office) root.appendChild(h('div', { class: 'frame team-rate' }, teamRate(prog)))
  if (state.panel) root.appendChild(openWindow(state.panel))

  const waiting = inbox().filter((a) => a.quest === quest()).length
  const dock = h('nav', { class: `dock ${state.panel ? '' : 'free'}`, 'aria-label': '메뉴' })
  dock.innerHTML = `
    ${DOCK[state.place].map((key) => `<button data-tab="${key}" aria-pressed="${state.panel === key}">
      <i class="ico ${PANELS[key][0]}"></i>${PANELS[key][1]}${key === 'tasks' && waiting ? '<i class="alarm" title="답할 것이 있어요"></i>' : ''}</button>`).join('')}
    ${office ? '<button id="room"><i class="ico bag"></i>내 방</button>' : `<button id="office" ${started ? '' : 'disabled'}><i class="ico map"></i>작업실</button>`}
    <button id="view" title="지금 시점: ${VIEW_NAMES[state.view]}"><i class="ico camera"></i>시점</button>`
  dock.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => (b.onclick = () => setPanel(b.dataset.tab as Panel)))
  click(dock, '#office', () => enterSpace('office'))
  click(dock, '#room', () => enterSpace('room'))
  click(dock, '#view', nextView)
  root.appendChild(dock)

  if (notice) root.appendChild(h('p', { class: 'stage-note', role: 'status' }, esc(notice)))
  else {
    const keys = [
      'WASD / 화살표로 이동',
      canUse('run') ? '<b>Shift</b> 달리기' : '',
      canUse('emote') ? '<b>1~4</b> 감정 표현' : '',
      office ? '책상 앞에서 <b>E</b> 눌러 작업 시작' : '',
    ]
    root.appendChild(h('div', { class: 'hint' }, keys.filter(Boolean).join(' · ')))
  }

  const stick = h('div', { class: 'joystick' }, '<div class="knob"></div>')
  stick.id = 'joystick'
  root.appendChild(stick)

  return root
}

const teamRate = (ratio: number) =>
  `<span class="between">팀 진행률 <b>${pct(ratio)}</b></span><span class="bar"><i style="width:${pct(ratio)}"></i></span>`

/** 메뉴를 누르면 열리는 창 */
const openWindow = (panel: Panel): HTMLElement => {
  const [icon, title] = PANELS[panel]
  const win = h('aside', { class: 'window', 'aria-label': title })
  win.innerHTML = `<header><i class="ico ${icon}"></i><h2>${title}</h2><button id="close" aria-label="닫기">✕</button></header>`
  win.querySelector<HTMLButtonElement>('#close')!.onclick = () => setPanel(panel)

  const body = h('div', { class: 'panel-body' })
  if (panel === 'space') body.appendChild(spacePanel())
  else if (panel === 'tasks') {
    const all = state.page === 'all'
    const tabs = h('nav', { class: 'tabs' })
    tabs.innerHTML = [['mine', '내 할 일'], ['all', '전체 작업']]
      .map(([k, label]) => `<button data-page="${k}" aria-selected="${(k === 'all') === all}">${label}</button>`)
      .join('')
    tabs.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.onclick = () => {
        state.page = b.dataset.page as AppState['page']
        emit()
      }
    })
    win.appendChild(tabs)
    body.appendChild(all ? taskPanel() : minePanel())
  } else if (panel === 'team') {
    const files = h('div', { style: 'margin-top:18px' }, '<h4 class="mini">자료실</h4>')
    files.appendChild(filesPanel())
    body.append(h('div', { class: 'rate' }, teamRate(overallProgress())), teamPanel(), files)
  } else if (panel === 'chat') body.appendChild(chatLog())
  else if (panel === 'look') body.appendChild(lookPanel())
  else if (panel === 'room') body.appendChild(roomPanel())
  else body.appendChild(trophyPanel())
  win.appendChild(body)
  if (panel === 'chat') win.appendChild(chatInput())
  return win
}

/** 지금 있는 곳의 세계관을 그림으로 고른다 */
const spacePanel = (): HTMLElement => {
  const office = state.place === 'office'
  if (!office && state.host !== me().id)
    return h('p', { class: 'muted' }, `${esc(memberById(state.host)?.name ?? '')}님의 방이에요. 세계관은 방 주인만 바꿀 수 있어요.`)
  const wrap = h('div')
  wrap.append(
    h('p', { class: 'muted small' }, office ? '이 프로젝트 작업실의 세계관을 골라요.' : '내 방의 세계관을 골라요. 작업실과 따로 바뀌어요.'),
    worldPicker(worldHere().id, office ? setWorld : setRoomWorld),
  )
  return wrap
}

/** 내게 일이 몰렸을 때 도움 요청을 권한다. 넘기는 것은 본인이 정하고, 받을 사람도 스스로 나선다. 없으면 null */
export const nudgeBox = (): HTMLElement | null => {
  if (locked()) return null
  const points = state.plan.result?.points ?? {}
  const nudge = suggestRebalance(
    state.members,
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
export const minePanel = (wide = false): HTMLElement => {
  const { works, days } = state.plan
  const id = me().id
  const mine = allTasks().filter((t) => works[t.id].doer === id)
  const offered = mine.filter((t) => works[t.id].help?.offers.length)
  const groups: [string, Task[], string][] = [
    ['돕겠다는 사람이 있어요', offered, ''],
    ['확인해 주세요', allTasks().filter((t) => works[t.id].status === 'submitted' && reviewers(t.id).includes(id)), ''],
    ['도움이 필요해요', allTasks().filter((t) => works[t.id].doer !== id && works[t.id].help && !works[t.id].help!.declined.includes(id)), ''],
    [
      '할 일',
      mine
        .filter((t) => works[t.id].status === 'todo' && !offered.includes(t))
        .sort((a, b) => waitingFor(a.id).length - waitingFor(b.id).length || days[a.id].localeCompare(days[b.id])),
      offered.length ? '' : '지금 할 일이 없어요.',
    ],
    ['확인 기다리는 중', mine.filter((t) => works[t.id].status === 'submitted'), ''],
    ['끝낸 일', mine.filter((t) => works[t.id].status === 'done'), ''],
  ]
  const wrap = h('div')
  for (const [title, tasks, none] of groups) {
    if (!tasks.length && !none) continue
    const box = h('section', { class: 'sub' }, `<div class="sub-head"><b>${title}</b><span class="pct">${tasks.length}</span></div>`)
    if (!tasks.length) box.appendChild(h('p', { class: 'muted' }, none))
    for (const t of tasks) box.appendChild(taskRow(t, wide))
    wrap.appendChild(box)
  }
  return wrap
}

/* ---------------- 작업 패널: 대주제 > 소주제 > 작업 ---------------- */

/** wide는 2D 관리 화면. 목표일을 고칠 수 있고 앞 작업과 완료 조건까지 보여 준다 */
export const taskPanel = (wide = false): HTMLElement => {
  const wrap = h('div')
  const edit = !locked()

  for (const topic of state.project.topics) {
    const box = h('section', { class: 'topic' })
    box.innerHTML = `<h4>${esc(topic.title)}</h4>`

    for (const sub of topic.subs) {
      const meta = roleMeta(sub.role)
      const sp = subProgress(sub.id)
      const el = h('div', { class: 'sub' })
      el.innerHTML = `
        <div class="sub-head">
          <span style="color:${meta.color}">${meta.emoji}</span>
          <b>${esc(sub.title)}</b>
          <span class="pct">${pct(sp)}</span>
        </div>
        <div class="bar" style="margin-bottom:8px"><i style="width:${pct(sp)}"></i></div>
      `
      for (const t of sub.tasks) el.appendChild(taskRow(t, wide))

      const add = h('div', { class: 'add-row' })
      add.innerHTML = `<input placeholder="작업 추가…" /><button class="btn sm">+</button>`
      const input = add.querySelector<HTMLInputElement>('input')!
      const commit = () => {
        addTask(sub.id, input.value)
        input.value = ''
      }
      add.querySelector('button')!.onclick = commit
      input.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) commit()
      }
      if (edit) el.appendChild(add)
      box.appendChild(el)
    }

    const addSub = h('div', { class: 'add-row' })
    addSub.innerHTML = `
      <input placeholder="소주제 추가…" />
      <select style="max-width:112px;border-radius:8px;background:rgba(0,0,0,.3);border:1px solid var(--line-strong);padding:6px">
        ${ROLES.map((r) => `<option value="${r.key}">${r.label}</option>`).join('')}
      </select>
      <button class="btn sm">+</button>`
    const subInput = addSub.querySelector<HTMLInputElement>('input')!
    const subRole = addSub.querySelector<HTMLSelectElement>('select')!
    addSub.querySelector('button')!.onclick = () => {
      addSubTopic(topic.id, subInput.value, subRole.value as never)
      subInput.value = ''
    }
    if (edit) box.appendChild(addSub)
    wrap.appendChild(box)
  }

  const addTop = h('div', { class: 'add-row', style: 'margin-top:4px' })
  addTop.innerHTML = `<input placeholder="대주제 추가…" /><button class="btn sm">+</button>`
  const ti = addTop.querySelector<HTMLInputElement>('input')!
  addTop.querySelector('button')!.onclick = () => {
    addTopic(ti.value)
    ti.value = ''
  }
  if (edit) wrap.appendChild(addTop)

  return wrap
}

/** 파일을 이 컴퓨터로 내려받는다 */
const download = async (taskId: string, btn: HTMLButtonElement) => {
  const file = await fileOf(taskId)
  if (!file) {
    btn.textContent = '이 브라우저에 파일이 남아 있지 않아요'
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`

/** 열려 있는 도움 요청. 담당자에게는 고르는 버튼을, 다른 사람에게는 나서는 버튼을 보여 준다 */
const helpArea = (t: Task): string => {
  const { help, doer } = state.plan.works[t.id]
  if (!help) return ''
  const id = me().id
  const name = (who: string) => esc(memberById(who)?.name ?? '')
  const note = help.note ? ` <span>“${esc(help.note)}”</span>` : ''
  const points = round1(state.plan.result?.points[t.id] ?? t.hours)

  if (doer === id)
    return `<div class="act">🙋 도움 요청 중${note} <button class="link" data-act="close">요청 취소</button></div>
      ${help.offers.map((who) => `<div class="act"><b>${name(who)}님이 돕겠다고 했어요</b>
        <button class="btn sm primary" data-act="yes" data-who="${who}">수락</button><button class="btn sm ghost" data-act="no" data-who="${who}">거절</button></div>`).join('')}
      <div class="act muted">${help.offers.length
        ? `수락하면 이 작업과 ${points}점, 경험치는 도와준 사람에게 가요.${losesTrophy(t.id) ? ` <span class="amber">남은 일만으로는 트로피 조건(내 몫의 ${TROPHY.share * 100}%)을 채우지 못해요.</span>` : ''}`
        : '돕겠다는 사람이 나오면 여기서 수락하거나 거절할 수 있어요.'}</div>`

  const others = help.offers.filter((who) => who !== id)
  return `<div class="act">🙋 <b>${name(doer)}님이 도움을 요청했어요</b>${note}</div>
    <div class="act muted">${
      help.declined.includes(id)
        ? '이번에는 도움을 받지 않기로 했어요.'
        : help.offers.includes(id)
          ? `${name(doer)}님의 답을 기다리고 있어요. <button class="link" data-act="withdraw">취소</button>`
          : `<button class="btn sm primary" data-act="offer">내가 도울게요</button> 수락되면 내가 맡고, 끝내면 ${points}점을 받아요.`
    }${others.length ? ` 먼저 나선 사람: ${others.map(name).join(', ')}` : ''}</div>`
}

/**
 * 작업 한 줄. 체크만 해서는 끝나지 않는다.
 * 담당자가 결과물을 올리고, 이어받는 사람이 확인해야 진척도가 오른다.
 */
export const taskRow = (t: Task, wide = false): HTMLElement => {
  const w = state.plan.works[t.id]
  const plan = state.plan.tasks.find((x) => x.id === t.id)!
  const day = state.plan.days[t.id] ?? ''
  const late = isLate(t.id)
  const edit = !locked()
  const mine = w.doer === me().id
  const checkers = reviewers(t.id)
  const waiting = w.status === 'todo' ? waitingFor(t.id) : []
  const mark = { todo: '○', submitted: '◐', done: '✓' }[w.status]
  const label = { todo: '할 일', submitted: '확인 대기', done: '완료' }[w.status]
  const checking = edit && w.status === 'submitted' && checkers.includes(me().id)

  const row = h('div', { class: `task ${w.status === 'done' ? 'done' : ''}` })
  row.innerHTML = `
    <i class="mark ${w.status}" title="${label}" aria-label="${label}">${mark}</i>
    <span>${esc(t.title)}</span>
    <span class="owner">${esc(memberById(w.doer)?.name ?? '')} · ${t.hours}h</span>
    ${wide && edit && w.status !== 'done'
      ? `<input type="date" class="day ${late ? 'late' : ''}" value="${day}" aria-label="${esc(t.title)} 목표일" />`
      : day && w.status !== 'done' ? `<span class="owner ${late ? 'late' : ''}">~${shortDay(day)}</span>` : ''}
    ${edit ? `<button class="x" title="삭제" aria-label="${esc(t.title)} 삭제">✕</button>` : ''}
    ${w.note && w.status === 'todo' ? `<div class="act amber">다시 부탁받음: ${esc(w.note)}</div>` : ''}
    ${wide && waiting.length ? `<div class="act muted">먼저 끝나야 하는 작업: ${waiting.map(esc).join(', ')}</div>` : ''}
    ${checking || (wide && mine && w.status === 'todo') ? `<div class="act muted">완료 조건: ${plan.doneWhen.map(esc).join(' · ')}</div>` : ''}
    ${edit && w.status === 'todo' && mine ? `<div class="act">
      <label class="btn sm upload">결과물 올리기<input type="file" /></label>
      ${w.help ? '' : '<button class="btn sm ghost" data-act="form">도움 요청</button>'}</div>
      <form class="act" hidden><input maxlength="${NOTE_MAX}" placeholder="어떤 도움이 필요한가요? 안 적어도 돼요" aria-label="필요한 도움" /><button class="btn sm">요청하기</button></form>` : ''}
    ${edit ? helpArea(t) : ''}
    ${w.file ? `<div class="act"><button class="link" data-act="get">📎 ${esc(w.file.name)}</button></div>` : ''}
    ${checking ? `
      <div class="act"><button class="btn sm primary" data-act="ok">확인했어요</button><button class="btn sm ghost" data-act="form">다시 부탁</button></div>
      <form class="act" hidden><input placeholder="고칠 점을 적어 주세요" aria-label="고칠 점" required /><button class="btn sm">보내기</button></form>` : ''}
    ${w.status === 'submitted' && !checking ? `<div class="act muted">${checkers.map((id) => esc(memberById(id)?.name ?? '')).join(', ')}님이 확인하면 완료돼요</div>` : ''}
  `
  const on = <T extends HTMLElement>(q: string, fn: (el: T) => void) => {
    const el = row.querySelector<T>(q)
    if (el) fn(el)
  }
  on<HTMLButtonElement>('.x', (el) => (el.onclick = () => removeTask(t.id)))
  on<HTMLInputElement>('.day', (el) => (el.onchange = () => setDay(t.id, el.value)))
  on<HTMLInputElement>('input[type="file"]', (el) => (el.onchange = () => el.files?.[0] && submitTask(t.id, el.files[0])))
  const form = row.querySelector<HTMLFormElement>('form')
  if (form)
    form.onsubmit = (e) => {
      e.preventDefault()
      const note = form.querySelector('input')!.value
      if (mine) askHelp(t.id, note)
      else if (note.trim()) sendBackTask(t.id, note)
    }
  row.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => {
    b.onclick = () => {
      if (b.dataset.act === 'get') void download(t.id, b)
      if (b.dataset.act === 'ok') acceptTask(t.id)
      if (b.dataset.act === 'close') closeHelp(t.id)
      if (b.dataset.act === 'offer') offerHelp(t.id)
      if (b.dataset.act === 'withdraw') withdrawHelp(t.id)
      if (b.dataset.act === 'yes' || b.dataset.act === 'no') answerHelp(t.id, b.dataset.who!, b.dataset.act === 'yes')
      if (b.dataset.act === 'form' && form) {
        form.hidden = !form.hidden
        form.querySelector('input')!.focus()
      }
    }
  })
  return row
}

/* ---------------- 팀 패널: 역할 · 진척도 · 기여 기록 ---------------- */

export const teamPanel = (): HTMLElement => {
  const wrap = h('div')

  for (const m of state.members) {
    const meta = m.role ? roleMeta(m.role) : undefined
    const mp = memberProgress(m.id)
    const c = contribution(m.id)
    const el = h('div', { class: 'member' })
    el.innerHTML = `
      ${portrait(m)}
      <div>
        <div class="top">
          <b>${esc(m.name)}${m.isMe && m.name !== '나' ? ' (나)' : ''}</b>
          ${meta ? `<span class="pill" style="border-color:${meta.color};color:${meta.color}">${meta.emoji} ${meta.label}</span>` : ''}
        </div>
        <div class="muted" style="font-size:12px;margin:4px 0">${esc(m.status)}</div>
        <div class="bar"><i style="width:${pct(c.finished ? c.finished / Math.max(c.finished, c.assigned) : 0)}"></i></div>
        <div class="muted mono" style="font-size:11px;margin-top:4px">
          작업 ${mp.done}/${mp.total} · 맡은 ${round1(c.assigned)}점 · 끝낸 ${round1(c.finished)}점${c.helped ? ` (대신 ${round1(c.helped)}점)` : ''}${c.passed ? ` · 넘긴 ${round1(c.passed)}점` : ''}
        </div>
      </div>
    `
    wrap.appendChild(el)
  }

  return wrap
}

export const filesPanel = (): HTMLElement => {
  if (!state.files.length) return h('p', { class: 'muted' }, '작업에서 결과물을 올리면 여기에 모여요.')
  const list = h('ul', { class: 'files' })
  list.innerHTML = state.files
    .map(
      (f) =>
        `<li>📎 <button class="link" style="flex:1;text-align:left" data-file="${f.id}">${esc(f.name)}</button><span class="muted mono" style="font-size:11px">${esc(
          memberById(f.byId)?.name ?? '',
        )} · ${f.size}</span></li>`,
    )
    .join('')
  list.querySelectorAll<HTMLButtonElement>('[data-file]').forEach((b) => (b.onclick = () => void download(b.dataset.file!, b)))
  return list
}

/* ---------------- 토론 ---------------- */

export const chatLog = (): HTMLElement => {
  const wrap = h('div', { class: 'chat-log' })
  for (const msg of state.chat) {
    const who = memberById(msg.authorId)
    const el = h('div', { class: 'msg' })
    el.innerHTML = `
      <span class="who" style="color:${who?.avatarColor ?? '#fff'}">${esc(who?.name ?? '?')}</span>
      <span>${esc(msg.text)}</span>
      <span class="time">${timeText(msg.at)}</span>
    `
    wrap.appendChild(el)
  }
  queueMicrotask(() => wrap.parentElement?.scrollTo(0, wrap.parentElement.scrollHeight))
  return wrap
}

export const chatInput = (): HTMLElement => {
  const row = h('form', { class: 'chat-input' })
  row.innerHTML = `<input placeholder="팀에게 한 마디…" aria-label="팀에게 보낼 말" /><button class="btn sm primary">보내기</button>`
  const input = row.querySelector('input')!
  row.onsubmit = (e) => {
    e.preventDefault()
    say(input.value)
  }
  queueMicrotask(() => input.focus())
  return row
}
