import { extras, changesOf, type Change } from '../../state/extras.ts'
import { memberById } from '../../state/store.js'
import { el, esc } from '../dom.js'

export interface Task {
  id: string
  title: string
  hours: number
  ownerId?: string
  done?: boolean
}
export interface Person {
  id: string
  name: string
  role?: string
}

export const nameOf = (id: string) => esc((memberById(id) as { name?: string } | undefined)?.name ?? '떠난 팀원')

/** 제목과 개수가 붙은 묶음 */
export const section = (title: string, count: number | string | null, ...body: (Node | string)[]) => {
  const box = el('section', { class: 'sub' }, `<div class="sub-head"><b>${esc(title)}</b>${count === null ? '' : `<span class="pct">${count}</span>`}</div>`) as HTMLElement
  for (const b of body) box.append(typeof b === 'string' ? note(b) : b)
  return box
}

export const note = (text: string) => el('p', { class: 'muted small' }, esc(text)) as HTMLElement

/** 숫자 몇 개를 나란히 */
export const tally = (list: [label: string, value: number | string, late?: boolean][]) =>
  el('dl', { class: 'tally' }, list.map(([k, v, late]) => `<div><dt>${esc(k)}</dt><dd class="${late ? 'late' : ''}">${esc(String(v))}</dd></div>`).join('')) as HTMLElement

/** 한 줄 입력과 버튼. 넣고 나면 화면이 다시 그려지고, 같은 입력칸에 커서가 돌아온다. */
export const addForm = (key: string, placeholder: string, button: string, add: (text: string) => void, max = 200) => {
  const form = el(
    'form',
    { class: 'add-row' },
    `<input maxlength="${max}" data-focus="${key}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" autocomplete="off" /><button class="btn sm">${esc(button)}</button>`,
  ) as HTMLFormElement
  form.onsubmit = (e) => {
    e.preventDefault()
    const input = form.querySelector('input')!
    const text = input.value
    if (!text.trim()) return
    input.value = ''
    add(text)
  }
  return form
}

/** 안에 있는 버튼들에 data-이름 값으로 일을 붙인다 */
export const wire = (root: HTMLElement, name: string, fn: (value: string, node: HTMLElement) => void) => {
  root.querySelectorAll<HTMLElement>(`[data-${name}]`).forEach((n) => {
    n.onclick = () => fn(n.dataset[name]!, n)
  })
}

/** 파일 고르기 버튼 */
export const uploadButton = (text: string, add: (file: File) => void, accept = '') => {
  const label = el('label', { class: 'btn sm upload' }, `${esc(text)}<input type="file" ${accept ? `accept="${accept}"` : ''} />`) as HTMLElement
  const input = label.querySelector('input')!
  input.onchange = () => input.files?.[0] && add(input.files[0])
  return label
}

/** 12/26 (토) */
export const dateText = (day: string) => {
  const d = new Date(`${day}T12:00:00`)
  return Number.isNaN(+d) ? day : `${d.getMonth() + 1}/${d.getDate()} (${'일월화수목금토'[d.getDay()]})`
}

/** 12/23 18:40 */
export const timeText = (at: number) => {
  const d = new Date(at)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`
}

const row = (c: Change) => `<li><time>${timeText(c.at)}</time><span><b>${nameOf(c.who)}</b> ${esc(c.text)}</span></li>`

/** 업무 하나의 변경 이력 (누가 언제 무엇을 바꿨는지) */
export const history = (task: { id: string; title: string }) => {
  const list = changesOf(task.id, task.title)
  const box = el('details', { class: 'act hist' }) as HTMLDetailsElement
  box.innerHTML = `<summary>변경 이력 ${list.length}</summary>${list.length ? `<ol>${[...list].reverse().map(row).join('')}</ol>` : '<p>아직 바뀐 내용이 없어요.</p>'}`
  return box
}

/** 지운 업무까지 포함해 최근에 바뀐 것 */
export const recentChanges = (n: number) => {
  const list = extras().changes.slice(-n).reverse()
  return el(
    'ol',
    { class: 'log' },
    list.map((c) => `<li><time>${timeText(c.at)}</time><span><b>${nameOf(c.who)}</b> ${esc(c.text)} <em>${esc(c.task)}</em></span></li>`).join(''),
  ) as HTMLElement
}
