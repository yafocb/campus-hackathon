import { esc, h } from './dom'
import { createAvatar, type AvatarView } from './taAvatar'
import { snapshotNow } from './taSnapshot'
import { charFor, loadCatalog, TA_BY_WORLD, type TaState } from '../ta/catalog'
import type { Envelope, Item, ReviewSource, ReviewTarget, TaMode, TaRequest } from '../ta/contract'
import { answer } from '../ta/engine'
import { previewTa, ruleShortcut, runTa, taReady, type TaAnswer } from '../ta/transport'
import { revisionOf, type Snapshot } from '../ta/snapshot'
import { navigateFromTa } from './ta'
import type { WorldId } from '../core/worlds'

/** 동작 줄이기 설정이 켜져 있는지 */
const prefersReducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * 조교 창. 프로젝트 화면과 작업실에서 같은 컨트롤러를 쓴다.
 * 맨 위 전신 그림 + 말풍선, 아래 탭 셋(먼저 검수·오늘 할 일·질문).
 * 읽기용 복사본만 보고 답을 만들며, 인용을 누르면 화면을 옮겨 줄 뿐 아무것도 바꾸지 않는다.
 */

const STATUS = {
  supported: { label: '충족 근거 있음', cls: 'ok' },
  gap: { label: '보완 필요', cls: 'gap' },
  unknown: { label: '확인 불가', cls: 'unknown' },
  answer: { label: '', cls: 'answer' },
} as const

/** 사용자·프로젝트 쌍마다 창 상태·선택·최근 문답을 메모리로 둔다 (저장하지 않는다) */
interface Mem {
  tab: TaMode
  target: string // 'final' | taskId
  draft: string
  review?: { env: Envelope; source: string; target: string; by: 'ai' | 'rule'; why?: string; notice?: string }
  ask: string
  answer?: { env: Envelope; question: string; by: 'ai' | 'rule'; why?: string; notice?: string }
  /** 다시 그려도 인사를 반복하지 않으려고 마지막 말풍선과 장소를 둔다 */
  lastNote?: string
  lastState?: TaState
  lastWorld?: WorldId
}
const memory = new Map<string, Mem>()
const keyOf = (s: Snapshot) => `${s.userId}:${s.questId}`
const memFor = (s: Snapshot): Mem => {
  const k = keyOf(s)
  let m = memory.get(k)
  if (!m) memory.set(k, (m = { tab: 'review', target: s.tasks.find((t) => t.checks.length)?.id ?? 'final', draft: '', ask: '' }))
  return m
}

/** 로그아웃·프로젝트 전환 때 그 쌍의 창 상태를 지운다 */
export const forgetTaMemory = (key: string): void => void memory.delete(key)

/** 프로젝트·사용자가 바뀌면 진행 중 요청을 취소하고 다른 쌍의 메모리는 손대지 않는다 */
export interface TaWindow {
  el: HTMLElement
  destroy: () => void
  /** 바깥에서 특정 탭·대상으로 연다 (먼저 검수 버튼 등) */
  focus: (tab: TaMode, target?: string) => void
  /** 열 때 현재 탭 버튼으로 포커스를 옮긴다 (텍스트 칸은 피한다) */
  focusTab: () => void
}

export const createTaWindow = (onClose: () => void): TaWindow => {
  let snap = snapshotNow()
  let mem = memFor(snap)
  let avatar: AvatarView | null = null
  const reduced = prefersReducedMotion()
  let ctrl: AbortController | null = null
  let busy = false
  let note = ''
  let noteState: TaState = 'greet'
  // AI를 쓸 수 있는지. 창을 처음 열 때 한 번 묻고, 동의 안내 문구에 쓴다
  let aiOn = false

  const world = snap.world
  const win = h('aside', { class: 'window ta-window', role: 'dialog', 'aria-label': '조교' })

  /* ---- 머리: 전신 그림 + 말풍선 ---- */
  const stage = h('div', { class: 'ta-stage' })
  const figWrap = h('div', { class: 'ta-figwrap' })
  const bubble = h('div', { class: 'ta-bubble', role: 'status', 'aria-live': 'polite' })
  stage.append(figWrap, bubble)

  const setNote = (text: string, s: TaState) => {
    note = text
    noteState = s
    bubble.textContent = text
    avatar?.setState(s)
    // 다시 그려도 이어 보이게 저장한다 (인사 애니메이션은 되살리지 않는다)
    mem.lastNote = text
    mem.lastState = s === 'greet' ? 'idle' : s
  }

  /* ---- 탭 ---- */
  const tabsEl = h('nav', { class: 'tabs ta-tabs' })
  const body = h('div', { class: 'panel-body ta-body' })

  const header = h('header', {}, `<h2>조교</h2><button class="ta-close" aria-label="닫기">✕</button>`)
  header.querySelector<HTMLButtonElement>('.ta-close')!.onclick = onClose
  win.append(header, stage, tabsEl, body)

  const TABS: [TaMode, string][] = [
    ['review', '먼저 검수'],
    ['today', '오늘 할 일'],
    ['ask', '질문'],
  ]

  const renderTabs = () => {
    tabsEl.innerHTML = TABS.map(([k, label]) => `<button data-tab="${k}" aria-selected="${mem.tab === k}">${label}</button>`).join('')
    tabsEl.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => {
      if (busy) cancel()
      mem.tab = b.dataset.tab as TaMode
      renderTabs()
      renderBody()
    }))
  }

  /* ---- 요청 보내기 (로컬 모의 전송: 바깥으로 나가지 않는다) ---- */
  const cancel = () => {
    ctrl?.abort()
    ctrl = null
    busy = false
    setNote('멈췄어요. 다시 해볼까요?', 'idle')
    renderBody()
  }

  const send = async (req: TaRequest, after: (res: TaAnswer) => void) => {
    if (busy) return
    busy = true
    ctrl = new AbortController()
    const mine = ctrl.signal
    const ai = req.mode !== 'today' && (await taReady())
    setNote(ai ? 'AI가 읽고 있어요…' : '규칙으로 정리하고 있어요…', 'thinking')
    renderBody()
    // 생각하는 모습을 잠깐 보여 주고, 그사이 중지할 수 있게 한다
    await new Promise((r) => setTimeout(r, reduced ? 0 : 320))
    if (mine.aborted) return
    try {
      const now = snapshotNow()
      // 응답 직전에 사용자·프로젝트·내용 버전을 다시 비교한다. 바뀌었으면 결과를 버린다
      if (now.userId !== snap.userId || now.questId !== snap.questId) {
        busy = false
        return
      }
      if (revisionOf(now) !== req.revision) {
        busy = false
        snap = now
        mem = memFor(snap)
        setNote('그사이 자료가 바뀌었어요. 다시 해 주세요.', 'idle')
        renderBody()
        return
      }
      const res = await runTa(now, req, mine)
      if (mine.aborted) return
      busy = false
      ctrl = null
      setNote('답을 정리했어요.', 'speaking')
      after(res)
      renderBody()
      // 결과가 화면 밖(특히 모바일 바텀시트)이면 결과까지 스크롤해 준다
      requestAnimationFrame(() => body.querySelector('.ta-results')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
      setTimeout(() => !busy && setNote(note, 'success'), 10)
      setTimeout(() => !busy && avatar?.setState('idle'), 1400)
    } catch {
      // 멈춤(abort)이면 아무것도 보여 주지 않는다. 그 밖의 오류만 알린다
      if (mine.aborted) return
      busy = false
      ctrl = null
      setNote('지금은 답을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.', 'error')
      renderBody()
    }
  }

  type ReqBody =
    | { mode: 'review'; target: ReviewTarget; source: ReviewSource }
    | { mode: 'today'; date: string }
    | { mode: 'ask'; question: string }
  const freshReq = (body: ReqBody): TaRequest =>
    ({ v: 1, requestId: crypto.randomUUID(), projectId: snap.questId, revision: revisionOf(snap), ...body }) as TaRequest

  /* ---- 화면 이동 (읽기 전용: 어떤 상태도 바꾸지 않는다) ---- */
  const goTo = (locId: string) => {
    if (/^d\d+(-\d+)?$/.test(locId)) {
      // 초안의 그 줄(d7, d7-2…)은 창 안에서 고른다 (창을 닫지 않는다). 실제 줄 번호로 고른다. 'due'는 여기 들지 않는다
      const ta = body.querySelector<HTMLTextAreaElement>('.ta-draft')
      const n = Number(/^d(\d+)/.exec(locId)?.[1] ?? 0)
      if (ta) focusLine(ta, n)
      return
    }
    // 작업·조건·제안·일정은 조교 창을 닫고 그 자료 자리로 옮겨 잠깐 강조한다
    let taskId: string | undefined
    let page: 'mine' | 'all' | 'team' | 'files' | 'chat' = 'all'
    if (locId.startsWith('task:')) taskId = locId.slice(5)
    else if (locId.startsWith('term:')) taskId = snap.terms.find((c) => c.id === locId.slice(5))?.taskId
    else if (locId.startsWith('motion:')) taskId = snap.motions.find((m) => m.id === locId.slice(7))?.taskId
    else if (locId === 'nav:mine' || locId === 'nav:vote') page = 'mine'
    const head = /^(due|talk|mid)$/.test(locId)
    navigateFromTa({ page, taskId, head })
  }

  /* ---- 탭별 본문 ---- */
  const renderBody = () => {
    body.innerHTML = ''
    if (mem.tab === 'review') body.append(reviewTab())
    else if (mem.tab === 'today') body.append(todayTab())
    else body.append(askTab())
  }

  const practiceTag = (text = '규칙으로 만든 답이에요') => h('p', { class: 'ta-practice' }, text)

  /** 답 위의 표시. AI가 읽었는지 규칙인지 밝힌다 (규칙 답을 AI처럼 보이게 하지 않는다) */
  const sourceTag = (by: 'ai' | 'rule') =>
    by === 'ai'
      ? h('p', { class: 'ta-practice ai' }, 'AI가 읽고 답했어요 · 틀릴 수 있으니 근거를 확인해 주세요')
      : practiceTag()

  /**
   * 보내기 전 한 줄 동의 안내 + 실제로 나가는 가린 글 ("보낼 내용 보기").
   * 이 줄을 눌러 여는 것이 동의 표시라서, 글을 적는 동안 바로 바뀌어야 한다.
   */
  const consentLine = (req: TaRequest, wasOpen = false): HTMLElement | null => {
    if (!aiOn || req.mode === 'today') return null
    // 규칙으로 바로 답할 질문은 AI에게 보내지 않는다
    if (req.mode === 'ask' && ruleShortcut(req.question))
      return h('p', { class: 'ta-consent-note muted small' }, '이 질문은 AI에게 보내지 않아요 · 규칙으로 바로 답해요')
    const pv = previewTa(snap, req)
    if (!pv) return null
    if (pv.over) return h('p', { class: 'ta-consent-note muted small' }, '초안이 너무 길어 AI에게 보내지 못해요 · 확인할 부분만 남겨 주세요')
    const batch = pv.batches > 1 ? ` · ${pv.batches}번에 나눠` : ''
    const head =
      req.mode === 'review'
        ? `조건 ${pv.targets.length}개 · 초안 ${pv.facts.length}줄을${batch} AI에게 보내요 · 이름과 연락처는 가려요`
        : '질문과 프로젝트 자료를 AI에게 보내요 · 이름과 연락처는 가려요'
    const det = h('details', { class: 'ta-consent' }) as HTMLDetailsElement
    if (wasOpen) det.open = true
    const lines = [...pv.targets, ...pv.facts].map((e) => e.text)
    const tail = pv.notice ? `<p class="muted small">${esc(pv.notice)}</p>` : ''
    det.innerHTML = `<summary>${esc(head)} · 보낼 내용 보기</summary>
      <div class="ta-sent"><p class="muted small">AI 서버로 보내요</p>${lines.map((t) => `<p>${esc(t)}</p>`).join('')}${tail}</div>`
    return det
  }

  /** 글 칸에 붙이는 동의 안내 칸. 적는 동안 글 칸의 초점·커서를 건드리지 않고 이 칸만 바꾼다 */
  const mountConsent = (wrap: HTMLElement, reqOf: () => TaRequest | null) => {
    const slot = h('div', { class: 'ta-consent-slot' })
    wrap.querySelector('.ta-row')!.before(slot)
    const fill = () => {
      const open = slot.querySelector<HTMLDetailsElement>('details.ta-consent')?.open ?? false
      slot.innerHTML = ''
      const req = busy ? null : reqOf()
      const node = req && consentLine(req, open)
      if (node) slot.append(node)
    }
    fill()
    return fill
  }

  const itemCard = (item: Item, env: Envelope, stale: boolean): HTMLElement => {
    const target = env.mode === 'review' ? reviewTargetText(item.id) : ''
    const st = STATUS[item.status]
    const card = h('article', { class: `ta-card ${st.cls}` })
    const chip = st.label ? `<span class="ta-verdict ${st.cls}">${st.label}</span>` : ''
    const staleTag = stale ? '<span class="ta-stale">수정 전</span>' : ''
    // 근거(인용)는 하나만이 아니라 모두 보여 준다
    const quotes = item.refs
      .map((r) => `<button class="ta-quote link" data-loc="${esc(r.id)}">“${esc(r.quote)}” · ${esc(env.locations[r.id] ?? '')}</button>`)
      .join('')
    card.innerHTML = `
      ${chip || staleTag ? `<p class="ta-chips">${chip}${staleTag}</p>` : ''}
      ${target ? `<p class="ta-term">${esc(target)}</p>` : ''}
      <p class="ta-msg">${esc(item.message)}</p>
      ${quotes ? `<div class="ta-quotes">${quotes}</div>` : ''}`
    card.querySelectorAll<HTMLButtonElement>('.ta-quote').forEach((b, i) => b.addEventListener('click', () => goTo(item.refs[i].id)))
    return card
  }

  const reviewTargetText = (id: string): string => {
    const t = snap.tasks.find((x) => x.id === mem.target)
    const checks = mem.target === 'final' ? snap.finalChecks : t?.checks ?? []
    const i = Number(id.replace(/\D/g, '')) - 1
    return checks[i] ?? ''
  }

  const resultList = (env: Envelope, stale: boolean, meta?: { by: 'ai' | 'rule'; why?: string; notice?: string; retry: () => void }): HTMLElement => {
    const wrap = h('div', { class: 'ta-results' })
    if (meta) {
      wrap.append(sourceTag(meta.by))
      if (meta.notice) wrap.append(h('p', { class: 'muted small ta-notice' }, esc(meta.notice)))
      if (meta.why) {
        wrap.append(h('p', { class: 'ta-why' }, esc(meta.why)))
        const retry = h('button', { class: 'btn sm ghost ta-retry' }, 'AI에게 다시 묻기')
        retry.onclick = meta.retry
        wrap.append(retry)
      }
    } else if (env.practice) wrap.append(practiceTag())
    for (const item of env.items) wrap.append(itemCard(item, env, stale))
    if (!env.items.length) wrap.append(h('p', { class: 'muted small' }, '확인할 조건이 없어요. 과제 안내문에 제출 조건을 먼저 넣어 주세요.'))
    return wrap
  }

  /* 먼저 검수 */
  const reviewTab = (): HTMLElement => {
    const wrap = h('div', { class: 'ta-review' })
    const targets = [...snap.tasks.filter((t) => t.checks.length).map((t) => ['' + t.id, `작업 · ${t.title}`] as const), ['final', '최종본 · 전체 조건'] as const]
    if (!targets.some(([v]) => v === mem.target)) mem.target = targets[0]?.[0] ?? 'final'
    const sel = `<label class="ta-field"><span>검수 대상</span>
      <select class="ta-target">${targets.map(([v, l]) => `<option value="${v}" ${v === mem.target ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`
    const task = snap.tasks.find((t) => t.id === mem.target)
    wrap.innerHTML = `${sel}
      <label class="ta-field"><span>초안 붙여넣기</span>
        <textarea class="ta-draft" rows="5" placeholder="메모·초안 글을 붙여넣어 주세요. 줄 단위로 읽어요."></textarea></label>
      <div class="ta-row">
        ${task?.lastMemo ? '<button class="btn sm ghost ta-load">올라온 결과물 불러오기</button>' : ''}
        ${busy ? '<button class="btn sm ta-cancel">중지</button>' : '<button class="btn sm primary ta-run">먼저 검수</button>'}
      </div>`
    const ta = wrap.querySelector<HTMLTextAreaElement>('.ta-draft')!
    ta.value = mem.draft
    const reviewReqOf = (): TaRequest | null => {
      const text = mem.draft.trim()
      if (!text) return null
      const target = mem.target === 'final' ? ({ kind: 'final' } as const) : ({ kind: 'task', taskId: mem.target } as const)
      return freshReq({ mode: 'review', target, source: { kind: 'draft', text } })
    }
    ta.oninput = () => {
      mem.draft = ta.value
      refreshConsent()
    }
    wrap.querySelector<HTMLSelectElement>('.ta-target')!.onchange = (e) => {
      mem.target = (e.target as HTMLSelectElement).value
      renderBody()
    }
    wrap.querySelector<HTMLButtonElement>('.ta-load')?.addEventListener('click', () => {
      mem.draft = task?.lastMemo ?? ''
      renderBody()
    })
    const runReview = () => {
      const text = mem.draft.trim()
      if (!text) {
        setNote('먼저 초안 글을 붙여넣어 주세요.', 'idle')
        return
      }
      const target = mem.target === 'final' ? ({ kind: 'final' } as const) : ({ kind: 'task', taskId: mem.target } as const)
      const req = freshReq({ mode: 'review', target, source: { kind: 'draft', text } })
      void send(req, (res) => {
        mem.review = { env: res.env, source: text, target: mem.target, by: res.by, why: res.why, notice: res.notice }
      })
    }
    wrap.querySelector<HTMLButtonElement>('.ta-cancel')?.addEventListener('click', cancel)
    wrap.querySelector<HTMLButtonElement>('.ta-run')?.addEventListener('click', runReview)
    // 보내기 전 동의 안내 (AI를 쓸 수 있을 때만). 글 칸만 바꾸고 초점은 그대로 둔다
    const refreshConsent = mountConsent(wrap, reviewReqOf)
    // 지난 검수 결과
    if (mem.review && !busy) {
      const stale = mem.review.source !== mem.draft || mem.review.target !== mem.target
      wrap.append(resultList(mem.review.env, stale, { by: mem.review.by, why: mem.review.why, notice: mem.review.notice, retry: runReview }))
    }
    return wrap
  }

  /* 오늘 할 일 — 규칙으로 늘 나온다 */
  const todayTab = (): HTMLElement => {
    const wrap = h('div', { class: 'ta-today' })
    const req = freshReq({ mode: 'today', date: snap.today }) as Extract<TaRequest, { mode: 'today' }>
    const env = answer(snap, req)
    wrap.append(practiceTag('규칙으로 고른 순서예요'))
    if (!env.items.length) wrap.append(h('p', { class: 'muted small' }, '지금 바로 할 수 있는 작업이 없어요.'))
    for (const item of env.items) {
      const card = h('article', { class: 'ta-card answer' })
      card.innerHTML = `<button class="ta-quote link strong" data-loc="${esc(item.id)}">${esc(item.refs[0]?.quote ?? '')}</button>
        <p class="ta-msg">${esc(item.message)}</p>`
      card.querySelector<HTMLButtonElement>('.ta-quote')!.onclick = () => goTo(`task:${item.id}`)
      wrap.append(card)
    }
    // 대기 사유 (앞 작업을 기다리는 내 작업)
    const waiting = snap.tasks.filter((t) => t.turn === 'before' && t.doer === snap.userId)
    if (waiting.length) {
      const w = h('div', { class: 'ta-waiting' }, '<h4 class="mini">기다리는 작업</h4>')
      for (const t of waiting)
        w.append(h('p', { class: 'muted small' }, `${esc(t.title)} · 앞 작업: ${t.waitingOn.map((x) => `${esc(x.title)}(${esc(x.doerName || '담당 없음')})`).join(', ')}`))
      wrap.append(w)
    }
    return wrap
  }

  /* 질문 */
  const askTab = (): HTMLElement => {
    const wrap = h('div', { class: 'ta-ask' })
    wrap.innerHTML = `
      <label class="ta-field"><span>프로젝트에 대해 물어보세요</span>
        <textarea class="ta-q" rows="2" placeholder="예: 제출일이 바뀌었어? / 발표 담당자는?"></textarea></label>
      <div class="ta-row">${busy ? '<button class="btn sm ta-cancel">중지</button>' : '<button class="btn sm primary ta-send">질문하기</button>'}</div>`
    const q = wrap.querySelector<HTMLTextAreaElement>('.ta-q')!
    q.value = mem.ask
    const askReqOf = (): TaRequest | null => {
      const text = mem.ask.trim()
      return text ? freshReq({ mode: 'ask', question: text }) : null
    }
    q.oninput = () => {
      mem.ask = q.value
      refreshConsent()
    }
    const runAsk = () => {
      const text = mem.ask.trim()
      if (!text) {
        setNote('궁금한 점을 적어 주세요.', 'idle')
        return
      }
      const req = freshReq({ mode: 'ask', question: text })
      void send(req, (res) => {
        mem.answer = { env: res.env, question: text, by: res.by, why: res.why, notice: res.notice }
      })
    }
    wrap.querySelector<HTMLButtonElement>('.ta-cancel')?.addEventListener('click', cancel)
    wrap.querySelector<HTMLButtonElement>('.ta-send')?.addEventListener('click', runAsk)
    const refreshConsent = mountConsent(wrap, askReqOf)
    if (mem.answer && !busy) {
      // 직전 질문과 답을 보여 준다. 이전 답은 다음 질문의 근거로 쓰지 않는다
      wrap.append(h('p', { class: 'ta-asked' }, `“${esc(mem.answer.question)}”`))
      wrap.append(resultList(mem.answer.env, false, { by: mem.answer.by, why: mem.answer.why, notice: mem.answer.notice, retry: runAsk }))
    }
    return wrap
  }

  /* ---- 그림 준비 (지연 로딩) ---- */
  void loadCatalog().then((cat) => {
    const char = cat && charFor(cat, world)
    if (char) {
      avatar = createAvatar(cat!, char, reduced)
      figWrap.innerHTML = ''
      figWrap.append(avatar.el)
      avatar.setState(noteState)
    } else {
      figWrap.innerHTML = '<div class="ta-noimg" aria-hidden="true">조교</div>'
    }
  })

  // 처음 열 때와 장소(세계관)가 바뀔 때만 인사한다. 그 밖엔 이전 말풍선을 그대로 잇는다
  if (mem.lastWorld === world && mem.lastNote) {
    note = mem.lastNote
    noteState = mem.lastState ?? 'idle'
    bubble.textContent = note
  } else {
    setNote(TA_BY_WORLD[world].greet, 'greet')
  }
  mem.lastWorld = world
  renderTabs()
  renderBody()
  // AI를 쓸 수 있는지 한 번 묻고, 되면 동의 안내 문구를 다시 그린다
  void taReady().then((v) => {
    if (!v || aiOn) return
    aiOn = true
    if (!busy) renderBody()
  })

  return {
    el: win,
    destroy: () => {
      ctrl?.abort()
      avatar?.destroy()
    },
    focus: (tab, target) => {
      mem.tab = tab
      if (target) mem.target = target
      renderTabs()
      renderBody()
    },
    focusTab: () => tabsEl.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus(),
  }
}

/** 텍스트 영역에서 n번째(1부터) 줄을 고른다 */
const focusLine = (ta: HTMLTextAreaElement, n: number) => {
  const lines = ta.value.split('\n')
  let start = 0
  for (let i = 0; i < n - 1 && i < lines.length; i++) start += lines[i].length + 1
  const end = start + (lines[n - 1]?.length ?? 0)
  ta.focus()
  ta.setSelectionRange(start, end)
}
