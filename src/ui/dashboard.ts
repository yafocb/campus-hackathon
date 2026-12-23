import { ago, dayText, dday, esc, h } from './dom'
import { bell } from './bell'
import { portrait } from './portrait'
import { addJoin } from './online'
import { cardOverview } from './progress'
import { enterCampus } from './campus'
import { demoNote } from './demoNote'
import { EXIT } from './dots'
import { themeButton } from './theme'
import { bindVotes, motionText, voteButtons } from './votes'
import { round1 } from '../core/fair'
import { backOf } from '../core/progress'
import { WAIT_DAYS } from '../core/vote'
import { worldOf } from '../core/worlds'
import { levelNews } from '../state/growth'
import { auth, signOutNaver } from '../state/auth'
import { answerHelp, extendTask, newProject, offerHelp, resetAll, startEmpty, takeTask } from '../state/project'
import {
  canLookAs, daysLeft, dueDay, enterSpace, go, goHome, inbox, lateOf, lookAs, me, memberById, openProject, profileOf, recent,
  startedQuests, state, teamOf, todos, within, type Ask, type Todo,
} from '../state/store'
import type { Quest } from '../state/types'

const nameOf = (id: string) => esc(memberById(id)?.name ?? '')

/** 2D 화면에서 함께 쓰는 윗줄 */
export const topBar = (): HTMLElement => {
  const bar = h('header', { class: 'home-top' })
  const news = levelNews()
  const place = state.screen === 'home' ? '캠퍼스' : '작업실'
  const more = ` 입장${news ? ` · 레벨 ${news.level} 달성` : ''}`
  bar.innerHTML = `
    ${state.screen === 'home' ? '<span class="logo">모각팀플</span>' : '<button class="btn sm" id="home">← 대시보드</button>'}
    <span class="spacer"></span>
    <label class="pill"><span class="wide">보는 사람</span> <select id="lookAs" aria-label="보는 사람">${(state.screen === 'home' ? state.people : state.members)
      .filter(canLookAs).map((m) => `<option value="${m.id}" ${m.isMe ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
    <button class="btn sm" id="logout" aria-label="로그아웃" title="로그아웃">${EXIT}<span class="wide">로그아웃</span></button>
    <button class="btn primary" id="space" aria-label="${place}${more}"><span>${place}<span class="wide">${more}</span></span></button>
  `
  bar.querySelector('.pill')!.before(bell())
  bar.querySelector<HTMLButtonElement>('#home')?.addEventListener('click', goHome)
  // 메인에서는 홈 섬(캠퍼스 지도)으로, 그 밖에서는 바로 작업실로 들어간다
  bar.querySelector<HTMLButtonElement>('#space')!.onclick = state.screen === 'home' ? enterCampus : () => enterSpace()
  bar.querySelector<HTMLButtonElement>('#logout')!.onclick = () => {
    // 네이버로 들어왔으면 세션까지 끊는다. 게스트는 로그인 화면으로만 돌아간다.
    if (auth.mode === 'naver') void signOutNaver()
    auth.mode = null
    go('login')
  }
  bar.querySelector('#logout')!.before(themeButton())
  bar.querySelector<HTMLSelectElement>('#lookAs')!.onchange = (e) => lookAs((e.target as HTMLSelectElement).value)
  return bar
}

/**
 * 메인 화면. 모든 프로젝트를 한눈에 본다.
 * 남이 기다리는 것(답할 것)을 가장 먼저, 그다음 내 할 일을 보여 준다.
 */
export const renderDashboard = (): HTMLElement => {
  const root = h('div', { class: 'home' })
  const main = h('main', { class: 'dash' })
  const asks = inbox()
  const mine = todos()

  main.innerHTML = `
    <section class="dash-welcome">
      <p class="muted">${new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })}</p>
      <h1 class="welcome">${esc(me().name)}님, 환영해요.</h1>
      <p class="dash-sub">${headline(asks.length, mine.length)}</p>
    </section>
    <section class="cards" aria-label="프로젝트">
      ${projectOrder().map(projectCard).join('')}
      <button class="pcard new" id="new"><b>+ 새 프로젝트</b><span class="muted">과제 안내문을 넣으면 할 일을 뽑아 똑같은 몫으로 나눠요</span></button>
    </section>
    <div class="cols">
      <div>
        <section class="card pad"><h2><i class="ico bell"></i>지금 답해 주세요</h2>
          ${asks.length ? `<ul class="feed">${asks.map(askRow).join('')}</ul>` : '<p class="muted">기다리는 사람이 없어요.</p>'}</section>
        <section class="card pad"><h2><i class="ico tasks"></i>내 할 일</h2>
          ${mine.length ? `<ul class="feed">${mine.map(todoRow).join('')}</ul>` : '<p class="muted">지금 할 일이 없어요.</p>'}</section>
      </div>
      <section class="card pad"><h2><i class="ico chat"></i>최근 활동</h2>
        <ul class="feed">${recent(8).map((a) => `<li><div>
          <span>${nameOf(a.who)}님이 ${esc(a.what)}</span>
          <small>${[a.task, a.quest.project.name, ago(a.at)].filter((x) => !!x).map((x) => esc(x!)).join(' · ')}</small></div></li>`).join('')
          || '<li class="muted">아직 활동이 없어요.</li>'}</ul></section>
    </div>`

  const on = (q: string, fn: (d: DOMStringMap) => void) =>
    main.querySelectorAll<HTMLElement>(q).forEach((el) => (el.onclick = () => fn(el.dataset)))
  on('#new', newProject)
  on('[data-card]', (d) => openProject(d.card))
  on('[data-open]', (d) => openProject(d.open, 'mine'))
  /** 답은 그 프로젝트에서 한 것으로 처리한다 */
  const answer = (q: string, act: (d: DOMStringMap) => void) => on(q, (d) => within(d.quest!, () => act(d)))
  answer('[data-yes-to]', (d) => answerHelp(d.task!, d.yesTo!, true))
  answer('[data-no-to]', (d) => answerHelp(d.task!, d.noTo!, false))
  answer('[data-offer]', (d) => offerHelp(d.task!))
  answer('[data-take]', (d) => takeTask(d.task!))
  answer('[data-extend]', (d) => extendTask(d.task!))
  main.querySelectorAll<HTMLElement>('[data-votes]').forEach((el) => bindVotes(el, el.dataset.votes!))

  const tools = h('details', { class: 'fold tools' }, `
    <summary>시연 도구</summary>
    <p class="muted">이 대시보드의 프로젝트와 팀원은 시연용으로 만든 가상 데이터예요.</p>
    <div class="row">
      <button class="btn sm" id="reset">처음 시연 상태로 되돌리기</button>
      <button class="btn sm ghost" id="empty">빈 상태로 시작하기</button>
    </div>`)
  const wipe = '지금까지 바꾼 프로젝트, 경험치, 트로피, 방이 모두 사라져요.'
  tools.querySelector<HTMLButtonElement>('#reset')!.onclick = () => {
    if (confirm(`처음 시연 상태로 되돌릴까요? ${wipe}`)) void resetAll()
  }
  tools.querySelector<HTMLButtonElement>('#empty')!.onclick = () => {
    if (confirm(`빈 상태로 시작할까요? ${wipe}`)) startEmpty()
  }

  root.append(topBar(), demoNote(), main, tools)
  addJoin(root)
  return root
}

const headline = (asks: number, todo: number): string => {
  if (startedQuests().every((q) => q.finishedAt)) return '진행 중인 프로젝트가 없어요'
  const parts = [asks ? `지금 답할 것 ${asks}개` : '', todo ? `할 일 ${todo}개` : ''].filter((x) => !!x)
  return parts.length ? `${parts.join(', ')}가 있어요` : '지금 할 일을 모두 끝냈어요'
}

/** 마감이 가까운 것부터, 마친 것은 뒤로 */
const projectOrder = (): Quest[] =>
  startedQuests().sort((a, b) => Number(!!a.finishedAt) - Number(!!b.finishedAt) || dueDay(a).localeCompare(dueDay(b)))

const projectCard = (q: Quest): string => {
  const { tasks, works } = q.plan
  const left = tasks.filter((t) => works[t.id].doer === me().id && works[t.id].status !== 'done').length
  const trophy = profileOf(me().id).trophies.find((t) => t.id === q.id)
  const d = daysLeft(q)
  const w = worldOf(q.project.world)
  return `<button class="pcard" data-card="${q.id}" style="--world:${w.point}">
    <span class="pic w-${w.id}"></span>
    <span class="between"><b>${esc(q.project.name)}${q.demo ? ' <i class="example">예시</i>' : ''}</b>${q.finishedAt ? '<span class="muted">완료</span>' : `<span class="dday ${d <= 3 ? 'urgent' : ''}">${dday(d)}</span>`}</span>
    ${cardOverview(q)}
    <span class="between"><span class="faces">${teamOf(q).map(portrait).join('')}</span>
      <span class="muted">${q.finishedAt ? (trophy ? `🏆 ${esc(trophy.title)}` : '') : left ? `내 일 ${left}개 남음` : '내 일 끝'}</span></span>
  </button>`
}

const askRow = (a: Ask): string => {
  const { kind, quest: q, task, who, motion } = a
  if (motion) return `<li data-votes="${q.id}"><div>${motionText(motion, q)}<small>${esc(q.project.name)}</small></div><div class="acts">${voteButtons(motion)}</div></li>`
  const at = `data-quest="${q.id}" data-task="${task?.id ?? ''}"`
  const note = task && q.plan.works[task.id].help?.note
  const points = task ? round1(q.plan.result?.points[task.id] ?? task.hours) : 0
  const go = (label: string) => `<button class="btn sm primary" data-open="${q.id}">${label}</button>`
  const [text, buttons] = {
    offer: [
      `${nameOf(who)}님이 돕겠다고 했어요. 수락하면 이 작업은 ${nameOf(who)}님이 맡아요.`,
      `<button class="btn sm primary" ${at} data-yes-to="${who}">수락</button><button class="btn sm ghost" ${at} data-no-to="${who}">거절</button>`,
    ],
    keep: [
      `목표일이 지나서 팀이 다른 사람에게 넘기려고 해요. 계속하려면 ${WAIT_DAYS}일을 더 받을 수 있어요. 한 번만 돼요.`,
      `<button class="btn sm primary" ${at} data-extend>${WAIT_DAYS}일만 더 주세요</button>`,
    ],
    review: [`${nameOf(who)}님이 결과물을 올렸어요. 확인해야 진척도가 올라요.`, go('확인하러 가기')],
    finish: [`${nameOf(who)}님이 최종 결과물을 냈다고 했어요. 확인하면 프로젝트를 마쳐요.`, go('확인하러 가기')],
    open: [`맡을 사람을 찾고 있어요. ${task?.hours}시간, 끝내면 ${points}점이에요.`, `<button class="btn sm primary" ${at} data-take>내가 할게요</button>`],
    help: [
      `${nameOf(who)}님이 도움을 요청했어요${note ? `: ${esc(note)}` : ''}`,
      `<button class="btn sm primary" ${at} data-offer>내가 도울게요</button>`,
    ],
    vote: ['', ''],
  }[kind]
  return `<li><div><b>${esc(task?.title ?? '최종 제출')}</b><span>${text}</span><small>${esc(q.project.name)}</small></div><div class="acts">${buttons}</div></li>`
}

const todoRow = ({ quest: q, task, day, waiting }: Todo): string => {
  const w = q.plan.works[task.id]
  const back = backOf(w)
  const more = back ? `다시 부탁받음: ${back.note}` : w.help ? '도움 요청 중' : waiting.length ? `앞 작업을 기다려요: ${waiting.map((t) => t.title).join(', ')}` : ''
  return `<li><div><button class="link plain" data-open="${q.id}">${esc(task.title)}</button>
      ${more ? `<span class="${back ? 'amber' : 'muted'}">${esc(more)}</span>` : ''}<small>${esc(q.project.name)}</small></div>
    <span class="when ${lateOf(task.id, q) ? 'late' : ''}">${dayText(day, !waiting.length)}</span></li>`
}
