import { dday, esc, h, stepBar } from './dom'
import { buildPrompt, readAiAnswer } from '../core/brief'
import { planFrom, type Plan } from '../core/plan'
import type { PlanTask } from '../core/types'
import { ROLES, roleMeta } from '../state/roles'
import { daysLeft, dueDay, go, setDue, state } from '../state/store'
import type { RoleKey } from '../state/types'

/** 보던 쪽. 0은 마감일과 목록, 1부터는 묶음(대주제) 하나씩. 다음 화면에 갔다 와도 그 자리로 돌아온다 */
const steps = new WeakMap<Plan, number>()

/** 표에 없는 작업이 모이는 묶음. 비어 있어도 마지막 쪽으로 늘 있다 */
const EXTRA = '추가'
const nameOf = (topic: string) => (topic === EXTRA ? '그 밖의 할 일' : topic)

const hoursOf = (tasks: PlanTask[]) => tasks.reduce((a, t) => a + t.hours, 0)

const ADDED = '팀이 직접 추가함'

const evidence = (text: string) =>
  text === ADDED ? ADDED : text ? `“${esc(text)}”` : '<b class="amber">안내문에 없는 작업이에요.</b> 필요 없으면 지워 주세요'

/**
 * 안내문에서 뽑은 할 일을 팀이 확인하는 화면. 한 번에 한 묶음만 보여 준다.
 * 근거 문장을 함께 보여 주고, 마감일이 없으면 지어내지 않고 묻는다.
 */
export const renderBrief = (): HTMLElement => {
  const root = h('div', { class: 'overlay' })
  let message = ''
  let aiOpen = false
  let answer = ''

  const move = (step: number) => {
    steps.set(state.plan, step)
    draw(true)
    root.scrollTop = 0
  }

  const leave = () => {
    if (!state.project.dueAt) message = '마감일을 넣어 주세요.'
    else if (!state.plan.tasks.length) message = '할 일을 하나 이상 넣어 주세요.'
    else return go(state.mode === 'game' ? 'game' : 'survey')
    move(0)
  }

  /** 첫 쪽: 마감일과 묶음 목록 */
  const firstPage = (topics: string[]) => {
    const { plan } = state
    return `
      <h2 tabindex="-1">할 일 ${plan.tasks.length}개를 찾았어요</h2>
      <p class="lede">모두 ${hoursOf(plan.tasks)}시간이에요. 마감일을 확인하고 하나씩 살펴보세요.</p>
      ${message ? `<p class="form-error" role="alert">${esc(message)}</p>` : ''}
      ${plan.notes.length ? `<ul class="notice">${plan.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      <label class="field due"><span>마감일 ${dueDay() ? `<b class="mono">${dday(daysLeft())}</b>` : '<b class="amber">꼭 넣어 주세요</b>'}</span>
        <input id="due" type="date" value="${dueDay()}" /></label>
      <div class="picks">${topics.map((t, i) => {
        const mine = plan.tasks.filter((x) => x.topic === t)
        return `<button class="option" data-go="${i + 1}"><b>${esc(nameOf(t))}</b><span class="muted">${mine.length ? `${mine.length}개 · ${hoursOf(mine)}시간` : '없음'}</span></button>`
      }).join('')}</div>
      <details class="fold" ${aiOpen ? 'open' : ''}>
        <summary>ChatGPT나 Claude로 다시 뽑기</summary>
        <p class="muted">지금은 정해진 규칙으로 뽑아요. 요청문을 AI에게 보내고 답변을 붙여 넣으면 그 결과로 바꿔요.</p>
        <button class="btn sm" id="copy">1. 요청문 복사</button>
        <label class="field" style="margin-top:12px"><span>2. AI의 답변</span><textarea id="answer" rows="4">${esc(answer)}</textarea></label>
        <button class="btn sm" id="apply">3. 답변 적용</button>
      </details>`
  }

  /** 묶음 한 쪽 */
  const topicPage = (topics: string[], step: number) => {
    const topic = topics[step - 1]
    const mine = state.plan.tasks.filter((t) => t.topic === topic)
    const role = mine[0]?.role ?? 'planning'
    const subs = [...new Set(mine.map((t) => t.sub))]
    return `
      <nav class="chips" aria-label="묶음 고르기">${['마감일', ...topics].map((t, i) =>
        `<button class="chip pick" data-go="${i}" aria-pressed="${i === step}">${esc(nameOf(t))}</button>`).join('')}</nav>
      <h2 tabindex="-1">${esc(nameOf(topic))}</h2>
      <p class="lede">${mine.length
        ? `작업 ${mine.length}개, ${hoursOf(mine)}시간이에요. 시간을 고치거나 필요 없는 작업을 지워 주세요.`
        : '안내문에서 빠진 일이 있으면 더하세요. 없으면 그냥 넘어가도 돼요.'}</p>
      ${subs.map((sub) => {
        const tasks = mine.filter((t) => t.sub === sub)
        // 근거가 모두 같으면 한 번만 적는다
        const same = new Set(tasks.map((t) => t.evidence)).size === 1
        return `<section class="plan-sub">
          <h3>${esc(sub)}</h3>
          ${same ? `<p class="why-line">${evidence(tasks[0].evidence)}</p>` : ''}
          ${tasks.map((t) => `<div class="plan-task">
            <span class="grow">${roleMeta(t.role).emoji} ${esc(t.title)}${same ? '' : `<small class="why-line">${evidence(t.evidence)}</small>`}</span>
            <label><input type="number" min="1" max="20" value="${t.hours}" data-hours="${t.id}" aria-label="${esc(t.title)} 시간" /> 시간</label>
            <button class="x" data-remove="${t.id}" aria-label="${esc(t.title)} 삭제">✕</button>
          </div>`).join('')}
        </section>`
      }).join('')}
      <div class="add-row">
        <input id="newTitle" placeholder="${topic === EXTRA ? '예: 현장 답사' : '빠진 작업 추가…'}" aria-label="추가할 작업 이름" />
        <select id="newRole" aria-label="분야">${ROLES.map((r) => `<option value="${r.key}" ${r.key === role ? 'selected' : ''}>${r.label}</option>`).join('')}</select>
        <button class="btn sm" id="add">추가</button>
      </div>`
  }

  const draw = (moved = false) => {
    const { plan } = state
    const topics = [...new Set(plan.tasks.map((t) => t.topic).filter((t) => t !== EXTRA)), EXTRA]
    const step = Math.min(steps.get(plan) ?? 0, topics.length)
    const after = state.mode === 'game' ? '거부권 카드 꺼내기' : '역량 테스트 시작'
    const next = step === topics.length ? after : step ? `다음: ${nameOf(topics[step])}` : '하나씩 확인하기'

    root.innerHTML = `
      <section class="card sheet step">
        ${stepBar(step + 1, topics.length + 1)}
        <div class="${moved ? 'moved' : ''}">${step ? topicPage(topics, step) : firstPage(topics)}</div>
        <div class="foot ${step ? '' : 'three'}">
          <button class="btn ghost" id="back">${step ? '← 이전' : '← 안내문 고치기'}</button>
          ${step ? '' : `<button class="btn ghost" id="skip">확인 건너뛰기</button>`}
          <button class="btn primary" id="next">${esc(next)} →</button>
        </div>
      </section>
    `
    message = ''
    if (moved) root.querySelector('h2')!.focus()

    const on = <T extends HTMLElement>(q: string, fn: (el: T) => void) => root.querySelectorAll<T>(q).forEach(fn)
    on('[data-go]', (el) => (el.onclick = () => move(Number(el.dataset.go))))
    on('#back', (el) => (el.onclick = () => (step ? move(step - 1) : go('landing'))))
    on('#next', (el) => (el.onclick = () => (step < topics.length ? move(step + 1) : leave())))
    on('#skip', (el) => (el.onclick = leave))

    on<HTMLInputElement>('#due', (el) => {
      el.onchange = () => {
        setDue(el.value)
        plan.notes = plan.notes.filter((n) => !n.includes('마감일'))
        draw()
      }
    })
    on<HTMLInputElement>('[data-hours]', (el) => {
      el.onchange = () => {
        plan.tasks.find((t) => t.id === el.dataset.hours)!.hours = Math.min(20, Math.max(1, Number(el.value) || 1))
        draw()
      }
    })
    on('[data-remove]', (el) => {
      el.onclick = () => {
        const id = el.dataset.remove!
        plan.tasks = plan.tasks.filter((t) => t.id !== id).map((t) => ({ ...t, after: t.after.filter((a) => a !== id) }))
        draw()
      }
    })

    const add = () => {
      const title = root.querySelector<HTMLInputElement>('#newTitle')!.value.trim()
      if (!title) return
      const topic = topics[step - 1]
      plan.tasks.push({
        id: `t${Math.random().toString(36).slice(2, 8)}`,
        topic,
        sub: plan.tasks.filter((t) => t.topic === topic).at(-1)?.sub ?? '추가 작업',
        title,
        role: root.querySelector<HTMLSelectElement>('#newRole')!.value as RoleKey,
        hours: 3,
        after: [],
        doneWhen: ['결과물 파일', '이어받는 사람이 바로 쓸 수 있음'],
        evidence: ADDED,
      })
      draw()
      root.querySelector<HTMLInputElement>('#newTitle')!.focus()
    }
    on('#add', (el) => (el.onclick = add))
    on('#newTitle', (el) => {
      el.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) add()
      }
    })

    on<HTMLDetailsElement>('details', (el) => (el.ontoggle = () => (aiOpen = el.open)))
    on<HTMLTextAreaElement>('#answer', (el) => (el.oninput = () => (answer = el.value)))
    on('#copy', (el) => {
      el.onclick = () => {
        const prompt = buildPrompt(plan.brief)
        const byHand = () => {
          answer = prompt
          message = '자동 복사가 막혀 있어요. 아래 2번 칸에 넣은 요청문을 직접 복사해 주세요.'
          draw()
        }
        if (!navigator.clipboard) return byHand()
        navigator.clipboard.writeText(prompt).then(() => (el.textContent = '복사했어요. AI에게 보내세요'), byHand)
      }
    })
    on('#apply', (el) => {
      el.onclick = () => {
        try {
          const { tasks, notes } = readAiAnswer(answer, plan.brief)
          state.plan = planFrom({ tasks, notes, safeText: plan.brief })
          answer = ''
          aiOpen = false
        } catch (e) {
          message = e instanceof Error ? e.message : 'AI 답변을 읽지 못했어요.'
        }
        move(0)
      }
    })
  }

  draw()
  return root
}
