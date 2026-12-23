import * as THREE from 'three'
import { dollIn } from '../core/doll'
import { dollSheet } from './doll'
import astro from '../assets/people/astro.webp'
import cat from '../assets/people/cat.webp'
import cyborg from '../assets/people/cyborg.webp'
import desk from '../assets/people/desk.webp'
import elf from '../assets/people/elf.webp'
import hoodie from '../assets/people/hoodie.webp'
import mechanic from '../assets/people/mechanic.webp'
import neon from '../assets/people/neon.webp'
import pilot from '../assets/people/pilot.webp'
import varsity from '../assets/people/varsity.webp'
import witch from '../assets/people/witch.webp'

/**
 * 캐릭터 동작 그림. 한 장에 가로 8칸(순서대로 넘기는 그림), 세로 6줄(POSES 순서)이 들어 있다.
 * 같은 크기로 다시 그려서 파일만 바꾸면 그대로 쓰인다. id는 core/growth.ts의 옷과 같다.
 */
const SHEETS: Record<string, string> = { astro, cat, cyborg, elf, hoodie, mechanic, neon, pilot, varsity, witch }

/** 한 칸의 크기, 발바닥 아래 남는 점, 서 있는 사람의 키 (점) */
export const FRAME = { w: 100, h: 150, foot: 2, tall: 116 }
export const FRAMES = 8
/** 3D 공간에서 서 있는 키 */
export const TALL = 3.4
const DOT = TALL / FRAME.tall

export type Pose = 'idle' | 'walk' | 'run' | 'work' | 'wave' | 'joy'

/** 동작마다 몇 번째 줄인지, 1초에 몇 칸을 넘기는지 */
export const POSES: Record<Pose, { row: number; fps: number }> = {
  idle: { row: 0, fps: 4 },
  walk: { row: 1, fps: 10 },
  run: { row: 2, fps: 14 },
  work: { row: 3, fps: 6 },
  wave: { row: 4, fps: 8 },
  joy: { row: 5, fps: 10 },
}

const loader = new THREE.TextureLoader()
const made = new Map<string, Promise<THREE.Texture>>()

/** 옷 한 벌(또는 빈 책상)의 동작 그림. 같은 그림은 한 번만 읽어 함께 쓴다. desk는 작업 자리의 빈 책상 */
const suitSheet = (id: string): Promise<THREE.Texture> => {
  let t = made.get(id)
  if (!t) {
    t = loader.loadAsync(id === 'desk' ? desk : SHEETS[id]).then((map) => {
      map.colorSpace = THREE.SRGBColorSpace
      map.magFilter = THREE.NearestFilter
      return map
    })
    made.set(id, t)
  }
  return t
}

/** 파츠로 꾸민 차림은 부를 때마다 새로 그리므로(한 장에 0.1초쯤, 처음 한 번은 0.3초쯤) 최근 여섯 벌만 기억하고 오래된 텍스처는 버린다 */
const DOLL_KEEP = 6
const dolls = new Map<string, Promise<THREE.Texture>>()
const dollTex = (look: string, ids: string[]): Promise<THREE.Texture> => {
  const hit = dolls.get(look)
  if (hit) {
    dolls.delete(look)
    dolls.set(look, hit) // 방금 쓴 것을 가장 최근으로 올린다
    return hit
  }
  const t = dollSheet(ids).then((canvas) => {
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.magFilter = THREE.NearestFilter
    return map
  })
  // 실패한 약속은 남기지 않아 다음에 다시 그려 볼 수 있게 한다
  t.catch(() => dolls.delete(look))
  dolls.set(look, t)
  while (dolls.size > DOLL_KEEP) {
    const old = dolls.keys().next().value!
    const p = dolls.get(old)!
    dolls.delete(old)
    void p.then((map) => map.dispose()).catch(() => {})
  }
  return t
}

/**
 * 동작 그림. 꾸민 차림(doll:…)이면 파츠를 겹쳐 새로 그리고, 아니면 옷 그림을 읽는다.
 * 꾸민 차림을 만들지 못하면 원래 옷(suit) 그림으로 대신 그린다.
 */
export const sheetOf = (look: string, suit = 'varsity'): Promise<THREE.Texture> => {
  const ids = dollIn(look)
  if (!ids) return suitSheet(look)
  return dollTex(look, ids).catch(() => suitSheet(suit))
}

export type Paper = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>

/** 그림 한 칸을 세울 판. 그림을 붙이기 전에는 보이지 않는다 */
export const newPaper = (): Paper => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(FRAME.w * DOT, FRAME.h * DOT), new THREE.MeshBasicMaterial({ alphaTest: 0.5 }))
  m.visible = false
  return m
}

export const show = (paper: Paper, map: THREE.Texture) => {
  paper.material.map = map
  paper.material.needsUpdate = true
  paper.visible = true
}

/** 발을 바닥에 맞춘다. lean은 내려다보는 카메라에서도 키가 그대로 보이게 늘이는 비율 */
export const stand = (paper: Paper, lean: number) => {
  paper.scale.y = lean
  paper.position.y = (FRAME.h / 2 - FRAME.foot) * DOT * lean
}
