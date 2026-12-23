import { openBrief } from './aiRead'
import { EXIT } from './route'
import { esc, h } from './dom'
import { aiReady } from '../ai/client'
import { tellHidden } from './hidden'
import { shareBox } from './online'
import { SAMPLE_BRIEF } from '../core/sample'
import { DEFAULT_WORLD } from '../core/worlds'
import { hide } from '../state/hide'
import { addMember, readBrief, TEAM_MAX, toggleMember } from '../state/project'
import { canLookAs, goHome, quest, save, state } from '../state/store'
import type { AppState, Quest } from '../state/types'
import { worldPicker } from './worlds'
import { bindPicker, gamePicker } from './mini'

/** 적다 만 안내문. 다른 기기에서 팀원이 들어와 화면을 다시 그려도 남는다 */
const typed = new WeakMap<Quest, string>()

/**
 * 랜딩 — 프로젝트 만들기.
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

  const lede = (m: AppState['mode']) =>
    m === 'game'
      ? '과제 안내문을 넣으면 할 일을 뽑고, <b>카드·룰렛·타로</b> 중 하나를 골라 역할을 나눠요.<br />누가 시간을 적게 적어 내도 <b>모두 한 몫씩</b> 맡아요.'
      : '과제 안내문을 넣으면 할 일을 뽑고, PPT·발표처럼 <b>모두가 기피하는 일</b>은 거부권과 가산점으로 나눠요.<br />누가 시간을 적게 적어 내도 <b>몫은 줄지 않아요</b>.'

  root.innerHTML = `
    <section class="card sheet">${EXIT}
      <h1>새 프로젝트</h1>
      <p class="lede">${lede(state.mode)}</p>

      <div class="mode-grid">
        ${mode('ai', '🤖 AI 역할 추천', '역량 테스트 → 기피 업무 게임 → 배정과 이유 확인. 규모 있는 팀플용.')}
        ${mode('game', '🎲 게임처럼 나누기', '카드, 룰렛, 타로 중 하나를 골라요.')}
      </div>
      <div id="gamePick"></div>

      <label class="field"><span>프로젝트 이름</span><input id="pname" value="${esc(p.name)}" /></label>
      <div class="field"><span>함께할 사람 <b id="count"></b></span><div class="chips" id="team"></div>
        <form class="add-row" id="addName"><input maxlength="8" placeholder="별명 (실명은 적지 마세요)" aria-label="더할 팀원의 별명" /><button class="btn sm">추가</button></form></div>
      <div class="field"><span>다른 기기의 팀원 초대하기</span><div id="invite"></div></div>
      <label class="field"><span>과제 안내문</span>
        <textarea id="pbrief" rows="6" placeholder="교수님이 올린 과제 안내를 그대로 붙여 넣으세요">${esc(typed.get(quest()) ?? state.plan.brief)}</textarea></label>
      <div class="field"><span>작업실 세계관 (나중에 바꿀 수 있어요)</span><div id="worlds"></div></div>
      <p class="form-error" role="alert" hidden></p>

      <div class="row" style="align-items:center">
        <button class="btn ghost" id="back" style="flex:0 0 auto">← 대시보드</button>
        <div style="flex:1"></div>
        <button class="btn" id="sample" style="flex:0 0 auto">예시 안내문 넣기</button>
        <button class="btn primary" id="start" style="flex:0 0 auto">할 일 뽑기 →</button>
      </div>
      <p class="muted" style="font-size:13px;margin:14px 0 0">
        ${quest().shared ? '초대 코드로 들어온 팀원 말고는' : '데모 버전이라 나를 뺀 팀원은'} 가상 팀원이에요. 안내문의 이름, 학번, 연락처는 가린 뒤에 써요.<span id="aiNote"></span>
      </p>
    </section>
  `

  const brief = root.querySelector<HTMLTextAreaElement>('#pbrief')!
  const error = root.querySelector<HTMLElement>('.form-error')!

  // 적은 것을 바로 남겨 두어, 팀원이 들어올 때 화면을 다시 그려도 사라지지 않게 한다
  const title = root.querySelector<HTMLInputElement>('#pname')!
  title.onchange = () => {
    p.name = title.defaultValue = title.value = hide(title.value.trim()) || p.name
    tellHidden()
  }
  const keepBrief = () => {
    typed.set(quest(), (brief.defaultValue = brief.value))
  }
  brief.onchange = keepBrief

  root.querySelector('#invite')!.replaceWith(shareBox())
  root.querySelector('#worlds')!.replaceWith(worldPicker(p.world ?? DEFAULT_WORLD, (id) => (p.world = id)))

  const drawTeam = () => {
    const { team } = quest()
    root.querySelector('#count')!.textContent = `${team.length}명`
    const box = root.querySelector<HTMLElement>('#team')!
    // 다른 기기의 팀원은 초대 코드로 직접 들어온다. 이름만 골라 넣을 수 없다
    box.innerHTML = state.people.filter((m) => canLookAs(m) || team.includes(m.id)).map((m) => m.isMe || !canLookAs(m)
      ? `<span class="chip pick" aria-pressed="true">${esc(m.name)}${!m.isMe || m.name === '나' ? '' : ' (나)'}</span>`
      : `<button class="chip pick" data-id="${m.id}" aria-pressed="${team.includes(m.id)}">${esc(m.name)}</button>`).join('')
    box.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.onclick = () => {
        toggleMember(b.dataset.id!)
        drawTeam()
      }
    })
    root.querySelector<HTMLElement>('#addName')!.hidden = team.length >= TEAM_MAX
  }
  drawTeam()
  root.querySelector<HTMLFormElement>('#addName')!.onsubmit = (e) => {
    e.preventDefault()
    const input = root.querySelector<HTMLInputElement>('#addName input')!
    addMember(input.value)
    tellHidden()
    input.value = ''
    drawTeam()
  }

  const pick = root.querySelector<HTMLElement>('#gamePick')!
  const ledeEl = root.querySelector<HTMLElement>('.lede')!
  // '게임처럼 나누기'일 때만 게임 고르기를 보여 준다. 'AI 역할 추천'으로 바꾸면 뽑은 결과를 쓰지 않는다
  const drawPick = () => {
    if (state.mode === 'game') {
      pick.innerHTML = gamePicker()
      bindPicker(pick, () => {})
    } else {
      pick.innerHTML = ''
    }
  }
  drawPick()
  root.querySelectorAll<HTMLButtonElement>('.mode').forEach((btn) => {
    btn.onclick = () => {
      state.mode = btn.dataset.mode as AppState['mode']
      if (state.mode !== 'game') {
        // 'AI 역할 추천'으로 바꾸면 뽑아 둔 게임은 쓰지 않는다 (원본과 같게 비운다)
        state.plan.mini = undefined
        save()
      }
      root.querySelectorAll<HTMLElement>('.mode').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
      ledeEl.innerHTML = lede(state.mode)
      drawPick()
    }
  })

  root.querySelector<HTMLButtonElement>('#back')!.onclick = goHome
  root.querySelector<HTMLButtonElement>('#sample')!.onclick = () => {
    brief.value = SAMPLE_BRIEF
    keepBrief()
    error.hidden = true
  }

  void aiReady().then((on) => {
    if (on) root.querySelector('#aiNote')!.textContent = ' 가린 안내문은 AI에게 보내서 할 일을 뽑아요.'
  })

  const start = root.querySelector<HTMLButtonElement>('#start')!
  start.onclick = () => {
    const name = title.value.trim()
    if (quest().team.length < 2) {
      error.textContent = '함께할 사람을 한 명 이상 골라 주세요.'
      error.hidden = false
      return
    }
    if (name) state.project.name = hide(name)
    tellHidden()
    const fresh = brief.value !== state.plan.brief || !state.plan.tasks.length
    if (fresh) readBrief(brief.value)
    typed.delete(quest())
    if (!state.plan.tasks.length) {
      error.textContent = state.plan.notes[0] ?? '과제 안내문을 넣어 주세요.'
      error.hidden = false
      brief.focus()
      return
    }
    start.disabled = true
    void openBrief(fresh)
  }

  return root
}
