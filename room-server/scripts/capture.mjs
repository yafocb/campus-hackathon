/*
 * 시험 #1을 실제 브라우저 두 창으로 돌려 캡처와 짧은 영상을 남긴다.
 * 결과물은 레포 밖 절대 경로에 저장한다.
 *
 * 먼저 서버와 시험 페이지가 떠 있어야 한다:
 *   npx wrangler dev --port 8787
 *   npx vite --config test/vite.config.ts   (http://localhost:5174)
 * 그다음:
 *   node scripts/capture.mjs
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const OUT = 'C:/Users/yafoc/AppData/Roaming/orca/agent-session-attachments/room-capture'
mkdirSync(OUT, { recursive: true })
const URL = 'http://localhost:5174'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function join(ctx, nick) {
  const page = await ctx.newPage()
  await page.goto(URL)
  await page.fill('#nick', nick)
  await page.click('#go')
  await page.waitForFunction(() => document.getElementById('stat')?.textContent?.includes('접속됨'), { timeout: 10000 })
  return page
}

const browser = await chromium.launch()
// 가: PC 크기 / 나: 휴대폰 크기
const ctxPC = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: OUT, size: { width: 1280, height: 800 } } })
const ctxMobile = await browser.newContext({ viewport: { width: 390, height: 844 }, recordVideo: { dir: OUT, size: { width: 390, height: 844 } }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })

const pagePC = await join(ctxPC, '가')
const pageMobile = await join(ctxMobile, '나')
await sleep(1200) // 서로를 인식

// 가(PC)가 오른쪽+위로 걷는다
await pagePC.bringToFront()
await pagePC.keyboard.down('ArrowRight')
await pagePC.keyboard.down('ArrowUp')
await sleep(1300)
await pagePC.keyboard.up('ArrowUp')
await pagePC.keyboard.up('ArrowRight')
await sleep(500)
// 가가 손 흔들기 감정표현
await pagePC.click('.emotes button[data-e="👋"]')
await sleep(600)

// 이 순간을 캡처: 나(휴대폰)의 화면에 가가 움직여 보인다
await pageMobile.screenshot({ path: `${OUT}/01-mobile-sees-ga.png` })
await pagePC.screenshot({ path: `${OUT}/01-pc.png` })

// 나(휴대폰)가 왼쪽 아래로 걷는다
await pageMobile.bringToFront()
await pageMobile.keyboard.down('ArrowLeft')
await pageMobile.keyboard.down('ArrowDown')
await sleep(1200)
await pageMobile.keyboard.up('ArrowDown')
await pageMobile.keyboard.up('ArrowLeft')
await sleep(400)
// 가가 옷을 갈아입는다 (색이 바뀐다)
await pagePC.click('#dress')
await sleep(800)

await pagePC.screenshot({ path: `${OUT}/02-pc-after.png` })
await pageMobile.screenshot({ path: `${OUT}/02-mobile-after.png` })

// 가가 창을 닫으면 나의 화면에서 사라진다
const pcVideo = await pagePC.video()?.path()
await ctxPC.close()
await sleep(2500)
await pageMobile.screenshot({ path: `${OUT}/03-mobile-after-ga-left.png` })
const mobileVideo = await pageMobile.video()?.path()
await ctxMobile.close()
await browser.close()

console.log('저장 위치:', OUT)
console.log('  캡처: 01-mobile-sees-ga.png, 01-pc.png, 02-*.png, 03-mobile-after-ga-left.png')
console.log('  영상(PC):', pcVideo)
console.log('  영상(휴대폰):', mobileVideo)
