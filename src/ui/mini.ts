import { esc, h } from './dom'
import { go, redraw, save, state } from '../state/store'
import { toast } from './toast'
import { makeMini, miniStale, type MiniType } from '../core/mini'
import type { Plan } from '../core/plan'
import type { Member } from '../state/types'
import cardThumb from '../assets/games/thumb-card.webp'
import wheelThumb from '../assets/games/thumb-wheel.webp'
import tarotThumb from '../assets/games/thumb-tarot.webp'

/**
 * '게임처럼 나누기' 화면. 고른 게임(운명의 카드·룰렛·타로)을 연다.
 * 그림 1.2MB는 게임을 쓸 때만 따로 받도록 화면 모듈(miniPlay)을 늦게 불러온다.
 */

/** 지금 고른 게임. 처음에는 운명의 카드 */
export const miniChosen = (plan = state.plan): MiniType => plan.miniChoice ?? 'card'

export const MINI_THUMBS: Record<MiniType, string> = { card: cardThumb, wheel: wheelThumb, tarot: tarotThumb }

/**
 * 필요하면 게임을 새로 만든다. 다시 만드는 때:
 *  - 아직 없을 때
 *  - 할 일이나 팀원이 바뀌었을 때(지금 결과를 더 쓸 수 없다)
 *  - 아직 아무것도 뽑지 않았는데 다른 게임을 골랐을 때
 * 뽑은 뒤 할 일·팀원이 바뀌어 다시 만들면 true (왜 다시 뽑는지 알려 주려고)
 */
const ensureGame = (plan: Plan, members: Member[], chosen: MiniType): boolean => {
  const g = plan.mini
  const hadProgress = !!g && (g.done || g.turn > 0 || !!g.fate?.draws.length)
  const stale = !g || miniStale(plan, members)
  const noProgress = !!g && !g.done && !g.turn && !g.fate?.draws.length
  if (stale || (g && g.type !== chosen && noProgress)) {
    plan.mini = makeMini(plan.tasks, members, chosen)
    plan.result = null
    // 게임을 새로 만들 때는 거부권 게임의 흔적(가산점·거부권·못 하겠다 표시)을 비운다. 게임에서는 쓰지 않는다
    plan.auctions = []
    plan.vetoes = {}
    plan.refusals = []
    save()
    return stale && hadProgress
  }
  return false
}

export const renderMini = (): HTMLElement => {
  const { plan, members } = state
  // 기다리는 화면에도 나갈 길을 둔다 (게임 파일이 늦게 오거나 못 올 수 있다)
  const host = h('div', { class: 'overlay' }, '<section class="card sheet mini-wait"><p class="lede">게임을 준비하고 있어요…</p><div class="row" style="margin-top:22px"><button class="btn ghost" id="wait-back">← 뒤로</button></div></section>')
  host.querySelector<HTMLButtonElement>('#wait-back')!.onclick = () => go('brief')

  if (!plan.tasks.length || !members.length) {
    host.innerHTML = '<section class="card sheet"><h2>할 일과 팀원이 필요해요.</h2><div class="row" style="margin-top:22px"><button class="btn ghost" id="back">← 뒤로</button></div></section>'
    host.querySelector<HTMLButtonElement>('#back')!.onclick = () => go('brief')
    return host
  }

  const chosen = miniChosen(plan)
  const reDrawn = ensureGame(plan, members, chosen)
  const g = plan.mini!

  // 책상이 7개라 14명을 넘을 일은 없지만, 원본처럼 막아 둔다
  if (g.type === 'card' && members.length > 14) {
    host.innerHTML = '<section class="card sheet"><h2>운명의 카드</h2><p class="lede">이 게임은 14장으로 진행돼요. 팀원이 14명을 넘으면 다른 게임을 골라 주세요.</p><div class="row" style="margin-top:22px"><button class="btn primary" id="back">← 게임 다시 고르기</button></div></section>'
    host.querySelector<HTMLButtonElement>('#back')!.onclick = () => {
      plan.mini = undefined
      save()
      go('landing')
    }
    return host
  }

  if (reDrawn) toast('할 일이나 팀원이 바뀌어서 추첨을 처음부터 다시 해요.')

  // 그릴 때마다 지금 팀원을 읽도록 함수로 건넨다 (자리 교체·새 팀원에도 안 깨진다)
  const roster = () => state.members
  const hooks = { leave: () => go('brief'), finish: () => go('assign'), persist: save, refresh: () => redraw(), note: (msg: string) => toast(msg) }
  void import('./miniPlay')
    .then(async (m) => {
      await m.preloadMini()
      // 기다리는 사이 다른 화면으로 갔거나 게임이 새로 만들어졌으면 붙이지 않는다
      if (!host.isConnected || state.plan.mini !== g) return
      if (g.type === 'wheel' || g.type === 'tarot') m.astralGame(host, g, plan, roster, hooks)
      else m.fateView(host, g, plan, roster, hooks)
    })
    .catch(() => {
      // 게임 파일을 못 받았다(인터넷 끊김·새 버전). 빈 화면으로 두지 말고 나갈 길과 다시 시도를 준다
      if (!host.isConnected || state.plan.mini !== g) return
      host.innerHTML =
        '<section class="card sheet"><h2>게임을 열지 못했어요.</h2><p class="lede">인터넷 연결이 끊겼거나 새 버전이 올라왔을 수 있어요. 다시 시도해 주세요.</p><div class="row" style="margin-top:22px"><button class="btn ghost" id="back">← 뒤로</button><div style="flex:1"></div><button class="btn primary" id="retry">다시 시도</button></div></section>'
      host.querySelector<HTMLButtonElement>('#back')!.onclick = () => go('brief')
      // 다시 시도는 새로고침이어야 예전 창의 낡은 주소도 풀린다
      host.querySelector<HTMLButtonElement>('#retry')!.onclick = () => location.reload()
    })
  return host
}

/* ---------------- 새 프로젝트 화면의 게임 고르기 ---------------- */

const PICK_ITEMS: [MiniType, string, string][] = [
  ['card', '운명의 카드', '높은 순서로 선택'],
  ['wheel', '운명의 룰렛', '돌려서 배정'],
  ['tarot', '별빛 타로', '한 장 뽑기'],
]

/** 게임 고르기 상자의 HTML. 작은 그림을 배경으로 쓴다 (큰 그림은 게임을 열 때만 받는다) */
export const gamePicker = (plan = state.plan): string => {
  const now = miniChosen(plan)
  return `<fieldset class="game-picker"><legend>게임 선택</legend><div class="gp-grid">${PICK_ITEMS.map(
    ([key, title, desc]) =>
      `<label><input type="radio" name="mini-game" value="${key}" ${now === key ? 'checked' : ''}><span class="gp-face gp-${key}" style="--thumb:url(${MINI_THUMBS[key]})"><i aria-hidden="true"></i><strong>${esc(title)}</strong><small>${esc(desc)}</small></span></label>`,
  ).join('')}</div></fieldset>`
}

/**
 * 게임 고르기를 켠다. 고른 게임이 바뀌면 onChange를 부른다.
 * 이미 뽑기를 시작한 게임과 다른 것을 고르면 원본처럼 먼저 물어보고, 아니라고 하면 되돌린다.
 */
export const bindPicker = (root: ParentNode, onChange: (type: MiniType) => void): void => {
  const field = root.querySelector<HTMLFieldSetElement>('.game-picker')
  if (!field) return
  field.onchange = () => {
    const input = field.querySelector<HTMLInputElement>('input:checked')!
    const next = input.value as MiniType
    const g = state.plan.mini
    if (g && g.type !== next && (g.turn > 0 || g.done || !!g.fate?.draws.length)) {
      if (!window.confirm('게임을 바꾸면 이번 역할 추첨 결과가 초기화돼요. 변경할까요?')) {
        // 아니라고 하면 고르던 것으로 되돌린다
        const was = field.querySelector<HTMLInputElement>(`input[value="${state.plan.mini!.type}"]`)
        if (was) was.checked = true
        return
      }
      state.plan.mini = undefined
      state.plan.result = null
    }
    state.plan.miniChoice = next
    save()
    onChange(next)
  }
}
