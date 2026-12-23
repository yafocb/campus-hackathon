import { esc, h } from './dom'
import { createAvatar, type AvatarView } from './taAvatar'
import { snapshotNow } from './taSnapshot'
import { charFor, loadCatalog, TA_BY_WORLD, type TaState } from '../ta/catalog'
import type { Envelope, Item, ReviewSource, ReviewTarget, TaMode, TaRequest } from '../ta/contract'
import { answer } from '../ta/engine'
import { previewTa, ruleShortcut, runTa, taReady, type TaAnswer } from '../ta/transport'
import { revisionOf, type Snapshot } from '../ta/snapshot'
import { navigateFromTa } from './ta'
import { readFile } from '../ai/readFile'
import { fileOf } from '../state/project'
import { quest } from '../state/store'
import type { WorldId } from '../core/worlds'

/** 파일에서 읽어 초안 칸에 넣는 글의 최대 길이. transport의 DRAFT_MAX와 같게 둔다 */
const FILE_CHARS = 12_000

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
  /** 파일에서 미리 센 것("슬라이드 12장"). 초안을 비우거나 다른 파일을 부르면 지운다 */
  fileFacts?: string[]
  /** 파일이 길어 앞부분만 넣었는지 */
  clipped?: boolean
  /** 파일을 읽은 뒤 알려 줄 한 줄 (못 읽음·일부만 읽음) */
  loadNote?: string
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
  /** 화면이 다시 그려질 때, 바뀐 자료로 내용을 맞춘다 (요청 중이면 끝난 뒤에) */
  sync: () => void
  /** 다른 자리로 옮겨 붙이기 전에 스크롤·초점을 저장한다 */
  saveView: () => void
  /** 옮겨 붙인 뒤 저장해 둔 스크롤·초점을 되살린다 */
  restoreView: () => void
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

  /** 요청이 끝난 뒤(멈춤·오류 포함) 자료가 바뀌었으면 snap·mem을 새것으로 맞춘다 (다시 누르면 한 번에 되도록) */
  const resync = () => {
    const now = snapshotNow()
    if (now.userId !== snap.userId || now.questId !== snap.questId) return
    if (revisionOf(now) === revisionOf(snap)) return
    snap = now
    mem = memFor(snap)
  }

  /* ---- 요청 보내기 (로컬 모의 전송: 바깥으로 나가지 않는다) ---- */
  const cancel = () => {
    ctrl?.abort()
    ctrl = null
    busy = false
    resync()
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
        renderTabs()
        renderBody()
        return
      }
      const res = await runTa(now, req, mine)
      if (mine.aborted) return
      busy = false
      ctrl = null
      // 답이 온 뒤, 기다리는 사이 사람·프로젝트·버전이 바뀌지 않았는지 다시 본다
      const fresh = snapshotNow()
      if (fresh.userId !== snap.userId || fresh.questId !== snap.questId) return
      if (revisionOf(fresh) !== req.revision) {
        // 그사이 자료가 바뀌었다 → 옛 답을 버리고 새 자료로 맞춘 뒤 다시 하라고 안내한다
        snap = fresh
        mem = memFor(snap)
        setNote('그사이 자료가 바뀌었어요. 다시 해 주세요.', 'idle')
        renderTabs()
        renderBody()
        return
      }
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
      resync()
      setNote('지금은 답을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.', 'error')
      renderBody()
    }
  }

  type ReqBody =
    | { mode: 'review'; target: ReviewTarget; source: ReviewSource; fileFacts?: string[]; clipped?: boolean }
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
    else if (locId === 'nav:chat') page = 'chat'
    // '지금 차례'(now)는 진척도의 "지금 차례" 줄로 보낸다
    const head = /^(due|talk|mid|now)$/.test(locId)
    navigateFromTa({ page, taskId, head, flash: locId === 'now' ? '.movers' : undefined })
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
        ? `조건 ${pv.targets.length}개 · 초안 ${pv.facts.length}줄을${batch} AI에게 보내요 · 연락처와 학번은 가려요 · 이름은 놓칠 수 있으니 지워 주세요`
        : '질문과 프로젝트 자료를 AI에게 보내요 · 팀원 이름과 연락처는 가려요'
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
    const conds = mem.target === 'final' ? snap.finalChecks : task?.checks ?? []
    const hasConds = conds.length > 0
    const hasRound = !!task && (quest().plan.works[mem.target]?.rounds.length ?? 0) > 0
    wrap.innerHTML = `${sel}
      <label class="ta-field"><span>초안 붙여넣기</span>
        <textarea class="ta-draft" rows="5" placeholder="메모·초안 글을 붙여넣거나, 아래에서 파일을 불러오세요. 줄 단위로 읽어요."></textarea></label>
      <p class="ta-counts muted small" hidden></p>
      <div class="ta-row">
        <button class="btn sm ghost ta-file">파일 불러오기</button>
        ${hasRound ? '<button class="btn sm ghost ta-load">올라온 결과물 불러오기</button>' : ''}
        ${busy ? '<button class="btn sm ta-cancel">중지</button>' : hasConds ? '<button class="btn sm primary ta-run">먼저 검수</button>' : ''}
      </div>
      <input type="file" class="ta-fileinput" accept=".txt,.md,.csv,.json,.pdf,.docx,.pptx,.xlsx,.hwpx" hidden>
      ${hasConds ? '' : `<div class="ta-nocond"><p class="muted small">이 대상에는 확인할 조건이 없어요. 과제 안내문에 제출 조건을 먼저 넣어 주세요.</p>
        <button class="btn sm ghost ta-seecond">조건 있는 곳 보기</button></div>`}`
    const ta = wrap.querySelector<HTMLTextAreaElement>('.ta-draft')!
    ta.value = mem.draft
    const counts = wrap.querySelector<HTMLParagraphElement>('.ta-counts')!
    const showCounts = () => {
      const parts = [...(mem.fileFacts ?? []), mem.loadNote].filter((x): x is string => !!x)
      const on = !!mem.draft.trim() && parts.length > 0
      counts.hidden = !on
      counts.textContent = on ? `파일에서 센 것 · ${parts.join(' · ')}` : ''
    }
    showCounts()

    const reviewReqOf = (): TaRequest | null => {
      const text = mem.draft.trim()
      if (!text || !hasConds) return null
      const target = mem.target === 'final' ? ({ kind: 'final' } as const) : ({ kind: 'task', taskId: mem.target } as const)
      return freshReq({ mode: 'review', target, source: { kind: 'draft', text }, fileFacts: mem.fileFacts, clipped: mem.clipped })
    }
    ta.oninput = () => {
      mem.draft = ta.value
      // 칸을 비우면 파일에서 센 것도 함께 지운다
      if (!ta.value.trim()) {
        mem.fileFacts = undefined
        mem.clipped = false
        mem.loadNote = ''
      }
      showCounts()
      refreshConsent()
    }
    wrap.querySelector<HTMLSelectElement>('.ta-target')!.onchange = (e) => {
      mem.target = (e.target as HTMLSelectElement).value
      renderBody()
    }

    // 읽은 글을 초안 칸에 넣는다. 12,000자가 넘으면 앞부분만 넣고 알린다
    const loadInto = (text: string, facts: string[], no: string) => {
      if (!text) {
        setNote(no || '파일에서 글을 읽지 못했어요.', 'error')
        return
      }
      mem.clipped = text.length > FILE_CHARS
      mem.draft = mem.clipped ? text.slice(0, FILE_CHARS) : text
      mem.fileFacts = facts
      mem.loadNote = [no, mem.clipped ? `파일이 길어서 앞의 ${FILE_CHARS.toLocaleString('ko-KR')}자만 읽었어요.` : ''].filter(Boolean).join(' ')
      // 다 읽으면 말풍선을 "읽고 있어요…"에 두지 않고 다음 할 일로 바꾼다
      setNote(`다 읽었어요. '먼저 검수'를 눌러 주세요.`, 'idle')
      renderBody()
    }
    // 파일 불러오기 (PDF·워드·PPT·엑셀·한글 hwpx·글 파일). 읽지 못하면 그 까닭을 보여 준다
    const fileInput = wrap.querySelector<HTMLInputElement>('.ta-fileinput')!
    wrap.querySelector<HTMLButtonElement>('.ta-file')!.onclick = () => fileInput.click()
    fileInput.onchange = async () => {
      const file = fileInput.files?.[0]
      if (!file) return
      setNote('파일을 읽고 있어요…', 'thinking')
      try {
        const { text, facts } = await readFile(file)
        loadInto(text, facts, '')
      } catch (e) {
        // 그림 파일 안내의 "메모에 적어 두면"은 검수자용 말이라, 조교에서는 초안 칸으로 바꾼다
        setNote((e as Error).message.replace('메모에 적어 두면 그것을 읽어요', '초안 칸에 적어 주세요'), 'error')
      }
    }
    // 올라온 결과물: 메모와 그 회차의 파일 글을 함께 읽는다 (aiCheck의 readRound와 같은 식)
    wrap.querySelector<HTMLButtonElement>('.ta-load')?.addEventListener('click', async () => {
      const rounds = quest().plan.works[mem.target]?.rounds ?? []
      const last = rounds.at(-1)
      const memo = last?.memo ?? ''
      let fileText = ''
      let facts: string[] = []
      let no = ''
      if (last?.file) {
        setNote('올라온 결과물을 읽고 있어요…', 'thinking')
        try {
          const stored = await fileOf(mem.target, rounds.length - 1)
          if (!stored) throw new Error('이 브라우저에 없는 파일이에요.')
          const r = await readFile(stored)
          fileText = r.text
          facts = r.facts
        } catch (e) {
          no = (e as Error).message
        }
      }
      const combined = [memo, fileText].filter(Boolean).join('\n\n')
      if (!combined) {
        setNote(no || '올라온 결과물에서 읽을 글이 없어요.', 'error')
        return
      }
      loadInto(combined, facts, no)
    })

    const runReview = () => {
      const req = reviewReqOf()
      if (!req) {
        setNote(hasConds ? '먼저 초안 글을 붙여넣어 주세요.' : '확인할 조건이 없어요.', 'idle')
        return
      }
      const text = mem.draft.trim()
      void send(req, (res) => {
        mem.review = { env: res.env, source: text, target: mem.target, by: res.by, why: res.why, notice: res.notice }
      })
    }
    wrap.querySelector<HTMLButtonElement>('.ta-cancel')?.addEventListener('click', cancel)
    wrap.querySelector<HTMLButtonElement>('.ta-run')?.addEventListener('click', runReview)
    // 조건이 없으면 조건을 볼 수 있는 화면으로 보낸다
    wrap.querySelector<HTMLButtonElement>('.ta-seecond')?.addEventListener('click', () => navigateFromTa({ page: 'board', head: true }))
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

  // 다른 자리로 옮겨 붙일 때 지킬 스크롤·초점
  let keepScroll = 0
  let keepFocus = ''
  let keepSel: [number, number] | null = null

  return {
    el: win,
    destroy: () => {
      ctrl?.abort()
      avatar?.destroy()
      // 요청을 기다리던 중 창이 사라지면, 다시 열 때 "읽고 있어요…"가 남지 않게 한다
      if (busy) {
        mem.lastNote = '멈췄어요. 다시 해볼까요?'
        mem.lastState = 'idle'
      }
    },
    focus: (tab, target) => {
      mem.tab = tab
      if (target) mem.target = target
      renderTabs()
      renderBody()
    },
    focusTab: () => tabsEl.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus(),
    // 자료가 바뀌었으면 새 자료로 다시 그린다. 요청 중이면 끝난 뒤(send)에 알아서 그린다
    sync: () => {
      if (busy) return
      const now = snapshotNow()
      if (now.userId !== snap.userId || now.questId !== snap.questId) return
      if (revisionOf(now) === revisionOf(snap)) return
      snap = now
      mem = memFor(snap)
      renderTabs()
      renderBody()
    },
    saveView: () => {
      keepScroll = body.scrollTop
      keepFocus = ''
      keepSel = null
      const a = document.activeElement as HTMLElement | null
      if (a && win.contains(a)) {
        const cls = a.classList.contains('ta-draft') ? '.ta-draft' : a.classList.contains('ta-q') ? '.ta-q' : ''
        if (cls) {
          keepFocus = cls
          const t = a as HTMLTextAreaElement
          keepSel = [t.selectionStart ?? 0, t.selectionEnd ?? 0]
        }
      }
    },
    restoreView: () => {
      body.scrollTop = keepScroll
      if (!keepFocus) return
      // 그사이 다른 곳을 직접 눌러 초점이 옮겨갔으면 뺏지 않는다. 초점이 비어 있을 때(body)만 글 칸으로 돌려놓는다
      const active = document.activeElement
      if (active && active !== document.body) return
      const t = body.querySelector<HTMLTextAreaElement>(keepFocus)
      if (t) {
        t.focus()
        if (keepSel) t.setSelectionRange(keepSel[0], keepSel[1])
      }
    },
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
