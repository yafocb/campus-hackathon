import { aiBox, mayBeWrong } from './aiBox'
import { esc, h } from './dom'
import { copyButton } from './share'
import { aiReady } from '../ai/client'
import { askQuestions, questionsText, type Question, type Source } from '../ai/questions'
import { readFile } from '../ai/readFile'
import type { Round } from '../core/progress'
import { scrub } from '../core/safety'
import { fileOf } from '../state/project'
import { locked, planTask, state } from '../state/store'
import type { Task } from '../state/types'

/**
 * 발표와 관련된 작업에 붙는 칸. 맡은 사람이 아니어도 함께 연습할 수 있게 팀원 모두에게 보인다. 앞 작업의 결과물과 붙여 넣은 대본으로 예상 질문을 받는다.
 * 질문만 먼저 보여 주고, 스스로 답해 본 뒤에 실마리를 열게 한다.
 */

const KINDS = ['script', 'slides', 'talk']

/** 작업마다 적어 둔 대본과, 칸이 열려 있는지. 화면을 다시 그려도 남게 따로 둔다 */
const forms = new Map<string, { script: string; open: boolean }>()

/** 읽을 결과물 하나 */
interface Material {
  title: string
  taskId: string
  round: number
  out: Round
}

/** 이 작업에 올린 것과, 거슬러 올라가며 앞 작업에서 받은 것. 가까운 것부터 */
const materialsOf = (taskId: string): Material[] => {
  const { works } = state.plan
  const ids = [taskId]
  for (const id of ids) for (const a of planTask(id)?.after ?? []) if (!ids.includes(a)) ids.push(a)
  return ids.flatMap((id): Material[] => {
    const w = works[id]
    if (!w?.rounds.length || (id !== taskId && w.status !== 'done')) return []
    return [{ title: planTask(id)!.title, taskId: id, round: w.rounds.length - 1, out: w.rounds.at(-1)! }]
  })
}

const nameOf = ({ title, out }: Material) => out.file?.name ?? `${title} ${out.memo ? '메모' : '링크'}`

interface Answer {
  questions: Question[]
  /** 읽은 것과 읽지 못한 것 */
  read: string[]
  missed: string[]
  /** 펼쳐 둔 질문과 연 실마리 */
  open: Set<string>
}

/** 자료를 하나씩 읽는다. 읽지 못한 것은 까닭을 적고 건너뛴다 */
const gather = async (materials: Material[], script: string) => {
  const sources: Source[] = script ? [{ name: '붙여 넣은 대본', text: scrub(script).text }] : []
  const read: string[] = sources.map((s) => s.name)
  const missed: string[] = []
  // 읽는 동안 다른 프로젝트를 열 수 있어서 파일은 처음에 모두 찾아 둔다
  const files = materials.map((m) => (m.out.file ? fileOf(m.taskId, m.round) : undefined))
  for (const [i, m] of materials.entries()) {
    const { file, memo, link } = m.out
    // 파일 이름에는 이름과 학번이 들어 있기 쉬워서, AI에게는 작업 이름으로 알린다
    const title = scrub(m.title).text
    if (memo) sources.push({ name: `${title} 메모`, text: scrub(memo).text })
    if (memo && !file) read.push(`${m.title} 메모`)
    if (!memo && !file && link) missed.push(`${m.title} (링크 속 내용은 읽지 못해요)`)
    if (!file) continue
    try {
      const saved = await files[i]
      if (!saved) throw new Error('이 브라우저에 파일이 남아 있지 않아요')
      sources.push({ name: title, text: (await readFile(saved)).text })
      read.push(file.name)
    } catch (e) {
      missed.push(`${file.name} (${e instanceof Error ? e.message : '읽지 못했어요'})`)
    }
  }
  return { sources, read, missed }
}

const resultView = (t: Task, r: Answer): HTMLElement => {
  const fold = (id: string, cls: string, title: string, body: string) =>
    `<details class="${cls}" data-fold="${id}" ${r.open.has(id) ? 'open' : ''}><summary>${title}</summary>${body}</details>`
  const from = (x: Question) =>
    x.quote ? `<span class="ai-quote">${esc(x.from)}: “${esc(x.quote)}”</span>` : '<span class="ai-quote">자료에서 이 질문과 맞는 문장은 찾지 못했어요.</span>'
  const el = h('div', { class: 'ai-questions' }, r.questions.length
    ? `<p>질문을 누르고 먼저 소리 내어 답해 보세요. 막히면 실마리를 열어요.</p>
       <ol>${r.questions.map((x, i) => `<li>${fold(`q${i}`, 'ai-q', `<b>${i + 1}. ${esc(x.q)}</b>`, `
         <p class="muted">${esc(x.why)}</p>
         ${fold(`t${i}`, 'ai-tip', '실마리 보기', `<p>${esc(x.tip) || '실마리를 받지 못했어요.'}</p>${from(x)}`)}`)}</li>`).join('')}</ol>`
    : '<p>발표할 내용이 모자라 질문을 만들지 못했어요. 대본이나 발표 내용을 더 넣고 다시 받아 주세요.</p>')
  el.insertAdjacentHTML('beforeend', `<p class="muted small">읽은 자료: ${r.read.map(esc).join(', ')}</p>
    ${r.missed.length ? `<p class="muted small">읽지 못한 자료: ${r.missed.map(esc).join(', ')}</p>` : ''}`)
  el.querySelectorAll<HTMLDetailsElement>('[data-fold]').forEach((d) => (d.ontoggle = () => {
    if (d.open) r.open.add(d.dataset.fold!)
    else r.open.delete(d.dataset.fold!)
  }))
  if (r.questions.length) {
    el.insertAdjacentHTML('beforeend', mayBeWrong)
    el.appendChild(copyButton('질문 복사', () => questionsText(t.title, r.questions)))
  }
  return el
}

/** 작업 줄의 입력 칸 앞에 끼운다. 발표와 관련된 작업이 아니거나 AI를 쓸 수 없으면 아무것도 하지 않는다 */
export const addQuestions = (slot: HTMLElement, t: Task) => {
  const box = questionBox(t)
  if (box) void aiReady().then((on) => on && slot.isConnected && slot.before(box))
}

const questionBox = (t: Task): HTMLElement | null => {
  const task = planTask(t.id)
  const w = state.plan.works[t.id]
  if (!task || !w || locked() || w.status === 'done') return null
  if (task.role !== 'present' && !KINDS.includes(task.kind ?? '')) return null

  const key = `questions/${state.current}/${t.id}`
  const form = forms.get(key) ?? { script: '', open: false }
  forms.set(key, form)
  const materials = materialsOf(t.id)

  const box = aiBox<Answer>(key, {
    wait: '교수님이 되어 자료를 읽고 있어요',
    ask: async () => {
      const { brief } = state.plan
      const { sources, read, missed } = await gather(materials, form.script.trim())
      if (!sources.length) throw new Error(`읽을 수 있는 자료가 없어요. 대본이나 발표 내용을 붙여 넣어 주세요. 읽지 못한 자료: ${missed.join(', ')}`)
      return { questions: await askQuestions(t.title, brief, sources), read, missed, open: new Set<string>() }
    },
    show: (r) => {
      queueMicrotask(() => label())
      return resultView(t, r)
    },
    instead: () => {
      queueMicrotask(() => label())
      return ''
    },
  })

  const wrap = h('div', { class: 'act ai-talk' }, `
    <button type="button" class="btn sm" data-open></button>
    <form class="mini-form">
      <p class="muted">${materials.length ? `함께 읽을 결과물: ${materials.map((m) => esc(nameOf(m))).join(', ')}` : '아직 읽을 결과물이 없어요. 대본이나 발표 내용을 붙여 넣어 주세요.'}</p>
      <textarea name="script" rows="4" maxlength="8000" aria-label="대본이나 발표 내용" placeholder="${materials.length ? '대본이나 발표 내용을 넣으면 더 정확해요. 안 넣어도 돼요' : '대본이나 발표 내용'}">${esc(form.script)}</textarea>
      <div class="line"><button class="btn sm primary">질문 받기</button><span class="muted">연락처와 학번은 가리고 보내요. 이름은 놓칠 수 있으니 지우고 넣어 주세요.</span></div>
      <p class="form-error" role="alert" hidden></p>
    </form>`)
  wrap.appendChild(box.el)

  const button = wrap.querySelector<HTMLButtonElement>('[data-open]')!
  const el = wrap.querySelector('form')!
  const script = wrap.querySelector('textarea')!
  const error = wrap.querySelector<HTMLElement>('.form-error')!
  /** 버튼의 말과 칸이 열린 것을 지금 상태에 맞춘다 */
  const label = () => {
    button.textContent = box.at() === 'done' ? '자료를 바꿔 다시 받기' : 'AI에게 예상 질문 받기'
    button.disabled = box.at() === 'wait'
    button.setAttribute('aria-expanded', String(form.open))
    el.hidden = !form.open
  }
  label()
  button.onclick = () => {
    form.open = !form.open
    label()
    if (form.open) script.focus()
  }
  script.oninput = () => {
    form.script = script.value
    error.hidden = true
  }
  el.onsubmit = (e) => {
    e.preventDefault()
    if (!materials.length && !form.script.trim()) {
      error.textContent = '읽을 자료가 없어요. 대본이나 발표 내용을 붙여 넣거나, 앞 작업의 결과물이 확인된 뒤에 눌러 주세요.'
      error.hidden = false
      return
    }
    form.open = false
    void box.run()
    label()
  }
  return wrap
}
