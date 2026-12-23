import { h } from './dom'

/**
 * 누른 결과를 잠깐 알려 주는 한 줄. 화면을 다시 그려도 사라지지 않게 #app 밖에 둔다.
 * 화면을 읽어 주는 프로그램도 읽는다. undo를 넘기면 되돌리는 버튼이 함께 뜬다.
 */
const box = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' })
let timer = 0

export const toast = (text: string, undo?: () => void): void => {
  if (!box.isConnected) document.body.appendChild(box)
  const row = h('div', { class: 'toast' }, '<span></span>')
  row.querySelector('span')!.textContent = text
  if (undo) {
    const b = h('button', { class: 'link' }, '되돌리기')
    b.onclick = () => {
      row.remove()
      undo()
    }
    row.appendChild(b)
  }
  box.replaceChildren(row)
  clearTimeout(timer)
  timer = window.setTimeout(() => row.remove(), undo ? 7000 : 4000)
}
