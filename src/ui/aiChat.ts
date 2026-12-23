import { aiBox, mayBeWrong } from './aiBox'
import { esc, h } from './dom'
import { aiReady } from '../ai/client'
import { askChat, CHAT_LINES, sameTask, type ChatResult, type Found } from '../ai/chat'
import { addFromChat, FROM_CHAT } from '../state/project'
import { roleMeta } from '../state/roles'
import { allTasks, batch, emit, locked, state } from '../state/store'

/**
 * 토론 끝에 붙는 칸. 대화에서 새로 할 일과 정한 것을 뽑아 보여 주고, 사람이 고른 것만 작업으로 넣는다.
 * 받은 답은 프로젝트마다 하나만 들고 있다가 다시 뽑으면 통째로 바뀐다.
 */

/** 프로젝트마다 물어볼 때 마지막이던 말. 그 뒤에 올라온 말이 있는지 볼 때 쓴다 */
const asked = new Map<string, string>()

/** 물어본 뒤에 올라온 말의 수 */
const freshOf = (questId: string): number => {
  const at = state.chat.findIndex((m) => m.id === asked.get(questId))
  return at < 0 ? 0 : state.chat.length - 1 - at
}

const quote = (x: { who: string; quote: string }) => `<span class="ai-quote">${esc(x.who)}님: “${esc(x.quote)}”</span>`

const pickRow = (t: Found, i: number): string => {
  const meta = roleMeta(t.role)
  return `<li class="ai-pick">${t.added
    ? `<span class="mint">✓ ${esc(t.title)}</span> <span class="muted">넣었어요</span>`
    : `<label><input type="checkbox" data-pick="${i}" ${t.pick ? 'checked' : ''} /> <b>${esc(t.title)}</b></label>
       <span class="muted">${meta.emoji} ${esc(meta.label)}</span>
       <label class="hours"><input type="number" data-hours="${i}" min="1" max="20" value="${t.hours}" aria-label="${esc(t.title)} 시간" /> 시간</label>`}
    ${quote(t)}</li>`
}

/** 뽑은 것을 그린다. 고른 것과 고친 시간은 답에 적어 두어 화면을 다시 그려도 남는다 */
const resultView = (r: ChatResult): HTMLElement => {
  const titles = allTasks().map((t) => t.title)
  for (const t of r.tasks) t.added ||= titles.some((x) => sameTask(x, t.title))
  const open = r.tasks.filter((t) => !t.added)
  const el = h('div', { class: 'ai-found' }, `
    <p><b>${open.length ? '새로 해야 할 일로 보여요. 넣을 것을 골라 주세요' : r.tasks.length ? '뽑은 일을 모두 넣었어요' : '새로 해야 할 일은 찾지 못했어요'}</b></p>
    ${r.tasks.length ? `<ul>${r.tasks.map(pickRow).join('')}</ul>` : ''}
    ${open.length ? `<p class="line"><button type="button" class="btn sm primary" data-add>고른 것만 작업으로 넣기</button>
      <span class="muted">담당자 없이 열리고, 하겠다고 나선 사람이 맡아요.</span></p>` : ''}
    ${r.note ? `<p class="mint">${esc(r.note)} <button type="button" class="link" data-see>보러 가기</button></p>` : ''}
    ${r.decisions.length ? `<p><b>팀이 정한 것</b></p><ul>${r.decisions.map((d) => `<li>${esc(d.text)}${quote(d)}</li>`).join('')}</ul>` : ''}
    ${mayBeWrong}`)

  const add = el.querySelector<HTMLButtonElement>('[data-add]')
  const picked = () => open.filter((t) => t.pick)
  const check = () => add && (add.disabled = !picked().length)
  check()
  el.querySelectorAll<HTMLInputElement>('[data-pick]').forEach((b) => (b.onchange = () => {
    r.tasks[Number(b.dataset.pick)].pick = b.checked
    check()
  }))
  el.querySelectorAll<HTMLInputElement>('[data-hours]').forEach((b) => (b.onchange = () => {
    const hours = Math.min(20, Math.max(1, Math.round(Number(b.value)) || 1))
    r.tasks[Number(b.dataset.hours)].hours = hours
    b.value = String(hours)
  }))
  if (add)
    add.onclick = () => {
      const chosen = picked()
      if (!chosen.length) return
      r.note = `전체 작업의 ‘${FROM_CHAT}’에 ${chosen.length}개를 넣었어요.`
      for (const t of chosen) t.added = true
      batch(() => addFromChat(chosen.map((t) => ({ title: t.title, hours: t.hours, role: t.role, sub: roleMeta(t.role).label }))))
    }
  const see = el.querySelector<HTMLButtonElement>('[data-see]')
  if (see)
    see.onclick = () => {
      state.page = 'all'
      if (state.screen === 'workspace') state.panel = 'tasks'
      emit()
      const group = [...document.querySelectorAll<HTMLElement>('.topic')].find((t) => t.querySelector('h4')?.textContent === FROM_CHAT)
      group?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
  return el
}

/** 답을 기다리는 프로젝트. 답이 막 왔을 때만 그리로 화면을 옮기려고 적어 둔다 */
const waiting = new Set<string>()

/** 토론 끝에 붙인다. 대화가 없거나 마친 프로젝트이거나 AI를 쓸 수 없으면 아무것도 하지 않는다. shown은 붙인 뒤에 할 일 */
export const addChatHelp = (log: HTMLElement, shown: () => void) => {
  const help = chatHelp()
  if (help) void aiReady().then((on) => {
    if (!on) return
    log.appendChild(help)
    shown()
  })
}

const chatHelp = (): HTMLElement | null => {
  const id = state.current
  if (locked() || !state.chat.length) return null
  const wrap = h('div', { class: 'ai-chat' }, '<div class="line"></div>')
  const box = aiBox<ChatResult>(`chat/${id}`, {
    wait: '대화를 읽고 있어요',
    ask: () => {
      asked.set(id, state.chat.at(-1)!.id)
      waiting.add(id)
      return askChat(state.chat, state.members, allTasks().map((t) => t.title))
    },
    show: (r) => {
      // 기다리는 사이 다른 프로젝트를 열었으면 돌아왔을 때 그린다. 이미 있는 작업인지는 열린 프로젝트에서만 알 수 있다
      if (state.current !== id) return ''
      queueMicrotask(() => settle())
      return resultView(r)
    },
    instead: () => {
      queueMicrotask(() => settle())
      return ''
    },
  })

  /** 묻는 버튼과 그 옆의 말 */
  const head = () => {
    const at = box.at()
    const fresh = at === 'done' ? freshOf(id) : 0
    const button = h('button', { type: 'button', class: at === 'done' && !fresh ? 'link' : 'btn sm' }, at === 'done' ? '다시 뽑기' : 'AI로 할 일 뽑기')
    button.disabled = at === 'wait'
    button.onclick = () => {
      void box.run()
      head()
    }
    const text = fresh
      ? `그 뒤로 새 말이 ${fresh}개 올라왔어요. 다시 뽑으면 아래 내용이 바뀌어요.`
      : at === 'done' ? '' : `최근 대화 ${CHAT_LINES}줄까지 읽어요. 말한 사람은 ‘팀원 1’처럼 바꾸고 연락처는 가려서 보내요.`
    wrap.firstElementChild!.replaceChildren(button, h('span', { class: 'muted' }, text))
  }
  /** 답이 온 뒤의 마무리 */
  const settle = () => {
    head()
    if (waiting.delete(id)) wrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  head()
  wrap.appendChild(box.el)
  return wrap
}
