import { el, esc } from './dom.js'

/** 되돌릴 수 없는 일을 하기 전에 묻는 창. ESC 나 바깥을 누르면 취소한다. */
export const ask = (question: string, yes: string): Promise<boolean> =>
  new Promise((done) => {
    const before = document.activeElement as HTMLElement | null
    const box = el(
      'div',
      { class: 'ask-back' },
      `<div class="card ask-box" role="alertdialog" aria-modal="true" aria-label="확인"><p>${esc(question)}</p>
        <div class="row"><button class="btn ghost" data-no>취소</button><button class="btn primary" data-yes>${esc(yes)}</button></div></div>`,
    ) as HTMLElement
    const close = (answer: boolean) => {
      removeEventListener('keydown', key, true)
      box.remove()
      before?.focus?.()
      done(answer)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      close(false)
    }
    addEventListener('keydown', key, true)
    box.onclick = (e) => {
      const t = e.target as HTMLElement
      if (t === box || t.closest('[data-no]')) close(false)
      else if (t.closest('[data-yes]')) close(true)
    }
    document.body.appendChild(box)
    box.querySelector<HTMLElement>('[data-no]')!.focus()
  })
