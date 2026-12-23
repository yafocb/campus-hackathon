import { SAMPLE_BRIEF } from '../domain/sample.js'
import { DEFAULT_WORLD } from '../domain/worlds.js'
import { go, goHome, me, readBrief, state } from '../state/store.js'
import { el, esc } from './dom.js'
import { worldPicker } from './worldPicker.js'

export const landingView = () => {
  const n = el('div', { class: 'overlay' })
  const e = state.project
  const t = (r, a, o) => `
    <button class="mode" data-mode="${r}" aria-pressed="${state.mode === r}">
      <b>${a}</b>
      <small>${o}</small>
    </button>`
  n.innerHTML = `
    <section class="card sheet">
      <h1>새 프로젝트</h1>
      <p class="lede">
        과제 안내문을 넣으면 할 일을 뽑고, PPT·발표처럼 <b>모두가 기피하는 일</b>은 거부권과 가산점으로 나눠요.<br />
        누가 시간을 적게 적어 내도 <b>몫은 줄지 않아요</b>.
      </p>

      <div class="mode-grid">
        ${t('ai', '🤖 AI 역할 추천', '역량 테스트 → 기피 업무 게임 → 배정과 이유 확인. 규모 있는 팀플용.')}
        ${t('game', '🎲 게임처럼 나누기', '테스트는 건너뛰고 거부권 카드부터 꺼내요. 가벼운 조별과제용.')}
      </div>

      <div class="row">
        <label class="field"><span>프로젝트 이름</span><input id="pname" value="${esc(e.name)}" /></label>
        <label class="field"><span>내 닉네임</span><input id="pnick" value="${esc(me().name)}" maxlength="8" /></label>
      </div>
      <label class="field"><span>과제 안내문</span>
        <textarea id="pbrief" rows="6" placeholder="교수님이 올린 과제 안내를 그대로 붙여 넣으세요">${esc(state.plan.brief)}</textarea></label>
      <div class="field"><span>작업실 세계관 (나중에 바꿀 수 있어요)</span><div id="worlds"></div></div>
      <p class="form-error" role="alert" hidden></p>

      <div class="row" style="align-items:center">
        <button class="btn ghost" id="back" style="flex:0 0 auto">← 대시보드</button>
        <div class="pill" style="flex:0 0 auto">초대 코드 <b class="mono">${e.inviteCode}</b> <small>준비 중</small></div>
        <div style="flex:1"></div>
        <button class="btn" id="sample" style="flex:0 0 auto">예시 안내문 넣기</button>
        <button class="btn primary" id="start" style="flex:0 0 auto">할 일 뽑기 →</button>
      </div>
      <p class="muted" style="font-size:12px;margin:14px 0 0">
        데모 버전이라 나머지 팀원 3명은 가상 팀원이에요. 안내문의 전화번호와 이메일은 가린 뒤에 써요.<br />
        역할 추천은 외부 AI에 보내지 않고 이 브라우저에서 정해진 규칙으로 계산해요. 초대 코드로 다른 기기의 팀원을 부르는 기능은 아직 없어요.
      </p>
    </section>
  `
  const i = n.querySelector('#pbrief')
  const s = n.querySelector('.form-error')
  n.querySelector('#worlds').replaceWith(worldPicker(e.world ?? DEFAULT_WORLD, (r) => (e.world = r)))
  n.querySelectorAll('.mode').forEach((r) => {
    r.onclick = () => {
      state.mode = r.dataset.mode
      n.querySelectorAll('.mode').forEach((a) => a.setAttribute('aria-pressed', String(a === r)))
    }
  })
  n.querySelector('#back').onclick = goHome
  n.querySelector('#sample').onclick = () => {
    i.value = SAMPLE_BRIEF
    s.hidden = true
  }
  n.querySelector('#start').onclick = () => {
    const r = n.querySelector('#pname').value.trim()
    const a = n.querySelector('#pnick').value.trim()
    if (r) {
      state.project.name = r
    }
    if (a) {
      me().name = a
    }
    if (i.value !== state.plan.brief || !state.plan.tasks.length) {
      readBrief(i.value)
    }
    if (!state.plan.tasks.length) {
      s.textContent = state.plan.notes[0] ?? '과제 안내문을 넣어 주세요.'
      s.hidden = false
      i.focus()
      return
    }
    go('brief')
  }
  return n
}
