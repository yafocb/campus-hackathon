import { esc, h } from './dom'
import { WORLDS, type World, type WorldId } from '../core/worlds'

/** 이 화면의 장소 이름을 세계관의 포인트 색으로. 버튼과 막대는 UI 시안대로 늘 민트색이다 */
export const paint = (el: HTMLElement, w: World): void => el.style.setProperty('--world', w.point)

/** 컨셉 그림을 보고 세계관을 고른다 */
export const worldPicker = (current: WorldId, pick: (id: WorldId) => void): HTMLElement => {
  const box = h('div', { class: 'worlds', role: 'group', 'aria-label': '세계관' })
  box.innerHTML = WORLDS.map(
    (w) => `<button type="button" class="world" data-world="${w.id}" aria-pressed="${w.id === current}" title="${esc(w.mood)}">
      <span class="pic w-${w.id}"></span><b>${esc(w.name)}</b><small>${esc(w.place)}</small></button>`,
  ).join('')
  box.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = () => {
      box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
      pick(b.dataset.world as WorldId)
    }
  })
  return box
}
