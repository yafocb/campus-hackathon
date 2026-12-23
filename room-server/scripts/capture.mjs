/*
 * 시험 #1을 실제 브라우저 두 창(PC·휴대폰 크기)으로 돌리며, 끊긴 횟수와 종료 코드를 "센다".
 * 눈으로 보지 않고 숫자로 판정한다 — 예상 못 한 끊김이 한 번이라도 있으면 실패(코드 1)로 끝난다.
 *
 * 흐름 (약 3분):
 *   1) 두 사람이 들어와 서로를 본다.
 *   2) 1분 동안 가만히 서 있는다 → 이 동안 보낸 위치 메시지는 0개여야 하고, 끊기면 안 된다.
 *   3) 걷기·멈추기·감정표현·옷 갈아입기 → 그래도 끊기면 안 된다.
 *   4) PC를 강제로 끊었다 다시 붙인다 → 다른 창에서 (0,0) 구석에 잠깐 나타나면 안 된다.
 * 중간중간 캡처와 영상을 레포 밖 절대 경로에 남긴다.
 *
 * 먼저 서버와 시험 페이지가 떠 있어야 한다 (포트는 환경변수로 바꿀 수 있다):
 *   npx wrangler dev --port 8787
 *   npx vite --config test/vite.config.ts        (http://localhost:5188)
 * 그다음:
 *   node scripts/capture.mjs
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const OUT = process.env.OUT ?? 'C:/Users/yafoc/AppData/Roaming/orca/agent-session-attachments/room-capture'
mkdirSync(OUT, { recursive: true })
const PAGE = process.env.PAGE_URL ?? 'http://localhost:5188'
// 서버 주소를 페이지에 ?ws=로 건넬 수 있다 (배포 서버로도 돌려 보려고)
const WS = process.env.ROOM_WS ? `?ws=${encodeURIComponent(process.env.ROOM_WS)}` : ''
const STAND_MS = Number(process.env.STAND_MS ?? 60_000) // 가만히 서 있는 시간
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const fails = []
const ok = []
function check(cond, msg) {
  if (cond) ok.push(msg)
  else fails.push(msg)
  console.log(`${cond ? '✔' : '✗'} ${msg}`)
}
const room = (page) => page.evaluate(() => (window).__room && {
  state: window.__room.state,
  peers: window.__room.peers,
  moves: window.__room.moves,
  lastCloseCode: window.__room.lastCloseCode,
  disconnects: window.__room.disconnects,
  cornerHits: window.__room.cornerHits,
})

async function join(ctx, nick) {
  const page = await ctx.newPage()
  await page.goto(PAGE + WS)
  await page.fill('#nick', nick)
  await page.click('#go')
  await page.waitForFunction(() => window.__room?.state === 'online', { timeout: 15_000 })
  return page
}
const waitPeers = (page, n = 1) => page.waitForFunction((n) => window.__room?.peers >= n, n, { timeout: 15_000 })

const browser = await chromium.launch()
const ctxPC = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: OUT, size: { width: 1280, height: 800 } } })
const ctxMobile = await browser.newContext({ viewport: { width: 390, height: 844 }, recordVideo: { dir: OUT, size: { width: 390, height: 844 } }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })

const pagePC = await join(ctxPC, '가')
const pageMobile = await join(ctxMobile, '나')

// 1) 서로를 본다
await waitPeers(pagePC)
await waitPeers(pageMobile)
check((await room(pagePC)).peers >= 1, 'PC가 상대를 본다')
check((await room(pageMobile)).peers >= 1, '휴대폰이 상대를 본다')
// 들어오자마자 구석(0,0)으로 들어온 적이 없어야 한다 (hello의 at 덕분)
check((await room(pagePC)).cornerHits === 0, '입장 시 PC 화면에 (0,0) 구석 없음')
check((await room(pageMobile)).cornerHits === 0, '입장 시 휴대폰 화면에 (0,0) 구석 없음')

// 2) 1분 가만히 서 있기 — 아무 키도 누르지 않는다
const beforePC = (await room(pagePC)).moves
const beforeMobile = (await room(pageMobile)).moves
console.log(`가만히 서 있기 ${STAND_MS / 1000}초 시작 (보낸 위치: PC ${beforePC}, 휴대폰 ${beforeMobile})`)
await sleep(STAND_MS)
const afterStandPC = await room(pagePC)
const afterStandMobile = await room(pageMobile)
check(afterStandPC.moves - beforePC === 0, `PC: 서 있는 동안 보낸 위치 0개 (실제 ${afterStandPC.moves - beforePC})`)
check(afterStandMobile.moves - beforeMobile === 0, `휴대폰: 서 있는 동안 보낸 위치 0개 (실제 ${afterStandMobile.moves - beforeMobile})`)
check(afterStandPC.disconnects === 0 && afterStandPC.lastCloseCode === null, `PC: 서 있는 동안 끊김 없음 (끊김 ${afterStandPC.disconnects}, 코드 ${afterStandPC.lastCloseCode})`)
check(afterStandMobile.disconnects === 0 && afterStandMobile.lastCloseCode === null, `휴대폰: 서 있는 동안 끊김 없음 (끊김 ${afterStandMobile.disconnects}, 코드 ${afterStandMobile.lastCloseCode})`)

// 3) 걷기·멈추기·감정표현·옷 갈아입기
await pagePC.bringToFront()
await pagePC.keyboard.down('ArrowRight')
await pagePC.keyboard.down('ArrowUp')
await sleep(1300)
await pagePC.keyboard.up('ArrowUp')
await pagePC.keyboard.up('ArrowRight')
await sleep(500)
await pagePC.click('.emotes button[data-e="👋"]')
await sleep(600)
await pageMobile.screenshot({ path: `${OUT}/01-mobile-sees-ga.png` })
await pagePC.screenshot({ path: `${OUT}/01-pc.png` })

await pageMobile.bringToFront()
await pageMobile.keyboard.down('ArrowLeft')
await pageMobile.keyboard.down('ArrowDown')
await sleep(1200)
await pageMobile.keyboard.up('ArrowDown')
await pageMobile.keyboard.up('ArrowLeft')
await sleep(400)
await pagePC.click('#dress')
await sleep(800)
await pagePC.screenshot({ path: `${OUT}/02-pc-after.png` })
await pageMobile.screenshot({ path: `${OUT}/02-mobile-after.png` })

// 여러 번 걷고 멈추기 (총 시간을 늘려 규칙 위반 끊김이 없는지 더 본다)
for (let i = 0; i < 4; i++) {
  await pagePC.bringToFront()
  await pagePC.keyboard.down(i % 2 ? 'ArrowLeft' : 'ArrowRight')
  await sleep(900)
  await pagePC.keyboard.up(i % 2 ? 'ArrowLeft' : 'ArrowRight')
  await pageMobile.bringToFront()
  await pageMobile.keyboard.down(i % 2 ? 'ArrowUp' : 'ArrowDown')
  await sleep(900)
  await pageMobile.keyboard.up(i % 2 ? 'ArrowUp' : 'ArrowDown')
  await sleep(500)
}

// 걷기·감정표현·옷까지 마친 뒤에도 끊김이 없어야 한다 (여기까지는 일부러 끊은 적 없음)
const beforeReconnPC = await room(pagePC)
const beforeReconnMobile = await room(pageMobile)
check(beforeReconnPC.disconnects === 0 && beforeReconnPC.lastCloseCode === null, `PC: 걷기·감정표현·옷까지 끊김 없음 (끊김 ${beforeReconnPC.disconnects}, 코드 ${beforeReconnPC.lastCloseCode})`)
check(beforeReconnMobile.disconnects === 0 && beforeReconnMobile.lastCloseCode === null, `휴대폰: 걷기·감정표현·옷까지 끊김 없음 (끊김 ${beforeReconnMobile.disconnects}, 코드 ${beforeReconnMobile.lastCloseCode})`)
check(beforeReconnPC.cornerHits === 0 && beforeReconnMobile.cornerHits === 0, `여기까지 (0,0) 구석 깜빡임 없음 (PC ${beforeReconnPC.cornerHits}, 휴대폰 ${beforeReconnMobile.cornerHits})`)

// 4) PC 소켓만 강제로 끊는다(화면 잠금·네트워크 깜빡임 흉내) → 스스로 이어붙되,
//    휴대폰 화면에서 (0,0) 구석에 안 나타나고, 한 사람이 둘로도 보이면 안 된다.
//    (Playwright의 setOffline은 이미 열린 WebSocket을 확실히 끊지 못해, 소켓을 직접 닫아 확인한다)
console.log('PC 소켓 강제 끊기 → 스스로 이어붙기(resume) 확인')
const mobilePeersBefore = (await room(pageMobile)).peers
await pagePC.evaluate(() => window.__room.forceDrop())
await pagePC.waitForFunction(() => window.__room?.state !== 'online', { timeout: 10_000 }).catch(() => {})
await pagePC.waitForFunction(() => window.__room?.state === 'online', { timeout: 20_000 })
await sleep(1500)
const afterReconnPC = await room(pagePC)
const afterReconnMobile = await room(pageMobile)
check(afterReconnPC.state === 'online', 'PC가 스스로 다시 붙었다(이어받기)')
check(afterReconnMobile.peers >= 1, '재접속 뒤에도 휴대폰이 PC를 본다')
check(afterReconnMobile.peers === mobilePeersBefore, `재접속 뒤 PC가 둘로 보이지 않음 (전 ${mobilePeersBefore} → 후 ${afterReconnMobile.peers})`)
check(afterReconnMobile.cornerHits === 0, `재접속 뒤 휴대폰 화면에 (0,0) 구석 없음 (실제 ${afterReconnMobile.cornerHits})`)
await pageMobile.screenshot({ path: `${OUT}/03-mobile-after-reconnect.png` })

// 마무리: 연결을 모두 끊고 영상 경로를 받는다
const pcVideo = await pagePC.video()?.path()
const mobileVideo = await pageMobile.video()?.path()
await ctxPC.close()
await ctxMobile.close()
await browser.close()

console.log('\n저장 위치:', OUT)
console.log('  캡처: 01-mobile-sees-ga.png, 01-pc.png, 02-*.png, 03-mobile-after-reconnect.png')
console.log('  영상(PC):', pcVideo)
console.log('  영상(휴대폰):', mobileVideo)
console.log(`\n판정: 통과 ${ok.length} / 실패 ${fails.length}`)
if (fails.length) {
  console.log('실패한 항목:')
  for (const f of fails) console.log('  - ' + f)
  process.exit(1)
}
console.log('모든 항목 통과 — 예상 못 한 끊김 0')
process.exit(0)
