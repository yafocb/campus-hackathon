import { readerBox, waitView } from './aiRead'
import { atStep, EXIT, syncRoute } from './route'
import { dday, esc, h, stepBar } from './dom'
import { usePasted } from '../ai/reading'
import { tellHidden } from './hidden'
import { buildPrompt } from '../core/brief'
import { DATE_NAMES, LAST_TIME, todayText, type DateKind } from '../core/dates'
import { MINI_GAMES } from '../core/mini'
import { miniChosen } from './mini'
import { dropTask, type Plan } from '../core/plan'
import { scrub } from '../core/safety'
import { POINTS } from '../core/terms'
import type { PlanTask } from '../core/types'
import { hide } from '../state/hide'
import { ADDED } from '../state/project'
import { ROLES, roleMeta } from '../state/roles'
import { dateOf, daysLeft, go, state, uid } from '../state/store'
import type { RoleKey } from '../state/types'

/** 보던 쪽. 0은 날짜와 목록, 그다음은 제출 조건과 묶음(대주제) 하나씩. 다음 화면에 갔다 와도 그 자리로 돌아온다 */
const steps = new WeakMap<Plan, number>()

/** 안내문의 제출 조건을 보는 쪽 */
const TERMS = '제출 조건'
/** 표에 없는 작업이 모이는 묶음. 비어 있어도 마지막 쪽으로 늘 있다 */
const EXTRA = '추가'
const nameOf = (page: string) => (page === EXTRA ? '그 밖의 할 일' : page)

const hoursOf = (tasks: PlanTask[]) => tasks.reduce((a, t) => a + t.hours, 0)

const evidence = (text: string) =>
  text === ADDED ? ADDED : text ? `“${esc(text)}”` : '<b class="amber">안내문에 없는 작업이에요.</b> 필요 없으면 지워 주세요'

/**
 * 안내문에서 뽑은 날짜, 제출 조건, 할 일을 팀이 확인하는 화면. 한 번에 한 묶음만 보여 준다.
 * 근거 문장을 함께 보여 주고, 제출일이 없거나 헷갈리면 지어내지 않고 묻는다.
 */
export const renderBrief = (): HTMLElement => {
  const wait = waitView()
  if (wait) return wait
  const root = h('div', { class: 'overlay' })
  let message = ''
  let aiOpen = false
  let answer = ''

  const move = (step: number) => {
    steps.set(state.plan, step)
    draw(true)
    root.scrollTop = 0
    syncRoute()
  }

  const leave = () => {
    const finals = state.project.dates.filter((d) => d.kind === 'final')
    if (!finals.length || !finals[0].day) message = '최종 제출 날짜를 골라 주세요.'
    else if (finals.length > 1) message = '최종 제출은 하나만 골라 주세요.'
    else if (finals[0].day < todayText()) message = '최종 제출 날짜가 이미 지났어요. 날짜를 확인해 주세요.'
    else if (!state.plan.tasks.length) message = '할 일을 하나 이상 넣어 주세요.'
    else {
      // 쓰지 않기로 한 날짜는 여기서 버린다
      state.project.dates = state.project.dates.filter((d) => d.kind && d.day)
      return go(state.mode === 'game' ? 'game' : 'survey')
    }
    move(0)
  }

  const dateRow = (d: (typeof state.project.dates)[number], i: number) => `
    <li><div class="line">
      <select data-kind="${i}" aria-label="무슨 날짜인지">
        <option value="" ${d.kind ? '' : 'selected'}>골라 주세요</option>
        ${Object.entries(DATE_NAMES).map(([k, label]) => `<option value="${k}" ${d.kind === k ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
      <input type="date" data-day="${i}" value="${d.day}" max="9999-12-31" aria-label="날짜" />
      <input type="time" data-time="${i}" value="${d.time || LAST_TIME}" aria-label="시각" />
      <button class="x" data-drop="${i}" aria-label="이 날짜 빼기">✕</button></div>
      ${d.evidence ? `<small class="why-line">“${esc(d.evidence)}”${d.time ? '' : ' · 시각이 없어서 23:59로 뒀어요'}</small>` : ''}</li>`

  /** 날짜가 바뀌면 달라지는 것: 남은 날과 제출일 알림 */
  const dueNote = () => {
    const due = dateOf('final')
    return due?.day ? `<b class="dday">${dday(daysLeft())}</b>` : '<b class="amber">최종 제출일을 꼭 넣어 주세요</b>'
  }
  const notices = () => state.plan.notes.map((n) => `<li>${esc(n)}</li>`).join('')

  /** 첫 쪽: 날짜와 묶음 목록 */
  const firstPage = (pages: string[]) => {
    const { plan, project } = state
    return `
      <h2 tabindex="-1">할 일 ${plan.tasks.length}개를 찾았어요</h2>
      <p class="lede">모두 ${hoursOf(plan.tasks)}시간이에요. 날짜를 확인하고 하나씩 살펴보세요.</p>
      ${message ? `<p class="form-error" role="alert">${esc(message)}</p>` : ''}
      ${plan.notes.length ? `<ul class="notice">${notices()}</ul>` : ''}
      <h3 class="mini">날짜 <span id="dueNote">${dueNote()}</span></h3>
      <ul class="dates">${project.dates.map(dateRow).join('')}</ul>
      <button class="link" id="addDate">+ 날짜 추가</button>
      <h3 class="mini" style="margin-top:20px">살펴볼 것</h3>
      <div class="picks">${pages.map((p, i) => {
        const mine = plan.tasks.filter((x) => x.topic === p)
        const count = p === TERMS ? (plan.terms.length ? `${plan.terms.length}개` : '없음') : mine.length ? `${mine.length}개 · ${hoursOf(mine)}시간` : '없음'
        return `<button class="option" data-go="${i + 1}"><b>${esc(nameOf(p))}</b><span class="muted">${count}</span></button>`
      }).join('')}</div>
      <details class="fold" ${aiOpen ? 'open' : ''}>
        <summary>ChatGPT나 Claude로 다시 뽑기</summary>
        <p class="muted">요청문을 AI에게 보내고 답변을 붙여 넣으면 그 결과로 바꿔요.</p>
        <label class="field"><span>AI에게 보낼 안내문. 이름이나 연락처가 남아 있으면 지워 주세요</span><textarea id="safe" rows="4">${esc(plan.brief)}</textarea></label>
        <button class="btn sm" id="copy">1. 요청문 복사</button>
        <label class="field" style="margin-top:12px"><span>2. AI의 답변</span><textarea id="answer" rows="4">${esc(answer)}</textarea></label>
        <button class="btn sm" id="apply">3. 답변 적용</button>
      </details>`
  }

  /** 제출 조건 한 쪽 */
  const termsPage = () => {
    const { terms, tasks } = state.plan
    return `
      <h2 tabindex="-1">${TERMS}</h2>
      <p class="lede">${terms.length
        ? '지키지 않으면 점수가 깎이는 것들이에요. 확인하는 사람이 하나씩 체크해요.'
        : '안내문에서 분량, 파일 이름 같은 조건을 찾지 못했어요. 있으면 더해 주세요.'}</p>
      <ul class="terms">${terms.map((c, i) => `<li>
        <span class="pill">${esc(c.name)}</span>
        <span class="grow">${esc(c.text)}${c.evidence ? '' : ' <small class="amber">안내문에 없는 조건</small>'}</span>
        ${c.name === POINTS ? '<span class="muted small">참고용</span>' : `<select data-place="${i}" aria-label="언제 확인할지">
          <option value="">제출할 때 확인</option>
          ${tasks.map((t) => `<option value="${t.id}" ${c.taskId === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select>`}
        <button class="x" data-cut="${i}" aria-label="이 조건 빼기">✕</button></li>`).join('')}</ul>
      <div class="add-row"><input id="newTerm" placeholder="예: 표지에 조 번호 적기" aria-label="추가할 조건" /><button class="btn sm" id="addTerm">추가</button></div>`
  }

  /** 묶음 한 쪽 */
  const topicPage = (topic: string) => {
    const mine = state.plan.tasks.filter((t) => t.topic === topic)
    const role = mine[0]?.role ?? 'planning'
    const subs = [...new Set(mine.map((t) => t.sub))]
    return `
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
    const { plan, project } = state
    const pages = [TERMS, ...new Set(plan.tasks.map((t) => t.topic).filter((t) => t !== EXTRA)), EXTRA]
    const step = Math.min(steps.get(plan) ?? 0, pages.length)
    const page = pages[step - 1]
    atStep(step, pages.length, move)
    const after = state.mode === 'game' ? `${MINI_GAMES[miniChosen()].name} 시작` : '역량 테스트 시작'
    const next = step === pages.length ? after : step ? `다음: ${nameOf(pages[step])}` : '하나씩 확인하기'

    root.innerHTML = `
      <section class="card sheet step">
        ${EXIT}${stepBar(step + 1, pages.length + 1)}
        <div class="${moved ? 'moved' : ''}">
          ${step ? `<nav class="chips" aria-label="묶음 고르기">${['날짜', ...pages].map((t, i) =>
            `<button class="chip pick" data-go="${i}" aria-pressed="${i === step}">${esc(nameOf(t))}</button>`).join('')}</nav>` : ''}
          ${step ? (page === TERMS ? termsPage() : topicPage(page)) : firstPage(pages)}
        </div>
        <div class="foot ${step ? '' : 'three'}">
          <button class="btn ghost" id="back">${step ? '← 이전' : '← 안내문 고치기'}</button>
          ${step ? '' : `<button class="btn ghost" id="skip">확인 건너뛰기</button>`}
          <button class="btn primary" id="next">${esc(next)} →</button>
        </div>
      </section>
    `
    message = ''
    if (!step) root.querySelector('.lede')!.after(readerBox(() => {
      steps.delete(state.plan)
      draw()
    }))
    if (moved) root.querySelector('h2')!.focus()

    const on = <T extends HTMLElement>(q: string, fn: (el: T) => void) => root.querySelectorAll<T>(q).forEach(fn)
    /** 버튼과 입력칸이 하는 일. 하고 나면 다시 그린다 */
    const act = <T extends HTMLElement>(q: string, event: 'onclick' | 'onchange', fn: (el: T) => void) =>
      on<T>(q, (el) => (el[event] = () => {
        fn(el)
        draw()
      }))
    on('[data-go]', (el) => (el.onclick = () => move(Number(el.dataset.go))))
    on('#back', (el) => (el.onclick = () => (step ? move(step - 1) : go('landing'))))
    on('#next', (el) => (el.onclick = () => (step < pages.length ? move(step + 1) : leave())))
    on('#skip', (el) => (el.onclick = leave))

    /* 날짜 */
    const touched = () => (plan.notes = plan.notes.filter((n) => !/제출/.test(n)))
    act<HTMLSelectElement>('[data-kind]', 'onchange', (el) => {
      project.dates[Number(el.dataset.kind)].kind = el.value as DateKind
      touched()
    })
    // 자판으로는 한 자리씩 적어서, 적는 동안 칸을 다시 그리면 끝까지 적을 수 없다. 달라지는 글만 고친다
    on<HTMLInputElement>('[data-day]', (el) => (el.onchange = () => {
      project.dates[Number(el.dataset.day)].day = el.value
      touched()
      root.querySelector('#dueNote')!.innerHTML = dueNote()
      const box = root.querySelector('.notice')
      if (box) box.innerHTML = notices()
      if (!plan.notes.length) box?.remove()
    }))
    on<HTMLInputElement>('[data-time]', (el) => (el.onchange = () => (project.dates[Number(el.dataset.time)].time = el.value || LAST_TIME)))
    act('[data-drop]', 'onclick', (el) => project.dates.splice(Number(el.dataset.drop), 1))
    act('#addDate', 'onclick', () => project.dates.push({ kind: dateOf('final') ? 'talk' : 'final', day: '', time: LAST_TIME, evidence: '' }))

    /* 제출 조건 */
    act<HTMLSelectElement>('[data-place]', 'onchange', (el) => (plan.terms[Number(el.dataset.place)].taskId = el.value))
    act('[data-cut]', 'onclick', (el) => plan.terms.splice(Number(el.dataset.cut), 1))

    /* 할 일 */
    act<HTMLInputElement>('[data-hours]', 'onchange', (el) => {
      plan.tasks.find((t) => t.id === el.dataset.hours)!.hours = Math.min(20, Math.max(1, Math.round(Number(el.value)) || 1))
    })
    act('[data-remove]', 'onclick', (el) => {
      const id = el.dataset.remove!
      plan.tasks = dropTask(plan.tasks, id)
      for (const c of plan.terms) if (c.taskId === id) c.taskId = ''
    })

    /** 글자를 적고 [추가]나 Enter를 누르면 넣는다. 이어서 더 적을 수 있게 칸에 머문다 */
    const adder = (input: string, button: string, add: (text: string) => void) => {
      const commit = () => {
        const text = root.querySelector<HTMLInputElement>(input)!.value.trim()
        if (!text) return
        add(hide(text))
        tellHidden()
        draw()
        root.querySelector<HTMLInputElement>(input)!.focus()
      }
      on(button, (el) => (el.onclick = commit))
      on(input, (el) => (el.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) commit()
      }))
    }
    adder('#newTerm', '#addTerm', (text) => plan.terms.push({ id: uid('c'), name: '직접 추가', text, evidence: ADDED, taskId: '' }))
    adder('#newTitle', '#add', (title) => {
      plan.tasks.push({
        id: uid('t'),
        topic: page,
        sub: plan.tasks.filter((t) => t.topic === page).at(-1)?.sub ?? '추가 작업',
        title,
        role: root.querySelector<HTMLSelectElement>('#newRole')!.value as RoleKey,
        hours: 3,
        after: [],
        doneWhen: ['결과물 파일이나 링크', '이어받는 사람이 바로 쓸 수 있음'],
        evidence: ADDED,
      })
    })

    /* 다른 AI에게 묻기 */
    on<HTMLDetailsElement>('details', (el) => (el.ontoggle = () => (aiOpen = el.open)))
    // 고친 안내문도 저장하기 전에 다시 가린다
    on<HTMLTextAreaElement>('#safe', (el) => (el.onchange = () => (plan.brief = el.value = scrub(el.value).text)))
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
          usePasted(answer)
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
