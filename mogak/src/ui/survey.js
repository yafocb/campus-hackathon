import { QUIZ, scoreQuiz } from '../domain/quiz.js'
import { ROLES } from '../domain/roles.js'
import { go, me } from '../state/store.js'
import { el, esc, percent, stepBar } from './dom.js'

export const stepMemory = new WeakMap()

export const surveyView = () => {
  const n = el('div', { class: 'overlay' })
  const e = me()
  const t = e.quiz ?? (e.quiz = { answers: QUIZ.map(() => null), did: [], wants: [] })
  const i = QUIZ.length
  const s = i + 2
  const r = t.answers.indexOf(null)
  let a = stepMemory.get(t) ?? (r < 0 ? s : r)
  const o = (p) => {
    a = p
    stepMemory.set(t, p)
    h()
    n.scrollTop = 0
    n.querySelector('h2').focus()
  }
  const f = () => `
    <h2 tabindex="-1">${esc(QUIZ[a].ask)}</h2>
    <div class="options">${QUIZ[a].options.map((p, d) => `<button class="option" data-k="${d}" aria-pressed="${t.answers[a] === d}">${esc(p.text)}</button>`).join('')}</div>`
  const l = (p, d) => `
    <h2 tabindex="-1">${p}</h2>
    <p class="lede">해당하는 것을 모두 고르세요. 없으면 그냥 넘어가도 돼요.</p>
    <div class="options two">${ROLES.map((v) => `<button class="option" data-role="${v.key}" aria-pressed="${d.includes(v.key)}">${v.emoji} ${v.label}</button>`).join('')}</div>`
  const c = () => {
    const p = t.answers.some((v) => v !== null) || t.did.length > 0 || t.wants.length > 0
    if (p) {
      Object.assign(e, scoreQuiz(t))
    }
    const d = [...ROLES].sort((v, A) => e.skill[A.key] - e.skill[v.key]).slice(0, 3)
    return `
      <h2 tabindex="-1">잘 맞는 분야</h2>
      <p class="lede">${p ? '' : '고른 답이 없어서 기본값으로 계산했어요. '}결과는 <b>무엇을 맡을지</b>에만 쓰고, 일의 양은 모두 똑같이 나눠요.</p>
      <ul class="scores">${d
        .map(
          (v) => `<li><span>${v.emoji} ${v.label}</span>
        <div class="bar"><i style="width:${percent(e.skill[v.key] / 5)}"></i></div><b class="mono">${e.skill[v.key]}/5</b></li>`,
        )
        .join('')}</ul>
      <label class="field due"><span>일주일에 낼 수 있는 시간</span><input id="hours" type="number" min="1" max="60" value="${e.hours}" /></label>
      <p class="muted small">일정이 맞는지 볼 때만 써요. 적게 적어도 몫은 줄지 않아요.</p>
      <button class="link" id="again">처음부터 다시 답하기</button>`
  }
  const h = () => {
    const p = a < i ? f() : a === i ? l('해 본 일', t.did) : a < s ? l('하고 싶은 일', t.wants) : c()
    const d = a === s ? '거부권 카드 꺼내기 →' : a < i && t.answers[a] === null ? '건너뛰기' : '다음 →'
    n.innerHTML = `
      <section class="card sheet step narrow">
        ${stepBar(a + 1, s + 1)}
        <div class="moved">${p}</div>
        <div class="foot">
          <button class="btn ghost" id="back">${a ? '← 이전' : '← 할 일 다시 보기'}</button>
          <button class="btn ${d === '건너뛰기' ? 'ghost' : 'primary'}" id="next">${d}</button>
        </div>
      </section>
    `
    n.querySelector('#back').onclick = () => (a ? o(a - 1) : go('brief'))
    n.querySelector('#next').onclick = () => (a < s ? o(a + 1) : go('game'))
    n.querySelectorAll('[data-k]').forEach((m, u, g) => {
      m.onclick = () => {
        const x = a
        t.answers[x] = Number(m.dataset.k)
        g.forEach((P) => P.setAttribute('aria-pressed', String(P === m)))
        setTimeout(() => n.isConnected && a === x && o(x + 1), 220)
      }
    })
    n.querySelectorAll('[data-role]').forEach((m) => {
      m.onclick = () => {
        const u = m.dataset.role
        const g = a === i ? t.did : t.wants
        if (g.includes(u)) {
          g.splice(g.indexOf(u), 1)
        } else {
          g.push(u)
        }
        m.setAttribute('aria-pressed', String(g.includes(u)))
      }
    })
    const v = n.querySelector('#hours')
    if (v) {
      v.onchange = () => {
        e.hours = Math.min(60, Math.max(1, Number(v.value) || e.hours))
        v.value = String(e.hours)
      }
    }
    const A = n.querySelector('#again')
    if (A) {
      A.onclick = () => {
        Object.assign(t, { answers: QUIZ.map(() => null), did: [], wants: [] })
        o(0)
      }
    }
  }
  h()
  return n
}
