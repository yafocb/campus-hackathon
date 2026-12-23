import { esc, h } from './dom'
import { beforeAfter, nameText } from './fair'
import { toast } from './toast'
import { bindVotes, miniForm, motionText, proposeForm, voteButtons } from './votes'
import { round1 } from '../core/fair'
import { needed } from '../core/vote'
import { newMember } from '../state/mock'
import { blocked } from '../state/project'
import { locked, me, memberById, quest, state, votersIn } from '../state/store'
import { afterTeam, heldBy, joinOf, leaveOf, movesOf, NICK_MAX, oneShare, sharesOf, type TeamChange } from '../state/team'

/** 팀원이 빠지거나 들어왔을 때: 누구인지 고르고 → 어떻게 달라지는지 보고 → 팀에 제안한다 */

/** 칸을 열어 둔 프로젝트와 고르던 것. 화면을 다시 그려도 남는다 */
let openFor = ''
let kind: TeamChange['kind'] = 'leave'
let picked: TeamChange | null = null

const close = () => {
  openFor = ''
  kind = 'leave'
  picked = null
}

/* ---------------- 답을 모으는 중인 제안 ---------------- */

/** 팀 탭 맨 위. 모두에게 보이고, 답할 사람에게만 버튼이 있다. 없으면 null */
export const teamVotes = (): HTMLElement | null => {
  const list = locked() ? [] : quest().motions.filter((m) => !m.end && (m.change.kind === 'leave' || m.change.kind === 'join'))
  if (!list.length) return null
  const id = me().id
  const box = h('section', { class: 'sub team-asks' }, `<div class="sub-head"><b>팀원을 바꾸자는 제안에 답을 모으고 있어요</b></div>
    <ul class="feed">${list.map((m) => `<li><div>${motionText(m)}</div><div class="acts">${
      !votersIn(m).includes(id) ? '<span class="muted">나머지 팀원이 정해요</span>'
        : id in m.votes ? `<span class="muted">내 답: ${m.votes[id] ? '찬성' : '반대'}</span>`
          : voteButtons(m)}</div></li>`).join('')}</ul>`)
  bindVotes(box)
  return box
}

/* ---------------- 바꾸면 어떻게 되는지 ---------------- */

const preview = (c: TeamChange): HTMLElement => {
  const q = quest()
  const next = afterTeam(q, c)
  const moves = movesOf(q, next)
  const nameOf = (id: string) => esc(memberById(id)?.name ?? c.name)
  const leaving = c.kind === 'leave'
  const none = !leaving ? '지금은 넘길 만한 일이 없어요. 들어온 뒤에 도움 요청이나 맡을 사람을 찾는 작업에 나설 수 있어요.'
    : heldBy(c.who, q).length ? '맡은 일을 모두 끝내서 넘길 일이 없어요.' : '맡은 일이 없어서 넘길 일도 없어요.'
  // 빠지거나 들어오는 사람을 맨 아래에 두면, 남는 사람끼리는 몫 선이 끊기지 않고 이어진다
  const people = [...state.members.filter((m) => m.id !== c.who), memberById(c.who) ?? newMember(c.who, c.name, 0)]
  const box = h('div', { class: 'change-view' }, `
    <h4>${esc(c.name)}님이 ${leaving ? '빠지면' : '들어오면'}</h4>
    ${moves.length ? `<ul class="moves">${moves.map(({ task, from, to }) => `<li><span><b>${esc(task.title)}</b> <span class="muted">${round1(q.plan.result!.points[task.id])}점</span></span>
      <span>${leaving ? '' : `${nameOf(from)} `}<i>→</i> <b>${nameOf(to)}</b></span></li>`).join('')}</ul>` : `<p>${none}</p>`}
    ${moves.some(({ task }) => q.plan.works[task.id].status === 'submitted') ? '<p class="muted">확인을 기다리던 결과물은 이어받은 사람이 살펴보고 다시 올려요.</p>' : ''}
    <p>새 1인 몫은 <b>${round1(oneShare(next))}점</b>이에요 (지금 ${round1(oneShare(q))}점).${
      leaving ? '' : ` ${esc(c.name)}님의 몫은 남은 일을 똑같이 나눈 <b>${round1(sharesOf(next)[c.who])}점</b>이에요.`}</p>
    ${beforeAfter(q, next, people)}`)
  const days = moves.length ? '남은 작업의 목표일은 다시 잡아요. ' : ''
  const form = proposeForm(() => c, leaving
    ? `${esc(c.name)}님이 끝낸 일과 기록은 남아요. ${days}${esc(c.name)}님을 뺀 나머지가 정해요.`
    : `아직 시작하지 않은 작업만 옮겨요. ${days}`)
  // 규칙에 어긋나면 까닭이 칸 아래에 뜨고, 맞게 들어갔을 때만 알린다. 올라간 제안은 맨 위에 있어서 거기로 옮겨 보여 준다
  form.addEventListener('submit', () => {
    const m = quest().motions.find((x) => x.change === c)
    if (!m) return
    toast(`팀에 제안했어요. ${needed(votersIn(m))}명이 찬성하면 바뀌어요.`)
    document.querySelector('.team-asks')?.scrollIntoView({ block: 'center' })
  })
  box.appendChild(form)
  return box
}

/* ---------------- 누구인지 고르기 ---------------- */

export const teamChange = (): HTMLElement => {
  // 다른 프로젝트로 옮겼거나, 고르던 것이 제안으로 올라갔으면 닫힌 채로 시작한다 (propose()는 넘긴 것을 그대로 담는다)
  if (openFor !== state.current || quest().motions.some((m) => m.change === picked)) close()
  // 고르는 사이에 팀이 바뀌어서 더는 고를 수 없는 사람이면 다시 고르게 한다
  if (picked && blocked(picked)) picked = null
  const box = h('div', { class: 'team-change' }, '<button class="btn sm" data-toggle>팀원이 바뀌었어요</button><div class="change-box"></div>')
  const slot = box.querySelector<HTMLElement>('.change-box')!
  const toggle = box.querySelector<HTMLButtonElement>('[data-toggle]')!

  const show = (c: TeamChange | null) => {
    picked = c
    slot.querySelector('.change-view')?.remove()
    slot.querySelectorAll<HTMLElement>('[data-who]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.who === c?.who)))
    if (c) slot.appendChild(preview(c))
  }

  const draw = () => {
    const on = openFor === state.current
    toggle.setAttribute('aria-expanded', String(on))
    slot.hidden = !on
    if (!on) return slot.replaceChildren()
    const { team } = quest()
    slot.innerHTML = `<div class="switch" role="group" aria-label="무엇이 바뀌었나요">
        <button data-kind="leave" aria-pressed="${kind === 'leave'}">빠지는 사람 고르기</button><button data-kind="join" aria-pressed="${kind === 'join'}">새 팀원 넣기</button></div>`
    slot.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach((b) => (b.onclick = () => {
      kind = b.dataset.kind as typeof kind
      picked = null
      draw()
      slot.querySelector<HTMLButtonElement>(`[data-kind=${kind}]`)!.focus()
    }))
    if (kind === 'leave') {
      // 두 명뿐이면 고를 수 없는 까닭을 먼저 보여 준다
      const no = blocked(leaveOf(team[0]))
      const list = h('div', { class: 'chips' }, state.members.map((m) => `<button class="chip pick" data-who="${m.id}" aria-pressed="false">${esc(nameText(m))}</button>`).join(''))
      list.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => show(picked?.who === b.dataset.who ? null : leaveOf(b.dataset.who!))))
      slot.appendChild(no ? h('p', { class: 'muted' }, `${no}.`) : list)
    } else {
      slot.appendChild(miniForm(
        `<div class="line"><input name="nick" maxlength="${NICK_MAX}" value="${esc(picked?.name ?? '')}" placeholder="별명 (실명은 적지 마세요)" aria-label="새 팀원의 별명" /><button class="btn sm">미리 보기</button></div>`,
        (d) => {
          const c = joinOf(String(d.get('nick')))
          show(null)
          const no = blocked(c)
          if (no) throw new Error(no)
          show(c)
        },
      ))
    }
    show(picked)
  }

  toggle.onclick = () => {
    const was = openFor
    close()
    if (was !== state.current) openFor = state.current
    draw()
  }
  draw()
  return box
}
