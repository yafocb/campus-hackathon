import {
  MULT_MAX,
  drawLots,
  drawPool,
  dreadedTasks,
  handUp,
  newAuction,
  raiseMult,
  runAuction,
  willingPeople,
} from '../domain/auction.js'
import { wouldOverload } from '../domain/plan.js'
import { roleOf } from '../domain/roles.js'
import { go, me, memberById, state } from '../state/store.js'
import { el, esc } from './dom.js'
import { face } from './face.js'

export const ROUND_MS = 1500

export const demoVeto = (n, e) => {
  const t = e.filter((r) => r.title === 'PPT 디자인' || r.title === '발표하기')
  const i = t.length ? t : e
  const s = (r) => n.skill[r.role] * 0.3 + n.taste[r.role] * 0.7
  return i.reduce((r, a) => (s(a) < s(r) ? a : r)).id
}

export const gameView = () => {
  const n = el('div', { class: 'overlay' })
  const { plan: e, members: t } = state
  const i = t.filter((g) => !g.isMe)
  let s = e.vetoes[me().id] ?? ''
  let r = false
  let a = ''
  let o = false
  let f = 0
  const l = (g) => e.tasks.find((x) => x.id === g)
  const c = () => e.auctions.find((g) => !g.winner)
  const h = (g) => {
    e.auctions = e.auctions.map((x) => (x.taskId === g.taskId ? g : x))
  }
  const p = () => {
    e.vetoes = Object.fromEntries(i.map((g) => [g.id, demoVeto(g, e.tasks)]))
    if (s) {
      e.vetoes[me().id] = s
    }
    e.auctions = dreadedTasks(e.vetoes).map(newAuction)
    e.refusals = []
    r = true
    v()
  }
  const d = (g, x) => {
    clearTimeout(f)
    f = window.setTimeout(() => n.isConnected && x(), g)
  }
  const v = () => {
    u()
    const g = c()
    if (g) {
      d(ROUND_MS, () => {
        const x = i.filter((R) => !wouldOverload(e, t, R.id, g))
        const P = willingPeople(g, l(g.taskId).role, x, e.vetoes)[0]
        if (P) {
          h(handUp(g, P.id))
        } else if (g.mult < MULT_MAX - 1e-9) {
          h(raiseMult(g))
        } else return A(g)
        v()
      })
    }
  }
  const A = (g) => {
    const x = drawPool(g.taskId, t, e.vetoes)
    const P = x.filter((w) => !wouldOverload(e, t, w.id, g))
    const R = P.length ? P : x
    const D = drawLots(g, R)
    o = true
    let y = 10
    const S = () => {
      a = y > 0 ? R[y % R.length].id : D.winner
      u()
      if (y-- > 0) return d(90 + (10 - y) * 25, S)
      d(500, () => {
        a = ''
        o = false
        h(D)
        v()
      })
    }
    S()
  }
  const m = (g, x) => {
    const P = e.vetoes[g.id]
    const R = r ? (P ? esc(l(P).title) : '쓰지 않음') : g.isMe && s ? esc(l(s).title) : g.isMe ? '고르는 중' : '?'
    return `<li class="seat ${x && P === x.taskId ? 'out' : ''} ${a === g.id ? 'lit' : ''}">
      ${face(g)}
      <b>${esc(g.name)}</b>
      <span class="veto ${r || g.isMe ? '' : 'back'}">${R}</span>
    </li>`
  }
  const u = () => {
    const g = c()
    const x = e.auctions.filter((S) => S.winner)
    const P = r && !g
    const R =
      g &&
      (e.vetoes[me().id] === g.taskId
        ? '거부권을 쓴 작업이에요'
        : wouldOverload(e, t, me().id, g)
          ? '이미 내 몫이 찼어요'
          : '')
    const D = g && l(g.taskId)
    n.innerHTML = `
      <section class="card sheet">
        <h2>${r ? '기피 업무 나누기' : '거부권 카드 1장'}</h2>
        <p class="lede">${r ? (P ? (e.auctions.length ? '기피 업무의 담당자가 모두 정해졌어요. 나머지는 몫이 같아지도록 나눌게요.' : '거부권이 한 작업에 몰리지 않아 기피 업무가 없어요. 바로 나눌게요.') : '거부권이 2장 이상 몰린 작업이에요. 가산점이 오르는 동안 먼저 손들면 맡고, 1.3배까지 없으면 추첨해요.') : '정말 하기 싫은 작업 하나만 고르세요. 모두 고를 때까지 서로의 카드는 가려져 있어요.'}</p>
        <ul class="seats">${t.map((S) => m(S, g)).join('')}</ul>

        ${r ? '' : `<div class="chips">${e.tasks.map((S) => `<button class="chip" data-veto="${S.id}" aria-pressed="${s === S.id}">${roleOf(S.role).emoji} ${esc(S.title)}</button>`).join('')}</div>`}

        ${
          g && D
            ? `<div class="auction" aria-live="polite">
          <span class="muted">${esc(D.title)}</span>
          <strong class="mono">×${g.mult.toFixed(1)}</strong>
          <span>${D.hours}시간을 하면 <b>${Math.round(D.hours * g.mult * 10) / 10}점</b>으로 쳐 줘요</span>
          ${o ? '<span class="amber">추첨 중…</span>' : `<button class="btn primary" id="hand" ${R ? 'disabled' : ''}>${R || '✋ 내가 할게요'}</button>`}
        </div>`
            : ''
        }

        ${
          x.length
            ? `<ul class="won">${x
                .map((S) => {
                  return `<li><b>${esc(l(S.taskId).title)}</b>
          <span>${esc(memberById(S.winner)?.name ?? '')}님이 ${S.by === 'hand' ? '손들어서' : '추첨으로'} 맡음</span>
          <span class="pill" style="border-color:var(--amber);color:var(--amber)">가산점 ×${S.mult.toFixed(1)}</span></li>`
                })
                .join('')}</ul>`
            : ''
        }

        <div class="row" style="margin-top:22px">
          <button class="btn ghost" id="back" style="flex:0 0 auto">${r ? '← 카드 다시 고르기' : '← 뒤로'}</button>
          <div style="flex:1"></div>
          ${r ? (P ? '<button class="btn primary" id="next" style="flex:0 0 auto">나머지 배정 받기 →</button>' : `<button class="btn" id="skip" style="flex:0 0 auto" ${o ? 'disabled' : ''}>바로 결과 보기</button>`) : `<button class="btn primary" id="reveal" style="flex:0 0 auto">${s ? '카드 공개 →' : '거부권 없이 공개 →'}</button>`}
        </div>
      </section>
    `
    const y = (S, w) => {
      const b = n.querySelector(`#${S}`)
      if (b) {
        b.onclick = w
      }
    }
    n.querySelectorAll('[data-veto]').forEach((S) => {
      S.onclick = () => {
        s = s === S.dataset.veto ? '' : S.dataset.veto
        u()
      }
    })
    y('reveal', p)
    y('hand', () => {
      h(handUp(g, me().id))
      v()
    })
    y('skip', () => {
      clearTimeout(f)
      for (const S of e.auctions.filter((w) => !w.winner)) {
        const w = t.filter((b) => !wouldOverload(e, t, b.id, { ...S, mult: MULT_MAX }))
        h(runAuction(S, l(S.taskId).role, w.length ? w : t, e.vetoes))
      }
      u()
    })
    y('next', () => go('assign'))
    y('back', () => {
      clearTimeout(f)
      if (!r) return go(state.mode === 'game' ? 'brief' : 'survey')
      e.vetoes = {}
      e.auctions = []
      r = false
      u()
    })
  }
  r = e.auctions.length > 0 || Object.keys(e.vetoes).length > 0
  if (r) {
    queueMicrotask(v)
  }
  u()
  return n
}
