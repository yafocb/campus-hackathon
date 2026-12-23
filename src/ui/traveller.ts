/*
 * 홈 섬 여행자(캐릭터) 하나를 그리는 "한 곳".
 *
 * 내 캐릭터(campus.ts)와 다른 사람(campusPeers.ts)이 **똑같은 그림 목록과 똑같은 그리기 함수**를 쓴다.
 * 걷는 모션(프레임 고르기), 바라보는 쪽, 깊이별 크기, 이름표 크기를 여기 한 곳에서만 정한다.
 * 걷는 모션을 바꾸려면 이 파일의 pose() 한 곳만 고치면 나와 다른 사람이 함께 바뀐다.
 */
import astro from '../assets/people/astro.webp'
import cat from '../assets/people/cat.webp'
import cyborg from '../assets/people/cyborg.webp'
import elf from '../assets/people/elf.webp'
import hoodie from '../assets/people/hoodie.webp'
import mechanic from '../assets/people/mechanic.webp'
import neon from '../assets/people/neon.webp'
import pilot from '../assets/people/pilot.webp'
import varsity from '../assets/people/varsity.webp'
import witch from '../assets/people/witch.webp'

/** 캐릭터 동작 그림(2D). 홈 섬에서는 걷기/대기 두 줄만 쓴다. id는 core/growth.ts의 옷 id와 같다 */
export const SHEETS: Record<string, string> = { astro, cat, cyborg, elf, hoodie, mechanic, neon, pilot, varsity, witch }

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n))

/** 옷 이름(suit)에 맞는 기본 동작 그림 주소. 모르는 이름이면 과잠(varsity)으로 받친다 */
export const defaultSheet = (suit: string): string => SHEETS[suit] ?? varsity

/** 스프라이트의 지금 프레임·바라보는 쪽. 걷는 중이면 빠르게, 서 있으면 느리게 8칸을 돈다. 걷기=아랫줄, 대기=윗줄 */
const pose = (sprite: HTMLElement, now: number, face: number, moving: boolean): void => {
  sprite.style.transform = `scaleX(${face})`
  sprite.style.backgroundPosition = `${(-Math.floor(now / (moving ? 95 : 240)) % 8) * 64}px ${moving ? -96 : 0}px`
}

/** 깊이별 크기(아래로 갈수록 크게)와, 그 크기에 반비례하는 이름표 크기 */
const depthScale = (y: number, scale: number): number => clamp(0.49 + 0.135 * clamp((y - 202) / 168, 0, 1), 0.44, Math.max(0.45, 1.2 / scale))

/**
 * 여행자 하나를 지금 자리·동작으로 그린다. 내 캐릭터와 다른 사람이 똑같이 부른다.
 * @param node   `.traveller` 요소 (자리·크기를 여기에 준다)
 * @param sprite 그 안의 `i` (동작 그림 칸)
 * @param x,y    지도 좌표 (850×567 기준)
 * @param face   바라보는 쪽 (+1 오른쪽, -1 왼쪽)
 * @param moving 걷는 중인지
 * @param now    지금 시각 (performance.now)
 * @param scale  지도 배율 (이름표 크기 계산에 쓴다)
 */
export const drawTraveller = (node: HTMLElement, sprite: HTMLElement, x: number, y: number, face: number, moving: boolean, now: number, scale: number): void => {
  const ts = depthScale(y, scale)
  node.style.transform = `translate(${x}px,${y}px) scale(${ts})`
  node.style.setProperty('--label-size', String(clamp(1.04 / (ts * scale), 0.85, 1.6)))
  pose(sprite, now, face, moving)
}
