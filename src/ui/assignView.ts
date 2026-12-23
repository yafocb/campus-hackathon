import { partsIn, splitHelp } from './aiSplit'
import { bindWhy } from './aiWhy'
import { beforeLeave, EXIT } from './route'
import { esc, h } from './dom'
import { planCompare } from './fair'
import { portrait } from './portrait'
import { toast } from './toast'
import { miniForm, openIn } from './votes'
import { assignFairly, round1, timeCheck } from '../core/fair'
import { miniStale } from '../core/mini'
import { MAX_REFUSALS } from '../core/plan'
import { WAIT_DAYS } from '../core/vote'
import { demoRelief } from '../state/demo'
import { askRelief, assignAll, dropRelief, RELIEF, reliefAgreed, splitWork, startProject } from '../state/project'
import { roleMeta } from '../state/roles'
import { daysLeft, go, memberById, planTask, state } from '../state/store'
import type { Member } from '../state/types'

/**
 * 배정 결과 + 이유 + 이의 제기.
 * 여기가 서비스의 핵심 차별점이라 "똑같이 나눴다"는 것은 막대로 맨 위에, "왜 이렇게 나눴는지"는 펼치면 나오게,
 * "적게 적어도 몫이 줄지 않는다"는 표로 보여 준다.
 */
export const renderAssign = (): HTMLElement => {
  const root = h('div', { class: 'overlay' })
  const { plan, members } = state
  /** 게임으로 나눈 결과인지. 눌러도 담당이 바뀌지 않는 것들(못 하겠어요·감면·나누기)은 숨긴다 */
  const game = state.mode === 'game' && !!plan.mini?.done && !miniStale(plan, members)
  // 게임이 끝나지 않았는데 주소로 들어왔으면 게임 화면으로 보낸다
  if (state.mode === 'game' && !game) {
    queueMicrotask(() => state.screen === 'assign' && go('game'))
    return root
  }
  /** "시간을 적게 적으면?"을 시험하는 동안의 원래 값 */
  let trial: { id: string; hours: number } | null = null
  /** 이유를 펼쳐 둔 사람. 다시 나눠도 닫히지 않는다 */
  const opened = new Set<string>()

  const endTrial = () => {
    if (trial) memberById(trial.id)!.hours = trial.hours
    trial = null
  }

  /** 시간이 모자라다는 알림과 몫 감면. 신청은 본인만, 결정은 나머지 모두가 한다 */
  const reliefArea = (m: Member): string => {
    // 게임으로 나눈 결과에는 감면이 없다
    if (game) return ''
    const short = timeCheck(m.hours, plan.result!.hours[m.id], daysLeft()).short
    const lack = short > 0 ? `주 ${m.hours}시간으로는 제출일까지 ${round1(short)}시간이 모자라요. 그래도 몫은 줄지 않아요. ` : ''
    let ask = ''
    if (reliefAgreed(m)) ask = m.isMe ? '<span>나머지 팀원이 모두 동의했어요.</span><button class="btn sm ghost" data-relief="drop">감면 취소</button>' : ''
    else if (m.relief)
      ask = `<span>몫 ${m.relief.percent}% 감면을 신청했어요. 나머지 ${members.length - 1}명이 모두 동의해야 해요 (${m.relief.yes.length}명 동의).</span>
        ${m.isMe ? '<button class="btn sm" data-relief="demo">시연용: 가상 팀원이 답하기</button><button class="btn sm ghost" data-relief="drop">취소</button>' : ''}`
    else if (m.isMe) ask = `<span>사정이 있으면</span><button class="btn sm" data-relief="ask">몫 ${RELIEF}% 감면 신청</button>`
    return lack || ask ? `<div class="notice slim relief">${lack ? `<span>${lack}</span>` : ''}${ask}</div>` : ''
  }

  const card = (m: Member): string => {
    const r = plan.result!
    const played = new Map(plan.auctions.map((a) => [a.taskId, a.mult]))
    const canRefuse = m.isMe && !game && plan.refusals.length < MAX_REFUSALS
    const meta = m.role ? roleMeta(m.role) : undefined
    const tasks = plan.tasks.filter((t) => r.owner[t.id] === m.id)
    return `
      <article class="assign">
        ${portrait(m)}
        <div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <b>${esc(m.name)}</b>
            ${meta ? `<span class="pill dyed" style="--dye:${meta.color}">${meta.emoji} ${meta.label}</span>` : ''}
            ${!game && reliefAgreed(m) ? `<span class="pill">몫 ${m.relief!.percent}% 감면</span>` : ''}
          </div>
          <ul class="why tasks-why">${tasks.map((t) => {
            const mult = played.get(t.from ?? t.id)
            return `<li><b>${esc(t.title)}</b> <span class="mono">${round1(r.points[t.id])}점</span>
              ${mult ? `<span class="amber mono">×${mult.toFixed(1)}</span>` : ''}
              ${m.isMe ? `<button class="btn sm" data-ask-why="${t.id}" aria-expanded="false" hidden>왜 제가 이 일이에요?</button>` : ''}
              ${mult || !canRefuse ? '' : `<button class="btn sm" data-refuse="${t.id}">이 일은 못 하겠어요</button>`}</li>`
          }).join('') || '<li>맡은 작업이 없어요</li>'}</ul>
          ${tasks.length ? `<details class="reasons" data-why="${m.id}" ${opened.has(m.id) ? 'open' : ''}><summary>왜 이렇게 나눴나요?</summary>
            <ul>${tasks.map((t) => {
              const why = r.reasons[t.id]
              return `<li><b>${esc(t.title)}</b> ${esc(why.text)}${m.isMe && why.own ? ` (${esc(why.own)})` : ''}</li>`
            }).join('')}</ul></details>` : ''}
          ${reliefArea(m)}
        </div>
        <div class="score">
          <small class="muted">부담 점수</small>
          <b class="dyed" style="--dye:${meta?.color ?? 'var(--text)'}">${r.load[m.id].toFixed(1)}</b>
          <span class="muted">${r.hours[m.id]}시간</span>
        </div>
      </article>`
  }

  const draw = () => {
    assignAll()
    const r = plan.result!
    const byHours = assignFairly({ people: members, tasks: plan.tasks, shareBy: 'hours' })
    const last = members[members.length - 1]
    const big = r.tooBig ? planTask(r.tooBig) : undefined

    root.innerHTML = `
      <section class="card sheet">${EXIT}
        <h2>역할 배정 결과</h2>
        ${planCompare(members, plan, game ? () => '' : (m) => (reliefAgreed(m) ? ` <small>몫 ${m.relief!.percent}% 감면</small>` : ''))}
        ${r.warnings.length ? `<ul class="notice">${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
        ${!game && big && big.hours > 1 ? `<div class="notice slim split">‘${esc(big.title)}’이 ${big.hours}시간으로 커서 고르게 나누지 못했어요.
          <button class="btn sm" id="split">둘로 나누기</button><div class="slot"></div></div>` : ''}
        <div class="assign-list">${members.map(card).join('')}</div>
        <p class="muted" style="font-size:13px;margin:-8px 0 22px">${game ? '게임 추첨 결과입니다. 역할과 업무를 확인하고 시작하세요.' : `못 하겠다는 말은 팀 전체에서 ${MAX_REFUSALS}번까지 할 수 있어요. ${MAX_REFUSALS - plan.refusals.length}번 남았어요.`}</p>
        <section id="why"></section>

        <h3 class="mini">적어 낸 시간대로 나눴다면?</h3>
        <table class="compare">
          <thead><tr><th>팀원</th><th>적은 시간</th><th>시간 비례</th><th>모각팀플</th></tr></thead>
          <tbody>${members.map((m) => `<tr class="${trial?.id === m.id ? 'hot' : ''}"><td>${esc(m.name)}</td><td>주 ${m.hours}시간</td><td>${byHours.hours[m.id]}시간</td><td><b>${r.hours[m.id]}시간</b></td></tr>`).join('')}</tbody>
        </table>
        <button class="btn sm" id="trial">${trial ? `${esc(memberById(trial.id)!.name)}님의 시간을 원래대로` : `${esc(last.name)}님이 시간을 주 3시간으로 적으면?`}</button>

        <h3 class="mini" style="margin-top:22px">시작하면 이 규칙으로 함께해요</h3>
        <ul class="rules">
          <li>작업을 지우거나 시간, 완료 조건, 날짜를 바꾸려면 팀원 과반이 찬성해야 해요.</li>
          <li>목표일이 ${WAIT_DAYS}일 넘게 지난 작업은 나머지 팀원이 정해 다른 사람에게 넘길 수 있어요.</li>
          <li>결과물 확인이 ${WAIT_DAYS}일 동안 없으면 다른 팀원도 확인할 수 있어요.</li>
          <li>팀원이 빠지거나 들어오면 과반의 찬성으로 남은 일을 다시 나눠요.</li>
        </ul>

        <div class="row" style="margin-top:22px">
          <button class="btn ghost" id="back" style="flex:0 0 auto">${game ? '← 추첨 결과' : '← 게임 다시'}</button>
          <div style="flex:1"></div>
          <button class="btn primary" id="enter" style="flex:0 0 auto">동의하고 시작하기 →</button>
        </div>
      </section>
    `

    const click = (q: string, fn: (d: DOMStringMap) => void) =>
      root.querySelectorAll<HTMLButtonElement>(q).forEach((b) => (b.onclick = () => fn(b.dataset)))
    root.querySelectorAll<HTMLDetailsElement>('[data-why]').forEach((el) => (el.ontoggle = () => (el.open ? opened.add(el.dataset.why!) : opened.delete(el.dataset.why!))))
    click('[data-refuse]', (d) => {
      plan.refusals.push({ personId: members.find((m) => m.isMe)!.id, taskId: d.refuse! })
      draw()
      const to = memberById(plan.result!.owner[d.refuse!])!
      // 둘뿐인 팀에서는 모두가 못 한다고 해서 거부가 풀릴 수 있다. 그 까닭은 위쪽 알림에 뜬다
      if (!to.isMe) toast(`${planTask(d.refuse!)!.title} → ${to.name}님. 나머지도 다시 맞췄어요.`)
    })
    click('[data-relief]', (d) => {
      if (d.relief === 'ask') askRelief()
      else if (d.relief === 'drop') dropRelief()
      else demoRelief(members.find((m) => m.isMe)!.id)
      draw()
    })
    click('#split', () => openIn(root.querySelector<HTMLElement>('.split .slot')!, 'split', () => splitHelp(big!, miniForm(
      `<div class="line"><input name="first" value="${esc(big!.title)} 1" aria-label="첫 번째 이름" /></div>
       <div class="line"><input name="second" value="${esc(big!.title)} 2" aria-label="두 번째 이름" />
         <label class="hours"><input type="number" name="hours" min="1" max="${big!.hours - 1}" value="${Math.floor(big!.hours / 2)}" aria-label="두 번째 시간" /> 시간</label>
         <button class="btn sm primary">나누고 다시 배정</button></div>`,
      (d) => {
        splitWork(big!.id, String(d.get('first')), { title: String(d.get('second')), hours: Number(d.get('hours')) }, partsIn(d))
        draw()
      },
    ))))
    click('#trial', () => {
      if (trial) endTrial()
      else {
        trial = { id: last.id, hours: last.hours }
        last.hours = 3
      }
      draw()
    })
    click('#back', () => {
      endTrial()
      go('game')
    })
    click('#enter', () => {
      endTrial()
      // 게임으로 나눈 결과가 지금 팀·할 일과 맞지 않으면(그사이 팀원이 들어오는 등) 자동 배정으로 넘어가지 않고
      // 게임 화면으로 보내 다시 뽑게 한다. assignAll은 게임에서 뽑기가 맞지 않으면 false를 돌려준다
      if (!assignAll()) {
        go('game')
        return
      }
      startProject()
    })
    bindWhy(root)
  }

  draw()
  beforeLeave(endTrial)
  return root
}
