import { ago, esc, h } from './dom'
import { copyButton } from './share'
import { toast } from './toast'
import { scrubShort } from '../core/safety'
import { CODE_LENGTH, isReal, readCode, type Pack } from '../core/shared'
import { TEAM_MAX } from '../state/project'
import { isInside, join, lookUp, online, share } from '../state/room'
import { go, openProject, quest, state } from '../state/store'

/** 초대 코드로 함께 쓰는 화면: 함께 쓰기 시작하기, 코드로 들어가기, 지금 이어져 있는지 */

const OPEN_TO_ALL = '초대 코드를 아는 사람은 누구나 볼 수 있어요. 실명과 연락처는 적지 마세요.'

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : '다시 시도해 주세요')

/* ---------------- 프로젝트 화면: 함께 쓰기 ---------------- */

const stateText = (): string => {
  if (!online.linked) return '연결이 끊겨 이 기기에 저장하고 있어요'
  if (!online.at) return '함께 쓰는 중 · 맞추고 있어요'
  const when = ago(online.at)
  return `함께 쓰는 중 · ${when}${when === '방금' ? '' : '에'} 맞췄어요`
}

/** 프로젝트의 초대 코드가 있던 자리. 아무도 쓸 수 없는 코드는 보여 주지 않는다 */
export const shareBox = (): HTMLElement => {
  const q = quest()
  const box = h('div', { class: 'share', 'data-online': 'share' })
  if (q.shared) {
    const linked = h('p', { class: `link-state ${online.linked ? '' : 'off'}`, role: 'status' }, stateText())
    // 마친 프로젝트에는 새로 들어올 수 없으니 코드도 보여 주지 않는다
    if (q.finishedAt) {
      box.append(linked)
      return box
    }
    const code = q.project.inviteCode
    box.innerHTML = `<p class="invite">초대 코드 <b class="mono">${esc(code)}</b></p>`
    box.append(
      copyButton('초대 링크 복사', () => `${location.origin}${location.pathname}?join=${code}`),
      linked,
      h('p', { class: 'muted small' }, OPEN_TO_ALL),
    )
  } else if (online.ready && !q.finishedAt) {
    box.innerHTML = `<button class="btn sm" id="share">팀과 함께 쓰기</button><p class="muted small">각자 자기 기기에서 같은 프로젝트를 써요. ${OPEN_TO_ALL}</p>`
    const btn = box.querySelector('button')!
    btn.onclick = async () => {
      btn.disabled = true
      btn.textContent = '초대 코드를 만드는 중…'
      try {
        await share()
        toast('이제 초대 코드로 팀원이 들어올 수 있어요')
      } catch (e) {
        toast(messageOf(e))
        paintOnline()
      }
    }
  }
  return box
}

/** 서버가 없을 때 시연 도구에 적는 말. 쓰는 사람에게는 필요 없는 말이라 프로젝트 화면에는 띄우지 않는다 */
export const aloneNote = (): string =>
  online.ready ? '' : '<p class="muted">지금은 이 기기에만 저장돼요. 서버에 저장소를 연결하면 초대 코드로 팀원과 함께 쓸 수 있어요.</p>'

/* ---------------- 대시보드: 초대 코드로 들어가기 ---------------- */

/** 초대 링크로 열었으면 닉네임을 적은 뒤에 바로 찾는다 */
let wanted = typeof location === 'undefined' ? '' : readCode(location.search)
let typed = wanted
let problem = ''
let looking = false
/** 찾은 프로젝트. 있으면 자리를 고르는 창이 열린다 */
let found: { code: string; pack: Pack } | null = null
let nick = ''

/** 새로고침하거나 뒤로 가도 다시 묻지 않게 주소에서 코드를 뺀다. 화면이 바뀌기 전에 불러야 지난 기록에도 남지 않는다 */
const forgetLink = () => {
  if (location.search.includes('join=')) history.replaceState(history.state, '', location.pathname + location.hash)
}

const close = () => {
  forgetLink()
  found = null
  wanted = typed = problem = nick = ''
}

const enter = async (code: string, seat: string): Promise<void> => {
  const { pack } = found!
  forgetLink()
  try {
    await join(code, seat, nick)
    close()
    toast(`‘${pack.quest.project.name}’에 들어왔어요`)
  } catch (e) {
    // 고르는 사이에 자리가 찼을 수 있다. 지금 모습을 다시 보여 준다
    const now = await lookUp(code).catch(() => null)
    if (now && found) found.pack = now.pack
    problem = messageOf(e)
    go('home')
  }
}

const find = async (code: string): Promise<void> => {
  if (looking) return
  problem = ''
  looking = true
  paintOnline()
  try {
    const { pack } = await lookUp(code)
    found = { code, pack }
    nick = state.people[0].name
  } catch (e) {
    problem = messageOf(e)
  }
  looking = false
  wanted = ''
  if (!found) return paintOnline()
  if (!isInside(found.pack)) return go('home')
  // 이 기기에서 이미 들어가 있으면 바로 연다
  const here = state.quests.find((q) => q.id === found!.pack.quest.id)
  if (!here) return enter(code, '')
  close()
  openProject(here.id)
  toast(`이 기기는 이미 ${state.people[0].name}님으로 들어와 있어요`)
}

const joinRow = (): HTMLElement => {
  // 서버가 없으면 넣어도 소용없는 칸을 보여 주지 않는다. 초대 링크로 온 사람에게만 까닭을 알린다
  if (!online.ready) return h('p', { class: 'join muted', 'data-online': 'join', ...(online.ready === false && wanted ? {} : { hidden: '' }) }, '<b>초대 코드로 들어가기</b> 지금은 서버에 연결할 수 없어요. 잠시 뒤에 링크를 다시 열어 주세요.')
  const form = h('form', { class: 'join', 'data-online': 'join' }, `
    <label for="joinCode">초대 코드로 들어가기</label>
    <input id="joinCode" value="${esc(typed)}" placeholder="${CODE_LENGTH}글자" autocomplete="off" autocapitalize="characters" spellcheck="false" />
    <button class="btn sm" ${looking ? 'disabled' : ''}>${looking ? '찾는 중…' : '들어가기'}</button>
    ${problem && !found ? `<p class="form-error" role="alert">${esc(problem)}</p>` : ''}`)
  const input = form.querySelector('input')!
  input.oninput = () => (typed = input.value)
  form.onsubmit = (e) => {
    e.preventDefault()
    const code = readCode(input.value)
    if (code) return void find(code)
    problem = `초대 코드는 영어와 숫자 ${CODE_LENGTH}글자예요. 0, 1, O, I, L은 들어가지 않아요`
    paintOnline()
  }
  if (wanted && !looking) queueMicrotask(() => void find(wanted))
  return form
}

/** 자리 하나. 그 자리에서 맡은 일이 얼마나 남았는지 함께 보여 준다 */
const seatOption = ({ quest: q, people }: Pack, id: string): string => {
  const mine = q.plan.tasks.filter((t) => q.plan.works[t.id]?.doer === id)
  const left = mine.filter((t) => q.plan.works[t.id].status !== 'done').length
  const note = !q.startedAt ? '아직 시작 전이에요' : !mine.length ? '맡은 일 없음' : left ? `맡은 일 ${mine.length}개 중 ${left}개 남음` : `맡은 일 ${mine.length}개 모두 끝`
  return `<button class="option" data-seat="${id}"><b>${esc(people[id].name)} 자리로 들어가기</b><span class="muted">${note}</span></button>`
}

/** 찾은 프로젝트에서 어느 자리로 들어갈지 고르는 창 */
const joinSheet = (): HTMLElement | null => {
  if (!found) return null
  const { code, pack } = found
  const { team, startedAt, project } = pack.quest
  const names = team.filter(isReal).map((id) => esc(pack.people[id].name)).join(', ')
  const free = team.filter((id) => !isReal(id))
  const add = !startedAt && team.length < TEAM_MAX
  const sheet = h('div', { class: 'overlay join-sheet' }, `<section class="card sheet narrow" role="dialog" aria-labelledby="joinTitle">
    <h2 id="joinTitle" tabindex="-1">‘${esc(project.name)}’에 들어가요</h2>
    <p class="lede">${names ? `지금 ${names}님이 함께 쓰고 있어요. ` : ''}${
      add ? '새 팀원으로 들어가거나 가상 팀원의 자리를 대신해요.' : free.length ? '빈자리를 고르면 그 자리에서 하던 일을 이어받아요.' : '지금은 빈자리가 없어요. 팀원에게 물어봐 주세요.'}</p>
    ${free.length || add ? `<label class="field"><span>팀에서 쓸 닉네임</span><input id="joinNick" maxlength="10" value="${esc(nick)}" autocomplete="nickname" /></label>
    <div class="options">${add ? '<button class="option" data-seat=""><b>새 팀원으로 들어가기</b><span class="muted">내 몫을 새로 나눠 받아요</span></button>' : ''}
      ${free.map((id) => seatOption(pack, id)).join('')}</div>` : ''}
    <p class="form-error" role="alert" ${problem ? '' : 'hidden'}>${esc(problem)}</p>
    <p class="muted small">${OPEN_TO_ALL}</p>
    <button class="btn ghost" id="joinCancel">← 그만두기</button></section>`)

  const input = sheet.querySelector<HTMLInputElement>('#joinNick')
  const error = sheet.querySelector<HTMLElement>('.form-error')!
  if (input) input.oninput = () => (nick = input.value)
  sheet.querySelectorAll<HTMLButtonElement>('[data-seat]').forEach((b) => (b.onclick = () => {
    const seat = b.dataset.seat!
    nick = nick.trim()
    const taken = team.some((id) => id !== seat && pack.people[id].name === nick)
    problem = !nick ? '닉네임을 적어 주세요' : taken ? '팀에 같은 이름이 있어요. 다른 닉네임을 적어 주세요' : scrubShort(nick).text !== nick ? '학번이나 연락처 대신 닉네임을 적어 주세요' : ''
    error.textContent = problem
    error.hidden = !problem
    if (problem) return input!.focus()
    sheet.querySelectorAll('button').forEach((x) => (x.disabled = true))
    void enter(code, seat)
  }))
  const cancel = () => {
    close()
    go('home')
  }
  sheet.querySelector<HTMLButtonElement>('#joinCancel')!.onclick = cancel
  sheet.onkeydown = (e) => {
    if (e.key === 'Escape' && !e.isComposing) cancel()
  }
  queueMicrotask(() => problem || sheet.querySelector('h2')!.focus())
  return sheet
}

/** 팀과 함께 만드는 중인 프로젝트. 시작하기 전이라 카드에는 아직 없다 */
const draftRows = (): HTMLElement[] =>
  state.quests.filter((q) => q.shared && !q.startedAt).map((q) => {
    const row = h('p', { class: 'join' }, `<span><b>${esc(q.project.name)}</b> <span class="muted">팀과 함께 준비하고 있어요</span></span><button class="btn sm">이어서 만들기</button>`)
    row.querySelector('button')!.onclick = () => {
      state.current = q.id
      go('landing')
    }
    return row
  })

/** 대시보드의 프로젝트 카드 아래에 들어가는 길을 놓는다 */
export const addJoin = (root: HTMLElement): void => {
  root.querySelector('.cards')!.after(...draftRows(), joinRow())
  const sheet = joinSheet()
  if (sheet) root.append(sheet)
}

/* ---------------- 이어진 상태가 바뀔 때 ---------------- */

/** 화면 전체를 다시 그리지 않고 함께 쓰기에 관한 곳만 고친다 */
export const paintOnline = (): void => {
  document.querySelectorAll<HTMLElement>('[data-online]').forEach((el) => {
    const label = el.querySelector<HTMLElement>('.link-state')
    if (!label) return el.replaceWith(el.dataset.online === 'join' ? joinRow() : shareBox())
    // 같은 말을 다시 넣으면 화면을 읽어 주는 프로그램이 되풀이해 읽는다
    if (label.textContent !== stateText()) label.textContent = stateText()
    label.classList.toggle('off', !online.linked)
  })
}
