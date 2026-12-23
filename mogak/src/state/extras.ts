// 작업실 시설물이 쓰는 기록: 공지, 회의, 링크, 업로드 이력, 발표 준비, 업무 변경 이력.
// 프로젝트(quest) 안에 extra 로 붙여 같이 저장한다. 예전 저장 데이터에는 없으므로 읽을 때 빈 값을 채운다.
import { commit, fileKey, isLocked, me, quest, saveQuietly, uid } from './store.js'
import { dropFile, putFile, saveHealth } from './storage.js'

export interface Note {
  id: string
  text: string
  by: string
  at: number
}
export interface Check extends Note {
  done: boolean
}
export interface Minutes {
  id: string
  at: number
  by: string
  text: string
  agenda: string[]
  decisions: string[]
}
export interface Link {
  id: string
  title: string
  url: string
  by: string
  at: number
}
export interface Upload {
  id: string
  taskId: string
  task: string
  name: string
  size: string
  by: string
  at: number
}
/** 업무 결과물이 아닌 참고 자료 */
export interface Material {
  id: string
  name: string
  size: string
  by: string
  at: number
}
export type ChangeKind = 'submit' | 'confirm' | 'fix' | 'doer' | 'day' | 'add' | 'remove' | 'help'
export interface Change {
  at: number
  who: string
  taskId: string
  task: string
  kind: ChangeKind
  /** 바뀐 내용을 사람이 읽을 수 있게 적은 것 */
  text: string
}
export interface Extras {
  notices: Note[]
  agenda: Check[]
  decisions: Note[]
  draft: string
  minutes: Minutes[]
  links: Link[]
  materials: Material[]
  uploads: Upload[]
  changes: Change[]
  stage: { link: string; script: string; minutes: number; checks: { id: string; text: string; done: boolean }[] }
}

const STAGE_CHECKS = ['발표 파일을 발표할 컴퓨터에서 열어 봤어요', '정해진 시간 안에 끝내는 연습을 했어요', '예상 질문과 답을 정리했어요', '시연이 안 될 때 보여 줄 화면을 준비했어요']

const blank = (): Extras => ({
  notices: [],
  agenda: [],
  decisions: [],
  draft: '',
  minutes: [],
  links: [],
  materials: [],
  uploads: [],
  changes: [],
  stage: { link: '', script: '', minutes: 10, checks: STAGE_CHECKS.map((text, i) => ({ id: `s${i + 1}`, text, done: false })) },
})

interface QuestLike {
  extra?: Partial<Extras>
}

/** 이 프로젝트의 시설물 기록. 없는 항목은 빈 값으로 채운다. */
export const extras = (q: QuestLike = quest()): Extras => {
  const now = (q.extra ??= {})
  for (const [k, v] of Object.entries(blank())) if ((now as Record<string, unknown>)[k] === undefined) (now as Record<string, unknown>)[k] = v
  return now as Extras
}

const CHANGES_MAX = 400

/** 업무가 바뀔 때마다 한 줄씩 남긴다. store.js 의 업무 함수가 부른다. */
export const recordChange = (taskId: string, task: string, kind: ChangeKind, text: string, who: string = me().id) => {
  const e = extras()
  e.changes = [...e.changes, { at: Date.now(), who, taskId, task, kind, text }].slice(-CHANGES_MAX)
}

export const recordUpload = (u: Omit<Upload, 'id' | 'at'>) => {
  const e = extras()
  e.uploads = [...e.uploads, { ...u, id: uid('u'), at: Date.now() }].slice(-200)
}

/** 이 버전 전에 남은 활동 기록(log)을 이력으로 읽는다. 그때는 업무 이름만 남겼다. */
const OLD_LOG: Record<string, [ChangeKind, string]> = {
  '결과물을 올렸어요': ['submit', '결과물 올림'],
  '결과물을 확인했어요': ['confirm', '검토 완료'],
  '다시 부탁했어요': ['fix', '다시 부탁'],
  '도움을 요청했어요': ['help', '도움 요청'],
  '이어서 맡았어요': ['doer', '이어서 맡음'],
}

/** 업무 하나의 변경 이력. 예전에 저장한 프로젝트는 활동 기록에서 되살린다. */
export const changesOf = (taskId: string, task = ''): Change[] => {
  const all = extras().changes
  const mine = all.filter((c) => c.taskId === taskId)
  const since = all[0]?.at ?? Infinity
  const log = (quest() as { log: { at: number; who: string; what: string; task?: string }[] }).log
  const old = log
    .filter((l) => task && l.task === task && l.at < since && OLD_LOG[l.what])
    .map((l) => ({ at: l.at, who: l.who, taskId, task, kind: OLD_LOG[l.what][0], text: OLD_LOG[l.what][1] }))
  return [...old, ...mine]
}

/** 시연용 기록은 한순간에 만들어지므로 프로젝트 기간에 고르게 펼친다 */
export const spreadChanges = (from: number, to: number) => {
  const e = extras()
  e.changes.forEach((c, i) => (c.at = Math.round(from + ((to - from) * i) / Math.max(1, e.changes.length - 1))))
  for (const u of e.uploads) {
    const c = e.changes.filter((x) => x.taskId === u.taskId && x.kind === 'submit').at(-1)
    if (c) u.at = c.at
  }
}

// ── 고치기 ───────────────────────────────────────────

const clean = (s: string, max: number) => s.trim().slice(0, max)
const note = (text: string): Note => ({ id: uid('n'), text, by: me().id, at: Date.now() })

/** 끝난 프로젝트는 고칠 수 없다. 바꿨으면 저장하고 다시 그린다. */
const edit = (fn: (e: Extras) => void) => {
  if (isLocked()) return
  fn(extras())
  commit()
}

export const addNotice = (text: string) => {
  const t = clean(text, 200)
  if (t) edit((e) => (e.notices = [note(t), ...e.notices]))
}
export const removeNotice = (id: string) => edit((e) => (e.notices = e.notices.filter((n) => n.id !== id)))

export const addAgenda = (text: string) => {
  const t = clean(text, 120)
  if (t) edit((e) => (e.agenda = [...e.agenda, { ...note(t), done: false }]))
}
export const toggleAgenda = (id: string) => edit((e) => (e.agenda = e.agenda.map((a) => (a.id === id ? { ...a, done: !a.done } : a))))
export const removeAgenda = (id: string) => edit((e) => (e.agenda = e.agenda.filter((a) => a.id !== id)))

export const addDecision = (text: string) => {
  const t = clean(text, 200)
  if (t) edit((e) => (e.decisions = [...e.decisions, note(t)]))
}
export const removeDecision = (id: string) => edit((e) => (e.decisions = e.decisions.filter((d) => d.id !== id)))

/** 입력하는 동안에는 화면을 다시 그리지 않고 저장만 한다 */
export const saveDraft = (text: string) => {
  if (isLocked()) return
  extras().draft = text.slice(0, 8000)
  saveQuietly()
}

/** 회의를 마치면 안건·결정·메모를 회의록 한 건으로 묶는다. 못 다룬 안건은 다음 회의로 남긴다. */
export const closeMeeting = () =>
  edit((e) => {
    if (!e.draft.trim() && !e.decisions.length && !e.agenda.some((a) => a.done)) return
    e.minutes = [
      { id: uid('m'), at: Date.now(), by: me().id, text: e.draft.trim(), agenda: e.agenda.filter((a) => a.done).map((a) => a.text), decisions: e.decisions.map((d) => d.text) },
      ...e.minutes,
    ].slice(0, 50)
    e.agenda = e.agenda.filter((a) => !a.done)
    e.decisions = []
    e.draft = ''
  })

export const sizeText = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))}KB` : `${(n / 1e6).toFixed(1)}MB`)

/** 참고 자료 파일을 올린다. 내용은 결과물과 같은 저장소(IndexedDB)에 둔다. */
export const addMaterial = (file: File) => {
  if (isLocked()) return
  const id = uid('x')
  putFile(fileKey(id), file).then(() => saveHealth.files && commit())
  edit((e) => (e.materials = [{ id, name: file.name.slice(0, 120), size: sizeText(file.size), by: me().id, at: Date.now() }, ...e.materials]))
}
export const removeMaterial = (id: string) => {
  if (isLocked()) return
  dropFile(fileKey(id))
  edit((e) => (e.materials = e.materials.filter((m) => m.id !== id)))
}

/** http(s) 주소만 받는다. javascript: 같은 주소는 거른다. */
export const safeUrl = (text: string) => {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text.trim()) ? text.trim() : `https://${text.trim()}`)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}

export const addLink = (title: string, address: string) => {
  const url = safeUrl(address)
  if (!url) return false
  edit((e) => (e.links = [{ id: uid('l'), title: clean(title, 60) || new URL(url).hostname, url, by: me().id, at: Date.now() }, ...e.links]))
  return true
}
export const removeLink = (id: string) => edit((e) => (e.links = e.links.filter((l) => l.id !== id)))

export const saveScript = (text: string) => {
  if (isLocked()) return
  extras().stage.script = text.slice(0, 12000)
  saveQuietly()
}
export const setStageMinutes = (n: number) => edit((e) => (e.stage.minutes = Math.min(60, Math.max(1, Math.round(n) || 10))))
export const setStageLink = (address: string) => {
  const url = address.trim() ? safeUrl(address) : ''
  if (url === null) return false
  edit((e) => (e.stage.link = url))
  return true
}
export const toggleStageCheck = (id: string) => edit((e) => (e.stage.checks = e.stage.checks.map((c) => (c.id === id ? { ...c, done: !c.done } : c))))
export const addStageCheck = (text: string) => {
  const t = clean(text, 100)
  if (t) edit((e) => (e.stage.checks = [...e.stage.checks, { id: uid('s'), text: t, done: false }]))
}
export const removeStageCheck = (id: string) => edit((e) => (e.stage.checks = e.stage.checks.filter((c) => c.id !== id)))
