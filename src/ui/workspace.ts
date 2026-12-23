import { backToCampus } from './campus'
import { dday, esc, h, pct } from './dom'
import { levelCard, lookPanel, resetLookPanel, roomPanel, trophyPanel } from './growth'
import { basis, gauge } from './progress'
import { chatInput, chatLog, filesPanel, minePanel, nudgeBox, taskPanel, teamPanel } from './panels'
import { soundButton } from './soundButton'
import { mountTa } from './ta'
import { paint, worldPicker } from './worlds'
import { canUse, emote, EMOTES, growthOf, setRoomWorld } from '../state/growth'
import { setWorld } from '../state/project'
import {
  canLookAs, daysLeft, emit, enterSpace, goHome, inbox, joined, lookAs, me, memberById, nextView, overallProgress, quest, setPanel, startedQuests, state,
  switchOffice, VIEW_NAMES, worldHere,
} from '../state/store'
import type { AppState } from '../state/types'

/** 옷장이 새로 열릴 때(닫혀 있다 열릴 때)만 탭을 처음 상태로 돌린다 */
let lookWasOpen = false

type Panel = NonNullable<AppState['panel']>

/** 창마다 쓰는 아이콘(theme.css의 .ico)과 제목 */
export const PANELS: Record<Panel, [icon: string, title: string]> = {
  space: ['house', '공간'],
  tasks: ['tasks', '내 할 일'],
  team: ['team', '팀'],
  chat: ['chat', '채팅'],
  look: ['closet', '옷장'],
  room: ['bag', '꾸미기'],
  trophy: ['star', '트로피'],
}

/** 아래쪽 메뉴. 작업실은 팀이 함께 보는 곳, 내 방은 레벨과 트로피로 꾸미는 곳이다 */
export const DOCK: Record<AppState['place'], Panel[]> = {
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
  const started = joined()
  const office = state.place === 'office'
  const d = daysLeft()
  const prog = overallProgress()
  const grown = growthOf(me().id)

  const hud = h('div', { class: 'hud' })
  hud.innerHTML = `
    <div class="hud-l">
      <button class="frame" id="leave">← 나가기 <kbd>Esc</kbd></button>
      <button class="frame" id="toMain">메인 <kbd>H</kbd></button>
      <button class="frame" id="here" aria-label="${esc(land.place)}, 공간 바꾸기"><i class="ico cup"></i><span>${esc(land.place)}</span><i class="caret"></i></button>
      ${started && office ? `<label class="frame"><i class="dot"></i><select id="quest" aria-label="프로젝트">${startedQuests()
        .map((q) => `<option value="${q.id}" ${q.id === state.current ? 'selected' : ''}>${esc(q.project.name)}</option>`)
        .join('')}</select></label>` : ''}
    </div>
    ${started && office && !quest().finishedAt ? `<span class="frame due"><i class="ico timer"></i><span class="word">마감</span> <b class="dday ${d <= 3 ? 'urgent' : ''}">${dday(d)}</b></span>` : '<span></span>'}
    <div class="hud-r">
      <span class="frame" id="level"><i class="ico star"></i>Lv.${grown.level}
        <span class="bar"><i style="width:${pct(grown.ratio)}"></i></span>
        <span class="xp">${grown.next === null ? '최고 레벨' : `${grown.xp}/${grown.next}`}</span></span>
      ${started && office ? `<span class="frame team-mini" title="${basis()} 끝">팀 <b>${pct(prog)}</b>${gauge()}</span>` : ''}
      <label class="frame"><select id="lookAs" aria-label="보는 사람">${state.members.filter(canLookAs)
        .map((m) => `<option value="${m.id}" ${m.isMe ? 'selected' : ''}>${esc(m.name)}</option>`)
        .join('')}</select></label>
    </div>`
  const click = (el: HTMLElement, q: string, fn: () => void) => el.querySelector<HTMLButtonElement>(q)?.addEventListener('click', fn)
  click(hud, '#leave', backToCampus)
  click(hud, '#toMain', goHome)
  click(hud, '#here', () => setPanel('space'))
  hud.querySelector<HTMLSelectElement>('#lookAs')!.onchange = (e) => lookAs((e.target as HTMLSelectElement).value)
  hud.querySelector<HTMLSelectElement>('#quest')?.addEventListener('change', (e) => switchOffice((e.target as HTMLSelectElement).value))
  // 위쪽 버튼 줄에 소리 버튼 하나 (기존 버튼과 같은 모양). PC는 여기(.hud-r)에 보인다.
  hud.querySelector<HTMLElement>('.hud-r')!.appendChild(soundButton())
  root.appendChild(hud)

  // 휴대폰에선 .hud-r가 통째로 숨겨져 위 소리 버튼이 사라진다 → 방 음악을 끌 수가 없다.
  // 감정 표현 줄 오른쪽 끝에 소리 버튼을 하나 더 둬서 좁은 화면에서도 끄고 켤 수 있게 한다
  // (PC에선 .snd-m을 숨겨 중복을 피한다). 감정 표현을 못 쓰면 전용 줄로 띄운다.
  const mobileSnd = soundButton()
  mobileSnd.classList.add('snd-m')
  if (canUse('emote')) {
    const row = h('div', { class: 'emotes' })
    row.innerHTML = EMOTES.map((t, i) => `<button class="frame" data-emote="${t}" title="숫자 ${i + 1}">${t}</button>`).join('')
    row.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => emote(b.dataset.emote!)))
    row.appendChild(mobileSnd)
    hud.appendChild(row)
  } else {
    const row = h('div', { class: 'snd-row' })
    row.appendChild(mobileSnd)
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
      '포탈 앞에서 <b>E</b> 눌러 나가기',
    ]
    root.appendChild(h('div', { class: 'hint' }, keys.filter(Boolean).join(' · ')))
  }

  const stick = h('div', { class: 'joystick' }, '<div class="knob"></div>')
  stick.id = 'joystick'
  root.appendChild(stick)

  // 조교는 작업실(공용 공간)에만 둔다. 내 방에는 두지 않는다
  if (office) mountTa(root, 'workspace')

  return root
}

const teamRate = (ratio: number) =>
  `<span class="between" title="${basis()} 끝">팀 진행률 <b>${pct(ratio)}</b></span>${gauge()}<small class="muted">${basis()} 끝</small>`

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
    const tabs = h('nav', { class: 'tabs', 'aria-label': '할 일 보기' })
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
