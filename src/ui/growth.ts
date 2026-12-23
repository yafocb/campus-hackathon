import { esc, h } from './dom'
import { FINISH_BONUS, ITEMS, lockText, SUITS, TITLE_MAX, TROPHY, XP_PER_POINT, type Item } from '../core/growth'
import { itemAt } from '../core/room'
import {
  belongings, canUse, closeNews, growthOf, levelNews, placeItem, removeItem, renameTrophy, roomSizeOf, rotateItem, suitOf, wear,
} from '../state/growth'
import { enterSpace, me, memberById, profileOf, state } from '../state/store'

/** 방 꾸미기에서 지금 고른 물건 */
let picked = ''

/** 새로 오른 레벨과 열린 것을 한 번만 알린다. 없으면 null */
export const levelCard = (): HTMLElement | null => {
  const news = levelNews()
  if (!news) return null
  const box = h('div', { class: 'card nudge', role: 'status' })
  box.innerHTML = `
    <h5>레벨 ${news.level} 달성</h5>
    <div>새로 열린 것: ${news.items.map((i) => esc(i.name)).join(', ')}</div>
    <div class="actions"><button class="btn sm primary" id="gotIt">확인</button></div>`
  box.querySelector<HTMLButtonElement>('#gotIt')!.onclick = closeNews
  return box
}

/* ---------------- 캐릭터 ---------------- */

const GROUPS: [string, Item['kind']][] = [
  ['발밑 고리 색', 'color'],
  ['이름표 장식', 'badge'],
]

export const lookPanel = (): HTMLElement => {
  const wrap = h('div')
  const g = growthOf(me().id)
  const { wear: on } = profileOf(me().id)

  const chip = (i: Item) => {
    const open = canUse(i.id)
    return `<button class="chip pick" data-wear="${i.id}" aria-pressed="${Object.values(on).includes(i.id)}" ${open ? '' : 'disabled'}>
      ${esc(i.name)}${open ? '' : ` · ${lockText(i)}`}</button>`
  }
  /** 정면 그림을 보고 고른다. 잠긴 옷도 어떤 모습인지는 보여 준다 */
  const suit = (i: Item) => {
    const open = canUse(i.id)
    return `<button class="suit" data-wear="${i.id}" aria-pressed="${suitOf(me().id) === i.id}" ${open ? '' : 'disabled'}>
      <i class="fig" style="--i:${SUITS.indexOf(i.id)}"></i><span>${esc(i.name)}</span>${open ? '' : `<small>${lockText(i)}</small>`}</button>`
  }
  wrap.innerHTML = `
    <p><b>레벨 ${g.level}</b> · 경험치 ${g.xp}${g.next === null ? '' : ` · 다음 레벨까지 ${g.next - g.xp}`}</p>
    <p class="muted small">확인까지 끝난 작업의 부담 점수 1점이 경험치 ${XP_PER_POINT}이에요. 대신 해 준 일은 실제로 한 사람에게 쌓이고,
      트로피를 받으면 ${FINISH_BONUS}을 더 받아요.</p>
    <div class="suits">${ITEMS.filter((i) => i.kind === 'suit').map(suit).join('')}</div>
    ${GROUPS.map(([title, kind]) => `<h4 class="mini">${title}</h4>
      <div class="chips">${ITEMS.filter((i) => i.kind === kind).map(chip).join('')}</div>`).join('')}
    <h4 class="mini">3D 공간 기능</h4>
    <ul class="checks">${ITEMS.filter((i) => i.kind === 'power')
      .map((i) => `<li class="${canUse(i.id) ? 'ok' : ''}">${canUse(i.id) ? '✓' : '🔒'} ${esc(i.name)}${canUse(i.id) ? '' : ` · ${lockText(i)}`}</li>`)
      .join('')}</ul>`
  wrap.querySelectorAll<HTMLButtonElement>('[data-wear]').forEach((b) => (b.onclick = () => wear(b.dataset.wear!)))
  return wrap
}

/* ---------------- 방 꾸미기 ---------------- */

export const roomPanel = (): HTMLElement => {
  const wrap = h('div')
  const id = me().id
  const mine = state.host === id
  const host = mine ? me() : memberById(state.host)!
  const { room } = profileOf(host.id)
  const size = roomSizeOf(host.id)
  const things = belongings(host.id)
  const nameOf = (item: string) => things.find((b) => b.id === item)?.name ?? ''
  if (!mine || !things.some((b) => b.id === picked)) picked = ''
  const placed = room.some((p) => p.id === picked)

  const cells = Array.from({ length: size.w * size.d }, (_, i) => {
    const x = i % size.w
    const z = Math.floor(i / size.w)
    const there = itemAt(room, x, z)
    const name = there ? nameOf(there.id) : ''
    return `<button data-x="${x}" data-z="${z}" data-item="${there?.id ?? ''}" aria-pressed="${!!there && there.id === picked}"
      aria-label="${z + 1}줄 ${x + 1}칸 ${name ? esc(name) : '빈칸'}" ${mine ? '' : 'disabled'}>${esc(name.replace('🏆 ', '🏆'))}</button>`
  }).join('')

  wrap.innerHTML = `
    ${canUse('visit') ? `<label class="field"><span>누구 방을 볼까요?</span><select id="host">${state.people
      .map((m) => `<option value="${m.id}" ${m.id === host.id ? 'selected' : ''}>${esc(m.name)}${m.id === id ? ' (내 방)' : ''}</option>`)
      .join('')}</select></label>` : ''}
    ${mine
      ? `<p class="muted small">물건을 고르고 놓을 칸을 누르세요. 놓인 물건을 누르면 옮기거나 돌릴 수 있어요.</p>
        <div class="chips">${things.map((b) => `<button class="chip pick" data-pick="${b.id}" aria-pressed="${b.id === picked}">
          ${esc(b.name)}${room.some((p) => p.id === b.id) ? ' ✓' : ''}</button>`).join('')}</div>`
      : `<p class="muted small">${esc(host.name)}님의 방이에요. 구경만 할 수 있어요.</p>`}
    <div class="cells" style="grid-template-columns:repeat(${size.w},1fr)">${cells}</div>
    ${mine ? `<div class="pair">
      <button class="btn sm" id="turn" ${placed ? '' : 'disabled'}>돌리기</button>
      <button class="btn sm" id="take" ${placed ? '' : 'disabled'}>치우기</button>
    </div>
    <h4 class="mini">아직 잠긴 물건</h4>
    <p class="muted small">${ITEMS.filter((i) => i.kind === 'furniture' && !canUse(i.id))
      .map((i) => `${esc(i.name)}(${lockText(i)})`).join(', ') || '모두 열렸어요.'}</p>` : ''}`

  const redraw = () => wrap.replaceWith(roomPanel())
  wrap.querySelector<HTMLSelectElement>('#host')?.addEventListener('change', (e) => {
    enterSpace('room', (e.target as HTMLSelectElement).value)
  })
  wrap.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((b) => {
    b.onclick = () => {
      picked = picked === b.dataset.pick ? '' : b.dataset.pick!
      redraw()
    }
  })
  wrap.querySelectorAll<HTMLButtonElement>('[data-x]').forEach((b) => {
    b.onclick = () => {
      if (b.dataset.item) {
        picked = b.dataset.item
        redraw()
      } else if (picked) placeItem(picked, Number(b.dataset.x), Number(b.dataset.z))
    }
  })
  wrap.querySelector<HTMLButtonElement>('#turn')?.addEventListener('click', () => rotateItem(picked))
  wrap.querySelector<HTMLButtonElement>('#take')?.addEventListener('click', () => removeItem(picked))
  return wrap
}

/* ---------------- 트로피 ---------------- */

export const trophyPanel = (): HTMLElement => {
  const wrap = h('div')
  const { trophies } = profileOf(me().id)
  wrap.innerHTML = `
    <p class="muted small">팀원 ${TROPHY.people}명 이상, 작업 ${TROPHY.tasks}개 이상인 프로젝트를 끝까지 마치고,
      내 몫의 ${TROPHY.share * 100}% 이상을 직접 끝내면 받아요.</p>
    ${trophies.length ? '' : '<p>아직 받은 트로피가 없어요.</p>'}
    ${trophies.map((t) => `<form class="sub" data-trophy="${t.id}">
      <label class="field"><span>🏆 ${esc(t.project)} · ${new Date(t.at).toLocaleDateString('ko-KR')}</span>
        <input value="${esc(t.title)}" maxlength="${TITLE_MAX}" aria-label="트로피 제목" /></label>
      <button class="btn sm">제목 바꾸기</button>
    </form>`).join('')}`
  wrap.querySelectorAll<HTMLFormElement>('[data-trophy]').forEach((f) => {
    f.onsubmit = (e) => {
      e.preventDefault()
      renameTrophy(f.dataset.trophy!, f.querySelector('input')!.value)
    }
  })
  return wrap
}
