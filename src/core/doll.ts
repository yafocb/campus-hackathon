/*
 * 카탈로그 파츠로 부위별로 꾸민 차림. 파츠 194개는 public/wardrobe/catalog.json에 있다.
 * 여기에는 고르는 규칙과 이름만 둔다. 그림은 scene/doll.ts가 만든다.
 * 차림은 파츠 id의 목록이고, 비어 있으면(undefined) 원래 캐릭터 옷을 입은 것이다.
 */

export interface DollPart {
  id: string
  slot: string
  file: string
  /** 세트 옷이면 그 세트의 id */
  outfit?: string
  /** 512×512 캔버스에서의 [왼쪽, 위, 너비, 높이, 쌓는 순서] */
  draw: [x: number, y: number, w: number, h: number, z: number]
}
export interface Catalog {
  parts: DollPart[]
  presets: { id: string; layers: string[] }[]
}

/** 원래 옷과 짝이 되는 세트. 처음 부위를 고르면 여기서 시작한다 */
const PRESET_OF: Record<string, string> = {
  elf: 'fantasy-ranger', witch: 'fantasy-alchemist', varsity: 'campus-varsity', hoodie: 'campus-bunny', mechanic: 'steam-mechanic',
  pilot: 'steam-pilot', neon: 'cyber-runner', cat: 'cyber-neon', astro: 'orbital-astronaut', cyborg: 'orbital-technician',
}
export const presetOf = (c: Catalog, suit: string): string[] =>
  (c.presets.find((p) => p.id === PRESET_OF[suit]) ?? c.presets[0]).layers

/** 그림 이름(core/growth.ts의 옷 id와 겹치지 않는다) */
export const LOOK = 'doll:'
export const lookOf = (suit: string, doll?: string[]): string => (doll?.length ? LOOK + doll.join() : suit)
export const dollIn = (look: string): string[] | null => (look.startsWith(LOOK) ? look.slice(LOOK.length).split(',') : null)

/* ---------------- 고르는 규칙 ---------------- */

const FACE = ['eyes', 'brows', 'mouth']
const CLOTHES = ['top', 'bottom', 'shoes']
/** 안경과 고글, 바이저는 하나만 쓴다 */
const isGlasses = (p: DollPart) => p.slot === 'eyewear' || /amber-glasses|visor|goggles/.test(p.id)
const isScarf = (p: DollPart) => p.slot === 'neck' || p.id.endsWith('knit-scarf')
/** 피부색 네 가지는 머리, 손, 기본 옷을 입은 몸이 함께 바뀐다: base-01-peach-human → peach */
const toneOf = (p: DollPart) => p.id.split('-')[2]
/** 벗을 수 없는 자리. 나머지는 다시 누르면 벗는다 */
export const FIXED = ['head', 'hair', 'expression', 'eyes', 'brows', 'mouth', 'body', ...CLOTHES]

/** 파츠 하나를 고른 뒤의 차림. 벗을 수 있는 것을 다시 고르면 벗는다 */
export const choose = (c: Catalog, ids: string[], id: string): string[] => {
  const byId = (i: string) => c.parts.find((p) => p.id === i)
  const p = byId(id)
  if (!p) return ids
  let on = ids.map(byId).filter((q) => q !== undefined)
  const find = (slot: string) => on.find((q) => q.slot === slot)
  const base = (slot: string, tone: string) => c.parts.find((q) => q.slot === slot && toneOf(q) === tone)!

  if (!FIXED.includes(p.slot) && on.includes(p)) {
    on = on.filter((q) => q !== p)
    // 염색만 한 머리는 가르마 웨이브다. 색을 빼도 모양은 남긴다
    if (p.slot === 'dye' && !find('hair')) on.push(c.parts.find((q) => q.slot === 'hair')!)
    return on.map((q) => q.id)
  }

  const off = new Set([p.slot])
  if (p.slot === 'expression') FACE.forEach((s) => off.add(s))
  if (FACE.includes(p.slot)) off.add('expression')
  if (p.slot === 'body') [...CLOTHES, 'hands'].forEach((s) => off.add(s))
  if (CLOTHES.includes(p.slot)) off.add('body')

  // 완성 표정에서 눈, 눈썹, 입 중 하나를 고르면 나머지 둘은 기본으로 채운다
  if (FACE.includes(p.slot) && find('expression')) FACE.forEach((s) => s !== p.slot && on.push(c.parts.find((q) => q.slot === s)!))
  // 기본 옷은 한 장이라, 옷을 하나 고르면 같은 세트의 나머지와 손을 채운다
  if (CLOTHES.includes(p.slot) && find('body')) {
    on.push(base('hands', toneOf(find('head')!)))
    CLOTHES.forEach((s) => s !== p.slot && on.push(c.parts.find((q) => q.slot === s && q.outfit === p.outfit)!))
  }
  on = on.filter((q) => !off.has(q.slot) && !(isGlasses(p) && isGlasses(q)) && !(isScarf(p) && isScarf(q)))
  if (p.slot === 'head') on = on.map((q) => (q.slot === 'hands' || q.slot === 'body' ? base(q.slot, toneOf(p)) : q))
  // 기본 옷의 피부색을 고르면 얼굴도 같은 피부색으로 바꾼다. 귀 모양은 그대로 둔다
  if (p.slot === 'body') on = on.map((q) => (q.slot === 'head' ? c.parts.find((r) => r.slot === 'head' && toneOf(r) === toneOf(p) && r.id.endsWith(q.id.split('-')[3]))! : q))
  return [...on, p].map((q) => q.id)
}

/** 저장된 차림이 카탈로그와 맞는지. 파츠가 사라졌으면 그것만 뺀다 */
export const known = (c: Catalog, ids: string[]): string[] => ids.filter((id) => c.parts.some((p) => p.id === id))

/* ---------------- 화면에 쓰는 이름 ---------------- */

export const TABS: [title: string, slots: [slot: string, title: string][]][] = [
  ['세트', []],
  ['얼굴', [['head', '피부와 귀'], ['expression', '표정'], ['eyes', '눈'], ['brows', '눈썹'], ['mouth', '입'], ['marks', '얼굴 장식'], ['emote', '감정 효과']]],
  ['머리', [['hair', '모양'], ['dye', '염색'], ['hairpin', '머리핀']]],
  ['모자', [['headwear', '모자와 헤드셋'], ['eyewear', '안경'], ['earrings', '귀걸이']]],
  ['상의', [['top', '상의'], ['neck', '목 장식'], ['body', '기본 옷']]],
  ['하의', [['bottom', '하의']]],
  ['신발', [['shoes', '신발']]],
  ['소품', [['accessory', '소품']]],
]

export const SET_NAMES = ['숲의 정찰자', '별의 연금술사', '민트 과잠', '토끼 후드', '증기 정비사', '비행사', '네온 러너', '고양이 후드', '우주 탐사대', '궤도 기술자']

/** 자리마다 카탈로그에 나오는 순서대로 */
const NAMES: Record<string, string> = {
  head: '밝은 피부,밝은 피부 엘프,꿀빛 피부,꿀빛 피부 엘프,구릿빛 피부,구릿빛 피부 엘프,짙은 피부,짙은 피부 엘프',
  body: '밝은 피부,꿀빛 피부,구릿빛 피부,짙은 피부',
  expression: '무표정,미소,기쁨,함박웃음,윙크,수줍음,하트 눈,의기양양,화남,단호함,긴장,놀람,슬픔,울음,졸림,어질어질',
  eyes: '검정,에스프레소,코코아,호박,숲,에메랄드,민트,청록,하늘,사파이어,남보라,보라,분홍,루비,은회색,금색',
  brows: '일자,굵은 일자,아치,짧은 아치,화난 눈썹,걱정 눈썹,올린 눈썹,사나운 눈썹',
  mouth: '다문 입,미소,웃음,고양이 입,놀람,시무룩,떨림,송곳니',
  marks: '볼터치,산호 볼터치,주근깨,별 주근깨,밴드,십자 반창고,하트,별,초승달,꽃,번개,다이아',
  emote: '땀방울,느낌표,놀람,화남',
  hair: '가르마 웨이브,바가지,곱슬,가운데 가르마,넘긴 머리,삐죽 머리,울프컷,아프로,긴 웨이브,단발,포니테일,땋은 머리,당고,쌍당고,히메컷,낮은 양갈래',
  dye: '검정,에스프레소,밤색,구리,꿀색,백금,은색,하양,분홍,루비,보라,라벤더,남색,파랑,청록,민트',
  hairpin: '은색 핀,별 핀,꽃 핀,리본',
  headwear: '잎사귀 두건,마법사 모자,민트 헤드폰,주황 안경,고글,날개 모자,청록 헤드셋,고양이 후드,우주 헬멧,라임 헤드셋,야구 모자,거꾸로 쓴 모자,벙거지,방울 비니,베레모,학사모,리본 밀짚모자,헌팅캡,숲 두건,별 마법사 모자,월계관,비행 모자,고양이 헤드셋,네온 고양이 후드,탐사 헬멧,안전모',
  eyewear: '둥근 뿔테,둥근 금테,선글라스,바이저',
  earrings: '링,하트,보석,별',
  neck: '체크 목도리,리본,펜던트,넥타이',
  top: '잎사귀 망토,별 망토,민트 과잠,토끼 후드,멜빵 셔츠,비행 코트,테크 봄버,분홍 판초,우주 재킷,정비 재킷',
  bottom: '갈색 바지,로브 치마,남색 와이드,롤업 청바지,작업 바지,자두색 슬랙스,스트랩 카고,주름치마,우주복 바지,정비 바지',
  shoes: '버클 부츠,보라 구두,아이보리 운동화,분홍 운동화,작업 부츠,양털 부츠,하이톱,네온 신발,자석 부츠,장갑 부츠',
  accessory: '두루마리,물약,크로스백,토끼 배낭,증기 배낭,니트 목도리,LED 배낭,바이저,산소통,기계 팔',
}
export const partsIn = (c: Catalog, slot: string): { part: DollPart; name: string }[] =>
  c.parts.filter((p) => p.slot === slot).map((part, i) => ({ part, name: NAMES[slot].split(',')[i] }))
