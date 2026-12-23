import { esc, h } from './dom'
import { SAMPLE_BRIEF } from '../core/sample'
import { DEFAULT_WORLD } from '../core/worlds'
import { go, goHome, me, readBrief, state } from '../state/store'
import type { AppState } from '../state/types'
import { worldPicker } from './worlds'

/**
 * 랜딩 — 프로젝트 만들기 / 초대 코드로 입장.
 * 두 모드 모두 안내문에서 할 일을 뽑는 것부터 시작하고, 역량 테스트를 거치는지만 다르다.
 */
export const renderLanding = (): HTMLElement => {
  const root = h('div', { class: 'overlay' })
  const p = state.project

  const mode = (key: AppState['mode'], title: string, text: string) => `
    <button class="mode" data-mode="${key}" aria-pressed="${state.mode === key}">
      <b>${title}</b>
      <small>${text}</small>
    </button>`

  root.innerHTML = `
    <section class="card sheet">
      <h1>새 프로젝트</h1>
      <p class="lede">
        과제 안내문을 넣으면 할 일을 뽑고, PPT·발표처럼 <b>모두가 기피하는 일</b>은 거부권과 가산점으로 나눠요.<br />
        누가 시간을 적게 적어 내도 <b>몫은 줄지 않아요</b>.
      </p>

      <div class="mode-grid">
        ${mode('ai', '🤖 AI 역할 추천', '역량 테스트 → 기피 업무 게임 → 배정과 이유 확인. 규모 있는 팀플용.')}
        ${mode('game', '🎲 게임처럼 나누기', '테스트는 건너뛰고 거부권 카드부터 꺼내요. 가벼운 조별과제용.')}
      </div>

      <div class="row">
        <label class="field"><span>프로젝트 이름</span><input id="pname" value="${esc(p.name)}" /></label>
        <label class="field"><span>내 닉네임</span><input id="pnick" value="${esc(me().name)}" maxlength="8" /></label>
      </div>
      <label class="field"><span>과제 안내문</span>
        <textarea id="pbrief" rows="6" placeholder="교수님이 올린 과제 안내를 그대로 붙여 넣으세요">${esc(state.plan.brief)}</textarea></label>
      <div class="field"><span>작업실 세계관 (나중에 바꿀 수 있어요)</span><div id="worlds"></div></div>
      <p class="form-error" role="alert" hidden></p>

      <div class="row" style="align-items:center">
        <button class="btn ghost" id="back" style="flex:0 0 auto">← 대시보드</button>
        <div class="pill" style="flex:0 0 auto">초대 코드 <b class="mono">${p.inviteCode}</b></div>
        <div style="flex:1"></div>
        <button class="btn" id="sample" style="flex:0 0 auto">예시 안내문 넣기</button>
        <button class="btn primary" id="start" style="flex:0 0 auto">할 일 뽑기 →</button>
      </div>
      <p class="muted" style="font-size:12px;margin:14px 0 0">
        데모 버전이라 나머지 팀원 3명은 가상 팀원이에요. 안내문의 전화번호와 이메일은 가린 뒤에 써요.
      </p>
    </section>
  `

  const brief = root.querySelector<HTMLTextAreaElement>('#pbrief')!
  const error = root.querySelector<HTMLElement>('.form-error')!

  root.querySelector('#worlds')!.replaceWith(worldPicker(p.world ?? DEFAULT_WORLD, (id) => (p.world = id)))

  root.querySelectorAll<HTMLButtonElement>('.mode').forEach((btn) => {
    btn.onclick = () => {
      state.mode = btn.dataset.mode as AppState['mode']
      root.querySelectorAll<HTMLElement>('.mode').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
    }
  })

  root.querySelector<HTMLButtonElement>('#back')!.onclick = goHome
  root.querySelector<HTMLButtonElement>('#sample')!.onclick = () => {
    brief.value = SAMPLE_BRIEF
    error.hidden = true
  }

  root.querySelector<HTMLButtonElement>('#start')!.onclick = () => {
    const name = root.querySelector<HTMLInputElement>('#pname')!.value.trim()
    const nick = root.querySelector<HTMLInputElement>('#pnick')!.value.trim()
    if (name) state.project.name = name
    if (nick) me().name = nick
    if (brief.value !== state.plan.brief || !state.plan.tasks.length) readBrief(brief.value)
    if (!state.plan.tasks.length) {
      error.textContent = state.plan.notes[0] ?? '과제 안내문을 넣어 주세요.'
      error.hidden = false
      brief.focus()
      return
    }
    go('brief')
  }

  return root
}
