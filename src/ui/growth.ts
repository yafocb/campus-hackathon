import { esc, h } from './dom'
import { FINISH_BONUS, ITEMS, lockText, SUITS, TITLE_MAX, TROPHY, XP_PER_POINT, type Item } from '../core/growth'
import { choose, partsIn, presetOf, SET_NAMES, TABS, type Catalog } from '../core/doll'
import { itemAt } from '../core/room'
import {
  canUse, closeNews, dress, growthOf, levelNews, placeItem, removeItem, renameTrophy, roomSizeOf, rotateItem, suitOf, wear,
} from '../state/growth'
import { emit, enterSpace, me, memberById, profileOf, setPanel, state } from '../state/store'
import { catalog as loadCatalog, dollFrontUrl } from '../scene/doll'
import { trophyAlt, trophyUrl } from './trophyArt'
import partsSprite from '../assets/doll/parts.webp'
import setsSprite from '../assets/doll/sets.webp'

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

/** 옷장 상단 탭(캐릭터/꾸미기), 꾸미기 안쪽 탭, 카탈로그 캐시, 다시 그릴 때 되돌릴 초점 */
let lookTab: 'char' | 'doll' = 'char'
let dollTab = 0
let cat: Catalog | null = null
let catLoading = false
let catFailed = false
let focusKey = ''
let autoTab = true

/** 옷장을 열 때 탭을 처음 상태로. 이미 꾸민 차림이면 꾸미기부터 연다 (workspace.ts가 부른다) */
export const resetLookPanel = (): void => {
  autoTab = true
  dollTab = 0
  focusKey = ''
}

const ensureCatalog = () => {
  if (cat || catLoading) return
  catLoading = true
  catFailed = false
  loadCatalog()
    .then((c) => {
      cat = c
      catLoading = false
      emit()
    })
    .catch(() => {
      catLoading = false
      catFailed = true
      emit()
    })
}

/** 다시 그린 뒤, 방금 누른 버튼에 키보드 초점을 되돌린다 */
const restoreFocus = () => {
  if (!focusKey) return
  const key = focusKey
  focusKey = ''
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }))
}

/** 캐릭터 탭: 옷·발밑 고리 색·이름표 장식·3D 기능. 레벨로 열린다 */
const charSection = (): string => {
  const g = growthOf(me().id)
  const { wear: on } = profileOf(me().id)
  const chip = (i: Item) => {
    const open = canUse(i.id)
    return `<button class="chip pick" data-wear="${i.id}" data-key="wear-${i.id}" aria-pressed="${Object.values(on).includes(i.id)}" ${open ? '' : 'disabled'}>
      ${esc(i.name)}${open ? '' : ` · ${lockText(i)}`}</button>`
  }
  const suit = (i: Item) => {
    const open = canUse(i.id)
    return `<button class="suit" data-wear="${i.id}" data-key="wear-${i.id}" aria-pressed="${suitOf(me().id) === i.id}" ${open ? '' : 'disabled'}>
      <i class="fig" style="--i:${SUITS.indexOf(i.id)}"></i><span>${esc(i.name)}</span>${open ? '' : `<small>${lockText(i)}</small>`}</button>`
  }
  return `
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
}

/** 세트 탭: 원래 캐릭터와 짝이 되는 열 벌 중에서 통째로 고른다 */
const setsGrid = (c: Catalog, cur?: string[]): string => {
  const curKey = cur ? [...cur].sort().join() : ''
  return `<div class="suits">${c.presets
    .map((p, i) => {
      const chosen = [...p.layers].sort().join() === curKey
      return `<button class="suit" data-set="${i}" data-key="set-${i}" aria-pressed="${chosen}">
      <i class="fig" style="background-image:url(${setsSprite});background-size:1000% 100%;background-position:${(i / 9) * 100}% 0"></i>
      <span>${esc(SET_NAMES[i] ?? p.id)}</span></button>`
    })
    .join('')}</div>`
}

/** 부위 탭: 자리마다 파츠를 하나씩 고른다. 지금 입은 파츠는 눌린 상태로 */
const slotsGrid = (c: Catalog, cur: string[] | undefined, tab: number): string =>
  TABS[tab][1]
    .map(([slot, title]) => {
      const list = partsIn(c, slot)
      if (!list.length) return ''
      return `<h4 class="mini">${esc(title)}</h4><div class="suits">${list
        .map(({ part, name }) => {
          const i = c.parts.indexOf(part)
          return `<button class="suit" data-part="${esc(part.id)}" data-key="part-${esc(part.id)}" aria-pressed="${!!cur?.includes(part.id)}">
          <i class="pfig" style="background-image:url(${partsSprite});background-size:1600% 1300%;background-position:${((i % 16) / 15) * 100}% ${(Math.floor(i / 16) / 12) * 100}%"></i>
          <span>${esc(name ?? part.id)}</span></button>`
        })
        .join('')}</div>`
    })
    .join('')

/** 꾸미기 탭: 카탈로그 파츠로 부위별로 꾸민다. 카탈로그는 처음 열 때 읽어 온다 */
const dollSection = (): string => {
  if (!cat) {
    ensureCatalog()
    return catFailed
      ? `<p class="muted small">꾸미기 그림을 불러오지 못했어요. <button class="btn sm" data-key="doll-retry" data-dollretry>다시 시도</button></p>`
      : `<p class="muted small">불러오는 중이에요…</p>`
  }
  const cur = profileOf(me().id).doll
  const preview = `<i class="fig doll-preview"${cur ? '' : ` style="--i:${SUITS.indexOf(suitOf(me().id))}"`}></i>`
  const head = `<div class="doll-head">
    <div class="doll-top">${preview}<div class="doll-head-r">
      <p class="muted small">부위를 눌러 꾸며 보세요.</p>
      <button class="btn sm" data-key="doll-reset" data-dollreset ${cur ? '' : 'disabled'}>원래 캐릭터로</button>
    </div></div>
    <nav class="tabs doll-tabs" aria-label="꾸밀 부위">${TABS.map(([title], i) =>
      `<button data-dolltab="${i}" data-key="dolltab-${i}" aria-selected="${i === dollTab}">${esc(title)}</button>`).join('')}</nav>
  </div>`
  const body = dollTab === 0 ? setsGrid(cat, cur) : slotsGrid(cat, cur, dollTab)
  return head + `<div class="doll-body">${body}</div>`
}

export const lookPanel = (): HTMLElement => {
  const wrap = h('div')
  if (autoTab) {
    lookTab = profileOf(me().id).doll?.length ? 'doll' : 'char'
    autoTab = false
  }
  wrap.innerHTML = `
    <nav class="tabs look-tabs" aria-label="옷장">
      <button data-look="char" data-key="tab-char" aria-selected="${lookTab === 'char'}">캐릭터</button>
      <button data-look="doll" data-key="tab-doll" aria-selected="${lookTab === 'doll'}">꾸미기</button>
    </nav>
    <div>${lookTab === 'char' ? charSection() : dollSection()}</div>`

  wrap.querySelectorAll<HTMLButtonElement>('[data-look]').forEach((b) => (b.onclick = () => {
    lookTab = b.dataset.look as 'char' | 'doll'
    focusKey = b.dataset.key!
    emit()
  }))

  if (lookTab === 'char') {
    wrap.querySelectorAll<HTMLButtonElement>('[data-wear]').forEach((b) => (b.onclick = () => {
      focusKey = `wear-${b.dataset.wear}`
      wear(b.dataset.wear!)
    }))
  } else {
    wrap.querySelector<HTMLButtonElement>('[data-dollretry]')?.addEventListener('click', () => {
      catFailed = false
      focusKey = 'tab-doll'
      ensureCatalog()
      emit()
    })
    wrap.querySelectorAll<HTMLButtonElement>('[data-dolltab]').forEach((b) => (b.onclick = () => {
      dollTab = Number(b.dataset.dolltab)
      focusKey = b.dataset.key!
      emit()
    }))
    wrap.querySelector<HTMLButtonElement>('[data-dollreset]')?.addEventListener('click', () => {
      focusKey = 'tab-doll'
      dress([])
    })
    const c = cat
    if (c) {
      wrap.querySelectorAll<HTMLButtonElement>('[data-set]').forEach((b) => (b.onclick = () => {
        focusKey = b.dataset.key!
        dress(c.presets[Number(b.dataset.set)].layers)
      }))
      wrap.querySelectorAll<HTMLButtonElement>('[data-part]').forEach((b) => (b.onclick = () => {
        const start = profileOf(me().id).doll ?? presetOf(c, suitOf(me().id))
        focusKey = b.dataset.key!
        dress(choose(c, start, b.dataset.part!))
      }))
      const cur = profileOf(me().id).doll
      const fig = wrap.querySelector<HTMLElement>('.doll-preview')
      if (fig && cur) {
        void dollFrontUrl(cur)
          .then((u) => {
            fig.style.backgroundImage = `url(${u})`
            fig.style.backgroundSize = '100% 100%'
            fig.style.backgroundPosition = '0 0'
          })
          .catch(() => {})
      }
    }
  }
  restoreFocus()
  return wrap
}

/* ---------------- 방 꾸미기 ---------------- */

/** 꾸미기·칸에 넣는 트로피 2D 그림 (작게) */
const TPIC = 'image-rendering:pixelated'
export const roomPanel = (): HTMLElement => {
  const wrap = h('div')
  const id = me().id
  const mine = state.host === id
  const host = mine ? me() : memberById(state.host)!
  const { room, trophies } = profileOf(host.id)
  const size = roomSizeOf(host.id)
  const furniture = ITEMS.filter((i) => i.kind === 'furniture' && canUse(i.id, host.id)).map((i) => ({ id: i.id, name: i.name }))
  const partsOf = new Map(trophies.map((t) => [`trophy:${t.id}`, t.parts]))
  const titleOf = new Map(trophies.map((t) => [`trophy:${t.id}`, t.title]))
  const nameOf = (item: string) => furniture.find((b) => b.id === item)?.name ?? (titleOf.has(item) ? `🏆 ${titleOf.get(item)}` : '')
  if (!mine || !(furniture.some((b) => b.id === picked) || partsOf.has(picked))) picked = ''
  const placed = room.some((p) => p.id === picked)

  const cells = Array.from({ length: size.w * size.d }, (_, i) => {
    const x = i % size.w
    const z = Math.floor(i / size.w)
    const there = itemAt(room, x, z)
    const isTro = there && partsOf.has(there.id)
    const name = there ? nameOf(there.id) : ''
    // 트로피가 놓인 칸은 우리 그림을 (줄 수를 자르는 .cells span 밖에) 바로 넣고, 그 밖엔 main처럼 글자를 span에 감싼다
    const inner = isTro
      ? `<img data-timg="${there!.id}" class="cell-pic" alt="" style="width:100%;height:100%;object-fit:contain;${TPIC}" />`
      : `<span>${esc(name.replace('🏆 ', '🏆'))}</span>`
    return `<button data-x="${x}" data-z="${z}" data-item="${there?.id ?? ''}" aria-pressed="${!!there && there.id === picked}"
      aria-label="${z + 1}줄 ${x + 1}칸 ${name ? esc(name) : '빈칸'}" title="${esc(name)}" ${mine ? '' : 'disabled'}>${inner}</button>`
  }).join('')

  const furnChip = (b: { id: string; name: string }) => `<button class="chip pick" data-pick="${b.id}" aria-pressed="${b.id === picked}">
    ${esc(b.name)}${room.some((p) => p.id === b.id) ? ' ✓' : ''}</button>`
  const troChip = (t: typeof trophies[number]) => `<button class="chip pick trophy-chip" data-pick="trophy:${t.id}" aria-pressed="${`trophy:${t.id}` === picked}" aria-label="🏆 ${esc(t.title)}">
    <img data-timg="trophy:${t.id}" class="chip-pic" alt="" style="width:26px;height:26px;vertical-align:middle;${TPIC}" />
    <span>${esc(t.title)}${room.some((p) => p.id === `trophy:${t.id}`) ? ' ✓' : ''}</span></button>`

  wrap.innerHTML = `
    ${canUse('visit') ? `<label class="field"><span>누구 방을 볼까요?</span><select id="host">${state.people
      .map((m) => `<option value="${m.id}" ${m.id === host.id ? 'selected' : ''}>${esc(m.name)}${m.id === id ? ' (내 방)' : ''}</option>`)
      .join('')}</select></label>` : ''}
    ${mine
      ? `<p class="muted small">물건을 고르고 놓을 칸을 누르세요. 놓인 물건을 누르면 옮기거나 돌릴 수 있어요.</p>
        <h4 class="mini">가구</h4>
        <div class="chips">${furniture.map(furnChip).join('')}</div>
        <h4 class="mini">트로피</h4>
        ${trophies.length
          ? `<div class="chips">${trophies.map(troChip).join('')}</div>`
          : '<p class="muted small">프로젝트를 완료하면 트로피를 받아 여기에 놓을 수 있어요.</p>'}`
      : `<p class="muted small">${esc(host.name)}님의 방이에요. 구경만 할 수 있어요.</p>`}
    <div class="cells ${size.w > 6 ? 'big' : ''}" style="grid-template-columns:repeat(${size.w},1fr)">${cells}</div>
    ${mine ? `<div class="pair">
      <button class="btn sm" id="turn" ${placed ? '' : 'disabled'}>돌리기</button>
      <button class="btn sm" id="take" ${placed ? '' : 'disabled'}>치우기</button>
    </div>
    <h4 class="mini">아직 잠긴 물건</h4>
    <p class="muted small">${ITEMS.filter((i) => i.kind === 'furniture' && !canUse(i.id))
      .map((i) => `${esc(i.name)}(${lockText(i)})`).join(', ') || '모두 열렸어요.'}</p>` : ''}`

  wrap.querySelectorAll<HTMLImageElement>('[data-timg]').forEach((el) => {
    const parts = partsOf.get(el.dataset.timg!)
    void trophyUrl(parts).then((u) => (el.src = u)).catch(() => {})
  })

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

/** 트로피 창에서 바로 꾸미기로 보내며 그 트로피를 골라 둔다 */
export const pickTrophyToPlace = (trophyId: string): void => {
  picked = `trophy:${trophyId}`
  if (state.host !== me().id || state.place !== 'room') enterSpace('room', me().id)
  setPanel('room')
}

/* ---------------- 트로피 ---------------- */

export const trophyPanel = (): HTMLElement => {
  const wrap = h('div')
  const { trophies, room } = profileOf(me().id)
  const isPlaced = (id: string) => room.some((p) => p.id === `trophy:${id}`)
  wrap.innerHTML = `
    <p class="muted small">팀원 ${TROPHY.people}명 이상, 작업 ${TROPHY.tasks}개 이상인 프로젝트를 끝까지 마치고,
      내 몫의 ${TROPHY.share * 100}% 이상을 직접 끝내면 받아요.</p>
    ${trophies.length ? '' : '<p>아직 받은 트로피가 없어요.</p>'}
    ${trophies.map((t) => `<form class="sub trophy-row" data-trophy="${t.id}">
      <img class="trophy-pic" alt="${esc(trophyAlt(t.parts))}" />
      <div class="trophy-body">
        <label class="field">
          <span>🏆 ${esc(t.project)} · <span class="trophy-date">${new Date(t.at).toLocaleDateString('ko-KR')}</span></span>
          <input value="${esc(t.title)}" maxlength="${TITLE_MAX}" aria-label="트로피 제목" />
        </label>
        <div class="trophy-acts">
          <button class="btn sm">제목 바꾸기</button>
          <button type="button" class="btn sm place" data-place="${t.id}" ${isPlaced(t.id) ? 'aria-label="방에서 옮기기"' : ''}>${isPlaced(t.id) ? '옮기기' : '방에 놓기'}</button>
        </div>
      </div>
    </form>`).join('')}`
  wrap.querySelectorAll<HTMLFormElement>('[data-trophy]').forEach((f) => {
    const t = trophies.find((x) => x.id === f.dataset.trophy)
    const img = f.querySelector<HTMLImageElement>('.trophy-pic')
    if (t && img) void trophyUrl(t.parts).then((u) => (img.src = u)).catch(() => {})
    f.onsubmit = (e) => {
      e.preventDefault()
      renameTrophy(f.dataset.trophy!, f.querySelector('input')!.value)
    }
    f.querySelector<HTMLButtonElement>('.place')!.onclick = () => pickTrophyToPlace(f.dataset.trophy!)
  })
  return wrap
}
