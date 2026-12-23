import { newPersonId } from '../core/shared'

/**
 * 이 브라우저에 저장한다. 저장소를 직접 만지는 곳은 이 파일뿐이다.
 * 여러 창이 함께 쓰는 법은 sync.ts, 여러 기기가 함께 쓰는 법은 room.ts에 있다. 저장 형식을 바꾸면 KEY의 숫자를 올린다.
 */
/** 업데이트 전(계정이 없던 때) 기록. 처음 로그인한 계정이 이 기록을 이어받는다 */
const LEGACY = 'teamquest:3'
/** 지금 쓰는 계정의 저장 키. 로그인하면 계정별 키로 바뀐다 (아래 useKey) */
let KEY = LEGACY
/** 업데이트 전 기록을 어느 계정이 이어받았는지 표시 */
const CLAIM = 'teamquest:claimed'
/** 이 탭에서 로그인해 둔 게스트 닉네임. 새로고침해도 로그인이 유지되게 한다 */
const GUEST = 'mogak:active-guest:v2'
/** 이 창에서 보는 사람. 창마다 다를 수 있어서 따로 둔다 */
const ME = 'teamquest:me'
/** 이 기기의 주인. 처음 상태로 되돌려도 남겨 두어, 함께 쓰던 프로젝트의 내 자리로 돌아갈 수 있게 한다 */
const OWNER = 'teamquest:id'

/** 계정별 저장 키 (게스트는 닉네임별, 네이버는 사용자 id별). 포크 design/mogak-landing 와 같은 형식 */
export const accountKey = (mode: string, account: string): string =>
  `teamquest:mogak:v2:${mode}:${encodeURIComponent(account)}`

/** 지금부터 읽고 쓸 계정 키를 바꾼다 */
export const useKey = (key: string): void => {
  KEY = key
  kept = null
  blocked = false
}

/** 특정 키의 내용을 그대로 읽는다 (계정 전환·이어받기 판단용) */
export const rawRead = (key: string): string | null => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** 업데이트 전 기록을 이미 어떤 계정이 이어받았는지 */
export const legacyClaimed = (): boolean => {
  try {
    return !!localStorage.getItem(CLAIM)
  } catch {
    return false
  }
}

/** 업데이트 전 기록을 이어받는다고 표시하고, 그 기록(없으면 null)을 돌려준다. 한 계정만 이어받는다 */
export const claimLegacy = (): string | null => {
  try {
    localStorage.setItem(CLAIM, '1')
    return localStorage.getItem(LEGACY)
  } catch {
    return null
  }
}

/** 이 탭에 로그인해 둔 게스트 닉네임을 읽고/적는다 (빈 값이면 지운다) */
export const readGuest = (): string => {
  try {
    return sessionStorage.getItem(GUEST) ?? ''
  } catch {
    return ''
  }
}
export const writeGuest = (nick: string): void => {
  try {
    if (nick) sessionStorage.setItem(GUEST, nick)
    else sessionStorage.removeItem(GUEST)
  } catch {
    // 저장이 막힌 브라우저에서는 이번 방문 동안만 로그인이 유지된다
  }
}

/** 저장이 막힌 브라우저에서는 창을 닫을 때까지만 들고 있는다 */
let kept: string | null = null
let blocked = false
/** 모두 지우고 새로 여는 중. 그사이에 옛 내용을 다시 저장하지 않는다 */
let closing = false

export const readText = (): string | null => {
  try {
    return blocked ? kept : localStorage.getItem(KEY)
  } catch {
    return kept
  }
}

export const writeText = (text: string): void => {
  if (closing) return
  kept = text
  try {
    localStorage.setItem(KEY, text)
  } catch {
    blocked = true
  }
}

/** 다른 창이 저장하거나 지웠을 때 알려 준다 */
export const onStored = (fn: () => void): void =>
  addEventListener('storage', (e) => {
    if (e.key === KEY || e.key === null) fn()
  })

export const readMe = (): string => {
  try {
    return sessionStorage.getItem(ME) ?? ''
  } catch {
    return ''
  }
}

export const writeMe = (id: string): void => {
  try {
    sessionStorage.setItem(ME, id)
  } catch {
    // 새로고침하면 이 기기의 주인으로 돌아간다
  }
}

export const ownerId = (): string => {
  const id = newPersonId()
  try {
    const old = localStorage.getItem(OWNER)
    if (old) return old
    localStorage.setItem(OWNER, id)
  } catch {
    // 저장이 막힌 브라우저에서는 이번 방문 동안만 쓴다
  }
  return id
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
  closing = true
  held.clear()
  await run('readwrite', (s) => s.clear()).catch(() => undefined)
  try {
    localStorage.removeItem(KEY)
  } catch {
    // 지울 것이 없다
  }
}
