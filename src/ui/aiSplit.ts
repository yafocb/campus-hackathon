import { aiBox } from './aiBox'
import { esc, h } from './dom'
import { aiReady } from '../ai/client'
import { askSplit, type Split } from '../ai/split'
import type { Parts } from '../core/plan'
import { planTask } from '../state/store'

/** 칸에 함께 넣어 둔, 조각마다의 완료 조건. AI에게 묻지 않고 나누면 없다 */
export const partsIn = (d: FormData): Parts | undefined => (d.get('parts') ? (JSON.parse(String(d.get('parts'))) as Parts) : undefined)

/**
 * 둘로 나누는 칸에 AI에게 나눠 달라고 하는 버튼을 더한다. AI를 쓸 수 없으면 칸을 그대로 둔다.
 * AI는 이름과 시간을 채워 주기만 하고, 나누는 것은 사람이 보고 버튼을 눌러야 된다.
 */
export const splitHelp = (t: { id: string; title: string; hours: number }, form: HTMLFormElement): HTMLFormElement => {
  const task = planTask(t.id)
  if (!task) return form
  const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement
  const parts = h('input', { type: 'hidden', name: 'parts' })
  /** 사람이 적은 칸은 AI의 답으로 덮어쓰지 않는다 */
  const typed = new Set<string>()
  form.addEventListener('input', (e) => typed.add((e.target as HTMLInputElement).name))

  const fill = (s: Split) => {
    for (const [name, value] of [['first', s.first], ['second', s.second], ['hours', String(s.hours)]]) if (!typed.has(name)) input(name).value = value
    parts.value = JSON.stringify(s.parts)
    const row = (title: string, hours: number, checks: string[]) => `<li><b>${esc(title)}</b> ${hours}시간 <span class="muted">완료 조건: ${checks.map(esc).join(' · ')}</span></li>`
    return `<span>${esc(s.why || '일하는 단계로 나눴어요.')}</span>
      <ul>${row(s.first, task.hours - s.hours, s.parts.first)}${row(s.second, s.hours, s.parts.second)}</ul>
      <small class="ai-note">${typed.size ? '직접 적은 칸은 그대로 두었어요. ' : ''}고칠 것이 있으면 고친 뒤에 나눠 주세요. 두 번째 조각은 첫 번째가 끝난 뒤에 시작해요.</small>`
  }
  const box = aiBox(`split|${t.id}|${t.title}|${t.hours}`, {
    wait: '어떻게 나눌지 보고 있어요',
    ask: () => askSplit(task),
    show: fill,
    instead: () => '<p>이름과 시간을 직접 적어서 나눌 수 있어요.</p>',
  })

  const button = h('button', { type: 'button', class: 'btn sm' }, 'AI에게 나눠 달라고 하기')
  button.onclick = async () => {
    button.disabled = true
    await box.run()
    button.disabled = false
  }
  const line = h('div', { class: 'line' })
  line.append(button)
  void aiReady().then((on) => on && form.prepend(line, box.el, parts))
  return form
}
