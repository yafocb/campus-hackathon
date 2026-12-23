import { UNLOCKS, unlockRule } from '../../domain/levels.js'
import { itemAt } from '../../domain/room.js'
import {
  enterSpace,
  furnitureOf,
  hasUnlock,
  me,
  memberById,
  profileOf,
  putItem,
  roomSizeOf,
  rotateItem,
  state,
  takeItem,
} from '../../state/store.js'
import { el, esc } from '../dom.js'

export let picked = ''

export const decorPanel = () => {
  const n = el('div')
  const e = me().id
  const t = state.host === e
  const i = t ? me() : memberById(state.host)
  const { room: s } = profileOf(i.id)
  const r = roomSizeOf(i.id)
  const a = furnitureOf(i.id)
  const o = (v) => {
    return a.find((m) => m.id === v)?.name ?? ''
  }
  if (!t || !a.some((v) => v.id === picked)) {
    picked = ''
  }
  const f = s.some((v) => v.id === picked)
  const l = Array.from({ length: r.w * r.d }, (v, A) => {
    const m = A % r.w
    const u = Math.floor(A / r.w)
    const g = itemAt(s, m, u)
    const x = g ? o(g.id) : ''
    return `<button data-x="${m}" data-z="${u}" data-item="${g?.id ?? ''}" aria-pressed="${!!g && g.id === picked}"
      aria-label="${u + 1}줄 ${m + 1}칸 ${x ? esc(x) : '빈칸'}" ${t ? '' : 'disabled'}>${esc(x.replace('🏆 ', '🏆'))}</button>`
  }).join('')
  n.innerHTML = `
    ${hasUnlock('visit') ? `<label class="field"><span>누구 방을 볼까요?</span><select id="host">${state.members.map((v) => `<option value="${v.id}" ${v.id === i.id ? 'selected' : ''}>${esc(v.name)}${v.id === e ? ' (내 방)' : ''}</option>`).join('')}</select></label>` : ''}
    ${
      t
        ? `<p class="muted small">물건을 고르고 놓을 칸을 누르세요. 놓인 물건을 누르면 옮기거나 돌릴 수 있어요.</p>
        <div class="chips">${a
          .map(
            (v) => `<button class="chip pick" data-pick="${v.id}" aria-pressed="${v.id === picked}">
          ${esc(v.name)}${s.some((A) => A.id === v.id) ? ' ✓' : ''}</button>`,
          )
          .join('')}</div>`
        : `<p class="muted small">${esc(i.name)}님의 방이에요. 구경만 할 수 있어요.</p>`
    }
    <div class="cells" style="grid-template-columns:repeat(${r.w},1fr)">${l}</div>
    ${
      t
        ? `<div class="pair">
      <button class="btn sm" id="turn" ${f ? '' : 'disabled'}>돌리기</button>
      <button class="btn sm" id="take" ${f ? '' : 'disabled'}>치우기</button>
    </div>
    <h4 class="mini">아직 잠긴 물건</h4>
    <p class="muted small">${
      UNLOCKS.filter((v) => v.kind === 'furniture' && !hasUnlock(v.id))
        .map((v) => `${esc(v.name)}(${unlockRule(v)})`)
        .join(', ') || '모두 열렸어요.'
    }</p>`
        : ''
    }`
  const c = () => n.replaceWith(decorPanel())
  n.querySelector('#host')?.addEventListener('change', (v) => {
    enterSpace('room', v.target.value)
  })
  n.querySelectorAll('[data-pick]').forEach((v) => {
    v.onclick = () => {
      picked = picked === v.dataset.pick ? '' : v.dataset.pick
      c()
    }
  })
  n.querySelectorAll('[data-x]').forEach((v) => {
    v.onclick = () => {
      if (v.dataset.item) {
        picked = v.dataset.item
        c()
      } else if (picked) {
        putItem(picked, Number(v.dataset.x), Number(v.dataset.z))
      }
    }
  })
  n.querySelector('#turn')?.addEventListener('click', () => rotateItem(picked))
  n.querySelector('#take')?.addEventListener('click', () => takeItem(picked))
  return n
}
