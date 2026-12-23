/**
 * 이 브라우저에 저장한다. 서버가 없어서 다른 사람의 화면과는 공유되지 않는다.
 * 실시간 공유를 붙일 때는 이 파일만 바꾸면 된다. 저장 형식을 바꾸면 KEY의 숫자를 올린다.
 */
const KEY = 'teamquest:3'

export const load = <T>(): T | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as T | null
  } catch {
    return null
  }
}

export const save = (data: unknown): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    // 저장이 막힌 브라우저에서는 창을 닫을 때까지만 남는다
  }
}

/* ---------------- 올린 파일 (IndexedDB) ---------------- */

/** 저장이 막혀 있어도 이번 방문 동안은 내려받을 수 있게 함께 들고 있는다 */
const held = new Map<string, File>()

const run = <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
  new Promise((ok, no) => {
    const open = indexedDB.open('teamquest', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onerror = () => no(open.error)
    open.onsuccess = () => {
      const db = open.result
      const req = work(db.transaction('files', mode).objectStore('files'))
      req.onsuccess = () => ok(req.result)
      req.onerror = () => no(req.error)
      req.transaction!.oncomplete = () => db.close()
    }
  })

export const putFile = async (key: string, file: File): Promise<void> => {
  held.set(key, file)
  await run('readwrite', (s) => s.put(file, key)).catch(() => undefined)
}

export const getFile = async (key: string): Promise<File | undefined> =>
  held.get(key) ?? (await run<File | undefined>('readonly', (s) => s.get(key)).catch(() => undefined))

/** prefix로 시작하는 파일을 모두 지운다. 프로젝트를 지울 때 쓴다 */
export const dropFiles = async (prefix: string): Promise<void> => {
  for (const key of held.keys()) if (key.startsWith(prefix)) held.delete(key)
  await run('readwrite', (s) => s.delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`))).catch(() => undefined)
}

/** 저장한 것을 모두 지운다 */
export const wipe = async (): Promise<void> => {
  held.clear()
  await run('readwrite', (s) => s.clear()).catch(() => undefined)
  try {
    localStorage.removeItem(KEY)
  } catch {
    // 지울 것이 없다
  }
}
