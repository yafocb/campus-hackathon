import { aiBox, type AiBox } from './aiBox'
import { esc, h } from './dom'
import { aiReady } from '../ai/client'
import { hideNames, showNames } from '../ai/names'
import { askWhy, factsAbout, factsOf, plainWhy } from '../ai/why'
import type { Plan } from '../core/plan'
import { reliefAgreed, RELIEF } from '../state/project'
import { me, planTask, state } from '../state/store'

/**
 * 배정 화면에서 "왜 제가 이 일이에요?"를 묻는 칸.
 * AI는 계산한 값을 풀어 말할 뿐이라, AI가 없거나 답을 못 해도 계산한 설명은 그대로 보여 준다.
 */

const COMMON = ['제 몫이 다른 팀원보다 많은가요?', '적어 낸 시간이 다른데 왜 몫은 같아요?', '이 배정을 바꾸려면 어떻게 해요?']

interface Asked {
  question: string
  /** 물어본 작업 */
  taskId?: string
  /** 작업 아래의 버튼으로 물었으면 그 작업 아래에 답한다 */
  under: boolean
  /** 물었을 때의 배정. 배정이 바뀌면 이 답은 더 보여 주지 않는다 */
  facts: string
}

/** 마지막으로 물은 것. 화면을 다시 그려도 남아 있게 프로젝트마다 따로 들고 있는다 */
const asked = new WeakMap<Plan, Asked>()

/** 배정에 쓴 팀원 정보. 모두가 동의한 몫 감면을 반영한다 */
const people = () => state.members.map((m) => ({ ...m, easing: reliefAgreed(m) ? m.relief!.percent : 0 }))

const squash = (s: string) => s.replace(/\s/g, '')

/** 직접 적은 질문에 내 작업의 이름이 들어 있으면 그 작업을 묻는 것으로 본다. 긴 이름부터 찾는다 */
const taskIn = (question: string): string | undefined =>
  state.plan.tasks
    .filter((t) => state.plan.result!.owner[t.id] === me().id && squash(question).includes(squash(t.title)))
    .sort((a, b) => b.title.length - a.title.length)[0]?.id

/** 물은 것에 답하는 칸. 배정이 그대로인 동안은 다시 그려도 같은 답이 나온다 */
const answerBox = ({ question, taskId, facts }: Asked): AiBox => {
  const { plan } = state
  const team = people()
  const id = me().id
  const task = taskId ? planTask(taskId) : undefined
  return aiBox(`why|${state.current}|${facts}|${taskId ?? ''}|${question}`, {
    wait: '계산한 값을 보고 있어요',
    ask: () => {
      const base = factsOf(plan, team, id, RELIEF)
      return askWhy(hideNames(question, team, id), task ? factsAbout(base, plan, team, id, task) : base)
    },
    show: (answer: string) => `<span>${esc(showNames(answer, team, id))}</span>
      <small class="ai-note">설명만 AI가 썼고, 배정과 점수는 계산한 값이에요. 계산에 없는 숫자가 나온 답은 보여 드리지 않아요.</small>`,
    instead: () => `<p class="why-plain"><b>계산한 이유</b> ${esc(plainWhy(plan, team, id, task))}</p>`,
  })
}

/** 배정 화면을 그린 뒤에 부른다. AI를 쓸 수 있으면 #why에 묻는 칸을 넣고, 작업 옆의 [data-ask-why] 버튼을 켠다 */
export const bindWhy = (root: HTMLElement) => {
  const area = root.querySelector<HTMLElement>('#why')!
  void aiReady().then((on) => {
    // 답을 듣는 사이 화면을 다시 그렸으면 새로 그린 쪽에서 켠다
    if (on && area.isConnected) showWhy(root, area)
  })
}

const showWhy = (root: HTMLElement, area: HTMLElement) => {
  const { plan } = state
  area.innerHTML = `
    <h3 class="mini">배정이 궁금하면 물어보세요</h3>
    <div class="chips">${COMMON.map((q, i) => `<button type="button" class="chip" data-common="${i}">${q}</button>`).join('')}</div>
    <form class="add-row"><input name="question" maxlength="100" autocomplete="off" placeholder="예: 왜 발표가 저예요?" aria-label="배정에 대한 질문" /><button class="btn sm">묻기</button></form>`

  root.querySelectorAll<HTMLElement>('[data-ask-why]').forEach((b) => (b.hidden = false))
  const now = JSON.stringify(factsOf(plan, people(), me().id, RELIEF))

  /** 답하는 칸을 물은 자리에 놓는다. 배정이 바뀌었으면 놓지 않는다 */
  const place = (): AiBox | undefined => {
    root.querySelectorAll('.why-answer').forEach((el) => el.remove())
    const a = asked.get(plan)
    const shown = a?.facts === now ? a : undefined
    root.querySelectorAll<HTMLElement>('[data-ask-why]').forEach((b) => b.setAttribute('aria-expanded', String(!!shown?.under && b.dataset.askWhy === shown.taskId)))
    if (!shown) return undefined
    const box = answerBox(shown)
    const el = h('div', { class: 'why-answer' }, shown.under ? '' : `<p>“${esc(shown.question)}”</p>`)
    el.append(box.el)
    const spot = shown.under ? root.querySelector(`[data-ask-why="${shown.taskId}"]`)?.closest('li') : area
    spot?.append(el)
    return box
  }

  const ask = (question: string, taskId?: string, under = false) => {
    asked.set(plan, { question, taskId, under, facts: now })
    const box = place()
    if (box && box.at() !== 'done') void box.run()
  }

  root.querySelectorAll<HTMLElement>('[data-ask-why]').forEach((b) => {
    b.onclick = () => {
      // 같은 버튼을 다시 누르면 접는다
      if (b.getAttribute('aria-expanded') === 'true') {
        asked.delete(plan)
        place()
      } else ask(`왜 제가 이 일이에요? (${planTask(b.dataset.askWhy!)!.title})`, b.dataset.askWhy, true)
    }
  })
  area.querySelectorAll<HTMLElement>('[data-common]').forEach((b) => (b.onclick = () => ask(COMMON[Number(b.dataset.common)])))
  const form = area.querySelector('form')!
  form.onsubmit = (e) => {
    e.preventDefault()
    const question = form.querySelector('input')!.value.trim()
    if (!question) return
    form.reset()
    ask(question, taskIn(question))
  }
  place()
}
