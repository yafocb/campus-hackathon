import { addAgenda, addDecision, closeMeeting, extras, removeAgenda, removeDecision, saveDraft, toggleAgenda } from '../../state/extras.ts'
import { addTask, dueDay, isLocked, state } from '../../state/store.js'
import { el, esc } from '../dom.js'
import { addForm, nameOf, note, section, timeText, wire, type Person } from './parts.ts'

/** 결정한 일을 바로 업무로 만든다 */
const followUp = () => {
  const subs = (state.project.topics as { title: string; subs: { id: string; title: string }[] }[]).flatMap((t) => t.subs.map((s) => ({ id: s.id, title: t.title === s.title ? s.title : `${t.title} › ${s.title}` })))
  if (!subs.length) return note('작업을 담을 소주제가 없어요. 전체 작업에서 먼저 만들어 주세요.')
  const form = el('form', { class: 'follow' }) as HTMLFormElement
  form.innerHTML = `
    <input name="title" maxlength="80" required data-focus="follow" placeholder="할 일" aria-label="후속 업무" autocomplete="off" />
    <select name="sub" aria-label="소주제">${subs.map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join('')}</select>
    <select name="to" aria-label="담당자"><option value="">담당 자동 (가장 여유 있는 사람)</option>${(state.members as Person[]).map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
    <label>목표일 <input type="date" name="day" value="${dueDay()}" /></label>
    <label>예상 시간 <input type="number" name="hours" min="0.5" max="40" step="0.5" value="2" /></label>
    <button class="btn sm primary">업무로 만들기</button>`
  form.onsubmit = (e) => {
    e.preventDefault()
    const v = new FormData(form)
    form.reset()
    addTask(String(v.get('sub')), String(v.get('title')), { to: String(v.get('to')), day: String(v.get('day')), hours: Number(v.get('hours')) })
  }
  return form
}

/** 회의 테이블: 안건, 회의록, 결정 사항, 후속 업무 */
export const meetingView = () => {
  const root = el('div') as HTMLElement
  const e = extras()
  const open = !isLocked()
  let clearMemo = () => {}

  const agenda = section('안건', e.agenda.length)
  const items = el(
    'ul',
    { class: 'checks-list' },
    e.agenda.map((a) => `<li><label><input type="checkbox" data-done="${a.id}" ${a.done ? 'checked' : ''} ${open ? '' : 'disabled'} /><span>${esc(a.text)}</span></label><span class="owner">${nameOf(a.by)}</span>${open ? `<button class="x" data-drop="${a.id}" aria-label="안건 지우기">✕</button>` : ''}</li>`).join(''),
  ) as HTMLElement
  wire(items, 'done', toggleAgenda)
  wire(items, 'drop', removeAgenda)
  agenda.append(e.agenda.length ? items : note('올라온 안건이 없어요.'))
  if (open) agenda.append(addForm('agenda', '이야기할 안건', '추가', addAgenda, 120))
  root.append(agenda)

  if (open) {
    const memo = section('회의 메모', null)
    const text = el('textarea', { rows: '5', 'data-focus': 'memo', placeholder: '이야기한 내용을 적으면 바로 저장돼요', 'aria-label': '회의 메모' }) as HTMLTextAreaElement
    text.value = e.draft
    text.oninput = () => saveDraft(text.value)
    memo.append(text)
    root.append(memo)
    clearMemo = () => (text.value = '')
  }

  const decided = section('결정 사항', e.decisions.length)
  const list = el(
    'ul',
    { class: 'notes' },
    e.decisions.map((d) => `<li><p>${esc(d.text)}</p><span class="owner">${nameOf(d.by)}</span>${open ? `<button class="x" data-drop="${d.id}" aria-label="결정 지우기">✕</button>` : ''}</li>`).join(''),
  ) as HTMLElement
  wire(list, 'drop', removeDecision)
  if (e.decisions.length) decided.append(list)
  if (open) decided.append(addForm('decision', '정한 내용', '추가', addDecision))
  else if (!e.decisions.length) decided.append(note('정한 내용이 없어요.'))
  root.append(decided)

  if (open) {
    root.append(section('후속 업무', null, followUp()))
    const ready = !!(e.draft.trim() || e.decisions.length || e.agenda.some((a) => a.done))
    const done = el('button', { class: 'btn primary wide', type: 'button' }, '회의 마치고 회의록 남기기') as HTMLButtonElement
    done.onclick = () => {
      if (extras().draft.trim() || ready) {
        clearMemo()
        closeMeeting()
      } else done.nextElementSibling?.removeAttribute('hidden')
    }
    const why = note('메모나 결정 사항을 적거나 다룬 안건에 표시하면 회의록을 남길 수 있어요.')
    why.hidden = true
    root.append(done, why)
  }

  const past = section('지난 회의록', e.minutes.length)
  for (const m of e.minutes) {
    const box = el('details', { class: 'minute' }) as HTMLDetailsElement
    box.innerHTML = `<summary><b>${timeText(m.at)}</b><span class="muted">${nameOf(m.by)} 정리 · 결정 ${m.decisions.length}개</span></summary>
      ${m.agenda.length ? `<h5>다룬 안건</h5><ul>${m.agenda.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${m.decisions.length ? `<h5>결정 사항</h5><ul>${m.decisions.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${m.text ? `<h5>메모</h5><p class="pre">${esc(m.text)}</p>` : ''}`
    past.append(box)
  }
  if (!e.minutes.length) past.append(note('남긴 회의록이 없어요.'))
  root.append(past)
  return root
}
