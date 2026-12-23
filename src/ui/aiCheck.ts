import { esc, h } from './dom'
import { aiReady, askCheck } from '../ai/client'
import type { Look } from '../core/check'
import type { Round } from '../core/progress'
import prompt from '../core/prompt.json'
import { checks, fileOf } from '../state/project'
import { planTask, state } from '../state/store'

/**
 * 확인하는 사람을 돕는 AI. 결과물을 먼저 살펴보고 조건마다 무엇이 보이는지 적어 준다.
 * 체크는 하지 않는다. 진척도는 사람이 확인해야만 오른다.
 */

const { limits } = prompt

/** 완료 표시(✓)와 헷갈리지 않게 O와 X를 쓰고, 뜻을 늘 말로 함께 적는다 */
const WORDS: Record<Look['found'], [sign: string, word: string]> = {
  yes: ['O', '보여요'],
  no: ['X', '안 보여요'],
  unsure: ['?', '알 수 없어요'],
}

interface Check {
  asking: boolean
  /** 조건과 AI가 본 것. 답을 읽지 못한 조건은 비어 있다 */
  list: [condition: string, look: Look | undefined][]
  /** 무엇을 읽었고 무엇을 읽지 못했는지 */
  seen: string
  error: string
  /** 다시 물어도 소용없는지 */
  off: boolean
}

/** 결과물(프로젝트/작업/몇 번째)마다 하나. 화면을 다시 그려도 남고, 새로 올리면 새로 묻는다 */
const checked = new Map<string, Check>()

const TEXT_FILE = /\.(txt|md|csv|json)$/i

const TOO_LONG = `${limits.file.toLocaleString()}자가 넘는 글`

/** 열어 보지 않아도 아는, 파일을 읽을 수 없는 까닭. 한글은 한 글자가 3바이트다 */
const cannotRead = (file: NonNullable<Round['file']>): string =>
  !TEXT_FILE.test(file.name) ? 'AI가 읽을 수 없는 형식' : file.size > limits.file * 3 ? TOO_LONG : ''

/** 한글 엑셀에서 저장한 csv는 UTF-8이 아닐 수 있다 */
const textIn = async (file: File): Promise<string> => {
  const bytes = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('euc-kr').decode(bytes)
  }
}

/** 올린 파일의 글. 읽지 못했으면 no에 그 까닭을 담는다 */
const readFile = async (taskId: string, round: number, file: Round['file']): Promise<{ text: string; no: string }> => {
  if (!file) return { text: '', no: '' }
  const stored = cannotRead(file) ? undefined : await fileOf(taskId, round)
  const text = stored ? await textIn(stored) : ''
  const no = cannotRead(file) || (!stored ? '이 브라우저에 없는 파일' : !text.trim() ? '내용이 없는 파일' : text.length > limits.file ? TOO_LONG : '')
  return { text: no ? '' : text, no }
}

const askAbout = async (taskId: string, key: string) => {
  const { rounds } = state.plan.works[taskId]
  const { memo, link, file } = rounds.at(-1)!
  const { title } = planTask(taskId)!
  const all = checks(taskId)
  const conditions = all.slice(0, limits.conditions)
  const c: Check = { asking: true, list: [], seen: '', error: '', off: false }
  checked.set(key, c)
  redraw(key)
  try {
    const { text, no } = await readFile(taskId, rounds.length - 1, file)
    if (!memo && !link && !text) throw new Error(`파일을 읽지 못했어요 (${no}).`)
    // 파일 이름에는 사람 이름이 자주 들어가서, 종류만 알려 준다
    const looks = await askCheck({ title, conditions, memo, link, ...(text && { file: { name: `결과물.${file!.name.split('.').at(-1)!.toLowerCase()}`, text } }) })
    c.list = conditions.map((name, i) => [name, looks[i]])
    c.seen = [
      `AI가 읽은 것: ${[memo && '메모', text && '파일 내용', link && '링크 주소'].filter((x) => !!x).join(', ')}.`,
      link && '링크 안의 내용은 열어 보지 않았어요.',
      no && `파일은 읽지 못했어요 (${no}).`,
      all.length > conditions.length && `조건이 많아서 앞의 ${conditions.length}개만 살펴봤어요.`,
    ].filter((x) => !!x).join(' ')
  } catch (e) {
    c.error = (e as Error).message
    c.off = !(await aiReady())
  }
  c.asking = false
  redraw(key)
}

/** 떠 있는 칸만 그 자리에서 고친다. 화면을 통째로 다시 그리면 사람이 해 둔 체크가 지워진다 */
const redraw = (key: string) =>
  document.querySelectorAll<HTMLElement>('.ai-check').forEach((box) => {
    if (box.dataset.key === key) draw(box, box.dataset.task!, key)
  })

const resultOf = (c: Check): string => `
  <div class="ai-look">
    <p class="ai-look-top"><b>AI가 먼저 살펴봤어요</b> <span>참고만 해 주세요. 확인은 사람이 해요.</span></p>
    <ul>${c.list.map(([name, look]) => {
      const { found, why } = look ?? { found: 'unsure', why: '이 조건은 AI의 답을 읽지 못했어요.' }
      const [sign, word] = WORDS[found]
      return `<li class="${found}"><i aria-hidden="true">${sign}</i><span>${esc(name)}<small><b>${word}</b> · ${esc(why)}</small></span></li>`
    }).join('')}</ul>
    <p class="muted">${esc(c.seen)}</p>
  </div>`

const draw = (box: HTMLElement, taskId: string, key: string) => {
  const c = checked.get(key)
  const { memo, link, file } = state.plan.works[taskId].rounds.at(-1)!
  const no = file && !memo && !link ? cannotRead(file) : ''
  box.innerHTML = c?.asking
    ? '<i class="ai-busy"></i><span class="grow">AI가 결과물을 살펴보고 있어요. 기다리지 않고 먼저 확인해도 돼요.</span>'
    : c?.list.length
      ? resultOf(c)
      : no
        ? `<span class="muted">이 파일은 AI가 미리 살펴보지 못해요 (${no}). 메모나 짧은 글 파일(txt, md, csv, json)이 있으면 할 수 있어요.</span>`
        : `${c?.off ? '' : `<button class="btn sm" data-ask>AI에게 ${c?.error ? '다시 물어보기' : '먼저 살펴보게 하기'}</button>`}
           <span class="${c?.error ? 'amber' : 'muted'}">${c?.error ? `${esc(c.error)} 직접 확인해 주세요.` : '메모와 짧은 글 파일을 읽어요. 이름과 연락처는 가리고 보내요.'}</span>`
  box.querySelector<HTMLButtonElement>('[data-ask]')?.addEventListener('click', () => {
    void askAbout(taskId, key)
    box.focus({ preventScroll: true })
  })
}

/** 확인할 조건 위에 칸을 하나 끼운다. 확인할 차례가 아니거나 AI를 쓸 수 없으면 아무것도 하지 않는다 */
export const addAiCheck = (row: HTMLElement, taskId: string) => {
  const list = row.querySelector('.checklist')
  if (!list) return
  const key = `${state.current}/${taskId}/${state.plan.works[taskId].rounds.length}`
  void aiReady().then((on) => {
    // 답을 듣는 사이 다른 화면으로 갔으면 그릴 자리가 없다
    if (!on || !list.isConnected) return
    const box = h('div', { class: 'act ai-check', role: 'status', tabindex: '-1', 'data-key': key, 'data-task': taskId })
    draw(box, taskId, key)
    list.before(box)
  })
}
