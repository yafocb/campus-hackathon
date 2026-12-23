import { esc, h, shortDay } from './dom'
import { toast } from './toast'
import { aiReady } from '../ai/client'
import { compare, readerNow, readingNow, startReading, stopWaiting, useList, type List, type Reader } from '../ai/reading'
import { withoutOrders } from '../core/brief'
import prompt from '../core/prompt.json'
import { emit, go, state } from '../state/store'

/**
 * AI가 안내문을 읽는 동안과 읽은 뒤의 화면.
 * 누가 뽑은 목록인지 늘 밝히고, 두 목록이 다 있으면 견주고 바꿀 수 있게 한다.
 */

const NAMES: Record<Reader, [name: string, picked: string]> = { ai: ['AI', 'AI가 뽑은'], rules: ['규칙', '규칙으로 뽑은'] }

/** 견주는 칸을 펼쳐 두었는지. 목록을 바꿔도 닫히지 않게 */
let open = false
/** 화면에 떠 있는 한 줄을 그 자리에서 고친다. 보던 화면의 입력 칸을 건드리지 않으려는 것이다 */
let redraw = () => {}

/** 할 일 화면으로 간다. 처음 읽는 안내문이면 AI에게도 묻고, AI를 쓸 수 없으면 규칙으로 뽑은 것을 바로 보여 준다 */
export const openBrief = async (fresh: boolean) => {
  const on = fresh && (await aiReady())
  // 기다리는 사이 다른 화면으로 갔으면 묻지도 않고 끌고 오지도 않는다
  if (state.screen !== 'landing') return
  if (on) void askReader()
  go('brief')
}

/** AI에게 묻고, 답이 오면 화면을 고친다 */
const askReader = async () => {
  const id = state.current
  const waited = await startReading()
  if (state.screen !== 'brief' || state.current !== id) return
  if (waited) {
    emit()
    document.querySelector<HTMLElement>('.step h2')?.focus()
    return
  }
  redraw()
  if (readingNow()?.ai) toast('AI도 안내문을 다 읽었어요. 첫 쪽에서 견줘 볼 수 있어요.')
}

/** AI의 답을 기다리는 화면. 무엇을 보냈는지 그대로 보여 준다. 기다리는 중이 아니면 null */
export const waitView = (): HTMLElement | null => {
  if (!readingNow()?.waiting) return null
  const lines = withoutOrders(state.plan.brief).split('\n').map((l) => l.trim()).filter((l) => !!l)
  const shown = lines.slice(0, 9)
  const root = h('div', { class: 'overlay' }, `
    <section class="card sheet step ai-wait">
      <h2 tabindex="-1">AI가 안내문을 읽고 있어요</h2>
      <p class="lede">할 일, 날짜, 제출 조건을 찾고 있어요. 이름과 연락처는 가리고 보냈어요.</p>
      <ul class="ai-lines" style="--n:${shown.length}">${shown.map((l, i) => `<li style="--i:${i}">${esc(l)}</li>`).join('')}</ul>
      ${lines.length > shown.length ? `<p class="muted small">그 아래 ${lines.length - shown.length}줄도 함께 읽어요.</p>` : ''}
      <div class="foot">
        <button class="btn ghost" id="back">← 안내문 고치기</button>
        <button class="btn" id="now">기다리지 않고 바로 보기</button>
      </div>
    </section>`)
  root.querySelector<HTMLButtonElement>('#back')!.onclick = () => go('landing')
  root.querySelector<HTMLButtonElement>('#now')!.onclick = () => {
    stopWaiting()
    emit()
  }
  queueMicrotask(() => root.querySelector('h2')!.focus())
  return root
}

const finalOf = (list: List): string => {
  const due = list.dates.find((d) => d.kind === 'final')
  return due?.day ? shortDay(due.day) : '못 찾음'
}

/** 두 목록이 무엇이 다른지. 버튼으로 쓰는 목록을 바꾼다 */
const compareBox = (ai: List, rules: List): string => {
  const { same, onlyA, onlyB } = compare(ai.found, rules.found)
  const row = (name: string, text: string) => `<div><dt>${name}</dt><dd>${text}</dd></div>`
  const both = (of: (l: List) => string) => (of(ai) === of(rules) ? `둘 다 ${of(ai)}` : `AI ${of(ai)} · 규칙 ${of(rules)}`)
  return `<div class="reader-more">
    <div class="switch" role="group" aria-label="쓸 목록 고르기">${(['ai', 'rules'] as const).map((who) =>
      `<button data-use="${who}" aria-pressed="${readerNow() === who}">${NAMES[who][1]} ${{ ai, rules }[who].found.length}개</button>`).join('')}</div>
    <dl>
      ${row('AI만 찾은 일', onlyA.map(esc).join(', ') || '없음')}
      ${row('규칙만 찾은 일', onlyB.map(esc).join(', ') || '없음')}
      ${row('둘 다 찾은 일', `${same}개`)}
      ${row('제출 조건', both((l) => `${l.plan.terms.length}개`))}
      ${row('최종 제출', both(finalOf))}
    </dl>
    <p class="muted">목록을 바꾸면 날짜와 제출 조건도 함께 바뀌어요. 고친 내용은 목록마다 따로 남아요.</p>
  </div>`
}

/** 누가 뽑은 목록인지 알려 주는 한 줄. changed는 목록을 바꾼 뒤 나머지 화면을 다시 그리는 일 */
export const readerBox = (changed: () => void): HTMLElement => {
  const box = h('div', { class: 'reader' })
  let canAsk = false

  const draw = () => {
    const now = readerNow()
    const r = readingNow()
    const more = r?.asking ? 'AI가 아직 읽고 있어요. 다 읽으면 알려 드릴게요.' : (r?.error ?? '')
    box.innerHTML = `
      <div class="reader-line">
        <span class="pill">${NAMES[now][0]}</span>
        <span class="grow"><b>${now === 'ai' ? 'AI가 읽고 뽑았어요' : '정해진 규칙으로 뽑았어요'}</b>${now === 'ai' ? ' · 안내문에 없는 추정은 표시했어요' : more && ` · ${esc(more)}`}</span>
        ${r?.ai
          ? `<button class="link" data-more aria-expanded="${open}">${NAMES[now === 'ai' ? 'rules' : 'ai'][1]} 것과 견주기</button>`
          : canAsk && !r?.asking ? `<button class="link" data-ask>${r?.error ? 'AI에게 다시 묻기' : 'AI에게도 묻기'}</button>` : ''}
      </div>
      ${r?.ai && open ? compareBox(r.ai, r.rules) : ''}`

    box.querySelector<HTMLButtonElement>('[data-more]')?.addEventListener('click', () => {
      open = !open
      draw()
      box.querySelector<HTMLElement>('[data-more]')!.focus()
    })
    box.querySelector<HTMLButtonElement>('[data-ask]')?.addEventListener('click', () => {
      void askReader()
      emit()
    })
    box.querySelectorAll<HTMLButtonElement>('[data-use]').forEach((b) => (b.onclick = () => {
      const who = b.dataset.use as Reader
      useList(who)
      changed()
      document.querySelector<HTMLElement>(`[data-use=${who}]`)?.focus()
    }))
  }

  redraw = draw
  draw()
  void aiReady().then((on) => {
    canAsk = on && state.plan.brief.length <= prompt.limits.brief
    if (canAsk && !readingNow()?.ai) draw()
  })
  return box
}
