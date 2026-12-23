import { worldOf } from '../domain/worlds.js'
import {
  answerOffer,
  daysLeft,
  inboxOf,
  isLate,
  me,
  memberById,
  newProject,
  offerToHelp,
  openProject,
  profileOf,
  progressOf,
  recentLog,
  resetDemo,
  startEmpty,
  startedQuests,
  state,
  todoOf,
} from '../state/store.js'
import { ask } from './ask.ts'
import { dayLabel, dday, el, esc, percent, timeAgo } from './dom.js'
import { face } from './face.js'
import { topBar } from './topBar.js'

export const nameOf = (n) => {
  return esc(memberById(n)?.name ?? '')
}

export const homeView = () => {
  const n = el('div', { class: 'home' })
  const e = el('main', { class: 'dash' })
  const t = inboxOf()
  const i = todoOf()
  e.innerHTML = `
    <section>
      <p class="muted">${new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })}</p>
      <h1>${headline(t.length, i.length)}</h1>
    </section>
    <section class="cards" aria-label="프로젝트">
      ${sortedQuests().map(projectCard).join('')}
      <button class="pcard new" id="new"><b>+ 새 프로젝트</b><span class="muted">과제 안내문을 넣으면 할 일을 뽑아 똑같은 몫으로 나눠요</span></button>
    </section>
    <div class="cols">
      <div>
        <section class="card pad"><h2><i class="ico bell"></i>지금 답해 주세요</h2>
          ${t.length ? `<ul class="feed">${t.map(inboxRow).join('')}</ul>` : '<p class="muted">기다리는 사람이 없어요.</p>'}</section>
        <section class="card pad"><h2><i class="ico tasks"></i>내 할 일</h2>
          ${i.length ? `<ul class="feed">${i.map(todoRow).join('')}</ul>` : '<p class="muted">지금 할 일이 없어요.</p>'}</section>
      </div>
      <section class="card pad"><h2><i class="ico chat"></i>최근 활동</h2>
        <ul class="feed">${
          recentLog(8)
            .map(
              (f) => `<li><div>
          <span>${nameOf(f.who)}님이 ${esc(f.what)}</span>
          <small>${[f.task, f.quest.project.name, timeAgo(f.at)]
            .filter((l) => !!l)
            .map((l) => esc(l))
            .join(' · ')}</small></div></li>`,
            )
            .join('') || '<li class="muted">아직 활동이 없어요.</li>'
        }</ul></section>
    </div>`
  const s = (f, l) => e.querySelectorAll(f).forEach((c) => (c.onclick = () => l(c.dataset)))
  s('#new', newProject)
  s('[data-open]', (f) => openProject(f.open))
  const r = (f, l) => {
    state.current = f.quest
    l()
  }
  s('[data-yes]', (f) => r(f, () => answerOffer(f.task, f.yes, true)))
  s('[data-no]', (f) => r(f, () => answerOffer(f.task, f.no, false)))
  s('[data-offer]', (f) => r(f, () => offerToHelp(f.task)))
  const a = el(
    'details',
    { class: 'fold tools' },
    `
    <summary>시연 도구</summary>
    <p class="muted">이 대시보드의 프로젝트와 팀원은 시연용으로 만든 가상 데이터예요.</p>
    <div class="row">
      <button class="btn sm" id="reset">처음 시연 상태로 되돌리기</button>
      <button class="btn sm ghost" id="empty">빈 상태로 시작하기</button>
    </div>
    <p class="muted mono build">빌드 ${new Date(__BUILD__.builtAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })} · 소스 ${esc(__BUILD__.source)} · 커밋 ${esc(__BUILD__.commit)}</p>`,
  )
  const o = '지금까지 바꾼 프로젝트, 경험치, 트로피, 방이 모두 사라져요.'
  a.querySelector('#reset').onclick = async () => {
    if (await ask(`처음 시연 상태로 되돌릴까요? ${o}`, '되돌리기')) {
      resetDemo()
    }
  }
  a.querySelector('#empty').onclick = async () => {
    if (await ask(`빈 상태로 시작할까요? ${o}`, '비우고 시작')) {
      startEmpty()
    }
  }
  n.append(topBar(), e, a)
  return n
}

export const headline = (n, e) => {
  if (startedQuests().every((i) => i.finishedAt)) return '진행 중인 프로젝트가 없어요'
  const t = [n ? `지금 답할 것 ${n}개` : '', e ? `할 일 ${e}개` : ''].filter((i) => !!i)
  return t.length ? `${t.join(', ')}가 있어요` : '지금 할 일을 모두 끝냈어요'
}

export const sortedQuests = () =>
  startedQuests().sort((n, e) => +!!n.finishedAt - +!!e.finishedAt || n.project.dueAt.localeCompare(e.project.dueAt))

export const projectCard = (n) => {
  const { tasks: e, works: t } = n.plan
  const i = e.filter((l) => t[l.id].status === 'done').length
  const s = e.filter((l) => t[l.id].doer === me().id && t[l.id].status !== 'done').length
  const r = e.filter((l) => isLate(l.id, n)).length
  const a = profileOf(me().id).trophies.find((l) => l.id === n.id)
  const o = daysLeft(n)
  const f = worldOf(n.project.world)
  return `<button class="pcard" data-open="${n.id}" style="--world:${f.point}">
    <span class="pic w-${f.id}"></span>
    <span class="between"><b>${esc(n.project.name)}</b>${n.finishedAt ? '<span class="muted">완료</span>' : `<span class="dday ${o <= 3 ? 'urgent' : ''}">${dday(o)}</span>`}</span>
    <span class="bar"><i style="width:${percent(progressOf(n))}"></i></span>
    <span class="muted">${percent(progressOf(n))} · 작업 ${i}/${e.length}${r && !n.finishedAt ? ` · <span class="late">${r}개 늦음</span>` : ''}</span>
    <span class="between"><span class="faces">${state.members.map(face).join('')}</span>
      <span class="muted">${n.finishedAt ? (a ? `🏆 ${esc(a.title)}` : '') : s ? `내 일 ${s}개 남음` : '내 일 끝'}</span></span>
  </button>`
}

export const inboxRow = ({ kind: n, quest: e, task: t, who: i }) => {
  const s = `data-quest="${e.id}" data-task="${t.id}"`
  const r = e.plan.works[t.id].help?.note
  const [a, o] = {
    offer: [
      `${nameOf(i)}님이 돕겠다고 했어요. 수락하면 이 작업은 ${nameOf(i)}님이 맡아요.`,
      `<button class="btn sm primary" ${s} data-yes="${i}">수락</button><button class="btn sm ghost" ${s} data-no="${i}">거절</button>`,
    ],
    review: [
      `${nameOf(i)}님이 결과물을 올렸어요. 확인해야 진척도가 올라요.`,
      `<button class="btn sm primary" data-open="${e.id}">확인하러 가기</button>`,
    ],
    help: [
      `${nameOf(i)}님이 도움을 요청했어요${r ? `: ${esc(r)}` : ''}`,
      `<button class="btn sm primary" ${s} data-offer>내가 도울게요</button>`,
    ],
  }[n]
  return `<li><div><b>${esc(t.title)}</b><span>${a}</span><small>${esc(e.project.name)}</small></div><div class="acts">${o}</div></li>`
}

export const todoRow = ({ quest: n, task: e, day: t, waiting: i }) => {
  const s = n.plan.works[e.id]
  const r = s.note
    ? `다시 부탁받음: ${s.note}`
    : s.help
      ? '도움 요청 중'
      : i.length
        ? `먼저 끝나야 하는 작업: ${i.join(', ')}`
        : ''
  return `<li><div><button class="link plain" data-open="${n.id}">${esc(e.title)}</button>
      ${r ? `<span class="${s.note ? 'amber' : 'muted'}">${esc(r)}</span>` : ''}<small>${esc(n.project.name)}</small></div>
    <span class="when ${isLate(e.id, n) ? 'late' : ''}">${dayLabel(t)}</span></li>`
}
