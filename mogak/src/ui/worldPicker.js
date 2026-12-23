import { WORLDS } from '../domain/worlds.js'
import { el, esc } from './dom.js'

export const setWorldColor = (n, e) => n.style.setProperty('--world', e.point)

export const worldPicker = (n, e) => {
  const t = el('div', { class: 'worlds', role: 'group', 'aria-label': '세계관' })
  t.innerHTML = WORLDS.map(
    (
      i,
    ) => `<button type="button" class="world" data-world="${i.id}" aria-pressed="${i.id === n}" title="${esc(i.mood)}">
      <span class="pic w-${i.id}"></span><b>${esc(i.name)}</b><small>${esc(i.place)}</small></button>`,
  ).join('')
  t.querySelectorAll('button').forEach((i) => {
    i.onclick = () => {
      t.querySelectorAll('button').forEach((s) => s.setAttribute('aria-pressed', String(s === i)))
      e(i.dataset.world)
    }
  })
  return t
}
