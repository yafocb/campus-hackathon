import { HELP_NOTE_MAX } from '../../domain/help.js'
import { TROPHY_RULE } from '../../domain/levels.js'
import { ROLES, roleOf } from '../../domain/roles.js'
import { round1 } from '../../domain/split.js'
import {
  addSubTopic,
  addTask,
  addTopic,
  allTasks,
  answerOffer,
  blockersOf,
  cancelHelp,
  cancelOffer,
  confirmResult,
  isLate,
  isLocked,
  losesTrophyIf,
  me,
  memberById,
  offerToHelp,
  readFile,
  removeTask,
  requestFix,
  requestHelp,
  reviewersFor,
  setTaskDay,
  state,
  subProgress,
  submitResult,
} from '../../state/store.js'
import { el, esc, percent } from '../dom.js'

/**
 * @param {boolean} [n] 목표일과 완료 조건까지 보여 준다
 * @param {(card: HTMLElement, task: any) => void} [after] 카드 하나를 그린 뒤 덧붙일 것이 있을 때 (책상의 변경 이력)
 */
export const myTasksPanel = (n = false, after) => {
  const { works: e, days: t } = state.plan
  const i = me().id
  const s = allTasks().filter((f) => e[f.id].doer === i)
  const r = s.filter((f) => {
    return e[f.id].help?.offers.length
  })
  const a = [
    ['돕겠다는 사람이 있어요', r, ''],
    ['확인해 주세요', allTasks().filter((f) => e[f.id].status === 'submitted' && reviewersFor(f.id).includes(i)), ''],
    [
      '도움이 필요해요',
      allTasks().filter((f) => e[f.id].doer !== i && e[f.id].help && !e[f.id].help.declined.includes(i)),
      '',
    ],
    [
      '할 일',
      s
        .filter((f) => e[f.id].status === 'todo' && !r.includes(f))
        .sort((f, l) => blockersOf(f.id).length - blockersOf(l.id).length || t[f.id].localeCompare(t[l.id])),
      r.length ? '' : '지금 할 일이 없어요.',
    ],
    ['확인 기다리는 중', s.filter((f) => e[f.id].status === 'submitted'), ''],
    ['끝낸 일', s.filter((f) => e[f.id].status === 'done'), ''],
  ]
  const o = el('div')
  for (const [f, l, c] of a) {
    if (!l.length && !c) continue
    const h = el(
      'section',
      { class: 'sub' },
      `<div class="sub-head"><b>${f}</b><span class="pct">${l.length}</span></div>`,
    )
    if (!l.length) {
      h.appendChild(el('p', { class: 'muted' }, c))
    }
    for (const p of l) {
      const card = taskCard(p, n)
      after?.(card, p)
      h.appendChild(card)
    }
    o.appendChild(h)
  }
  return o
}

export const allTasksPanel = (n = false) => {
  const e = el('div')
  const t = !isLocked()
  for (const r of state.project.topics) {
    const a = el('section', { class: 'topic' })
    a.innerHTML = `<h4>${esc(r.title)}</h4>`
    for (const c of r.subs) {
      const h = roleOf(c.role)
      const p = subProgress(c.id)
      const d = el('div', { class: 'sub' })
      d.innerHTML = `
        <div class="sub-head">
          <span style="color:${h.color}">${h.emoji}</span>
          <b>${esc(c.title)}</b>
          <span class="pct">${percent(p)}</span>
        </div>
        <div class="bar" style="margin-bottom:8px"><i style="width:${percent(p)}"></i></div>
      `
      for (const u of c.tasks) {
        d.appendChild(taskCard(u, n))
      }
      const v = el('div', { class: 'add-row' })
      v.innerHTML = '<input placeholder="작업 추가…" /><button class="btn sm">+</button>'
      const A = v.querySelector('input')
      const m = () => {
        addTask(c.id, A.value)
        A.value = ''
      }
      v.querySelector('button').onclick = m
      A.onkeydown = (u) => {
        if (u.key === 'Enter' && !u.isComposing) {
          m()
        }
      }
      if (t) {
        d.appendChild(v)
      }
      a.appendChild(d)
    }
    const o = el('div', { class: 'add-row' })
    o.innerHTML = `
      <input placeholder="소주제 추가…" />
      <select style="max-width:112px;border-radius:8px;background:rgba(0,0,0,.3);border:1px solid var(--line-strong);padding:6px">
        ${ROLES.map((c) => `<option value="${c.key}">${c.label}</option>`).join('')}
      </select>
      <button class="btn sm">+</button>`
    const f = o.querySelector('input')
    const l = o.querySelector('select')
    o.querySelector('button').onclick = () => {
      addSubTopic(r.id, f.value, l.value)
      f.value = ''
    }
    if (t) {
      a.appendChild(o)
    }
    e.appendChild(a)
  }
  const i = el('div', { class: 'add-row', style: 'margin-top:4px' })
  i.innerHTML = '<input placeholder="대주제 추가…" /><button class="btn sm">+</button>'
  const s = i.querySelector('input')
  i.querySelector('button').onclick = () => {
    addTopic(s.value)
    s.value = ''
  }
  if (t) {
    e.appendChild(i)
  }
  return e
}

export const downloadFile = async (n, e) => {
  const t = await readFile(n)
  if (!t) {
    e.textContent = '이 브라우저에 파일이 남아 있지 않아요'
    return
  }
  const i = document.createElement('a')
  i.href = URL.createObjectURL(t)
  i.download = t.name
  i.click()
  setTimeout(() => URL.revokeObjectURL(i.href), 1e3)
}

export const shortDay = (n) => `${Number(n.slice(5, 7))}/${Number(n.slice(8))}`

export const helpBlock = (n) => {
  const { help: e, doer: t } = state.plan.works[n.id]
  if (!e) return ''
  const i = me().id
  const s = (l) => {
    return esc(memberById(l)?.name ?? '')
  }
  const r = e.note ? ` <span>“${esc(e.note)}”</span>` : ''
  const a = round1(state.plan.result?.points[n.id] ?? n.hours)
  if (t === i)
    return `<div class="act">🙋 도움 요청 중${r} <button class="link" data-act="close">요청 취소</button></div>
      ${e.offers
        .map(
          (l) => `<div class="act"><b>${s(l)}님이 돕겠다고 했어요</b>
        <button class="btn sm primary" data-act="yes" data-who="${l}">수락</button><button class="btn sm ghost" data-act="no" data-who="${l}">거절</button></div>`,
        )
        .join('')}
      <div class="act muted">${e.offers.length ? `수락하면 이 작업과 ${a}점, 경험치는 도와준 사람에게 가요.${losesTrophyIf(n.id) ? ` <span class="amber">남은 일만으로는 트로피 조건(내 몫의 ${TROPHY_RULE.share * 100}%)을 채우지 못해요.</span>` : ''}` : '돕겠다는 사람이 나오면 여기서 수락하거나 거절할 수 있어요.'}</div>`
  const o = e.offers.filter((l) => l !== i)
  return `<div class="act">🙋 <b>${s(t)}님이 도움을 요청했어요</b>${r}</div>
    <div class="act muted">${e.declined.includes(i) ? '이번에는 도움을 받지 않기로 했어요.' : e.offers.includes(i) ? `${s(t)}님의 답을 기다리고 있어요. <button class="link" data-act="withdraw">취소</button>` : `<button class="btn sm primary" data-act="offer">내가 도울게요</button> 수락되면 내가 맡고, 끝내면 ${a}점을 받아요.`}${o.length ? ` 먼저 나선 사람: ${o.map(s).join(', ')}` : ''}</div>`
}

export const taskCard = (n, e = false) => {
  const t = state.plan.works[n.id]
  const i = state.plan.tasks.find((u) => u.id === n.id)
  const s = state.plan.days[n.id] ?? ''
  const r = isLate(n.id)
  const a = !isLocked()
  const o = t.doer === me().id
  const f = reviewersFor(n.id)
  const l = t.status === 'todo' ? blockersOf(n.id) : []
  const c = { todo: '○', submitted: '◐', done: '✓' }[t.status]
  const h = { todo: '할 일', submitted: '확인 대기', done: '완료' }[t.status]
  const p = a && t.status === 'submitted' && f.includes(me().id)
  const d = el('div', { class: `task ${t.status === 'done' ? 'done' : ''}` })
  d.innerHTML = `
    <i class="mark ${t.status}" title="${h}" aria-label="${h}">${c}</i>
    <span>${esc(n.title)}</span>
    <span class="owner">${esc(memberById(t.doer)?.name ?? '')} · ${n.hours}h</span>
    ${e && a && t.status !== 'done' ? `<input type="date" class="day ${r ? 'late' : ''}" value="${s}" aria-label="${esc(n.title)} 목표일" />` : s && t.status !== 'done' ? `<span class="owner ${r ? 'late' : ''}">~${shortDay(s)}</span>` : ''}
    ${a ? `<button class="x" title="삭제" aria-label="${esc(n.title)} 삭제">✕</button>` : ''}
    ${t.note && t.status === 'todo' ? `<div class="act amber">다시 부탁받음: ${esc(t.note)}</div>` : ''}
    ${e && l.length ? `<div class="act muted">먼저 끝나야 하는 작업: ${l.map(esc).join(', ')}</div>` : ''}
    ${p || (e && o && t.status === 'todo') ? `<div class="act muted">완료 조건: ${i.doneWhen.map(esc).join(' · ')}</div>` : ''}
    ${
      a && t.status === 'todo' && o
        ? `<div class="act">
      <label class="btn sm upload">결과물 올리기<input type="file" /></label>
      ${t.help ? '' : '<button class="btn sm ghost" data-act="form">도움 요청</button>'}</div>
      <form class="act" hidden><input maxlength="${HELP_NOTE_MAX}" placeholder="어떤 도움이 필요한가요? 안 적어도 돼요" aria-label="필요한 도움" /><button class="btn sm">요청하기</button></form>`
        : ''
    }
    ${a ? helpBlock(n) : ''}
    ${t.file ? `<div class="act"><button class="link" data-act="get">📎 ${esc(t.file.name)}</button></div>` : ''}
    ${
      p
        ? `
      <div class="act"><button class="btn sm primary" data-act="ok">확인했어요</button><button class="btn sm ghost" data-act="form">다시 부탁</button></div>
      <form class="act" hidden><input placeholder="고칠 점을 적어 주세요" aria-label="고칠 점" required /><button class="btn sm">보내기</button></form>`
        : ''
    }
    ${
      t.status === 'submitted' && !p
        ? `<div class="act muted">${f
            .map((u) => {
              return esc(memberById(u)?.name ?? '')
            })
            .join(', ')}님이 확인하면 완료돼요</div>`
        : ''
    }
  `
  const v = (u, g) => {
    const x = d.querySelector(u)
    if (x) {
      g(x)
    }
  }
  v('.x', (u) => (u.onclick = () => removeTask(n.id)))
  v('.day', (u) => (u.onchange = () => setTaskDay(n.id, u.value)))
  v(
    'input[type="file"]',
    (u) =>
      (u.onchange = () => {
        return u.files?.[0] && submitResult(n.id, u.files[0])
      }),
  )
  const A = d.querySelector('form')
  if (A) {
    A.onsubmit = (u) => {
      u.preventDefault()
      const g = A.querySelector('input').value
      A.reset()
      if (o) {
        requestHelp(n.id, g)
      } else if (g.trim()) {
        requestFix(n.id, g)
      }
    }
  }
  d.querySelectorAll('[data-act]').forEach((u) => {
    u.onclick = () => {
      if (u.dataset.act === 'get') {
        downloadFile(n.id, u)
      }
      if (u.dataset.act === 'ok') {
        confirmResult(n.id)
      }
      if (u.dataset.act === 'close') {
        cancelHelp(n.id)
      }
      if (u.dataset.act === 'offer') {
        offerToHelp(n.id)
      }
      if (u.dataset.act === 'withdraw') {
        cancelOffer(n.id)
      }
      if (u.dataset.act === 'yes' || u.dataset.act === 'no') {
        answerOffer(n.id, u.dataset.who, u.dataset.act === 'yes')
      }
      if (u.dataset.act === 'form' && A) {
        A.hidden = !A.hidden
        A.querySelector('input').focus()
      }
    }
  })
  return d
}
