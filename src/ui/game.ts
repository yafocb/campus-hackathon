import { EXIT } from './route'
import { esc, h } from './dom'
import { portrait } from './portrait'
import {
  autoPlay, CAP, drawLots, drawPool, findDreaded, handsAt, openAuction, raise, takeByHand, type Auction,
} from '../core/auction'
import { overShare } from '../core/plan'
import type { PlanTask } from '../core/types'
import { roleMeta } from '../state/roles'
import { canLookAs, go, me, memberById, state } from '../state/store'
import type { Member } from '../state/types'

/** 가산점이 한 칸 오르는 간격 */
const TICK = 1500

/** 가상 팀원이 거부할 작업. 흔히 피하는 PPT 디자인과 발표 중 더 안 맞는 쪽을 고른다 */
const vetoOf = (m: Member, tasks: PlanTask[]): string => {
  const usual = tasks.filter((t) => t.title === 'PPT 디자인' || t.title === '발표하기')
  const pool = usual.length ? usual : tasks
  const fit = (t: PlanTask) => m.skill[t.role] * 0.3 + m.taste[t.role] * 0.7
  return pool.reduce((a, b) => (fit(b) < fit(a) ? b : a)).id
}

/**
 * 기피 업무 게임.
 * 1) 거부권 카드 1장씩 고르고 동시에 공개한다. 남의 눈치를 보고 따라가지 않게 하려는 것
 * 2) 2장 이상 몰린 작업은 가산점이 오르고, 먼저 손든 사람이 맡는다
 */
export const renderGame = (): HTMLElement => {
  const root = h('div', { class: 'overlay' })
  const { plan, members } = state
  // 함께 쓰는 진짜 팀원의 카드와 손은 지어내지 않는다. 아무도 손들지 않으면 추첨에는 함께 들어간다
  const others = members.filter((m) => !m.isMe && canLookAs(m))
  let mine = plan.vetoes[me().id] ?? ''
  let open = false
  /** 추첨에서 지금 불이 들어온 사람 */
  let lit = ''
  let drawing = false
  let timer = 0

  const taskOf = (id: string) => plan.tasks.find((t) => t.id === id)!
  const current = () => plan.auctions.find((a) => !a.winner)
  const set = (next: Auction) => {
    plan.auctions = plan.auctions.map((a) => (a.taskId === next.taskId ? next : a))
  }

  const reveal = () => {
    // 다른 기기에서 팀원이 고른 카드는 그대로 둔다
    plan.vetoes = { ...plan.vetoes, ...Object.fromEntries(others.map((m) => [m.id, vetoOf(m, plan.tasks)])), [me().id]: mine }
    if (!mine) delete plan.vetoes[me().id]
    plan.auctions = findDreaded(plan.vetoes).map(openAuction)
    plan.refusals = []
    open = true
    play()
  }

  const wait = (ms: number, next: () => void) => {
    clearTimeout(timer)
    timer = window.setTimeout(() => root.isConnected && next(), ms)
  }

  /** 한 칸씩 진행한다: 손드는 사람이 있으면 끝, 없으면 가산점을 올리고, 끝까지 없으면 추첨 */
  const play = () => {
    draw()
    const a = current()
    if (!a) return
    wait(TICK, () => {
      const free = others.filter((m) => !overShare(plan, members, m.id, a))
      const hand = handsAt(a, taskOf(a.taskId).role, free, plan.vetoes)[0]
      if (hand) set(takeByHand(a, hand.id))
      else if (a.mult < CAP - 1e-9) set(raise(a))
      else return draws(a)
      play()
    })
  }

  const draws = (a: Auction) => {
    const pool = drawPool(a.taskId, members, plan.vetoes)
    const room = pool.filter((m) => !overShare(plan, members, m.id, a))
    const names = room.length ? room : pool
    const done = drawLots(a, names)
    drawing = true
    let left = 10
    const spin = () => {
      lit = left > 0 ? names[left % names.length].id : done.winner!
      draw()
      if (left-- > 0) return wait(90 + (10 - left) * 25, spin)
      wait(500, () => {
        lit = ''
        drawing = false
        set(done)
        play()
      })
    }
    spin()
  }

  const seat = (m: Member, a?: Auction) => {
    const veto = plan.vetoes[m.id]
    const face = open ? (veto ? esc(taskOf(veto).title) : '쓰지 않음') : m.isMe && mine ? esc(taskOf(mine).title) : m.isMe ? '고르는 중' : '?'
    const out = a && veto === a.taskId
    return `<li class="seat ${out ? 'out' : ''} ${lit === m.id ? 'lit' : ''}">
      ${portrait(m)}
      <b>${esc(m.name)}</b>
      <span class="veto ${open || m.isMe ? '' : 'back'}">${face}</span>
    </li>`
  }

  const draw = () => {
    const a = current()
    const won = plan.auctions.filter((x) => x.winner)
    const finished = open && !a
    const blocked = a && (plan.vetoes[me().id] === a.taskId ? '거부권을 쓴 작업이에요' : overShare(plan, members, me().id, a) ? '이미 내 몫이 찼어요' : '')
    const t = a && taskOf(a.taskId)

    root.innerHTML = `
      <section class="card sheet">${EXIT}
        <h2>${open ? '기피 업무 나누기' : '거부권 카드 1장'}</h2>
        <p class="lede">${
          !open
            ? '정말 하기 싫은 작업 하나만 고르세요. 모두 고를 때까지 서로의 카드는 가려져 있어요.'
            : finished
              ? plan.auctions.length ? '기피 업무의 담당자가 모두 정해졌어요. 나머지는 몫이 같아지도록 나눌게요.' : '거부권이 한 작업에 몰리지 않아 기피 업무가 없어요. 바로 나눌게요.'
              : '거부권이 2장 이상 몰린 작업이에요. 가산점이 오르는 동안 먼저 손들면 맡고, 1.3배까지 없으면 추첨해요.'
        }</p>
        <ul class="seats">${members.map((m) => seat(m, a)).join('')}</ul>

        ${open ? '' : `<div class="chips">${plan.tasks.map((x) =>
          `<button class="chip" data-veto="${x.id}" aria-pressed="${mine === x.id}">${roleMeta(x.role).emoji} ${esc(x.title)}</button>`).join('')}</div>`}

        ${a && t ? `<div class="auction" aria-live="polite">
          <span class="muted">${esc(t.title)}</span>
          <strong class="mono">×${a.mult.toFixed(1)}</strong>
          <span>${t.hours}시간을 하면 <b>${Math.round(t.hours * a.mult * 10) / 10}점</b>으로 쳐 줘요</span>
          ${drawing ? '<span class="amber">추첨 중…</span>' : `<button class="btn primary" id="hand" ${blocked ? 'disabled' : ''}>${blocked || '✋ 내가 할게요'}</button>`}
        </div>` : ''}

        ${won.length ? `<ul class="won">${won.map((x) => `<li><b>${esc(taskOf(x.taskId).title)}</b>
          <span>${esc(memberById(x.winner!)?.name ?? '')}님이 ${x.by === 'hand' ? '손들어서' : '추첨으로'} 맡음</span>
          <span class="pill" style="border-color:var(--amber);color:var(--amber)">가산점 ×${x.mult.toFixed(1)}</span></li>`).join('')}</ul>` : ''}

        <div class="row" style="margin-top:22px">
          <button class="btn ghost" id="back" style="flex:0 0 auto">${open ? '← 카드 다시 고르기' : '← 뒤로'}</button>
          <div style="flex:1"></div>
          ${!open
            ? `<button class="btn primary" id="reveal" style="flex:0 0 auto">${mine ? '카드 공개 →' : '거부권 없이 공개 →'}</button>`
            : finished
              ? '<button class="btn primary" id="next" style="flex:0 0 auto">나머지 배정 받기 →</button>'
              : `<button class="btn" id="skip" style="flex:0 0 auto" ${drawing ? 'disabled' : ''}>바로 결과 보기</button>`}
        </div>
      </section>
    `

    const on = (id: string, fn: () => void) => {
      const el = root.querySelector<HTMLButtonElement>(`#${id}`)
      if (el) el.onclick = fn
    }
    root.querySelectorAll<HTMLButtonElement>('[data-veto]').forEach((b) => {
      b.onclick = () => {
        mine = mine === b.dataset.veto ? '' : b.dataset.veto!
        draw()
      }
    })
    on('reveal', reveal)
    on('hand', () => {
      set(takeByHand(a!, me().id))
      play()
    })
    on('skip', () => {
      clearTimeout(timer)
      for (const x of plan.auctions.filter((y) => !y.winner)) {
        const free = members.filter((m) => !overShare(plan, members, m.id, { ...x, mult: CAP }))
        set(autoPlay(x, taskOf(x.taskId).role, free.length ? free : members, plan.vetoes))
      }
      draw()
    })
    on('next', () => go('assign'))
    on('back', () => {
      clearTimeout(timer)
      if (!open) return go(state.mode === 'game' ? 'brief' : 'survey')
      plan.vetoes = {}
      plan.auctions = []
      open = false
      draw()
    })
  }

  // 배정 화면에서 돌아왔으면 끝난 상태를 그대로 보여 준다
  open = plan.auctions.length > 0 || Object.keys(plan.vetoes).length > 0
  if (open) queueMicrotask(play)
  draw()
  return root
}
