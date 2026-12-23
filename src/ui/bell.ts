import { ago, esc, h } from './dom'
import { showDays, sign } from './progress'
import { todayText } from '../core/dates'
import { icsEvents } from '../core/ics'
import { noticesOf, toTell, type Notice } from '../core/notice'
import { alertsWanted, markSeen, markTold, seenBy, toldTo, wantAlerts } from '../state/seen'
import { dueDay, inbox, me, memberById, openProject, quest, startedQuests, state, subscribe, todos } from '../state/store'

/**
 * 윗줄의 종. 모든 프로젝트에서 내가 답할 것, 내 작업의 목표일, 나에 관한 소식을 모아 보여 준다.
 * 무엇을 알릴지는 core/notice.ts가 정하고, 여기서는 보여 주고 브라우저 알림으로 띄우기만 한다.
 */

const notices = (): Notice[] =>
  noticesOf({ id: me().id, asks: inbox(), todos: todos(), quests: startedQuests(), nameOf: (id) => memberById(id)?.name ?? '', now: Date.now() })

const unseen = (all: Notice[]): Notice[] => {
  const seen = seenBy(me().id)
  return all.filter((n) => !seen.includes(n.key))
}

const paint = (btn: HTMLElement, count: number) => {
  btn.setAttribute('aria-label', count ? `알림 ${count}개` : '알림')
  btn.innerHTML = `<i class="ico bell"></i><span>알림</span>${count ? `<b>${count}</b>` : ''}`
}

export const bell = (): HTMLElement => {
  const btn = h('button', { class: 'btn sm bell-btn', id: 'bell', 'aria-haspopup': 'dialog' })
  paint(btn, unseen(notices()).length)
  btn.onclick = openPanel
  return btn
}

/* ---------------- 알림을 누르면 가는 곳 ---------------- */

/** 화면이 바뀐 뒤 볼 곳으로 내려가고, 자판으로 쓰는 사람도 거기서 이어 가게 한다 */
const landOn = (selector: string, block: ScrollLogicalPosition) => {
  const el = document.querySelector<HTMLElement>(selector)
  el?.focus({ preventScroll: true })
  el?.scrollIntoView({ block })
}

const follow = ({ quest: q, page }: Notice) => {
  // 띄워 둔 알림을 누르기 전에 프로젝트가 지워졌을 수 있다
  if (!startedQuests().some((x) => x.id === q.id)) return
  openProject(q.id, page)
  landOn('.tabs [aria-selected=true]', 'start')
}

/** 달력에 넣을 것이 있는 프로젝트. 지금 보는 것을 먼저, 그다음은 마감이 가까운 것 */
const toExport = () => {
  const here = state.screen === 'project' ? quest() : undefined
  return startedQuests()
    .filter((q) => !q.finishedAt && icsEvents(q, me().id, todayText()).length)
    .sort((a, b) => Number(b === here) - Number(a === here) || dueDay(a).localeCompare(dueDay(b)))[0]
}

/* ---------------- 알림 목록 ---------------- */

const row = (n: Notice): string => `<li><button data-key="${esc(n.key)}">
  <span class="ph-${n.look}">${sign(n.look)}</span>
  <span class="what"><b>${esc(n.title)}</b><span>${esc(n.text)}</span>
    <small>${[n.quest.project.name, n.kind === 'due' || !n.at ? '' : ago(n.at)].filter((x) => !!x).map(esc).join(' · ')}</small></span></button></li>`

const group = (title: string, list: Notice[]): string => (list.length ? `<h3>${title} ${list.length}</h3><ul>${list.map(row).join('')}</ul>` : '')

const closePanel = () => document.querySelector<HTMLDialogElement>('.bell-box')?.close()

const openPanel = () => {
  const all = notices()
  const fresh = unseen(all)
  const old = all.filter((n) => !fresh.includes(n))
  const box = h('dialog', { class: 'bell-box', 'aria-labelledby': 'bell-title' }, `<div>
    <header><h2 id="bell-title">알림</h2><button class="btn sm ghost" data-close>닫기</button></header>
    <div class="list">${group('새 알림', fresh)}${group('지난 알림', old)
      || (fresh.length ? '' : '<p class="muted">알릴 것이 없어요. 내가 답할 것이나 목표일이 가까운 일이 생기면 여기에 모여요.</p>')}</div>
    <footer><div class="alerts"></div>${toExport() ? '<p>창을 닫아도 알림을 받으려면 <button class="link" data-days>내 달력에 넣기</button></p>' : ''}</footer></div>`)
  const go = (act: () => void) => () => {
    closePanel()
    act()
  }
  box.querySelector<HTMLButtonElement>('[data-close]')!.onclick = closePanel
  // 창 바깥을 눌러도 닫힌다
  box.onclick = (e) => e.target === box && closePanel()
  box.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((b) => (b.onclick = go(() => follow(all.find((n) => n.key === b.dataset.key)!))))
  box.querySelector<HTMLButtonElement>('[data-days]')?.addEventListener('click', go(() => {
    showDays()
    openProject(toExport().id)
    landOn('#ics', 'center')
  }))
  // 그사이 화면을 다시 그렸으면 처음에 누른 종은 없어졌다. 갈 곳이 정해지지 않았을 때만 지금 있는 종으로 돌아간다
  box.onclose = () => {
    box.remove()
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('#bell')?.focus()
  }
  box.querySelector('.alerts')!.replaceWith(alertSwitch())
  document.body.appendChild(box)
  box.showModal()
  markSeen(me().id, all.map((n) => n.key))
  const btn = document.querySelector<HTMLElement>('#bell')
  if (btn) paint(btn, 0)
}

/* ---------------- 창을 열어 둔 동안 알려 주기 ---------------- */

const SAY = {
  off: '다른 창을 보고 있어도 새 알림을 화면에 띄워 드려요.',
  on: '켜졌어요. 이 창을 닫으면 알려 드리지 못해요.',
  wait: '브라우저가 물어볼 때 허용을 눌러야 알려 드릴 수 있어요.',
  denied: '브라우저가 이 사이트의 알림을 막고 있어요. 대신 ‘내 달력에 넣기’를 쓰면 달력이 알려 줘요.',
  none: '이 브라우저는 알림을 띄우지 못해요. 대신 ‘내 달력에 넣기’를 쓰면 달력이 알려 줘요.',
}

const supported = () => 'Notification' in window
const alertsOn = () => alertsWanted() && supported() && Notification.permission === 'granted'

const pop = (title: string, body: string, tag: string, act: () => void) => {
  const n = new Notification(title, { body, tag, lang: 'ko' })
  n.onclick = () => {
    window.focus()
    n.close()
    // 종을 열어 둔 채 떠났을 수도 있다
    closePanel()
    act()
  }
}

/** 누른 다음에만 허락을 묻는다. 켜지면 어떻게 보이는지 하나를 바로 띄운다 */
const turnOn = async (): Promise<keyof typeof SAY> => {
  await Notification.requestPermission()
  if (Notification.permission !== 'granted') return Notification.permission === 'denied' ? 'denied' : 'wait'
  try {
    pop('이제 이렇게 알려 드릴게요', '모각팀플 창을 열어 둔 동안 새 알림을 띄워요.', 'hello', () => {})
  } catch {
    // 안드로이드 크롬은 허락은 받지만 창에서 바로 띄우지는 못하게 막는다
    return 'none'
  }
  wantAlerts(true)
  check()
  return 'on'
}

const alertSwitch = (): HTMLElement => {
  const wrap = h('div', { class: 'alerts' }, `${supported() ? '<button role="switch"><span>창을 열어 둔 동안 알려 주기</span><i aria-hidden="true"></i></button>' : ''}<p class="muted" role="status"></p>`)
  const btn = wrap.querySelector('button')
  const show = (say: keyof typeof SAY) => {
    wrap.querySelector('p')!.textContent = SAY[say]
    btn?.setAttribute('aria-checked', String(alertsOn()))
  }
  if (btn)
    btn.onclick = async () => {
      if (!alertsOn()) return show(await turnOn())
      wantAlerts(false)
      show('off')
    }
  show(!supported() ? 'none' : alertsOn() ? 'on' : Notification.permission === 'denied' ? 'denied' : 'off')
  return wrap
}

/** 한꺼번에 여럿이 생기면 하나로 묶는다. 화면 구석을 알림으로 덮지 않으려는 것이다 */
const tell = (list: Notice[]) => {
  if (list.length > 3) return pop(`새 알림 ${list.length}개`, list.map((n) => n.title).join(', '), 'many', openPanel)
  for (const n of list) pop(n.title, `${n.text}\n${n.quest.project.name}`, n.key, () => follow(n))
}

/** 종의 숫자를 고치고, 창을 보고 있지 않으면 새 알림을 띄운다 */
const check = () => {
  if (state.screen === 'login') return
  const all = notices()
  const btn = document.querySelector<HTMLElement>('#bell')
  if (btn) paint(btn, unseen(all).length)
  if (!alertsOn()) return
  const id = me().id
  const told = toldTo(id)
  const next = toTell(all, seenBy(id), told, Date.now())
  if (document.hidden) tell(next)
  // 보고 있을 때 생긴 것은 종에 숫자로 떴으니 나중에 또 띄우지 않는다. 목표일은 창을 떠날 때까지 남겨 둔다
  const now = next.filter((n) => document.hidden || n.kind !== 'due').map((n) => n.key)
  const still = told.filter((key) => all.some((n) => n.key === key))
  if (now.length || still.length < told.length) markTold(id, [...still, ...now])
}

/** 무언가 바뀔 때마다, 그리고 시간이 지나 생기는 알림을 놓치지 않게 1분마다 살핀다 */
export const watchNotices = () => {
  subscribe(check)
  setInterval(check, 60_000)
}
