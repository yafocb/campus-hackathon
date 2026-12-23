/*
 * 긴 그리기를 잘게 쪼개 브라우저에 숨 쉴 틈을 준다.
 *
 * 꾸민 캐릭터 한 장(동작 48칸)을 한 번에 그리면 메인 스레드가 길게 멈춰(모바일에서 1초 넘게)
 * 사람이 섬에 들어올 때마다 화면이 멈칫한다. 그래서 일정 시간(기본 8ms) 그리면 한 번 멈추고
 * 브라우저에 차례를 돌려준다. 칸 수가 아니라 "걸린 시간"을 기준으로 해서 느린 기기에서도 한 조각이 길어지지 않는다.
 *
 * 쉴 때 requestAnimationFrame은 쓰지 않는다. 다른 탭에 가 있으면 rAF가 멈춰서 그림이 영영 끝나지 않기 때문이다.
 * 대신 MessageChannel 메시지(매크로태스크)로 양보한다 — 숨은 탭에서도 꼬박꼬박 깨어나고, 그 사이 화면도 그려진다.
 */

type Resolve = () => void

/** 숨은 탭에서도 멈추지 않는 양보: MessageChannel 메시지로 다음 매크로태스크까지 미룬다 */
let port: MessagePort | undefined
const waiters: Resolve[] = []
const yieldToTask = (): Promise<void> => {
  if (typeof MessageChannel === 'undefined') return Promise.resolve() // 브라우저가 아니면 그냥 넘어간다
  if (!port) {
    const ch = new MessageChannel()
    port = ch.port2
    ch.port1.onmessage = () => waiters.shift()?.()
  }
  return new Promise<void>((resolve) => {
    waiters.push(resolve)
    port!.postMessage(0)
  })
}

export type Breather = () => Promise<void>

/** budgetMs 넘게 쉬지 않고 일했으면 한 번 양보하고 시계를 다시 맞춘다. 아니면 아무것도 하지 않고 바로 이어 간다 */
export const makeBreather = (budgetMs = 8): Breather => {
  let start = performance.now()
  return async () => {
    if (performance.now() - start < budgetMs) return
    await yieldToTask()
    start = performance.now()
  }
}
