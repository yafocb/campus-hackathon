export const STORAGE_KEY = 'teamquest:2'

/** 저장이 실패하면 화면에서 알린다. failed 는 업무 기록, files 는 결과물 파일 */
export const saveHealth = { failed: false, files: false }

/** 예전 버전이 남긴 데이터도 열리게 모양을 맞춘다. 알아볼 수 없으면 null */
export const mend = (n) => {
  if (!n || !Array.isArray(n.quests) || !n.quests.length || !Array.isArray(n.members) || !n.members.length) return null
  const quests = n.quests.filter((q) => q && q.id && q.project && q.plan)
  if (!quests.length) return null
  for (const q of quests) {
    q.chat ??= []
    q.files ??= []
    q.log ??= []
    q.project.topics ??= []
  }
  return { ...n, quests, current: quests.some((q) => q.id === n.current) ? n.current : quests[0].id, profiles: n.profiles ?? {} }
}

export const loadSaved = () => {
  let text = null
  try {
    text = localStorage.getItem(STORAGE_KEY)
    if (!text) return null
    const saved = mend(JSON.parse(text))
    if (saved) return saved
  } catch (e) {
    console.warn('저장된 기록을 읽지 못했습니다', e)
  }
  // 읽지 못한 기록을 덮어써서 잃어버리지 않게 따로 남겨 둔다
  try {
    if (text) localStorage.setItem(`${STORAGE_KEY}:broken`, text)
  } catch {}
  return null
}

export const persist = (n) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(n))
    saveHealth.failed = false
  } catch (e) {
    saveHealth.failed = true
    console.warn('저장하지 못했습니다', e)
  }
  return !saveHealth.failed
}

export const memoryFiles = new Map()

export const withFileStore = (n, e) =>
  new Promise((t, i) => {
    const s = indexedDB.open('teamquest', 1)
    s.onupgradeneeded = () => s.result.createObjectStore('files')
    s.onerror = () => i(s.error)
    s.onsuccess = () => {
      const r = s.result
      const a = e(r.transaction('files', n).objectStore('files'))
      a.onsuccess = () => t(a.result)
      a.onerror = () => i(a.error)
      a.transaction.oncomplete = () => r.close()
    }
  })

export const putFile = async (n, e) => {
  memoryFiles.set(n, e)
  await withFileStore('readwrite', (t) => t.put(e, n)).then(
    () => (saveHealth.files = false),
    () => (saveHealth.files = true),
  )
}

export const getFile = async (n) =>
  memoryFiles.get(n) ?? (await withFileStore('readonly', (e) => e.get(n)).catch(() => {}))

export const dropFile = async (n) => {
  memoryFiles.delete(n)
  await withFileStore('readwrite', (e) => e.delete(n)).catch(() => {})
}

export const clearSaved = async () => {
  memoryFiles.clear()
  await withFileStore('readwrite', (n) => n.clear()).catch(() => {})
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {}
}
