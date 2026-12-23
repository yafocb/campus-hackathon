import { esc, h } from './dom'

/**
 * AI에게 묻고 답을 보여 주는 칸. 기다림, 답, 실패를 어디서나 같은 모양으로 보여 준다.
 * 화면을 다시 그려도 묻던 것과 받은 답이 남아 있게, 칸마다 이름(key)을 붙여 따로 들고 있는다.
 */
interface Kept {
  at: 'wait' | 'done' | 'fail'
  /** 받은 답. 다시 물었다가 실패하면 앞서 받은 것이 남아 있다 */
  answer?: unknown
  why?: string
}

const kept = new Map<string, Kept>()
/** 지금 화면에 있는 칸을 다시 그리는 일 */
const live = new Map<string, () => void>()

export interface AiBoxOptions<T> {
  /** 기다리는 동안 보여 줄 말. 예: '안내문을 읽고 있어요' */
  wait: string
  ask: () => Promise<T>
  /** 답을 그린다. 글자는 HTML로 보므로 AI가 준 글은 esc()를 거친다 */
  show: (answer: T) => Node | string
  /** 답을 못 받았을 때 이유 아래에 대신 보여 줄 것 */
  instead?: () => Node | string
}

export interface AiBox {
  el: HTMLElement
  /** 묻는다. 이미 묻는 중이면 그대로 둔다 */
  run: () => Promise<void>
  /** 묻는 중인지, 답이 있는지. 아직 안 물었으면 undefined */
  at: () => Kept['at'] | undefined
}

export const aiBox = <T>(key: string, o: AiBoxOptions<T>): AiBox => {
  const el = h('div', { class: 'ai', role: 'status' })

  const run = async () => {
    const before = kept.get(key)
    if (before?.at === 'wait') return
    kept.set(key, { at: 'wait' })
    live.get(key)?.()
    try {
      kept.set(key, { at: 'done', answer: await o.ask() })
    } catch (e) {
      kept.set(key, { at: 'fail', why: e instanceof Error ? e.message : '다시 시도해 주세요', answer: before?.answer })
    }
    live.get(key)?.()
  }

  const put = (...parts: (Node | string)[]) => {
    el.innerHTML = '<b class="ai-mark">AI</b>'
    for (const p of parts) {
      if (p instanceof Node) el.append(p)
      else el.insertAdjacentHTML('beforeend', p)
    }
  }
  const draw = () => {
    const k = kept.get(key)
    el.hidden = !k
    if (!k) return
    el.dataset.at = k.at
    if (k.at === 'wait') put(`<i class="ai-busy"></i> <span>${esc(o.wait)}…</span>`)
    else if (k.at === 'done') put(o.show(k.answer as T))
    else {
      const old = k.answer !== undefined
      put(
        `<span>${esc(k.why ?? '')}</span> <button type="button" class="link">다시 묻기</button>${old ? '<p class="ai-old">앞서 받은 답은 그대로 두었어요.</p>' : ''}`,
        ...(old ? [o.show(k.answer as T)] : o.instead ? [o.instead()] : []),
      )
      el.querySelector('button')!.onclick = () => void run()
    }
  }
  live.set(key, draw)
  draw()
  return { el, run, at: () => kept.get(key)?.at }
}

/** 받은 답을 잊는다. 자료가 바뀌어 다시 물어야 할 때 쓴다 */
export const forget = (key: string) => {
  kept.delete(key)
  live.get(key)?.()
}

/** AI가 틀릴 수 있다는 말. 결과 끝에 붙인다 */
export const mayBeWrong = '<small class="ai-note">AI가 틀릴 수 있어요. 꼭 직접 확인해 주세요.</small>'
