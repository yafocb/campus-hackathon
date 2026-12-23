export const STORAGE_KEY = 'teamquest:2'

export const loadSaved = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
  } catch {
    return null
  }
}

export const persist = (n) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(n))
  } catch {}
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
  await withFileStore('readwrite', (t) => t.put(e, n)).catch(() => {})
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
