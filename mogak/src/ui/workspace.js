import {
  EMOTES,
  VIEW_NAMES,
  commit,
  currentWorld,
  daysLeft,
  emote,
  enterSpace,
  goHome,
  hasUnlock,
  inboxOf,
  levelOf,
  lookAs,
  me,
  memberById,
  nextView,
  progressOf,
  quest,
  setOfficeWorld,
  setRoomWorld,
  startedQuests,
  state,
  switchQuest,
  togglePanel,
} from '../state/store.js'
import { leaveToCampus } from './campus.js'
import { dday, el, esc, percent } from './dom.js'
import { FACILITIES, useStation } from './facilities/index.ts'
import { balanceNotice, levelNotice } from './notices.js'
import { chatForm, chatLog } from './panels/chat.js'
import { decorPanel } from './panels/decor.js'
import { lookPanel } from './panels/look.js'
import { allTasksPanel, myTasksPanel } from './panels/tasks.js'
import { filesPanel, rateBar, teamPanel } from './panels/team.js'
import { trophyPanel } from './panels/trophy.js'
import { setWorldColor, worldPicker } from './worldPicker.js'

export const PANELS = {
  space: ['house', '공간'],
  tasks: ['tasks', '내 할 일'],
  team: ['team', '팀'],
  chat: ['chat', '채팅'],
  look: ['closet', '옷장'],
  room: ['bag', '꾸미기'],
  trophy: ['star', '트로피'],
}

export const TABS = { office: ['space', 'tasks', 'team', 'chat', 'look'], room: ['space', 'room', 'trophy', 'look'] }

/** 3D 화면을 열 수 없을 때 시설물을 바로 여는 목록 */
const facilityList = () => {
  const list = el('nav', { class: 'no3d', 'aria-label': '시설물' })
  list.innerHTML = Object.entries(FACILITIES)
    .map(([k, f]) => `<button class="btn" data-open="${k}"><i class="ico ${f.icon}"></i>${f.title}</button>`)
    .join('')
  list.querySelectorAll('button').forEach((b) => (b.onclick = () => useStation(b.dataset.open)))
  return list
}

export const workspaceView = (n = '', failed = false) => {
  const e = el('div')
  const t = currentWorld()
  setWorldColor(e, t)
  const i = !!quest().startedAt
  const s = state.place === 'office'
  const r = daysLeft()
  const a = progressOf()
  const o = levelOf(me().id)
  const f = el('div', { class: 'hud' })
  f.innerHTML = `
    <div class="hud-l">
      <button class="frame" id="leave">← 나가기 <kbd>Esc</kbd></button>
      <button class="frame" id="toMain">메인 <kbd>H</kbd></button>
      <button class="frame" id="here" aria-label="${esc(t.place)}, 공간 바꾸기"><i class="ico cup"></i>${esc(t.place)}<i class="caret"></i></button>
      ${
        i && s
          ? `<label class="frame"><i class="dot"></i><select id="quest" aria-label="프로젝트">${startedQuests()
              .map(
                (A) =>
                  `<option value="${A.id}" ${A.id === state.current ? 'selected' : ''}>${esc(A.project.name)}</option>`,
              )
              .join('')}</select></label>`
          : ''
      }
    </div>
    ${i && s && !quest().finishedAt ? `<span class="frame due"><i class="ico timer"></i>마감 <b class="dday ${r <= 3 ? 'urgent' : ''}">${dday(r)}</b></span>` : '<span></span>'}
    <div class="hud-r">
      <span class="frame" id="level"><i class="ico star"></i>Lv.${o.level}
        <span class="bar"><i style="width:${percent(o.ratio)}"></i></span>
        ${o.next === null ? '최고 레벨' : `${o.xp}/${o.next}`}</span>
      <label class="frame"><select id="lookAs" aria-label="보는 사람">${state.members.map((A) => `<option value="${A.id}" ${A.isMe ? 'selected' : ''}>${esc(A.name)}</option>`).join('')}</select></label>
    </div>`
  const l = (A, m, u) => {
    return A.querySelector(m)?.addEventListener('click', u)
  }
  l(f, '#leave', leaveToCampus)
  l(f, '#toMain', goHome)
  l(f, '#here', () => togglePanel('space'))
  f.querySelector('#lookAs').onchange = (A) => lookAs(A.target.value)
  f.querySelector('#quest')?.addEventListener('change', (A) => switchQuest(A.target.value))
  e.appendChild(f)
  if (hasUnlock('emote')) {
    const A = el('div', { class: 'emotes' })
    A.innerHTML = EMOTES.map(
      (m, u) => `<button class="frame" data-emote="${m}" title="숫자 ${u + 1}">${m}</button>`,
    ).join('')
    A.querySelectorAll('button').forEach((m) => (m.onclick = () => emote(m.dataset.emote)))
    f.appendChild(A)
  }
  const c = levelNotice() ?? (s ? balanceNotice() : null)
  if (c) {
    f.appendChild(c)
  }
  if (i && s) {
    e.appendChild(el('div', { class: 'frame team-rate' }, rateBar(a)))
  }
  if (state.panel) {
    e.appendChild(panelWindow(state.panel))
  }
  const h = inboxOf().filter((A) => A.quest === quest()).length
  const p = el('nav', { class: `dock ${state.panel ? '' : 'free'}`, 'aria-label': '메뉴' })
  p.innerHTML = `
    ${TABS[state.place]
      .map(
        (A) => `<button data-tab="${A}" aria-pressed="${state.panel === A}">
      <i class="ico ${PANELS[A][0]}"></i>${PANELS[A][1]}${A === 'tasks' && h ? '<i class="alarm" title="답할 것이 있어요"></i>' : ''}</button>`,
      )
      .join('')}
    ${s ? '<button id="room"><i class="ico bag"></i>내 방</button>' : `<button id="office" ${i ? '' : 'disabled'}><i class="ico map"></i>작업실</button>`}
    <button id="view" title="지금 시점: ${VIEW_NAMES[state.view]}"><i class="ico camera"></i>시점</button>`
  p.querySelectorAll('[data-tab]').forEach((A) => (A.onclick = () => togglePanel(A.dataset.tab)))
  l(p, '#office', () => enterSpace('office'))
  l(p, '#room', () => enterSpace('room'))
  l(p, '#view', nextView)
  e.appendChild(p)
  if (n) {
    e.appendChild(el('p', { class: 'stage-note', role: 'status' }, esc(n)))
    if (failed && i && s) {
      e.appendChild(facilityList())
    }
  } else {
    const A = [
      'WASD / 화살표로 이동',
      hasUnlock('run') ? '<b>Shift</b> 달리기' : '',
      hasUnlock('emote') ? '<b>1~4</b> 감정 표현' : '',
      '가까이 가서 <b>E</b> 눌러 쓰기',
    ]
    e.appendChild(el('div', { class: 'hint' }, A.filter(Boolean).join(' · ')))
  }
  const d = el('div', { class: 'joystick' }, '<div class="knob"></div>')
  d.id = 'joystick'
  e.appendChild(d)
  return e
}

export const panelWindow = (n) => {
  const facility = FACILITIES[n]
  const [e, t] = facility ? [facility.icon, facility.title] : (PANELS[n] ?? PANELS.space)
  const i = el('aside', { class: facility ? 'window wide' : 'window', role: 'dialog', 'aria-label': t })
  i.innerHTML = `<header><i class="ico ${e}"></i><h2 tabindex="-1">${t}</h2><button id="close" aria-label="닫기">✕</button></header>`
  i.querySelector('#close').onclick = () => togglePanel(n)
  const s = el('div', { class: 'panel-body' })
  if (facility) {
    s.appendChild(facility.view())
    i.appendChild(s)
    return i
  }
  if (n === 'space') {
    s.appendChild(spacePanel())
  } else if (n === 'tasks') {
    const r = state.page === 'all'
    const a = el('nav', { class: 'tabs' })
    a.innerHTML = [
      ['mine', '내 할 일'],
      ['all', '전체 작업'],
    ]
      .map(([o, f]) => `<button data-page="${o}" aria-selected="${(o === 'all') === r}">${f}</button>`)
      .join('')
    a.querySelectorAll('button').forEach((o) => {
      o.onclick = () => {
        state.page = o.dataset.page
        commit()
      }
    })
    i.appendChild(a)
    s.appendChild(r ? allTasksPanel() : myTasksPanel())
  } else if (n === 'team') {
    const r = el('div', { style: 'margin-top:18px' }, '<h4 class="mini">자료실</h4>')
    r.appendChild(filesPanel())
    s.append(el('div', { class: 'rate' }, rateBar(progressOf())), teamPanel(), r)
  } else {
    if (n === 'chat') {
      s.appendChild(chatLog())
    } else if (n === 'look') {
      s.appendChild(lookPanel())
    } else if (n === 'room') {
      s.appendChild(decorPanel())
    } else {
      s.appendChild(trophyPanel())
    }
  }
  i.appendChild(s)
  if (n === 'chat') {
    i.appendChild(chatForm())
  }
  return i
}

export const spacePanel = () => {
  const n = state.place === 'office'
  if (!n && state.host !== me().id)
    return el(
      'p',
      { class: 'muted' },
      `${esc(memberById(state.host)?.name ?? '')}님의 방이에요. 세계관은 방 주인만 바꿀 수 있어요.`,
    )
  const e = el('div')
  e.append(
    el(
      'p',
      { class: 'muted small' },
      n ? '이 프로젝트 작업실의 세계관을 골라요.' : '내 방의 세계관을 골라요. 작업실과 따로 바뀌어요.',
    ),
    worldPicker(currentWorld().id, n ? setOfficeWorld : setRoomWorld),
  )
  return e
}
