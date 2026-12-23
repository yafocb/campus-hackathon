import { addMaterial, addStageCheck, extras, removeStageCheck, saveScript, setStageLink, setStageMinutes, toggleStageCheck } from '../../state/extras.ts'
import { allTasks, isLocked, state } from '../../state/store.js'
import { el, esc } from '../dom.js'
import { downloadFile, taskCard } from '../panels/tasks.js'
import { addForm, nameOf, note, section, uploadButton, wire, type Task } from './parts.ts'

const DECK = /\.(pptx?|pdf|key|odp)$/i
/** 발표할 때 1분에 읽는 글자 수 (띄어쓰기 빼고) */
const PER_MINUTE = 300

/** 연습 시계. 화면을 다시 그려도 이어진다 */
let startedAt = 0

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`

const practice = (minutes: number) => {
  const box = el('div', { class: 'practice' }, '<output class="mono" aria-live="off">0:00</output><span class="muted small"></span><button class="btn sm" type="button"></button>') as HTMLElement
  const out = box.querySelector('output')!
  const say = box.querySelector('span')!
  const button = box.querySelector('button')!
  const draw = () => {
    const ms = startedAt ? Date.now() - startedAt : 0
    const over = ms > minutes * 60000
    out.textContent = clock(ms)
    out.classList.toggle('late', over)
    say.textContent = !startedAt ? `목표 ${minutes}분` : over ? `목표보다 ${clock(ms - minutes * 60000)} 넘었어요` : `${clock(minutes * 60000 - ms)} 남았어요`
    button.textContent = startedAt ? '멈추기' : '연습 시작'
  }
  const tick = () => {
    if (!box.isConnected || !startedAt) return
    draw()
    setTimeout(tick, 250)
  }
  button.onclick = () => {
    if (startedAt) {
      const took = clock(Date.now() - startedAt)
      startedAt = 0
      draw()
      say.textContent = `이번 연습 ${took} · 목표 ${minutes}분`
    } else {
      startedAt = Date.now()
      tick()
    }
  }
  draw()
  setTimeout(tick)
  return box
}

/** 발표 공간: 발표 자료, 대본, 연습, 체크리스트 */
export const stageView = () => {
  const root = el('div') as HTMLElement
  const { stage, materials } = extras()
  const open = !isLocked()

  const roles = new Map((state.plan.tasks as { id: string; role: string }[]).map((t) => [t.id, t.role]))
  const work = (allTasks() as Task[]).filter((t) => ['deck', 'present'].includes(roles.get(t.id) ?? ''))
  if (work.length) {
    const box = section('발표 업무', work.length)
    for (const t of work) box.append(taskCard(t))
    root.append(box)
  }

  const decks = [
    ...(state.files as { id: string; name: string; byId: string; size: string }[]).map((f) => ({ id: f.id, name: f.name, by: f.byId, size: f.size })),
    ...materials,
  ].filter((f) => DECK.test(f.name))
  const deck = section('발표 자료', decks.length)
  const list = el('ul', { class: 'store' }, decks.map((f) => `<li><button class="link" data-get="${f.id}">${esc(f.name)}</button><span class="owner">${nameOf(f.by)} · ${esc(f.size)}</span></li>`).join('')) as HTMLElement
  wire(list, 'get', downloadFile)
  deck.append(decks.length ? list : note('PPT나 PDF를 올리면 여기에서 바로 열 수 있어요.'))
  if (stage.link) deck.append(el('p', {}, `<a class="link" href="${esc(stage.link)}" target="_blank" rel="noopener noreferrer">온라인 발표 자료 열기</a>`))
  if (open) {
    const form = el('form', { class: 'add-row link-row' }) as HTMLFormElement
    form.innerHTML = `<input name="url" maxlength="600" placeholder="온라인 발표 자료 주소 (https://)" aria-label="온라인 발표 자료 주소" inputmode="url" autocomplete="off" data-focus="deck" value="${esc(stage.link)}" /><button class="btn sm">저장</button><p class="form-error" role="alert" hidden>https:// 로 시작하는 주소를 넣어 주세요.</p>`
    form.onsubmit = (e) => {
      e.preventDefault()
      form.querySelector<HTMLElement>('.form-error')!.hidden = setStageLink(String(new FormData(form).get('url')))
    }
    deck.append(uploadButton('발표 파일 올리기', addMaterial, '.ppt,.pptx,.pdf,.key,.odp'), form)
  }
  root.append(deck)

  const script = section('대본', null)
  const text = el('textarea', { rows: '8', 'data-focus': 'script', placeholder: '발표할 말을 적으면 바로 저장돼요', 'aria-label': '발표 대본' }) as HTMLTextAreaElement
  text.value = stage.script
  text.readOnly = !open
  const count = note('')
  const measure = () => {
    const letters = text.value.replace(/\s/g, '').length
    const minutes = Math.round(letters / PER_MINUTE)
    count.textContent = letters
      ? `${letters}자 · 읽는 데 ${minutes ? `약 ${minutes}분` : '1분 안쪽'} (1분에 ${PER_MINUTE}자로 계산)`
      : `1분에 ${PER_MINUTE}자 정도로 잡으면 맞아요.`
  }
  text.oninput = () => {
    saveScript(text.value)
    measure()
  }
  measure()
  script.append(text, count)
  root.append(script)

  const run = section('발표 연습', null)
  if (open) {
    const goal = el('label', { class: 'goal' }, `발표 시간 <input type="number" min="1" max="60" value="${stage.minutes}" aria-label="발표 시간(분)" /> 분`) as HTMLElement
    const input = goal.querySelector('input')!
    input.onchange = () => setStageMinutes(Number(input.value))
    run.append(goal)
  }
  run.append(practice(stage.minutes))
  root.append(run)

  const checks = section('체크리스트', `${stage.checks.filter((c) => c.done).length}/${stage.checks.length}`)
  const items = el(
    'ul',
    { class: 'checks-list' },
    stage.checks.map((c) => `<li><label><input type="checkbox" data-done="${c.id}" ${c.done ? 'checked' : ''} ${open ? '' : 'disabled'} /><span>${esc(c.text)}</span></label>${open ? `<button class="x" data-drop="${c.id}" aria-label="지우기">✕</button>` : ''}</li>`).join(''),
  ) as HTMLElement
  wire(items, 'done', toggleStageCheck)
  wire(items, 'drop', removeStageCheck)
  checks.append(items)
  if (open) checks.append(addForm('check', '확인할 것', '추가', addStageCheck, 100))
  root.append(checks)
  return root
}
