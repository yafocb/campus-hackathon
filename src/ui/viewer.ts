import { esc, h, pct } from './dom'
import { toast } from './toast'
import type { Round } from '../core/progress'
import { acceptTask, canCancelAccept, cancelAccept, fileOf, REMOVED } from '../state/project'
import { batch, me, memberById, overallProgress, planTask, state, within } from '../state/store'

/**
 * 올린 결과물을 앱 안에서 열어 본다. 그림, 글, PDF는 바로 보여 주고 나머지는 내려받게 한다.
 * 보지도 않고 확인하는 일을 막으려고, 누가 몇 번째 결과물을 열어 봤는지 기억한다.
 */

type Part = 'file' | 'link'

/** 열어 본 것. 저장하지 않아서 새로고침하면 다시 열어 봐야 한다 */
const opened = new Set<string>()
const keyOf = (part: Part, taskId: string, round: number) => [state.current, me().id, taskId, round, part].join('|')

/** 올린 결과물. 파일은 앱 안에서, 링크는 새 탭에서 열고, 메모는 그 자리에 보여 준다 */
export const outputText = (taskId: string, r: Round, round: number): string => {
  const at = `data-task="${taskId}" data-round="${round}"`
  return [
    r.file && `<button class="link result" data-see="file" ${at} aria-haspopup="dialog">📎 ${esc(r.file.name)} <b>열어 보기</b></button>`,
    r.link && `<a class="link result" data-see="link" ${at} href="${esc(r.link)}" target="_blank" rel="noopener noreferrer" title="새 탭에서 열려요">🔗 ${esc(r.link.replace(/^https?:\/\//, '').slice(0, 40))} <b>열어 보기</b></a>`,
    r.memo && `<span>“${esc(r.memo)}”</span>`,
  ].filter((x) => !!x).join(' ')
}

/** outputText의 버튼을 켠다. onOpen은 열어 본 것을 기억한 뒤에 할 일 */
export const bindFiles = (el: HTMLElement, onOpen = () => {}) =>
  el.querySelectorAll<HTMLElement>('[data-see]').forEach((b) => {
    const [part, taskId, round] = [b.dataset.see as Part, b.dataset.task!, Number(b.dataset.round)]
    const seen = () => {
      opened.add(keyOf(part, taskId, round))
      onOpen()
    }
    b.onclick = () => {
      seen()
      if (part === 'file') void openFile(taskId, round, b)
    }
    // 링크는 마우스 가운데 버튼으로도 새 탭에 열린다
    b.onauxclick = (e) => {
      if (part === 'link' && e.button === 1) seen()
    }
  })

/** 화면을 다시 그려서 누르던 버튼이 사라졌을 때, 자판으로 이어서 쓰도록 같은 결과물의 버튼에 초점을 준다 */
const refocus = (taskId: string) => document.querySelector<HTMLElement>(`[data-see][data-task="${taskId}"]`)?.focus({ preventScroll: true })

/** 확인하려면 더 해야 하는 일. 다 했으면 빈 글자. rest는 체크하지 않은 조건의 수 */
export const needText = (taskId: string, rest: number): string => {
  const work = state.plan.works[taskId]
  if (!work) return REMOVED
  const { rounds } = work
  const last = rounds.length - 1
  const shut = (part: Part) => !!rounds[last][part] && !opened.has(keyOf(part, taskId, last))
  if (shut('file') || (shut('link') && !rounds[last].file)) return '결과물을 열어 보면 확인할 수 있어요'
  if (shut('link')) return '링크도 열어 보면 확인할 수 있어요'
  return rest ? `남은 조건 ${rest}개를 체크하면 확인할 수 있어요` : ''
}

/* ---------------- 결과물 창 ---------------- */

const IMAGES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg']
const TEXTS = ['txt', 'md', 'csv', 'json']
/** 긴 글은 화면이 멈추지 않게 앞부분만 보여 준다 */
const TEXT_MAX = 200_000

const sizeText = (n: number): string =>
  n < 1024 ? `${n}B` : n < 1024 ** 2 ? `${Math.round(n / 1024)}KB` : `${(n / 1024 ** 2).toFixed(1)}MB`

const readText = async (file: File): Promise<string> => {
  const bytes = await file.slice(0, TEXT_MAX).arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true })
  } catch {
    // 엑셀에서 저장한 CSV는 한글이 EUC-KR인 경우가 많다
    return new TextDecoder('euc-kr').decode(bytes)
  }
}

const line = (text: string) => h('p', { class: 'muted' }, text)
const CANT = '여기서는 바로 볼 수 없는 파일이에요. 내려받아서 확인해 주세요.'

/** 파일의 내용. urlOf는 창을 닫을 때 치울 주소를 만든다 */
const preview = async (file: File, urlOf: (type: string) => string): Promise<HTMLElement[]> => {
  if (!file.size) return [line('빈 파일이에요.')]
  const ext = file.name.split('.').at(-1)!.toLowerCase()
  if (IMAGES.includes(ext) || file.type.startsWith('image/')) {
    const img = h('img', { src: urlOf(file.type), alt: file.name })
    img.onerror = () => img.replaceWith(line(CANT))
    return [img]
  }
  // 이름만 PDF인 파일은 띄우지 않고, 형식도 정해 주어 앱 안에서 웹 문서로 실행되지 않게 한다
  if ((ext === 'pdf' || file.type === 'application/pdf') && navigator.pdfViewerEnabled && (await file.slice(0, 1024).text()).includes('%PDF-'))
    return [h('iframe', { src: urlOf('application/pdf'), title: file.name })]
  if (TEXTS.includes(ext) || file.type === 'text/plain') {
    const text = h('pre')
    text.textContent = await readText(file)
    return file.size > TEXT_MAX ? [line('길어서 앞부분만 보여요. 전체는 내려받아서 보세요.'), text] : [text]
  }
  return [line(CANT)]
}

/** 파일을 창에 띄운다. Esc나 바깥을 누르면 닫히고, 초점은 눌렀던 버튼으로 돌아간다 */
const openFile = async (taskId: string, round: number, from: HTMLElement) => {
  const r = state.plan.works[taskId].rounds[round]
  const box = h('dialog', { class: 'viewer', closedby: 'any', 'aria-labelledby': 'viewer-name' }, `
    <header><div><h2 id="viewer-name">${esc(r.file!.name)}</h2>
      <p class="muted">${esc(planTask(taskId)?.title ?? '')} · ${esc(memberById(r.by)?.name ?? '')} · ${sizeText(r.file!.size)}</p></div>
      <button class="x" aria-label="닫기">✕</button></header>
    <div class="view" tabindex="0" role="region" aria-label="파일 내용"><p class="muted">여는 중이에요…</p></div>`)
  const urls: string[] = []
  // 3D 공간의 Esc와 이동 키가 뒤에서 함께 눌리지 않게 한다
  const hush = (e: KeyboardEvent) => e.stopPropagation()
  box.querySelector('button')!.onclick = () => box.close()
  box.onclose = () => {
    removeEventListener('keydown', hush, true)
    // 누른 내려받기가 끊기지 않게 조금 뒤에 치운다
    setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 1000)
    box.remove()
    if (from.isConnected) from.focus()
    else refocus(taskId)
  }
  document.body.appendChild(box)
  addEventListener('keydown', hush, true)
  box.showModal()

  const file = await fileOf(taskId, round)
  if (!box.open) return
  const view = box.querySelector('.view')!
  if (!file) return view.replaceChildren(line('이 브라우저에 파일이 남아 있지 않아요. 올린 사람에게 파일을 받아서 봐 주세요.'))
  const urlOf = (type: string) => {
    urls.push(URL.createObjectURL(new Blob([file], { type })))
    return urls.at(-1)!
  }
  view.replaceChildren(...await preview(file, urlOf))
  box.append(h('footer', {}, `<a class="btn sm primary" href="${urlOf('application/octet-stream')}" download="${esc(file.name)}">내려받기</a>`))
}

/* ---------------- 확인하고 되돌리기 ---------------- */

/** 프로젝트 하나를 고치고 진척도가 얼마나 바뀌었는지 돌려준다. 규칙에 어긋나면 까닭을 알리고 빈 글자를 돌려준다 */
const change = (questId: string, act: () => void): string => {
  const rate = () => within(questId, () => pct(overallProgress()))
  const before = rate()
  try {
    batch(() => within(questId, act))
    return `진척도 ${before} → ${rate()}`
  } catch (e) {
    toast(e instanceof Error ? e.message : '다시 시도해 주세요')
    return ''
  }
}

/** 확인을 취소한다. 알림이 떠 있는 동안 다른 프로젝트로 옮겼어도 확인했던 프로젝트에서 취소한다 */
export const undoConfirm = (taskId: string, questId = state.current) => {
  if (!state.quests.some((q) => q.id === questId)) return
  const moved = change(questId, () => cancelAccept(taskId))
  if (!moved) return
  toast(`확인을 취소했어요 · ${moved}`, undefined, taskId)
  if (questId === state.current) refocus(taskId)
}

/** 확인한다. 잘못 눌렀으면 알림에서 바로 되돌릴 수 있다 */
export const confirmResult = (taskId: string, missing: string[]) => {
  const questId = state.current
  const moved = change(questId, () => acceptTask(taskId, missing))
  if (!moved) return
  toast(`확인했어요 · ${moved}`, canCancelAccept(taskId) ? () => undoConfirm(taskId, questId) : undefined, taskId)
  refocus(taskId)
}
