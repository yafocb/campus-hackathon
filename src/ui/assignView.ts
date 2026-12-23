import { esc, h } from './dom'
import { portrait } from './portrait'
import { assignFairly, round1, timeCheck } from '../core/fair'
import { MAX_REFUSALS } from '../core/plan'
import { roleMeta } from '../state/roles'
import { assignAll, daysLeft, go, memberById, startProject, state } from '../state/store'

/**
 * 배정 결과 + 이유 + 이의 제기.
 * 여기가 서비스의 핵심 차별점이라 "왜 이렇게 나눴는지"와 "적게 적어도 몫이 줄지 않는다"를 크게 보여준다.
 */
export const renderAssign = (): HTMLElement => {
  const root = h('div', { class: 'overlay' })
  const { plan, members } = state
  /** "시간을 적게 적으면?"을 시험하는 동안의 원래 값 */
  let trial: { id: string; hours: number } | null = null

  const endTrial = () => {
    if (trial) memberById(trial.id)!.hours = trial.hours
    trial = null
  }

  const draw = () => {
    assignAll()
    const r = plan.result!
    const byHours = assignFairly({ people: members, tasks: plan.tasks, shareBy: 'hours' })
    const played = new Map(plan.auctions.map((a) => [a.taskId, a.mult]))
    const left = MAX_REFUSALS - plan.refusals.length
    const eased = members.some((m) => m.relief?.approved)
    const last = members[members.length - 1]

    const cards = members.map((m) => {
      const mine = plan.tasks.filter((t) => r.owner[t.id] === m.id)
      const meta = m.role ? roleMeta(m.role) : undefined
      const time = timeCheck(m.hours, r.hours[m.id], daysLeft())
      const relief = m.relief
      return `
        <article class="assign">
          ${portrait(m)}
          <div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <b>${esc(m.name)}</b>
              ${meta ? `<span class="pill" style="border-color:${meta.color};color:${meta.color}">${meta.emoji} ${meta.label}</span>` : ''}
              ${relief?.approved ? `<span class="pill">몫 ${relief.percent}% 감면</span>` : ''}
            </div>
            <ul class="why tasks-why">${mine.map((t) => {
              const mult = played.get(t.id)
              return `<li><b>${esc(t.title)}</b> <span class="mono">${round1(r.points[t.id])}점</span>
                ${mult ? `<span class="amber mono">×${mult.toFixed(1)}</span>` : ''}
                <div>${esc(r.reasons[t.id])}</div>
                ${mult || left <= 0 ? '' : `<button class="link" data-refuse="${t.id}" data-who="${m.id}">이 일은 못 하겠어요</button>`}</li>`
            }).join('') || '<li>맡은 작업이 없어요</li>'}</ul>
            ${time.short > 0 || relief ? `<div class="notice slim">
              ${time.short > 0 ? `주 ${m.hours}시간으로는 마감까지 ${round1(time.short)}시간이 모자라요. 그래도 몫은 줄지 않아요. ` : ''}
              ${relief
                ? relief.approved
                  ? `<button class="link" data-relief="off" data-who="${m.id}">감면 취소</button>`
                  : `몫 ${relief.percent}% 감면을 신청했어요. <button class="link" data-relief="ok" data-who="${m.id}">팀이 승인</button> <button class="link" data-relief="off" data-who="${m.id}">취소</button>`
                : `사정이 있으면 <button class="link" data-relief="ask" data-who="${m.id}">몫 감면 신청</button>`}
            </div>` : ''}
          </div>
          <div class="score">
            <div class="mono muted" style="font-size:11px">부담 점수</div>
            <div class="mono" style="font-size:18px;color:${meta?.color ?? 'inherit'}">${r.load[m.id].toFixed(1)}</div>
            <div class="mono muted" style="font-size:11px">${r.hours[m.id]}시간</div>
          </div>
        </article>`
    }).join('')

    root.innerHTML = `
      <section class="card sheet">
        <h2>역할 배정 결과</h2>
        <p class="lede">
          ${eased ? '' : `1인 몫은 <b>${round1(r.share[last.id])}점</b>이에요. `}모두 자기 몫에서 <b>${round1(r.gap)}점</b> 안에 들었어요.
          점수는 작업 시간에 기피 업무 가산점을 곱한 값이에요.
        </p>
        ${r.warnings.length ? `<ul class="notice">${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
        <div class="assign-list">${cards}</div>
        <p class="muted" style="font-size:13px;margin:-8px 0 22px">이의는 팀 전체에서 ${MAX_REFUSALS}번까지 낼 수 있어요. ${left}번 남았어요.</p>

        <h3 class="mini">적어 낸 시간대로 나눴다면?</h3>
        <table class="compare">
          <thead><tr><th>팀원</th><th>적은 시간</th><th>시간 비례</th><th>팀퀘스트</th></tr></thead>
          <tbody>${members.map((m) => `<tr class="${trial?.id === m.id ? 'hot' : ''}"><td>${esc(m.name)}</td><td>주 ${m.hours}시간</td><td>${byHours.hours[m.id]}시간</td><td><b>${r.hours[m.id]}시간</b></td></tr>`).join('')}</tbody>
        </table>
        <button class="btn sm" id="trial">${trial ? `${esc(memberById(trial.id)!.name)}님의 시간을 원래대로` : `${esc(last.name)}님이 시간을 주 3시간으로 적으면?`}</button>

        <div class="row" style="margin-top:22px">
          <button class="btn ghost" id="back" style="flex:0 0 auto">← 게임 다시</button>
          <div style="flex:1"></div>
          <button class="btn primary" id="enter" style="flex:0 0 auto">동의하고 시작하기 →</button>
        </div>
      </section>
    `

    root.querySelectorAll<HTMLButtonElement>('[data-refuse]').forEach((b) => {
      b.onclick = () => {
        plan.refusals.push({ personId: b.dataset.who!, taskId: b.dataset.refuse! })
        draw()
      }
    })
    root.querySelectorAll<HTMLButtonElement>('[data-relief]').forEach((b) => {
      b.onclick = () => {
        const m = memberById(b.dataset.who!)!
        m.relief = b.dataset.relief === 'off' ? undefined : { percent: 50, approved: b.dataset.relief === 'ok' }
        draw()
      }
    })
    root.querySelector<HTMLButtonElement>('#trial')!.onclick = () => {
      if (trial) endTrial()
      else {
        trial = { id: last.id, hours: last.hours }
        last.hours = 3
      }
      draw()
    }
    root.querySelector<HTMLButtonElement>('#back')!.onclick = () => {
      endTrial()
      go('game')
    }
    root.querySelector<HTMLButtonElement>('#enter')!.onclick = () => {
      endTrial()
      assignAll()
      startProject()
    }
  }

  draw()
  return root
}
