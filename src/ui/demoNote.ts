import { h } from './dom'
import { recall, remember } from '../state/prefs'
import { dropExamples, newProject, startEmpty } from '../state/project'
import { startedQuests, state } from '../state/store'

/** 처음 온 사람이 만든 적 없는 프로젝트를 보고 헷갈리지 않게, 둘러보기용 예시라고 대시보드 맨 위에서 알려 준다 */

const examples = () => startedQuests().filter((q) => q.demo)

/** 보여 줄 말. 예시가 없거나 이미 닫았으면 빈 글자. 시연 상태로 되돌리면 예시가 새로 생기니 그때는 다시 알린다 */
export const noteText = (): string => {
  const closed = recall('note').split(',')
  if (examples().every((q) => closed.includes(q.id))) return ''
  return startedQuests().every((q) => q.demo) ? '지금 보이는 프로젝트는 둘러보기용 예시예요.' : '‘예시’가 붙은 프로젝트는 둘러보기용이에요.'
}

export const closeNote = (): void => remember('note', examples().map((q) => q.id).join())

/** 직접 만든 프로젝트. 할 일까지 뽑은 것부터 센다 */
const own = () => state.quests.filter((q) => !q.demo && (q.startedAt || q.plan.tasks.length))

/** 지우기 전에 묻는 말. 직접 만든 프로젝트가 있으면 예시만 지우고, 없으면 처음부터 다시 시작한다 */
export const clearText = (): string =>
  own().length
    ? `예시 프로젝트 ${examples().length}개를 지울까요? 직접 만든 프로젝트 ${own().length}개와 경험치, 방은 그대로 남아요.`
    : '예시를 지우고 빈 상태로 시작할까요? 지금까지 바꾼 프로젝트, 경험치, 트로피, 방이 모두 사라져요.'

/** 대시보드 맨 위의 한 줄. 보여 줄 것이 없으면 빈 글자라서 그대로 append해도 된다 */
export const demoNote = (): HTMLElement | '' => {
  const text = noteText()
  if (!text) return ''
  const box = h('aside', { class: 'demo-note', 'aria-label': '예시 안내' }, `<p>${text}</p>
    <button class="btn sm primary" data-note="make">내 프로젝트 만들기</button><button class="link" data-note="clear">예시 지우기</button>
    <button class="x" data-note="close" aria-label="안내 닫기">✕</button>`)
  const on = (key: string, act: () => void) => (box.querySelector<HTMLButtonElement>(`[data-note=${key}]`)!.onclick = act)
  on('make', newProject)
  on('clear', () => {
    if (confirm(clearText())) (own().length ? dropExamples : startEmpty)()
  })
  on('close', () => {
    closeNote()
    box.remove()
  })
  return box
}
