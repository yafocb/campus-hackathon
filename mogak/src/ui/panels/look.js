import { SUIT_ORDER, TROPHY_XP, UNLOCKS, XP_PER_POINT, unlockRule } from '../../domain/levels.js'
import { hasUnlock, levelOf, me, profileOf, suitOf, wear } from '../../state/store.js'
import { el, esc } from '../dom.js'

export const WEAR_GROUPS = [
  ['발밑 고리 색', 'color'],
  ['이름표 장식', 'badge'],
]

export const lookPanel = () => {
  const n = el('div')
  const e = levelOf(me().id)
  const { wear: t } = profileOf(me().id)
  const i = (r) => {
    const a = hasUnlock(r.id)
    return `<button class="chip pick" data-wear="${r.id}" aria-pressed="${Object.values(t).includes(r.id)}" ${a ? '' : 'disabled'}>
      ${esc(r.name)}${a ? '' : ` · ${unlockRule(r)}`}</button>`
  }
  const s = (r) => {
    const a = hasUnlock(r.id)
    return `<button class="suit" data-wear="${r.id}" aria-pressed="${suitOf(me().id) === r.id}" ${a ? '' : 'disabled'}>
      <i class="fig" style="--i:${SUIT_ORDER.indexOf(r.id)}"></i><span>${esc(r.name)}</span>${a ? '' : `<small>${unlockRule(r)}</small>`}</button>`
  }
  n.innerHTML = `
    <p><b>레벨 ${e.level}</b> · 경험치 ${e.xp}${e.next === null ? '' : ` · 다음 레벨까지 ${e.next - e.xp}`}</p>
    <p class="muted small">확인까지 끝난 작업의 부담 점수 1점이 경험치 ${XP_PER_POINT}이에요. 대신 해 준 일은 실제로 한 사람에게 쌓이고,
      트로피를 받으면 ${TROPHY_XP}을 더 받아요.</p>
    <div class="suits">${UNLOCKS.filter((r) => r.kind === 'suit')
      .map(s)
      .join('')}</div>
    ${WEAR_GROUPS.map(
      ([r, a]) => `<h4 class="mini">${r}</h4>
      <div class="chips">${UNLOCKS.filter((o) => o.kind === a)
        .map(i)
        .join('')}</div>`,
    ).join('')}
    <h4 class="mini">3D 공간 기능</h4>
    <ul class="checks">${UNLOCKS.filter((r) => r.kind === 'power')
      .map(
        (r) =>
          `<li class="${hasUnlock(r.id) ? 'ok' : ''}">${hasUnlock(r.id) ? '✓' : '🔒'} ${esc(r.name)}${hasUnlock(r.id) ? '' : ` · ${unlockRule(r)}`}</li>`,
      )
      .join('')}</ul>`
  n.querySelectorAll('[data-wear]').forEach((r) => (r.onclick = () => wear(r.dataset.wear)))
  return n
}
