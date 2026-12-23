import { roleOf } from '../../domain/roles.js'
import { round1 } from '../../domain/split.js'
import { isDemo } from '../../state/people.ts'
import { contributionOf, memberById, memberProgress, state } from '../../state/store.js'
import { el, esc, percent } from '../dom.js'
import { face } from '../face.js'
import { downloadFile } from './tasks.js'

export const rateBar = (n) =>
  `<span class="between">팀 진행률 <b>${percent(n)}</b></span><span class="bar"><i style="width:${percent(n)}"></i></span>`

export const teamPanel = () => {
  const n = el('div')
  for (const e of state.members) {
    const t = e.role ? roleOf(e.role) : undefined
    const i = memberProgress(e.id)
    const s = contributionOf(e.id)
    const r = el('div', { class: 'member' })
    r.innerHTML = `
      ${face(e)}
      <div>
        <div class="top">
          <b>${esc(e.name)}${e.isMe && e.name !== '나' ? ' (나)' : ''}</b>${isDemo(e.id) ? '<em class="bot">가상</em>' : ''}
          ${t ? `<span class="pill" style="border-color:${t.color};color:${t.color}">${t.emoji} ${t.label}</span>` : ''}
        </div>
        <div class="muted" style="font-size:12px;margin:4px 0">${esc(e.status)}</div>
        <div class="bar"><i style="width:${percent(s.finished ? s.finished / Math.max(s.finished, s.assigned) : 0)}"></i></div>
        <div class="muted mono" style="font-size:11px;margin-top:4px">
          작업 ${i.done}/${i.total} · 맡은 ${round1(s.assigned)}점 · 끝낸 ${round1(s.finished)}점${s.helped ? ` (대신 ${round1(s.helped)}점)` : ''}${s.passed ? ` · 넘긴 ${round1(s.passed)}점` : ''}
        </div>
      </div>
    `
    n.appendChild(r)
  }
  return n
}

export const filesPanel = () => {
  if (!state.files.length) return el('p', { class: 'muted' }, '작업에서 결과물을 올리면 여기에 모여요.')
  const n = el('ul', { class: 'files' })
  n.innerHTML = state.files
    .map((e) => {
      return `<li>📎 <button class="link" style="flex:1;text-align:left" data-file="${e.id}">${esc(e.name)}</button><span class="muted mono" style="font-size:11px">${esc(memberById(e.byId)?.name ?? '')} · ${e.size}</span></li>`
    })
    .join('')
  n.querySelectorAll('[data-file]').forEach((e) => (e.onclick = () => downloadFile(e.dataset.file, e)))
  return n
}
