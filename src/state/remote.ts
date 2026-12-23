/** 서버(api/room.js)와 주고받는 말. 여기서는 보내고 받기만 하고, 무엇을 언제 보낼지는 room.ts가 정한다 */
const ROOM = '/api/room'

/** 서버에 올려 두는 파일의 크기. 더 큰 것은 링크로 올린다 */
export const FILE_MAX = 700 * 1024

export interface Reply {
  status: number
  v?: number
  data?: unknown
  ready?: boolean
}

/** 파일로 연 데모에는 서버가 없다 */
const online = (): boolean => typeof location !== 'undefined' && location.protocol.startsWith('http')

const send = (query: string, init: RequestInit = {}) => fetch(ROOM + query, { ...init, cache: 'no-store', signal: AbortSignal.timeout(15_000) })

/** 서버 함수가 없는 곳에서는 앱 화면(HTML)이 돌아온다. JSON일 때만 읽는다 */
const ask = async (query: string, init?: RequestInit): Promise<Reply> => {
  const r = await send(query, init)
  const body = r.headers.get('content-type')?.includes('json') ? ((await r.json()) as object) : {}
  return { ...body, status: r.status }
}

/** 함께 쓸 수 있는지: 서버 함수가 있고 저장소까지 연결됐는지 */
export const isReady = async (): Promise<boolean> => online() && (await ask('').catch(() => null))?.ready === true

/** v를 주면 그 뒤로 바뀐 것이 있을 때만 data가 온다 */
export const getRoom = (code: string, v?: number): Promise<Reply> => ask(`?code=${code}${v === undefined ? '' : `&v=${v}`}`)

/** 서버의 판이 아직 v일 때만 받아 준다. 그사이 바뀌었으면 409와 함께 지금 내용이 온다 */
export const postRoom = (code: string, v: number, data: unknown): Promise<Reply> =>
  ask('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, v, data }) })

const at = (code: string, key: string) => `?code=${code}&file=${encodeURIComponent(key)}`

/** 답의 번호를 돌려준다. 끊겼으면 0 */
export const sendFile = (code: string, key: string, file: File): Promise<number> =>
  send(at(code, key), { method: 'PUT', headers: { 'content-type': 'application/octet-stream', 'x-file-type': file.type }, body: file }).then((r) => r.status, () => 0)

/** 다른 기기에서 올린 결과물. 아직 안 올라왔거나 지워졌으면 undefined */
export const fetchFile = async (code: string, key: string, name: string): Promise<File | undefined> => {
  if (!online()) return undefined
  const r = await send(at(code, key)).catch(() => null)
  if (!r?.ok || r.headers.get('content-type')?.includes('html')) return undefined
  return new File([await r.blob()], name, { type: r.headers.get('x-file-type') ?? '' })
}
