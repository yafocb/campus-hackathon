import { verify, type Context, type Envelope, type Item, type TaRequest } from './contract'
import { reviewContext, reviewItems, reviewLocations } from './review'
import { askContext, askItems, askLocations } from './ask'
import { todayContext, todayItems, todayLocations } from './today'
import { revisionOf, type Snapshot } from './snapshot'

/**
 * 스냅샷과 요청으로 규칙 기반 봉투(연습 답)를 만든다.
 * 이것이 로컬의 "모의 전송"이다 — 바깥으로 나가는 요청 없이 한자리에서 답을 만든다.
 * /api/ta와 같은 계약을 쓰며, 같은 규칙 코드를 브라우저와 서버가 공유한다.
 */

/** review의 초안 글. draft면 그대로, round면 그 작업의 마지막 결과물 메모를 읽는다 */
export const reviewText = (s: Snapshot, req: Extract<TaRequest, { mode: 'review' }>): string => {
  if (req.source.kind === 'draft') return req.source.text
  const target = req.target
  if (target.kind !== 'task') return ''
  return s.tasks.find((t) => t.id === target.taskId)?.lastMemo ?? ''
}

export const answer = (s: Snapshot, req: TaRequest): Envelope => {
  const base = { v: 1 as const, requestId: req.requestId, projectId: s.questId, revision: revisionOf(s), mode: req.mode, practice: true }
  let ctx: Context
  let items: Item[]
  let locations: Record<string, string>
  if (req.mode === 'review') {
    ctx = reviewContext(s, req.target, reviewText(s, req))
    items = reviewItems(ctx)
    locations = reviewLocations(ctx)
  } else if (req.mode === 'today') {
    ctx = todayContext(s)
    items = todayItems(s)
    locations = todayLocations(s)
  } else {
    ctx = askContext(s, req.question)
    items = askItems(s, req.question)
    locations = askLocations(s)
  }
  // 연습 답도 서버와 똑같이 verify를 거친다. 근거가 어긋나면 확인 불가로 낮춰진다.
  items = verify(ctx, { items })
  return { ...base, items, locations }
}
