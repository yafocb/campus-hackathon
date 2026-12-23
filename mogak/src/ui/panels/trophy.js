import { TROPHY_RULE, TROPHY_TITLE_MAX } from '../../domain/levels.js'
import { me, profileOf, renameTrophy } from '../../state/store.js'
import { el, esc } from '../dom.js'

export const trophyPanel = () => {
  const n = el('div')
  const { trophies: e } = profileOf(me().id)
  n.innerHTML = `
    <p class="muted small">팀원 ${TROPHY_RULE.people}명 이상, 작업 ${TROPHY_RULE.tasks}개 이상인 프로젝트를 끝까지 마치고,
      내 몫의 ${TROPHY_RULE.share * 100}% 이상을 직접 끝내면 받아요.</p>
    ${e.length ? '' : '<p>아직 받은 트로피가 없어요.</p>'}
    ${e
      .map(
        (t) => `<form class="sub" data-trophy="${t.id}">
      <label class="field"><span>🏆 ${esc(t.project)} · ${new Date(t.at).toLocaleDateString('ko-KR')}</span>
        <input value="${esc(t.title)}" maxlength="${TROPHY_TITLE_MAX}" aria-label="트로피 제목" /></label>
      <button class="btn sm">제목 바꾸기</button>
    </form>`,
      )
      .join('')}`
  n.querySelectorAll('[data-trophy]').forEach((t) => {
    t.onsubmit = (i) => {
      i.preventDefault()
      renameTrophy(t.dataset.trophy, t.querySelector('input').value)
    }
  })
  return n
}
