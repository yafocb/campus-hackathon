import { aiPrompt, parseAiAnswer } from '../domain/brief.js'
import { newPlan } from '../domain/plan.js'
import { ROLES, roleOf } from '../domain/roles.js'
import { daysLeft, dueDay, go, setDueDay, state } from '../state/store.js'
import { dday, el, esc, stepBar } from './dom.js'

export const stepMemory = new WeakMap()

export const EXTRA_TOPIC = '추가'

export const topicName = (n) => (n === EXTRA_TOPIC ? '그 밖의 할 일' : n)

export const sumHours = (n) => n.reduce((e, t) => e + t.hours, 0)

export const ADDED_BY_TEAM = '팀이 직접 추가함'

export const evidenceLine = (n) =>
  n === ADDED_BY_TEAM
    ? ADDED_BY_TEAM
    : n
      ? `“${esc(n)}”`
      : '<b class="amber">안내문에 없는 작업이에요.</b> 필요 없으면 지워 주세요'

export const briefView = () => {
  const n = el('div', { class: 'overlay' })
  let e = ''
  let t = false
  let i = ''
  const s = (l) => {
    stepMemory.set(state.plan, l)
    f(true)
    n.scrollTop = 0
  }
  const r = () => {
    if (!state.project.dueAt) {
      e = '마감일을 넣어 주세요.'
    } else if (!state.plan.tasks.length) {
      e = '할 일을 하나 이상 넣어 주세요.'
    } else return go(state.mode === 'game' ? 'game' : 'survey')
    s(0)
  }
  const a = (l) => {
    const { plan: c } = state
    return `
      <h2 tabindex="-1">할 일 ${c.tasks.length}개를 찾았어요</h2>
      <p class="lede">모두 ${sumHours(c.tasks)}시간이에요. 마감일을 확인하고 하나씩 살펴보세요.</p>
      ${e ? `<p class="form-error" role="alert">${esc(e)}</p>` : ''}
      ${c.notes.length ? `<ul class="notice">${c.notes.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
      <label class="field due"><span>마감일 ${dueDay() ? `<b class="mono">${dday(daysLeft())}</b>` : '<b class="amber">꼭 넣어 주세요</b>'}</span>
        <input id="due" type="date" value="${dueDay()}" /></label>
      <div class="picks">${l
        .map((h, p) => {
          const d = c.tasks.filter((v) => v.topic === h)
          return `<button class="option" data-go="${p + 1}"><b>${esc(topicName(h))}</b><span class="muted">${d.length ? `${d.length}개 · ${sumHours(d)}시간` : '없음'}</span></button>`
        })
        .join('')}</div>
      <details class="fold" ${t ? 'open' : ''}>
        <summary>ChatGPT나 Claude로 다시 뽑기</summary>
        <p class="muted">지금은 정해진 규칙으로 뽑아요. 요청문을 AI에게 보내고 답변을 붙여 넣으면 그 결과로 바꿔요.</p>
        <button class="btn sm" id="copy">1. 요청문 복사</button>
        <label class="field" style="margin-top:12px"><span>2. AI의 답변</span><textarea id="answer" rows="4">${esc(i)}</textarea></label>
        <button class="btn sm" id="apply">3. 답변 적용</button>
      </details>`
  }
  const o = (l, c) => {
    const h = l[c - 1]
    const p = state.plan.tasks.filter((m) => m.topic === h)
    const d = p[0]?.role ?? 'planning'
    const v = [...new Set(p.map((m) => m.sub))]
    return `
      <nav class="chips" aria-label="묶음 고르기">${['마감일', ...l].map((m, u) => `<button class="chip pick" data-go="${u}" aria-pressed="${u === c}">${esc(topicName(m))}</button>`).join('')}</nav>
      <h2 tabindex="-1">${esc(topicName(h))}</h2>
      <p class="lede">${p.length ? `작업 ${p.length}개, ${sumHours(p)}시간이에요. 시간을 고치거나 필요 없는 작업을 지워 주세요.` : '안내문에서 빠진 일이 있으면 더하세요. 없으면 그냥 넘어가도 돼요.'}</p>
      ${v
        .map((m) => {
          const u = p.filter((x) => x.sub === m)
          const g = new Set(u.map((x) => x.evidence)).size === 1
          return `<section class="plan-sub">
          <h3>${esc(m)}</h3>
          ${g ? `<p class="why-line">${evidenceLine(u[0].evidence)}</p>` : ''}
          ${u
            .map(
              (x) => `<div class="plan-task">
            <span class="grow">${roleOf(x.role).emoji} ${esc(x.title)}${g ? '' : `<small class="why-line">${evidenceLine(x.evidence)}</small>`}</span>
            <label><input type="number" min="1" max="20" value="${x.hours}" data-hours="${x.id}" aria-label="${esc(x.title)} 시간" /> 시간</label>
            <button class="x" data-remove="${x.id}" aria-label="${esc(x.title)} 삭제">✕</button>
          </div>`,
            )
            .join('')}
        </section>`
        })
        .join('')}
      <div class="add-row">
        <input id="newTitle" placeholder="${h === EXTRA_TOPIC ? '예: 현장 답사' : '빠진 작업 추가…'}" aria-label="추가할 작업 이름" />
        <select id="newRole" aria-label="분야">${ROLES.map((m) => `<option value="${m.key}" ${m.key === d ? 'selected' : ''}>${m.label}</option>`).join('')}</select>
        <button class="btn sm" id="add">추가</button>
      </div>`
  }
  const f = (l = false) => {
    const { plan: c } = state
    const h = [...new Set(c.tasks.map((u) => u.topic).filter((u) => u !== EXTRA_TOPIC)), EXTRA_TOPIC]
    const p = Math.min(stepMemory.get(c) ?? 0, h.length)
    const d = state.mode === 'game' ? '거부권 카드 꺼내기' : '역량 테스트 시작'
    const v = p === h.length ? d : p ? `다음: ${topicName(h[p])}` : '하나씩 확인하기'
    n.innerHTML = `
      <section class="card sheet step">
        ${stepBar(p + 1, h.length + 1)}
        <div class="${l ? 'moved' : ''}">${p ? o(h, p) : a(h)}</div>
        <div class="foot ${p ? '' : 'three'}">
          <button class="btn ghost" id="back">${p ? '← 이전' : '← 안내문 고치기'}</button>
          ${p ? '' : '<button class="btn ghost" id="skip">확인 건너뛰기</button>'}
          <button class="btn primary" id="next">${esc(v)} →</button>
        </div>
      </section>
    `
    e = ''
    if (l) {
      n.querySelector('h2').focus()
    }
    const A = (u, g) => n.querySelectorAll(u).forEach(g)
    A('[data-go]', (u) => (u.onclick = () => s(Number(u.dataset.go))))
    A('#back', (u) => (u.onclick = () => (p ? s(p - 1) : go('landing'))))
    A('#next', (u) => (u.onclick = () => (p < h.length ? s(p + 1) : r())))
    A('#skip', (u) => (u.onclick = r))
    A('#due', (u) => {
      u.onchange = () => {
        setDueDay(u.value)
        c.notes = c.notes.filter((g) => !g.includes('마감일'))
        f()
      }
    })
    A('[data-hours]', (u) => {
      u.onchange = () => {
        c.tasks.find((g) => g.id === u.dataset.hours).hours = Math.min(20, Math.max(1, Number(u.value) || 1))
        f()
      }
    })
    A('[data-remove]', (u) => {
      u.onclick = () => {
        const g = u.dataset.remove
        c.tasks = c.tasks.filter((x) => x.id !== g).map((x) => ({ ...x, after: x.after.filter((P) => P !== g) }))
        f()
      }
    })
    const m = () => {
      const u = n.querySelector('#newTitle').value.trim()
      if (!u) return
      const g = h[p - 1]
      c.tasks.push({
        id: `t${Math.random().toString(36).slice(2, 8)}`,
        topic: g,
        sub: c.tasks.filter((P) => P.topic === g).at(-1)?.sub ?? '추가 작업',
        title: u,
        role: n.querySelector('#newRole').value,
        hours: 3,
        after: [],
        doneWhen: ['결과물 파일', '이어받는 사람이 바로 쓸 수 있음'],
        evidence: ADDED_BY_TEAM,
      })
      f()
      n.querySelector('#newTitle').focus()
    }
    A('#add', (u) => (u.onclick = m))
    A('#newTitle', (u) => {
      u.onkeydown = (g) => {
        if (g.key === 'Enter' && !g.isComposing) {
          m()
        }
      }
    })
    A('details', (u) => (u.ontoggle = () => (t = u.open)))
    A('#answer', (u) => (u.oninput = () => (i = u.value)))
    A('#copy', (u) => {
      u.onclick = () => {
        const g = aiPrompt(c.brief)
        const x = () => {
          i = g
          e = '자동 복사가 막혀 있어요. 아래 2번 칸에 넣은 요청문을 직접 복사해 주세요.'
          f()
        }
        if (!navigator.clipboard) return x()
        navigator.clipboard.writeText(g).then(() => (u.textContent = '복사했어요. AI에게 보내세요'), x)
      }
    })
    A('#apply', (u) => {
      u.onclick = () => {
        try {
          const { tasks: g, notes: x } = parseAiAnswer(i, c.brief)
          state.plan = newPlan({ tasks: g, notes: x, safeText: c.brief })
          i = ''
          t = false
        } catch (g) {
          e = g instanceof Error ? g.message : 'AI 답변을 읽지 못했어요.'
        }
        s(0)
      }
    })
  }
  f()
  return n
}
