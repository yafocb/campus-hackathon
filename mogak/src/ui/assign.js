import { REFUSAL_LIMIT } from '../domain/plan.js'
import { roleOf } from '../domain/roles.js'
import { round1, splitFairly, timeCheck } from '../domain/split.js'
import { assignRoles, daysLeft, go, memberById, startProject, state } from '../state/store.js'
import { el, esc } from './dom.js'
import { face } from './face.js'

export const assignView = () => {
  const n = el('div', { class: 'overlay' })
  const { plan: e, members: t } = state
  let i = null
  const s = () => {
    if (i) {
      memberById(i.id).hours = i.hours
    }
    i = null
  }
  const r = () => {
    assignRoles()
    const a = e.result
    const o = splitFairly({ people: t, tasks: e.tasks, shareBy: 'hours' })
    const f = new Map(e.auctions.map((d) => [d.taskId, d.mult]))
    const l = REFUSAL_LIMIT - e.refusals.length
    const c = t.some((d) => {
      return d.relief?.approved
    })
    const h = t[t.length - 1]
    const p = t
      .map((d) => {
        const v = e.tasks.filter((g) => a.owner[g.id] === d.id)
        const A = d.role ? roleOf(d.role) : undefined
        const m = timeCheck(d.hours, a.hours[d.id], daysLeft())
        const u = d.relief
        return `
        <article class="assign">
          ${face(d)}
          <div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <b>${esc(d.name)}</b>
              ${A ? `<span class="pill" style="border-color:${A.color};color:${A.color}">${A.emoji} ${A.label}</span>` : ''}
              ${u?.approved ? `<span class="pill">몫 ${u.percent}% 감면</span>` : ''}
            </div>
            <ul class="why tasks-why">${
              v
                .map((g) => {
                  const x = f.get(g.id)
                  return `<li><b>${esc(g.title)}</b> <span class="mono">${round1(a.points[g.id])}점</span>
                ${x ? `<span class="amber mono">×${x.toFixed(1)}</span>` : ''}
                <div>${esc(a.reasons[g.id])}</div>
                ${x || l <= 0 ? '' : `<button class="link" data-refuse="${g.id}" data-who="${d.id}">이 일은 못 하겠어요</button>`}</li>`
                })
                .join('') || '<li>맡은 작업이 없어요</li>'
            }</ul>
            ${
              m.short > 0 || u
                ? `<div class="notice slim">
              ${m.short > 0 ? `주 ${d.hours}시간으로는 마감까지 ${round1(m.short)}시간이 모자라요. 그래도 몫은 줄지 않아요. ` : ''}
              ${u ? (u.approved ? `<button class="link" data-relief="off" data-who="${d.id}">감면 취소</button>` : `몫 ${u.percent}% 감면을 신청했어요. <button class="link" data-relief="ok" data-who="${d.id}">팀이 승인</button> <button class="link" data-relief="off" data-who="${d.id}">취소</button>`) : `사정이 있으면 <button class="link" data-relief="ask" data-who="${d.id}">몫 감면 신청</button>`}
            </div>`
                : ''
            }
          </div>
          <div class="score">
            <div class="mono muted" style="font-size:11px">부담 점수</div>
            <div class="mono" style="font-size:18px;color:${A?.color ?? 'inherit'}">${a.load[d.id].toFixed(1)}</div>
            <div class="mono muted" style="font-size:11px">${a.hours[d.id]}시간</div>
          </div>
        </article>`
      })
      .join('')
    n.innerHTML = `
      <section class="card sheet">
        <h2>역할 배정 결과</h2>
        <p class="lede">
          ${c ? '' : `1인 몫은 <b>${round1(a.share[h.id])}점</b>이에요. `}모두 자기 몫에서 <b>${round1(a.gap)}점</b> 안에 들었어요.
          점수는 작업 시간에 기피 업무 가산점을 곱한 값이에요.
        </p>
        ${a.warnings.length ? `<ul class="notice">${a.warnings.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
        <div class="assign-list">${p}</div>
        <p class="muted" style="font-size:13px;margin:-8px 0 22px">이의는 팀 전체에서 ${REFUSAL_LIMIT}번까지 낼 수 있어요. ${l}번 남았어요.</p>

        <h3 class="mini">적어 낸 시간대로 나눴다면?</h3>
        <table class="compare">
          <thead><tr><th>팀원</th><th>적은 시간</th><th>시간 비례</th><th>팀퀘스트</th></tr></thead>
          <tbody>${t.map((d) => `<tr class="${i?.id === d.id ? 'hot' : ''}"><td>${esc(d.name)}</td><td>주 ${d.hours}시간</td><td>${o.hours[d.id]}시간</td><td><b>${a.hours[d.id]}시간</b></td></tr>`).join('')}</tbody>
        </table>
        <button class="btn sm" id="trial">${i ? `${esc(memberById(i.id).name)}님의 시간을 원래대로` : `${esc(h.name)}님이 시간을 주 3시간으로 적으면?`}</button>

        <div class="row" style="margin-top:22px">
          <button class="btn ghost" id="back" style="flex:0 0 auto">← 게임 다시</button>
          <div style="flex:1"></div>
          <button class="btn primary" id="enter" style="flex:0 0 auto">동의하고 시작하기 →</button>
        </div>
      </section>
    `
    n.querySelectorAll('[data-refuse]').forEach((d) => {
      d.onclick = () => {
        e.refusals.push({ personId: d.dataset.who, taskId: d.dataset.refuse })
        r()
      }
    })
    n.querySelectorAll('[data-relief]').forEach((d) => {
      d.onclick = () => {
        const v = memberById(d.dataset.who)
        v.relief = d.dataset.relief === 'off' ? undefined : { percent: 50, approved: d.dataset.relief === 'ok' }
        r()
      }
    })
    n.querySelector('#trial').onclick = () => {
      if (i) {
        s()
      } else {
        i = { id: h.id, hours: h.hours }
        h.hours = 3
      }
      r()
    }
    n.querySelector('#back').onclick = () => {
      s()
      go('game')
    }
    n.querySelector('#enter').onclick = () => {
      s()
      assignRoles()
      startProject()
    }
  }
  r()
  return n
}
