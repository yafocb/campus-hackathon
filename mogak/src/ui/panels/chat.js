import { memberById, sendChat, state } from '../../state/store.js'
import { clockTime, el, esc } from '../dom.js'

export const chatLog = () => {
  const n = el('div', { class: 'chat-log' })
  for (const e of state.chat) {
    const t = memberById(e.authorId)
    const i = el('div', { class: 'msg' })
    i.innerHTML = `
      <span class="who" style="color:${t?.avatarColor ?? '#fff'}">${esc(t?.name ?? '?')}</span>
      <span>${esc(e.text)}</span>
      <span class="time">${clockTime(e.at)}</span>
    `
    n.appendChild(i)
  }
  queueMicrotask(() => {
    return n.parentElement?.scrollTo(0, n.parentElement.scrollHeight)
  })
  return n
}

export const chatForm = () => {
  const n = el('form', { class: 'chat-input' })
  n.innerHTML =
    '<input placeholder="팀에게 한 마디…" aria-label="팀에게 보낼 말" /><button class="btn sm primary">보내기</button>'
  const e = n.querySelector('input')
  n.onsubmit = (t) => {
    t.preventDefault()
    sendChat(e.value)
  }
  queueMicrotask(() => e.focus())
  return n
}
