import { esc } from './dom'
import { astralCss, fateCss, type MiniUrls } from './miniCss'
import jokerUrl from '../assets/games/joker.webp'
import atlasUrl from '../assets/games/atlas.webp'
import handUrl from '../assets/games/hand.webp'
import artUrl from '../assets/games/art.webp'
import backUrl from '../assets/games/back.webp'
import {
  astralAngle, astralLabels, astralSlots, fateChoose, fateNext, fateReveal, fateRole, fateStart, fateSwap, miniPick, miniRand, miniShuffle, miniStale,
  type MiniGame,
} from '../core/mini'
import type { Plan } from '../core/plan'
import type { Member } from '../state/types'

/**
 * 역할 고르기 게임의 화면. 포크(khgood611-commits/campus-hackathon, design/mogak-landing, 8c7587a)의
 * fateView / astralGame을 그대로 옮겼다. 규칙·순서·문구·색·움직임까지 같게 두고,
 * 셋만 다르다: 카드 안내가 가려지지 않게 함, 룰렛·타로는 뽑는 순간 저장, 끝 버튼 이름.
 * shadow DOM으로 담아 우리 화면과 섞이지 않는다.
 */

export const MINI_URLS: MiniUrls = { joker: jokerUrl, atlas: atlasUrl, hand: handUrl, art: artUrl, back: backUrl }

/** 게임을 시작하기 전에 그림을 받아 둔다. 느린 휴대폰에서 뒤집은 앞면이 비어 보이지 않게 */
export const preloadMini = (): Promise<unknown> =>
  Promise.all(
    [jokerUrl, atlasUrl, handUrl, artUrl, backUrl].map(
      (src) =>
        new Promise((done) => {
          const img = new Image()
          img.onload = img.onerror = done
          img.src = src
        }),
    ),
  )

export interface MiniHooks {
  /** '‹' 뒤로 (앞 화면으로) */
  leave: () => void
  /** 끝나고 배정 결과로 */
  finish: () => void
  /** 화면은 그대로 두고 저장만 (움직이는 중에 새로고침해도 이어진다) */
  persist: () => void
  /** 다른 기기가 먼저 진행했거나 팀·할 일이 바뀌어, 지금 상태로 화면을 처음부터 다시 그려야 할 때 */
  refresh: () => void
  /** 그림자 밖 한 줄 알림 */
  note: (msg: string) => void
}

/* ---------------- 운명의 카드 ---------------- */

export const fateView = (host: HTMLElement, g: MiniGame, plan: Plan, roster: () => Member[], hooks: MiniHooks): HTMLElement => {
  host.className = 'mini-host'
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  // PC에서 펼친 카드가 아래 안내 문구를 덮지 않게 여백만 더한다
  style.textContent = `${fateCss(MINI_URLS)}\n@media(min-width:611px){.ft-panel .ft-cover{margin-bottom:60px}}`
  shadow.append(style)
  const s = document.createElement('div')
  shadow.append(s)

  const ranks = 'A 2 3 4 5 6 7 8 9 10 J Q K JOKER'.split(' ')
  // 그릴 때마다 지금 팀원을 읽는다. 자리를 이어받으면 새 이름으로 나오고, 못 찾아도 멈추지 않는다
  const name = (id: string) => esc(roster().find((m) => m.id === id)?.name || '팀원')
  // 화면을 그린 뒤로 게임이 바뀌었는지(다른 기기가 진행함·팀이 바뀜) 보는 표시
  // 진행만 센다(사람 id는 넣지 않는다). 자리를 이어받아 id만 바뀐 것은 '진행'이 아니라 그대로 둔다
  const sig = () => JSON.stringify({ f: !!g.fate, ph: g.fate?.phase, dr: g.fate?.draws.length, sel: g.fate?.selected, pk: g.picks.length, dn: g.done, sw: !!g.fate?.swapped })
  let shown = ''
  // 누르기 전에 부른다: 그린 뒤로 바뀌었으면 그 누름은 버리고 지금 모습으로 다시 그린다
  const reconcile = (): boolean => {
    if (plan.mini !== g || miniStale(plan, roster())) {
      hooks.refresh()
      return true
    }
    if (sig() !== shown) {
      hooks.note('다른 기기에서 먼저 진행했어요. 지금 상황을 보여 드려요.')
      draw()
      return true
    }
    return false
  }
  const $ = (x: string) => s.querySelector<HTMLElement>(x)
  const all = (x: string) => s.querySelectorAll<HTMLElement>(x)
  const short = matchMedia('(prefers-reduced-motion: reduce)').matches
  const delay = (ms: number) => (short ? 0 : ms)
  const art = (i: number) => `<i class="ft-art" style="background-position:${(i % 4) * 100 / 3}% ${Math.floor(i / 4) * 100 / 3}%"></i>`
  const back = `<span class="ft-back">${art(13)}</span>`
  const face = (r: number) => (r === 13 ? '<span class="ft-front ft-joker"></span>' : `<span class="ft-front"><b>${ranks[r]}</b>${art(r)}<b>${ranks[r]}</b></span>`)
  const btn = (a: string, l: string, c = '') => `<button type="button" class="ft-btn ${c}" data-act="${a}">${l}</button>`
  const bundle = (i: number) => {
    const b = g.bundles[i]
    return `<span>${b.tasks.map((id) => esc(plan.tasks.find((t) => t.id === id)!.title)).join(' · ') || '업무 없음'}</span><small>${b.hours}시간</small>`
  }
  s.className = 'overlay ft-scene'
  let locked = false
  let swapTarget: number | null = null

  const draw = () => {
    const f = g.fate
    const phase = f?.phase || 'intro'
    const draws = f?.draws || []
    const order = f?.queue || f?.order || []
    const current = phase === 'roles' ? order[g.picks.length] : phase === 'swap' ? order.at(-1)! : phase === 'show' ? draws.at(-1)!.member : order[draws.length]
    const rank = (id: string) =>
      (phase === 'roles' && (id === current || g.picks.some((p) => p.member === id))) || phase === 'swap' || phase === 'end'
        ? ranks[draws.find((d) => d.member === id)?.rank ?? -1] || '?'
        : '?'
    let body = ''
    let title = ''
    let hint = ''
    let actions = ''
    if (phase === 'intro') {
      title = '운명의 카드'
      hint = 'K부터 A까지, 높은 카드를 뽑은 순서대로 역할을 선택해요.'
      body = `<div class="ft-cover">${[...Array(6)].map((_, i) => `<div style="--n:${[-3, -2, -1, 3, 2, 1][i]}">${back}</div>`).join('')}<div>${face(13)}</div></div><div class="ft-rule"><strong>JOKER</strong> 마지막 역할을 받은 뒤 한 명과 교환할 수 있어요.</div>`
      actions = btn('start', '순서 정하기')
    } else if (['deal', 'pick', 'lift', 'show'].includes(phase)) {
      title = phase === 'deal' ? '카드를 섞는 중' : `${name(current)}님의 차례`
      hint = phase === 'deal' ? '추첨 순서가 정해졌어요.' : 'A부터 K까지 13장과 조커 한 장'
      body = `<div class="ft-grid">${f!.deck
        .map((_, i) => `<button aria-label="${i + 1}번째 카드" class="ft-slot ${draws.some((d) => d.i === i) || f!.selected === i ? 'used' : ''}" data-pick="${i}" ${phase !== 'pick' || draws.some((d) => d.i === i) ? 'disabled' : ''}>${back}</button>`)
        .join('')}</div>`
      if (phase === 'deal') body += '<div class="ft-hands"><i></i><i></i></div>'
      if (phase === 'pick') actions = '<span>뒷면이 보이는 카드 한 장을 골라 주세요.</span>'
      if (phase === 'lift' || phase === 'show') {
        const r = f!.deck[f!.selected!]
        const shown = phase === 'show'
        body += `<div class="ft-veil"><div class="ft-hero"><div class="ft-flip ${shown ? 'turned' : ''}">${shown ? face(r) : back}</div></div><strong>${shown ? (r === 13 ? '조커 · 역할 교환권 획득' : `${ranks[r]} · ${r + 1}점`) : '선택한 카드'}</strong></div>`
        actions = shown ? btn('next', draws.length === order.length ? '역할 선택으로' : '다음 팀원') : btn('cancel', '다시 고르기', 'quiet') + btn('reveal', '카드 확인하기')
      }
    } else {
      title = phase === 'roles' ? `${name(current)}님, 역할을 고르세요` : phase === 'swap' ? '조커 효과 발동' : '역할 배정 완료'
      hint =
        phase === 'roles'
          ? `내 카드 ${rank(current)} · 남은 업무 중 원하는 역할을 선택하세요.`
          : phase === 'swap'
            ? `${name(current)}님, 교환할 팀원을 고르고 역할 교환 확정을 누르세요.`
            : f!.swapped
              ? `${name(f!.swapped)}님과 조커의 역할을 교환했어요.`
              : '팀원별 담당 업무를 확인하세요.'
      if (phase === 'roles') body = `<div class="ft-list">${g.bundles.map((_, i) => (g.picks.some((p) => p.bundle === i) ? '' : `<button data-rolepick="${i}">${bundle(i)}</button>`)).join('')}</div>`
      else {
        body = `<div class="ft-list">${g.picks
          .map((p, i) => {
            const target = phase === 'swap' && i < g.picks.length - 1
            return `${target ? `<button type="button" data-swap="${i}" aria-pressed="${swapTarget === i}" class="ft-swap-target ${swapTarget === i ? 'chosen' : ''}">` : '<div>'}<b>${name(p.member)} · ${rank(p.member)}${target ? (swapTarget === i ? ' · ✓ 선택됨' : ' · 교환 가능') : ''}</b>${bundle(p.bundle)}${target ? '</button>' : '</div>'}`
          })
          .join('')}</div>`
        actions =
          phase === 'swap'
            ? btn('keep', '그대로 확정', 'quiet') + (swapTarget === null ? '<button type="button" class="ft-btn" disabled>역할 교환 확정</button>' : btn('swap-confirm', '역할 교환 확정'))
            : btn('assign', '배정 결과 보기 →')
      }
    }
    s.innerHTML = `<section class="ft-panel"><header><button data-act="back" aria-label="이전 화면">‹</button><span>모각팀플　✦　운명의 카드</span><button data-act="rules" aria-label="게임 규칙">?</button></header><h1>${title}</h1><p>${hint}</p>${
      order.length ? `<div class="ft-order">${order.map((id, i) => `<span class="${id === current && phase !== 'end' ? 'active' : ''}">${i + 1}. ${name(id)} <b>${rank(id)}</b></span>`).join('')}</div>` : ''
    }<main>${body}</main><footer>${actions}</footer></section>`
    shown = sig()
    if (phase === 'deal') {
      locked = true
      const grid = $('.ft-grid')!
      const rect = grid.getBoundingClientRect()
      all('.ft-slot').forEach((b, i) => {
        const r = b.getBoundingClientRect()
        const x = rect.left + rect.width / 2 - r.left - r.width / 2
        const y = rect.top + rect.height / 2 - r.top - r.height / 2
        const tr = (n: number, a: number) => `translate(${x + n}px,${y}px) rotate(${a}deg)`
        if (!short)
          b.animate(
            [{ transform: tr(0, 0) }, { transform: tr(i % 2 ? 55 : -55, i % 2 ? 13 : -13) }, { transform: tr(0, i % 2 ? 4 : -4) }, { transform: tr(i % 2 ? -45 : 45, i % 2 ? -9 : 9) }, { transform: tr(0, 0), offset: 0.77 }, { transform: 'none' }],
            { duration: 1650 + i * 36, easing: 'ease-in-out', fill: 'backwards' },
          )
      })
      setTimeout(() => {
        locked = false
        // 아직 섞는 중(deal)일 때만 넘긴다. 그사이 다른 기기가 진행했으면 그 상태를 지운다
        if (s.isConnected && g.fate?.phase === 'deal') {
          g.fate.phase = 'pick'
          hooks.persist()
          draw()
        } else if (s.isConnected) draw()
      }, delay(2160))
    }
  }

  s.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b || locked || b.disabled) return
    const a = b.dataset.act
    const f = g.fate
    if (a === 'rules') {
      const dialog = document.createElement('dialog')
      dialog.className = 'ft-help'
      dialog.innerHTML =
        '<h2>운명의 카드</h2><p>한 기기에서 표시된 순서대로 한 장씩 뽑아요. 카드 확인 전에는 선택을 바꿀 수 있어요.</p><p>K › Q › J › 10 … 2 › A 순으로 역할을 고릅니다. 조커가 나오면 남은 역할을 받은 뒤 한 명과 교환하거나 그대로 확정할 수 있어요.</p><form method="dialog"><button class="ft-btn">확인</button></form>'
      s.append(dialog)
      dialog.onclose = () => dialog.remove()
      dialog.showModal()
      return
    }
    if (a === 'back') {
      hooks.leave()
      return
    }
    // 뽑는 동작을 하기 전에, 그린 뒤로 게임이 바뀌었으면 지금 모습으로 다시 그리고 이 누름은 버린다
    if (reconcile()) return
    if (a === 'start') {
      // 다른 기기가 이미 시작했으면(fate가 있으면) 새로 섞지 않는다
      if (g.fate) {
        draw()
        return
      }
      fateStart(g, roster())
    } else if (b.dataset.pick !== undefined) {
      const r = b.getBoundingClientRect()
      if (!fateChoose(g, +b.dataset.pick)) {
        draw()
        return
      }
      draw()
      const hero = $('.ft-hero')!
      const t = hero.getBoundingClientRect()
      if (!short) hero.animate([{ transform: `translate(${r.left + r.width / 2 - t.left - t.width / 2}px,${r.top + r.height / 2 - t.top - t.height / 2}px) scale(${r.width / t.width})` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' })
      hooks.persist()
      return
    } else if (a === 'cancel') {
      f!.phase = 'pick'
      f!.selected = null
    } else if (a === 'reveal') {
      if (!fateReveal(g)) {
        draw()
        return
      }
      hooks.persist()
      if (short) {
        draw()
        return
      }
      locked = true
      $('.ft-flip')!.classList.add('closing')
      setTimeout(() => {
        if (!s.isConnected) return
        draw()
        $('.ft-flip')!.classList.add('opening')
        setTimeout(() => {
          locked = false
        }, 420)
      }, 320)
      return
    } else if (a === 'next') fateNext(g)
    else if (b.dataset.rolepick !== undefined) fateRole(g, +b.dataset.rolepick)
    else if (b.dataset.swap !== undefined) {
      const idx = +b.dataset.swap
      if (f!.phase !== 'swap' || idx < 0 || idx >= g.picks.length - 1) return
      swapTarget = idx
      draw()
      return
    } else if (a === 'swap-confirm') {
      if (f!.phase !== 'swap' || swapTarget === null) return
      fateSwap(g, swapTarget)
      swapTarget = null
    } else if (a === 'keep') fateSwap(g, -1)
    else if (a === 'assign' && g.done) {
      hooks.finish()
      return
    } else return
    hooks.persist()
    draw()
  }

  draw()
  return host
}

/* ---------------- 운명의 룰렛 · 별빛 타로 ---------------- */

export const astralGame = (host: HTMLElement, g: MiniGame, plan: Plan, roster: () => Member[], hooks: MiniHooks): HTMLElement => {
  const root = host.attachShadow({ mode: 'open' })
  host.className = 'mini-host'
  const style = document.createElement('style')
  style.textContent = astralCss(MINI_URLS)
  root.append(style)
  const scene = document.createElement('section')
  const wheel = g.type === 'wheel'
  const names = astralLabels(plan, g)
  scene.className = wheel ? 'wheel' : 'tarot'
  root.append(scene)
  const $ = (sel: string) => scene.querySelector<HTMLElement>(sel)
  const short = matchMedia('(prefers-reduced-motion: reduce)').matches
  const image = new Image()
  image.src = MINI_URLS.art
  const details = (i: number) => g.bundles[i].tasks.map((id) => esc(plan.tasks.find((t) => t.id === id)!.title)).join(' · ') || '공동 검토 및 지원'
  // 그릴 때마다 지금 팀원을 읽어 이름을 찾는다. 자리를 이어받으면 새 이름으로, 못 찾아도 멈추지 않는다
  const person = (id: string) => esc(roster().find((m) => m.id === id)?.name || '팀원')
  // 차례 순서는 게임에 적힌 것(order)을 쓴다. 모든 기기에서 같고, 아직 뽑지 않은 사람을 순서대로 세운다
  const order = (): string[] => (g.order?.length ? g.order : roster().map((m) => m.id))
  // 뽑기 진행만 센다(사람 id는 넣지 않는다). 자리를 이어받아 id만 바뀐 것은 '진행'이 아니라 그대로 둔다
  const sig = () => JSON.stringify({ t: g.turn, n: g.picks.length, dn: g.done })
  let shown = ''
  // 누르기 전에 부른다: 그린 뒤로 바뀌었으면 그 누름은 버리고 지금 모습으로 다시 그린다
  const reconcile = (): boolean => {
    if (plan.mini !== g || miniStale(plan, roster())) {
      hooks.refresh()
      return true
    }
    if (sig() !== shown) {
      hooks.note('다른 기기에서 먼저 진행했어요. 지금 상황을 보여 드려요.')
      render()
      return true
    }
    return false
  }
  const run = async (el: HTMLElement, frames: Keyframe[], duration: number, delay = 0, easing = 'ease-in-out') => {
    if (short || !el.animate) return
    const anim = el.animate(frames, { duration, delay, easing, fill: 'both' })
    try {
      await anim.finished
    } catch {
      /* 화면이 바뀌면 취소될 수 있다 */
    }
  }
  let busy = false
  let ids: number[] = []
  let deck: number[] = []
  let slots: number[] = []

  const paint = (c: HTMLCanvasElement, list: number[], win = -1) => {
    const ctx = c.getContext('2d')!
    const pi = Math.PI
    const n = list.length
    const step = (2 * pi) / n
    ctx.save()
    ctx.translate(720, 720)
    const ring = (r: number, color: CanvasGradient, w = 2) => {
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, 2 * pi)
      ctx.strokeStyle = color
      ctx.lineWidth = w
      ctx.stroke()
    }
    const gold = ctx.createLinearGradient(-500, -550, 520, 570)
    ;['#7c4a23', '#ffd98c', '#fff1bd', '#ba7834', '#ffdf95', '#925c22'].forEach((v, i) => gold.addColorStop(i / 5, v))
    ctx.fillStyle = '#071329'
    ctx.beginPath()
    ctx.arc(0, 0, 715, 0, 2 * pi)
    ctx.fill()
    for (let i = 0; i < n; i++) {
      ctx.save()
      ctx.rotate((i + 0.5) * step)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.arc(0, 0, 665, -pi / 2 - step / 2, -pi / 2 + step / 2)
      ctx.closePath()
      const grad = ctx.createRadialGradient(0, 0, 400, 0, 0, 670)
      grad.addColorStop(0, '#071024')
      grad.addColorStop(0.65, win === i ? '#a1682f' : ['#173957', '#49294b', '#1a4850', '#322959', '#5b303e', '#293b68'][list[i] % 6])
      grad.addColorStop(1, '#0a1529')
      ctx.fillStyle = grad
      ctx.fill()
      ctx.strokeStyle = gold
      ctx.lineWidth = 3
      ctx.stroke()
      ctx.fillStyle = '#ffe5a6'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `bold ${Math.min(53, Math.floor(1250 / n) + 5)}px "Noto Sans CJK KR","Malgun Gothic","Apple SD Gothic Neo",sans-serif`
      ctx.fillText(names[list[i]], 0, -550, Math.min(470, 540 * step * 0.86))
      ctx.font = '30px "Noto Sans Symbols 2",serif'
      ctx.fillText('✦', 0, -620)
      ctx.restore()
    }
    ctx.save()
    ctx.beginPath()
    ctx.arc(0, 0, 440, 0, 2 * pi)
    ctx.clip()
    if (image.naturalWidth) ctx.drawImage(image, 3, 157, 730, 748, -440, -440, 880, 880)
    ctx.restore()
    ;[439, 452, 658, 670, 700, 710].forEach((r, i) => ring(r, gold, i === 5 ? 12 : i === 0 ? 7 : 3))
    for (let j = 0; j < 120; j++) {
      ctx.rotate(pi / 60)
      ctx.fillStyle = j % 5 ? '#b4925f' : '#ffecb1'
      ctx.fillRect(-2, 676, 4, j % 5 ? 8 : 18)
    }
    ctx.restore()
  }

  const render = () => {
    busy = false
    shown = sig()
    ids = g.bundles.map((_, i) => i).filter((i) => !g.picks.some((p) => p.bundle === i))
    const seq = order()
    const title = wheel ? '운명의 룰렛' : '별빛 타로'
    const heading = `<article><header><button data-leave aria-label="이전 화면">‹</button><span>✦　${title}　✦</span><small>${g.turn} / ${seq.length}</small></header>`
    if (g.done) {
      scene.innerHTML = `${heading}<h1>역할 배정 완료</h1><div class="summary">${g.picks
        .map((p) => `<div class="result"><span>${person(p.member)}</span><b>${esc(names[p.bundle])}</b><p>${details(p.bundle)}</p></div>`)
        .join('')}</div><footer><button class="primary" data-finish>배정 결과 보기 →</button></footer></article>`
      return
    }
    const n = ids.length
    deck = miniShuffle(ids)
    slots = astralSlots(ids)
    const row = n <= 5 ? n : Math.ceil(n / Math.ceil(n / 5))
    const mobile = n <= 3 ? n : n === 4 ? 2 : 3
    const board = wheel
      ? `<div class="orbit"><canvas width="1440" height="1440" aria-label="${esc(slots.map((i) => names[i]).join(', '))}"></canvas><i class="pin"></i></div>`
      : `<div class="deck" style="--size:${94 / row - 2}%;--small:${94 / mobile - 1}%">${deck.map((_, i) => `<button disabled class="back" data-tarot="${i}" aria-label="${i + 1}번째 타로 카드" style="--angle:${(i % row - (row - 1) / 2) * 1.7}deg"></button>`).join('')}</div>`
    // 차례인 사람은 순서에서 아직 안 뽑은 첫 사람. 칩과 결과는 순번이 아니라 그 사람의 뽑기를 찾아서 보여 준다
    const curId = seq[g.turn] ?? seq.find((id) => !g.picks.some((p) => p.member === id)) ?? seq[0]
    scene.innerHTML = `${heading}<h1>${person(curId)}님의 차례</h1><nav>${seq
      .map((id) => {
        const pick = g.picks.find((p) => p.member === id)
        return `<span class="${id === curId ? 'active' : ''}">${person(id)}${pick ? ` · ${esc(names[pick.bundle])}` : ''}</span>`
      })
      .join('')}</nav><main>${board}</main><div class="status" aria-live="polite"><p>${
      wheel ? `같은 역할이 마주 보는 두 칸에 있어요. 남은 역할당 확률은 1/${n}입니다.` : '카드를 섞고 있어요…'
    }</p></div><footer>${wheel ? '<button class="primary" data-spin>룰렛 돌리기</button>' : ''}</footer></article>`
    if (wheel) {
      const c = $('canvas') as HTMLCanvasElement
      const list = slots
      paint(c, list)
      if (!image.naturalWidth)
        image.onload = () => {
          if (c.isConnected) paint(c, list)
        }
    } else void shuffle()
  }

  const shuffle = async () => {
    busy = true
    const cards = [...scene.querySelectorAll<HTMLElement>('[data-tarot]')]
    const box = $('.deck')!.getBoundingClientRect()
    await Promise.all(
      cards.map((c, i) => {
        const r = c.getBoundingClientRect()
        const dx = box.left + box.width / 2 - r.left - r.width / 2
        const dy = box.top + box.height / 2 - r.top - r.height / 2
        const move = (x: number, a: number) => `translate(${dx + x}px,${dy}px) rotate(${a}deg)`
        const side = i % 2 ? 1 : -1
        const k = Math.min(100, box.width * 0.19)
        return run(
          c,
          [{ transform: move(0, i * 1.2) }, { transform: move(side * k, side * 13), offset: 0.2 }, { transform: move(0, -4), offset: 0.36 }, { transform: move(-side * k, side * -10), offset: 0.53 }, { transform: move(0, 0), offset: 0.7 }, { transform: `rotate(${c.style.getPropertyValue('--angle')})` }],
          1500,
          45 * i,
        )
      }),
    )
    if (!scene.isConnected && !short) return
    cards.forEach((c) => ((c as HTMLButtonElement).disabled = false))
    busy = false
    $('.status')!.innerHTML = `<p>남은 ${deck.length}장 중 한 장을 골라 주세요.</p>`
  }

  const choose = async (b: HTMLElement) => {
    busy = true
    const seq = order()
    const memberId = seq[g.turn] ?? seq.find((x) => !g.picks.some((p) => p.member === x))
    let id: number
    scene.querySelectorAll('button').forEach((x) => (x.disabled = true))
    if (wheel) {
      const pos = miniRand(slots.length)
      const a = astralAngle(slots.length, pos)
      const c = $('canvas') as HTMLCanvasElement
      id = slots[pos]
      // 돌리기 시작한 순간 저장: 도는 중에 새로고침해도 다시 뽑히지 않는다. 이미 뽑힌 묶음이면 멈추지 말고 다시 그린다
      if (!memberId || !miniPick(g, memberId, id)) {
        render()
        return
      }
      hooks.persist()
      shown = sig() // 이 기기가 방금 뽑았다. 다음 '다음 팀원' 누름이 '다른 기기가 진행함'으로 오해받지 않게
      b.textContent = '돌아가는 중…'
      await run(c, [{ transform: 'rotate(0deg)' }, { transform: `rotate(${a}deg)` }], 4350, 0, 'cubic-bezier(.12,.52,.09,1)')
      c.style.transform = `rotate(${a}deg)`
      paint(c, slots, pos)
    } else {
      id = deck[Number((b as HTMLElement).dataset.tarot)]
      // 카드를 고른 순간 저장
      if (!memberId || !miniPick(g, memberId, id)) {
        render()
        return
      }
      hooks.persist()
      shown = sig() // 이 기기가 방금 뽑았다. 다음 '다음 팀원' 누름이 '다른 기기가 진행함'으로 오해받지 않게
      const r = b.getBoundingClientRect()
      b.style.visibility = 'hidden'
      $('main')!.insertAdjacentHTML('beforeend', '<div class="focus"><div><span class="back"></span></div></div>')
      const el = $('.focus>div')!
      const z = el.getBoundingClientRect()
      await run(el, [{ transform: `translate(${r.left + r.width / 2 - z.left - z.width / 2}px,${r.top + r.height / 2 - z.top - z.height / 2}px) scale(${r.width / z.width})` }, { transform: 'translateY(-10px) scale(1.04)' }, { transform: 'none' }], 470)
      await run($('.focus .back')!, [{ transform: 'none' }, { transform: 'rotateY(90deg)' }], 285, 0, 'ease-in')
      el.innerHTML = `<div class="front"><em>✦ ☾ ✦</em><i style="background-position:${(id % 4) * 100 / 3}% ${Math.floor((id % 12) / 4) * 100 / 3}%"></i><b>${esc(names[id])}</b><em>✧</em></div>`
      await run($('.front')!, [{ transform: 'rotateY(-90deg)' }, { transform: 'none' }], 380, 0, 'ease-out')
    }
    if (!scene.isConnected) return
    busy = false
    $('.status')!.innerHTML = `<div class="result"><b>${person(memberId)} · ${esc(names[id])}</b><p>${details(id)}</p></div>`
    $('footer')!.innerHTML = `<button class="primary" data-continue>${g.done ? '배정 결과 확인' : '다음 팀원 →'}</button>`
    ;($('[data-leave]') as HTMLButtonElement).disabled = false
  }

  scene.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b || busy || b.disabled) return
    if (b.hasAttribute('data-leave')) return hooks.leave()
    // 뽑기·다음으로 넘어가기 전에, 그린 뒤로 게임이 바뀌었으면 지금 모습으로 다시 그리고 이 누름은 버린다
    if (reconcile()) return
    if (b.hasAttribute('data-finish')) hooks.finish()
    else if (b.hasAttribute('data-continue')) render()
    else if (!g.done && (b.hasAttribute('data-spin') || b.hasAttribute('data-tarot'))) void choose(b)
  }

  render()
  return host
}
