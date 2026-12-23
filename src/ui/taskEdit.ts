import { esc, h } from './dom'
import { toast } from './toast'
import { miniForm } from './votes'
import type { Edit } from '../core/vote'
import { canEditNow, checks, editTask } from '../state/project'
import { me, planTask, state } from '../state/store'

/**
 * 시작한 뒤에 작업의 이름, 시간, 완료 조건을 고치는 칸.
 * 담당자가 이름만 바꾸면 바로 고치고, 나머지는 이유를 받아 팀에 제안한다. 지금 어느 쪽인지는 버튼의 말로 알려 준다.
 */
export const editForm = (taskId: string): HTMLFormElement => {
  const t = planTask(taskId)!
  const mine = state.plan.works[taskId].doer === me().id
  const given = checks(taskId).filter((c) => !t.doneWhen.includes(c))
  const row = (text = '') =>
    h('li', { class: 'line' }, `<input name="cond" maxlength="80" value="${esc(text)}" aria-label="완료 조건" /><button type="button" class="x" aria-label="이 조건 빼기">✕</button>`)
  const read = (): Edit => {
    const d = new FormData(form)
    return { kind: 'edit', taskId, title: String(d.get('title')), hours: Number(d.get('hours')), doneWhen: d.getAll('cond').map(String) }
  }

  const form = miniForm(
    `<div class="line"><input name="title" maxlength="60" value="${esc(t.title)}" aria-label="고칠 이름" required />
       <label class="hours"><input type="number" name="hours" min="1" max="20" value="${t.hours}" aria-label="고칠 시간" required /> 시간</label></div>
     <fieldset class="conds"><legend>완료 조건</legend><ul></ul>
       <button type="button" class="link" data-more>+ 조건 추가</button></fieldset>
     ${given.length ? `<p class="muted">안내문에 있는 조건은 그대로 남아요: ${given.map(esc).join(' · ')}</p>` : ''}
     <p class="muted">${mine ? '이름만 고치면 바로 바뀌고, 시간이나 완료 조건은 팀원 과반이 찬성해야' : '팀원 과반이 찬성하면'} 바뀌어요. 시간이 바뀌면 점수도 같은 비율로 바뀌어요.</p>
     <div class="line"><input name="why" maxlength="100" placeholder="이유를 적어 주세요" aria-label="이유" /><button class="btn sm primary"></button></div>`,
    (d) => {
      const now = canEditNow(read())
      editTask(read(), String(d.get('why')))
      if (now) toast('작업 이름을 바꿨어요')
    },
  )

  const list = form.querySelector('ul')!
  const more = form.querySelector<HTMLButtonElement>('[data-more]')!
  /** 팀에 물어야 할 때만 이유를 묻는다 */
  const check = () => {
    const now = canEditNow(read())
    form.querySelector<HTMLInputElement>('[name=why]')!.hidden = now
    form.querySelector('.btn')!.textContent = now ? '바로 고치기' : '팀에 제안하기'
  }
  const add = (text?: string): HTMLLIElement => {
    const li = row(text)
    li.querySelector('button')!.onclick = () => {
      const near = (li.nextElementSibling ?? li.previousElementSibling)?.querySelector('input') ?? more
      li.remove()
      near.focus()
      check()
    }
    list.appendChild(li)
    return li
  }
  t.doneWhen.forEach(add)
  more.onclick = () => add().querySelector('input')!.focus()
  form.oninput = check
  check()
  return form
}
