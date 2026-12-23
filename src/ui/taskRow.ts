import { esc, h, shortDay } from './dom'
import { miniForm, openIn, proposeForm, removeEffect } from './votes'
import { todayText } from '../core/dates'
import { round1 } from '../core/fair'
import { TROPHY } from '../core/growth'
import { canTake, NOTE_MAX } from '../core/help'
import { backOf, type Round } from '../core/progress'
import { changeText, WAIT_DAYS } from '../core/vote'
import {
  acceptTask, answerHelp, askHelp, askJudgesFor, canAskJudges, checks, closeHelp, extendTask, fileOf, losesTrophy, offerHelp, sendBackTask,
  splitWork, submitTask, takeTask, withdrawHelp,
} from '../state/project'
import { canHandOver, dueDay, lateOf, locked, me, memberById, openMotions, planTask, reviewers, state, turn, waitingFor } from '../state/store'
import type { Task } from '../state/types'

const nameOf = (id: string) => esc(memberById(id)?.name ?? '')
const names = (ids: string[]) => ids.map((id) => `${nameOf(id)}님`).join(', ')

/** 파일을 이 컴퓨터로 내려받는다 */
export const download = async (taskId: string, round: number, btn: HTMLElement) => {
  const file = await fileOf(taskId, round)
  if (!file) {
    btn.textContent = '이 브라우저에 파일이 남아 있지 않아요'
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** 올린 결과물: 파일은 내려받고, 링크는 새 창으로 열고, 메모는 그대로 보여 준다 */
export const outputText = (taskId: string, r: Round, round: number): string =>
  [
    r.file && `<button class="link" data-file="${taskId}" data-round="${round}">📎 ${esc(r.file.name)}</button>`,
    r.link && `<a class="link" href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(r.link.replace(/^https?:\/\//, '').slice(0, 40))}</a>`,
    r.memo && `<span>“${esc(r.memo)}”</span>`,
  ].filter((x) => !!x).join(' ')

export const bindFiles = (el: HTMLElement) =>
  el.querySelectorAll<HTMLButtonElement>('[data-file]').forEach((b) => (b.onclick = () => void download(b.dataset.file!, Number(b.dataset.round), b)))

/** 열려 있는 도움 요청. 담당자에게는 고르는 버튼을, 다른 사람에게는 나서는 버튼을 보여 준다 */
const helpArea = (t: Task): string => {
  const { help, doer } = state.plan.works[t.id]
  if (!help) return ''
  const id = me().id
  const note = help.note ? ` <span>“${esc(help.note)}”</span>` : ''
  const points = round1(state.plan.result?.points[t.id] ?? t.hours)

  if (doer === id)
    return `<div class="act">🙋 도움 요청 중${note} <button class="link" data-act="close">요청 취소</button></div>
      ${help.offers.map((who) => `<div class="act"><b>${nameOf(who)}님이 돕겠다고 했어요</b>
        <button class="btn sm primary" data-act="yes" data-who="${who}">수락</button><button class="btn sm ghost" data-act="no" data-who="${who}">거절</button></div>`).join('')}
      <div class="act muted">${help.offers.length
        ? `수락하면 이 작업과 ${points}점, 경험치는 도와준 사람에게 가요.${losesTrophy(t.id) ? ` <span class="amber">남은 일만으로는 트로피 조건(내 몫의 ${TROPHY.share * 100}%)을 채우지 못해요.</span>` : ''}`
        : '돕겠다는 사람이 나오면 여기서 수락하거나 거절할 수 있어요.'}</div>`

  const others = help.offers.filter((who) => who !== id)
  return `<div class="act">🙋 <b>${nameOf(doer)}님이 도움을 요청했어요</b>${note}</div>
    <div class="act muted">${
      help.declined.includes(id)
        ? '이번에는 도움을 받지 않기로 했어요.'
        : help.offers.includes(id)
          ? `${nameOf(doer)}님의 답을 기다리고 있어요. <button class="link" data-act="withdraw">취소</button>`
          : `<button class="btn sm primary" data-act="offer">내가 도울게요</button> 수락되면 내가 맡고, 끝내면 ${points}점을 받아요.`
    }${others.length ? ` 먼저 나선 사람: ${others.map(nameOf).join(', ')}` : ''}</div>`
}

/** 지금 누구 차례인지. 늦었으면 차례인 사람에게만 알린다 */
const turnArea = (t: Task, brief: boolean): string => {
  const { kind, who } = turn(t.id)
  const late = lateOf(t.id)?.days
  const mine = who.includes(me().id)
  const w = state.plan.works[t.id]
  if (kind === 'open')
    return `<div class="act"><b>맡을 사람을 찾고 있어요</b> ${canTake(w, me().id)
      ? `<button class="btn sm primary" data-act="take">내가 할게요</button> <span class="muted">끝내면 ${round1(state.plan.result?.points[t.id] ?? t.hours)}점을 받아요.</span>`
      : '<span class="muted">팀이 다른 사람에게 넘기기로 했어요.</span>'}</div>`
  if (kind === 'before')
    return `<div class="act muted">앞 작업을 기다려요: ${waitingFor(t.id).map((b) => `${esc(b.title)} (${nameOf(state.plan.works[b.id].doer) || '맡을 사람 없음'})`).join(', ')}</div>`
  if (kind === 'review' && mine) return brief ? '<div class="act mint">내가 확인할 차례예요</div>' : ''
  if (kind === 'review')
    return `<div class="act ${late ? 'late' : 'muted'}">${names(who)}이 확인할 차례예요${late ? `. ${late}일째 답이 없어요` : ''}</div>`
  if (kind === 'doer' && !late) return mine && brief ? '<div class="act mint">내 차례예요</div>' : ''
  if (kind === 'doer') {
    const next = mine
      ? w.extended ? '' : `<button class="btn sm" data-act="extend">${WAIT_DAYS}일만 더 주세요</button> <span class="muted">한 번만 쓸 수 있어요.</span>`
      : canHandOver(t.id) && !openMotions(t.id).length ? '<button class="btn sm" data-form="handover">다른 사람에게 넘기자고 하기</button>' : ''
    return `<div class="act"><span class="late">${mine ? '' : `${names(who)} 차례예요. `}목표일이 ${late}일 지났어요</span> ${next}</div>`
  }
  return ''
}

/** 결과물과 지금까지 오간 의견. 지난 것은 접어 둔다 */
const roundArea = (t: Task): string => {
  const { rounds, judges, status } = state.plan.works[t.id]
  if (!rounds.length) return ''
  const last = rounds.length - 1
  const doubt = judges && status === 'submitted' ? rounds[last].back : undefined
  return `<div class="act"><span class="muted">올린 결과물</span> ${outputText(t.id, rounds[last], last)}
      ${last ? `<button class="link muted" data-act="history">지난 기록 ${last}개</button>` : ''}</div>
    ${doubt ? `<div class="act amber">의견이 갈린 작업이에요. ${nameOf(doubt.by)}님은 이렇게 봤어요: ${esc(doubt.note)}</div>` : ''}
    ${last ? `<ol class="act history" hidden>${rounds.slice(0, -1).map((r, i) => `<li>${outputText(t.id, r, i)}
      ${r.back ? `<br /><span class="muted">${nameOf(r.back.by)}님: ${esc(r.back.note)}</span>` : ''}</li>`).join('')}</ol>` : ''}`
}

/** 앞사람이 넘겨준 결과물. 자료실에서 찾지 않아도 되게 내 작업 안에 보여 준다 */
const receivedArea = (t: Task): string => {
  const got = (planTask(t.id)?.after ?? []).flatMap((id) => {
    const rounds = state.plan.works[id]?.rounds ?? []
    return state.plan.works[id]?.status === 'done' && rounds.length ? [outputText(id, rounds.at(-1)!, rounds.length - 1)] : []
  })
  return got.length ? `<div class="act"><span class="muted">받은 결과물</span> ${got.join(' ')}</div>` : ''
}

/**
 * 작업 한 줄. 체크만 해서는 끝나지 않는다.
 * 담당자가 결과물을 올리고, 이어받는 사람이 완료 조건을 하나씩 확인해야 진척도가 오른다.
 * brief면 누구 차례인지만 보여 준다. 제목을 누르면 할 수 있는 일까지 펼치거나 접는다.
 */
export const taskRow = (t: Task, brief = false): HTMLElement => {
  const w = state.plan.works[t.id]
  const id = me().id
  const edit = !locked()
  const mine = w.doer === id
  const waits = turn(t.id).kind === 'before'
  const doing = edit && mine && w.status === 'todo'
  const checking = edit && w.status === 'submitted' && reviewers(t.id).includes(id)
  const back = backOf(w)
  const day = state.plan.days[t.id] ?? ''
  const mark = { todo: '○', submitted: '◐', done: '✓' }[w.status]
  const label = { todo: '할 일', submitted: '확인 대기', done: '완료' }[w.status]
  const judging = canAskJudges(t.id) && (mine || w.rounds.some((r) => r.back?.by === id))

  /** 결과물, 완료 조건과 할 수 있는 일 */
  const details = () => `
    ${doing ? receivedArea(t) : ''}
    ${roundArea(t)}
    ${doing ? `<div class="act muted">완료 조건: ${checks(t.id).map(esc).join(' · ')}</div>
      <div class="act"><button class="btn sm ${waits ? '' : 'primary'}" data-form="up">결과물 올리기</button>${w.help ? '' : '<button class="btn sm ghost" data-form="help">도움 요청</button>'}</div>` : ''}
    ${edit ? helpArea(t) : ''}
    ${checking ? `<fieldset class="act checklist"><legend>하나씩 확인하고 체크해 주세요</legend>
        ${checks(t.id).map((c) => `<label><input type="checkbox" value="${esc(c)}" /> ${esc(c)}</label>`).join('')}</fieldset>
      <div class="act"><button class="btn sm primary" data-act="ok" disabled>확인했어요</button><button class="btn sm ghost" data-form="back">다시 부탁</button></div>` : ''}
    ${judging ? `<div class="act"><button class="btn sm" data-act="judge">다른 팀원에게 판단 맡기기</button> <span class="muted">두 번 넘게 되돌아왔어요. 의견이 다르면 다른 팀원이 정해요.</span></div>` : ''}`

  const row = h('div', { class: `task ${w.status === 'done' ? 'done' : ''}` })
  row.innerHTML = `
    <i class="mark ${w.status}" title="${label}" aria-label="${label}">${mark}</i>
    <button class="title" data-act="fold" aria-expanded="${!brief}">${esc(t.title)}</button>
    <span class="owner">${w.doer ? nameOf(w.doer) : '담당 없음'} · ${t.hours}h</span>
    ${day && w.status === 'todo' ? `<span class="owner goal ${lateOf(t.id) ? 'late' : ''}">${lateOf(t.id) ? '<i class="sign ph-late" role="img" aria-label="늦음">!</i>' : ''}~${shortDay(day)}</span>` : ''}
    ${edit && !brief && w.status !== 'done' ? `<button class="x" data-act="more" title="더 보기" aria-label="${esc(t.title)} 더 보기">⋯</button>
      <div class="act more" hidden>
        ${doing && t.hours > 1 ? '<button class="btn sm" data-form="split">둘로 나누기</button>' : ''}
        ${w.status === 'todo' ? '<button class="btn sm" data-form="day">목표일 바꾸기</button>' : ''}
        <button class="btn sm" data-form="remove">작업 지우기</button>
      </div>` : ''}
    ${edit ? turnArea(t, brief) : ''}
    ${edit ? openMotions(t.id).map((m) => `<div class="act amber">${esc(changeText(m.change))} 제안에 답을 모으고 있어요</div>`).join('') : ''}
    ${back && !brief ? `<div class="act amber">다시 부탁받음: ${esc(back.note)}${back.missing.length ? ` <span class="muted">(빠진 조건: ${back.missing.map(esc).join(', ')})</span>` : ''}</div>` : ''}
    ${brief ? (w.help ? '<div class="act muted">🙋 도움을 요청했어요</div>' : '') : details()}
    <div class="act slot"></div>
  `
  bindFiles(row)

  const slot = row.querySelector<HTMLElement>('.slot')!
  const boxes = [...row.querySelectorAll<HTMLInputElement>('.checklist input')]
  const missing = () => boxes.filter((b) => !b.checked).map((b) => b.value)
  const ok = row.querySelector<HTMLButtonElement>('[data-act=ok]')
  for (const b of boxes) b.onchange = () => (ok!.disabled = missing().length > 0)

  const FORMS: Record<string, () => HTMLElement> = {
    up: () => miniForm(
      `<div class="line"><input type="file" name="file" aria-label="파일" /></div>
       <div class="line"><input name="text" placeholder="링크나 메모 (파일이 없으면 이것만)" aria-label="링크나 메모" /><button class="btn sm primary">올리기</button></div>
       <p class="muted">링크는 나중에 내용이 바뀔 수 있어요. 지금 모습을 파일로도 함께 올리면 좋아요.</p>`,
      (d) => {
        const text = String(d.get('text')).trim()
        const file = d.get('file') as File
        submitTask(t.id, { ...(file.size || file.name ? { file } : {}), ...(/^\S+:\/\//.test(text) ? { link: text } : { memo: text }) })
      },
    ),
    help: () => miniForm(
      `<div class="line"><input name="note" maxlength="${NOTE_MAX}" placeholder="어떤 도움이 필요한가요? 안 적어도 돼요" aria-label="필요한 도움" /><button class="btn sm">요청하기</button></div>`,
      (d) => askHelp(t.id, String(d.get('note'))),
    ),
    back: () => miniForm(
      `<div class="line"><input name="note" placeholder="고칠 점을 적어 주세요" aria-label="고칠 점" /><button class="btn sm">보내기</button></div>
       <p class="muted">체크하지 않은 조건이 빠진 것으로 함께 가요.</p>`,
      (d) => sendBackTask(t.id, missing(), String(d.get('note'))),
    ),
    split: () => miniForm(
      `<div class="line"><input name="first" value="${esc(t.title)} 1" aria-label="첫 번째 이름" /></div>
       <div class="line"><input name="second" value="${esc(t.title)} 2" aria-label="두 번째 이름" />
         <label class="hours"><input type="number" name="hours" min="1" max="${t.hours - 1}" value="${Math.floor(t.hours / 2)}" aria-label="두 번째 시간" /> 시간</label>
         <button class="btn sm primary">나누기</button></div>
       <p class="muted">합은 ${t.hours}시간 그대로예요. 나눈 뒤 한 조각만 도움을 요청할 수 있어요.</p>`,
      (d) => splitWork(t.id, String(d.get('first')), { title: String(d.get('second')), hours: Number(d.get('hours')) }),
    ),
    day: () => proposeForm(
      (d) => ({ kind: 'day', taskId: t.id, day: String(d.get('day')) }),
      '목표일이 바뀌면 뒤 작업도 영향을 받아요.',
      `<div class="line"><input type="date" name="day" value="${day}" min="${todayText()}" max="${dueDay()}" aria-label="새 목표일" /></div>`,
    ),
    remove: () => proposeForm(() => ({ kind: 'remove', taskId: t.id }), removeEffect(t.id)),
    handover: () => proposeForm(() => ({ kind: 'handover', taskId: t.id }), `${nameOf(w.doer)}님을 뺀 나머지가 정해요. 통과되면 맡을 사람을 새로 찾아요.`),
  }
  row.querySelectorAll<HTMLButtonElement>('[data-form]').forEach((b) => (b.onclick = () => openIn(slot, b.dataset.form!, FORMS[b.dataset.form!])))

  const show = (q: string) => {
    const el = row.querySelector<HTMLElement>(q)!
    el.hidden = !el.hidden
  }
  const ACTS: Record<string, (d: DOMStringMap) => void> = {
    fold: () => row.replaceWith(taskRow(t, !brief)),
    more: () => show('.more'),
    history: () => show('.history'),
    ok: () => acceptTask(t.id, missing()),
    judge: () => askJudgesFor(t.id),
    take: () => takeTask(t.id),
    extend: () => extendTask(t.id),
    close: () => closeHelp(t.id),
    offer: () => offerHelp(t.id),
    withdraw: () => withdrawHelp(t.id),
    yes: (d) => answerHelp(t.id, d.who!, true),
    no: (d) => answerHelp(t.id, d.who!, false),
  }
  row.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => (b.onclick = () => ACTS[b.dataset.act!](b.dataset)))
  return row
}

