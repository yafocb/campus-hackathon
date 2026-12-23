import { esc, h } from './dom'
import { SAMPLE_BRIEF } from '../core/sample'
import { DEFAULT_WORLD, worldOf, type WorldId } from '../core/worlds'
import { addMember, readBrief, setDue, TEAM_MAX, toggleMember } from '../state/project'
import { dueDay, go, goHome, me, quest, state } from '../state/store'
import type { AppState } from '../state/types'
import { worldPicker } from './worlds'

/**
 * 새 프로젝트 만들기 — 단계별(포크 design/mogak-landing 23e92e5 모양·문구).
 * 1 분배 방식 → 2 프로젝트 정보(이름·닉네임·팀) → 3 과제 안내문 → 4 세계관 → 5 역할 뽑기.
 *
 * 포크 데모는 팀원이 가상이라 팀 고르기 단계가 없지만, main 의 "함께할 사람" 기능은
 * 사라지지 않게 2단계에 넣었다. 할 일 확인·수정은 main 의 brief 화면이 이어서 맡는다.
 */
const STEPS = ['분배 방식', '프로젝트 정보', '과제 안내문', '세계관', '역할 뽑기']

export const renderLanding = (): HTMLElement => {
  const root = h('div', { class: 'overlay mogak-wizard' })
  const p = state.project

  // 단계 사이에 유지되는 입력값 (이 화면을 벗어나기 전까지 전역 다시 그리기는 없다)
  let step = 1
  let name = p.name === '새 프로젝트' ? '' : p.name
  let brief = state.plan.brief
  let world: WorldId = p.world ?? DEFAULT_WORLD
  let due = dueDay()
  let error = ''

  const showError = (msg: string) => {
    error = msg
    const el = root.querySelector<HTMLElement>('[data-wiz-error]')
    if (el) {
      el.textContent = msg
      el.hidden = !msg
    }
  }

  /** 지금 단계의 입력을 변수에 담는다 (다음·이전으로 옮기기 전) */
  const capture = () => {
    if (step === 2) {
      name = root.querySelector<HTMLInputElement>('#wiz-name')?.value.trim() ?? name
      const nick = root.querySelector<HTMLInputElement>('#wiz-nick')?.value.trim()
      if (nick) me().name = nick
    }
    if (step === 3) brief = root.querySelector<HTMLTextAreaElement>('#wiz-brief')?.value ?? brief
    if (step === 5) due = root.querySelector<HTMLInputElement>('#wiz-due')?.value ?? due
  }

  const go2 = (n: number) => {
    error = ''
    step = Math.max(1, Math.min(5, n))
    draw()
    root.querySelector('.panel-body, .sheet')?.scrollTo(0, 0)
  }

  const draw = () => {
    const progress = STEPS.map((_, i) => `<i class="${i < step ? 'active' : ''}"></i>`).join('')
    root.innerHTML = `
      <section class="card sheet mogak-wizard-card">
        <header class="mogak-wizard-header">
          <small>새 프로젝트 · ${step} / 5</small>
          <div class="mogak-step-bars" aria-label="${step}단계, 총 5단계">${progress}</div>
          <h1>${STEPS[step - 1]}</h1>
        </header>
        <div class="mogak-wizard-body">${body()}
          <p class="form-error" role="alert" data-wiz-error ${error ? '' : 'hidden'}>${esc(error)}</p>
        </div>
        <footer class="mogak-wizard-footer">
          <button type="button" class="btn ghost" data-back>${step === 1 ? '대시보드' : '← 이전'}</button>
          ${step === 1 ? '' : `<button type="button" class="btn primary" data-next>${step === 5 ? '할 일 뽑기 →' : '다음 →'}</button>`}
        </footer>
      </section>`

    root.querySelector<HTMLButtonElement>('[data-back]')!.onclick = () => {
      if (step === 1) goHome()
      else {
        capture()
        go2(step - 1)
      }
    }
    root.querySelector<HTMLButtonElement>('[data-next]')?.addEventListener('click', advance)
    bindStep()
  }

  const body = (): string => {
    if (step === 1)
      return `<div class="mogak-choice-list">
        <button type="button" data-mode="ai" class="mogak-choice" aria-pressed="${state.mode === 'ai'}">
          <span class="choice-art">🤖</span><span class="choice-copy"><b>AI 역할 추천</b>
          <small>역량과 선호를 반영해 공정하게 나눠요. 규모 있는 팀플용.</small></span><span class="choice-arrow">›</span></button>
        <button type="button" data-mode="game" class="mogak-choice" aria-pressed="${state.mode === 'game'}">
          <span class="choice-art">🎲</span><span class="choice-copy"><b>게임처럼 나누기</b>
          <small>테스트는 건너뛰고 거부권 카드로 역할을 정해요. 가벼운 조별과제용.</small></span><span class="choice-arrow">›</span></button>
      </div>`
    if (step === 2)
      return `<div class="mogak-fields">
        <label class="field"><span>프로젝트 이름</span><input id="wiz-name" maxlength="60" required placeholder="예: 캡스톤 프로젝트" value="${esc(name)}"></label>
        <label class="field"><span>내 닉네임</span><input id="wiz-nick" maxlength="20" required autocomplete="nickname" value="${esc(me().name)}"></label>
        <div class="field"><span>함께할 사람 <b id="count"></b></span><div class="chips" id="team"></div>
          <form class="add-row" id="addName"><input maxlength="8" placeholder="별명 (실명은 적지 마세요)" aria-label="더할 팀원의 별명"><button class="btn sm">추가</button></form></div>
      </div>`
    if (step === 3)
      return `<label class="field"><span>과제 안내문</span>
        <textarea id="wiz-brief" rows="6" placeholder="교수님이 올린 과제 안내를 그대로 붙여 넣으세요">${esc(brief)}</textarea></label>
        <div class="mogak-upload-row"><button type="button" class="btn ghost" data-sample>예시 안내문 넣기</button></div>
        <p class="note">안내문의 이름·학번·연락처는 가린 뒤에 넣어 주세요.</p>`
    if (step === 4) return `<div data-wiz-worlds></div>`
    return `<div class="mogak-ready-summary">
        <div><span>프로젝트</span><strong>${esc(name || '새 프로젝트')}</strong></div>
        <div><span>분배 방식</span><strong>${state.mode === 'game' ? '게임처럼 나누기' : 'AI 역할 추천'}</strong></div>
        <div><span>세계관</span><strong>${esc(worldOf(world).name)}</strong></div>
        <div><span>추출된 할 일</span><strong>${state.plan.tasks.length}개</strong></div>
      </div>
      <label class="field mogak-due"><span>제출 마감일 (비워 두면 안내문에서 찾아요)</span><input id="wiz-due" type="date" value="${esc(due)}"></label>
      <p class="note">할 일은 다음 화면에서 확인·수정할 수 있어요. 나를 뺀 팀원은 아직 시연용 가상 팀원이에요.</p>`
  }

  const bindStep = () => {
    if (step === 1)
      root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => {
        b.onclick = () => {
          state.mode = b.dataset.mode as AppState['mode']
          go2(2)
        }
      })
    if (step === 2) drawTeam()
    if (step === 3)
      root.querySelector<HTMLButtonElement>('[data-sample]')!.onclick = () => {
        root.querySelector<HTMLTextAreaElement>('#wiz-brief')!.value = SAMPLE_BRIEF
        showError('')
      }
    if (step === 4)
      root.querySelector('[data-wiz-worlds]')!.replaceWith(
        worldPicker(world, (id) => {
          world = id
          state.project.world = id
        }),
      )
  }

  const drawTeam = () => {
    const { team } = quest()
    root.querySelector('#count')!.textContent = `${team.length}명`
    const box = root.querySelector<HTMLElement>('#team')!
    box.innerHTML = state.people
      .map((m) =>
        m.isMe
          ? `<span class="chip pick" aria-pressed="true">${esc(m.name)}${m.name === '나' ? '' : ' (나)'}</span>`
          : `<button class="chip pick" data-id="${m.id}" aria-pressed="${team.includes(m.id)}">${esc(m.name)}</button>`,
      )
      .join('')
    box.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.onclick = () => {
        toggleMember(b.dataset.id!)
        drawTeam()
      }
    })
    root.querySelector<HTMLElement>('#addName')!.hidden = team.length >= TEAM_MAX
    root.querySelector<HTMLFormElement>('#addName')!.onsubmit = (e) => {
      e.preventDefault()
      const input = root.querySelector<HTMLInputElement>('#addName input')!
      addMember(input.value)
      input.value = ''
      drawTeam()
    }
  }

  const advance = () => {
    capture()
    if (step === 2) {
      if (!name) return showError('프로젝트 이름을 입력해 주세요.')
      if (!me().name.trim()) return showError('닉네임을 입력해 주세요.')
      if (quest().team.length < 2) return showError('함께할 사람을 한 명 이상 골라 주세요.')
      state.project.name = name
    }
    if (step === 3) {
      if (!brief.trim()) return showError('과제 안내문을 입력하거나 예시를 넣어 주세요.')
      if (brief !== state.plan.brief || !state.plan.tasks.length) readBrief(brief)
      if (!state.plan.tasks.length) return showError(state.plan.notes[0] ?? '할 일을 찾지 못했어요. 안내문을 확인해 주세요.')
    }
    if (step === 4 && !world) return showError('세계관을 선택해 주세요.')
    if (step === 5) {
      if (due && due !== dueDay()) setDue(due)
      if (!state.plan.tasks.length) return showError('할 일을 하나 이상 넣어 주세요.')
      go('brief')
      return
    }
    go2(step + 1)
  }

  draw()
  return root
}
