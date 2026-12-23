import { esc, h, pct, stepBar } from './dom'
import { QUIZ, scoreQuiz, type QuizInput } from '../core/quiz'
import { ROLES } from '../state/roles'
import { go, me } from '../state/store'
import type { RoleKey } from '../state/types'
import { atStep, EXIT, syncRoute } from './route'

/** 보던 쪽. 다음 화면에 갔다 와도 그 자리로 돌아온다 */
const steps = new WeakMap<QuizInput, number>()

/**
 * 역량 테스트 — 장단점을 직접 쓰는 대신 팀플 상황을 고른다. 한 번에 한 문제만 보여 주고, 고르면 다음으로 넘어간다.
 * 결과는 무엇을 맡을지에만 쓰고, 일의 양을 줄이는 데는 쓰지 않는다.
 */
export const renderSurvey = (): HTMLElement => {
  const root = h('div', { class: 'overlay' })
  const m = me()
  const quiz = (m.quiz ??= { answers: QUIZ.map(() => null), did: [], wants: [] })
  /** 문제들, 해 본 일, 하고 싶은 일, 결과 */
  const DID = QUIZ.length
  const RESULT = DID + 2
  const blank = quiz.answers.indexOf(null)
  // 처음이면 안 고른 문제부터, 이미 다 답했으면 결과부터 보여 준다
  let step = steps.get(quiz) ?? (blank < 0 ? RESULT : blank)

  const move = (to: number) => {
    step = to
    steps.set(quiz, to)
    draw()
    root.scrollTop = 0
    root.querySelector('h2')!.focus()
    syncRoute()
  }

  const questionPage = () => `
    <h2 tabindex="-1">${esc(QUIZ[step].ask)}</h2>
    <div class="options">${QUIZ[step].options.map((o, k) =>
      `<button class="option" data-k="${k}" aria-pressed="${quiz.answers[step] === k}">${esc(o.text)}</button>`).join('')}</div>`

  const rolePage = (title: string, picked: RoleKey[]) => `
    <h2 tabindex="-1">${title}</h2>
    <p class="lede">해당하는 것을 모두 고르세요. 없으면 그냥 넘어가도 돼요.</p>
    <div class="options two">${ROLES.map((r) =>
      `<button class="option" data-role="${r.key}" aria-pressed="${picked.includes(r.key)}">${r.emoji} ${r.label}</button>`).join('')}</div>`

  const resultPage = () => {
    const answered = quiz.answers.some((a) => a !== null) || quiz.did.length > 0 || quiz.wants.length > 0
    // 아무것도 고르지 않았으면 있던 값을 그대로 둔다
    if (answered) Object.assign(m, scoreQuiz(quiz))
    const top = [...ROLES].sort((a, b) => m.skill[b.key] - m.skill[a.key]).slice(0, 3)
    return `
      <h2 tabindex="-1">잘 맞는 분야</h2>
      <p class="lede">${answered ? '' : '고른 답이 없어서 기본값으로 계산했어요. '}결과는 <b>무엇을 맡을지</b>에만 쓰고, 일의 양은 모두 똑같이 나눠요.</p>
      <ul class="scores">${top.map((r) => `<li><span>${r.emoji} ${r.label}</span>
        <div class="bar"><i style="width:${pct(m.skill[r.key] / 5)}"></i></div><b class="mono">${m.skill[r.key]}/5</b></li>`).join('')}</ul>
      <label class="field due"><span>일주일에 낼 수 있는 시간</span><input id="hours" type="number" min="1" max="60" value="${m.hours}" /></label>
      <p class="muted small">일정이 맞는지 볼 때만 써요. 적게 적어도 몫은 줄지 않아요.</p>
      <button class="link" id="again">처음부터 다시 답하기</button>`
  }

  const draw = () => {
    atStep(step, RESULT, move)
    const page = step < DID ? questionPage() : step === DID ? rolePage('해 본 일', quiz.did) : step < RESULT ? rolePage('하고 싶은 일', quiz.wants) : resultPage()
    const next = step === RESULT ? '거부권 카드 꺼내기 →' : step < DID && quiz.answers[step] === null ? '건너뛰기' : '다음 →'
    root.innerHTML = `
      <section class="card sheet step narrow">
        ${EXIT}${stepBar(step + 1, RESULT + 1)}
        <div class="moved">${page}</div>
        <div class="foot">
          <button class="btn ghost" id="back">${step ? '← 이전' : '← 할 일 다시 보기'}</button>
          <button class="btn ${next === '건너뛰기' ? 'ghost' : 'primary'}" id="next">${next}</button>
        </div>
      </section>
    `

    root.querySelector<HTMLButtonElement>('#back')!.onclick = () => (step ? move(step - 1) : go('brief'))
    root.querySelector<HTMLButtonElement>('#next')!.onclick = () => (step < RESULT ? move(step + 1) : go('game'))

    root.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((btn, _, all) => {
      btn.onclick = () => {
        const at = step
        quiz.answers[at] = Number(btn.dataset.k)
        all.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
        // 고른 답이 잠깐 보인 뒤 넘어간다. 두 번 눌러도 한 쪽만 넘어간다
        setTimeout(() => root.isConnected && step === at && move(at + 1), 220)
      }
    })
    root.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((btn) => {
      btn.onclick = () => {
        const role = btn.dataset.role as RoleKey
        const list = step === DID ? quiz.did : quiz.wants
        if (list.includes(role)) list.splice(list.indexOf(role), 1)
        else list.push(role)
        btn.setAttribute('aria-pressed', String(list.includes(role)))
      }
    })

    const hours = root.querySelector<HTMLInputElement>('#hours')
    if (hours)
      hours.onchange = () => {
        m.hours = Math.min(60, Math.max(1, Number(hours.value) || m.hours))
        hours.value = String(m.hours)
      }
    const again = root.querySelector<HTMLButtonElement>('#again')
    if (again)
      again.onclick = () => {
        Object.assign(quiz, { answers: QUIZ.map(() => null), did: [], wants: [] })
        move(0)
      }
  }

  draw()
  return root
}
