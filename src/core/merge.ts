/**
 * 두 곳에서 따로 고친 것을 하나로 합친다. 화면도 저장소도 모르는 계산만 있다.
 * base는 마지막으로 서로 같았던 모습이다. base와 견주면 누가 무엇을 바꿨는지 알 수 있어서,
 * 한쪽만 바꾼 것은 그대로 살리고 양쪽이 같은 칸을 바꿨을 때만 고른다 (내 것이 남는다).
 */
type Dict = Record<string, unknown>

export const isDict = (x: unknown): x is Dict => typeof x === 'object' && x !== null && !Array.isArray(x)

/** 내용이 같은지. 저장하면 사라지는 undefined는 없는 칸과 같게 보고, 칸의 순서는 따지지 않는다 */
export const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]))
  if (!isDict(a) || !isDict(b)) return false
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]))
}

const timeOf = (x: unknown): number | undefined => (isDict(x) && typeof x.at === 'number' ? x.at : undefined)

/** 닫거나 거둔 요청. 그사이 다른 쪽이 거기에 답했더라도 닫힌 것이다 */
const CLOSED = new Set(['help', 'relief', 'handed'])

/**
 * 역할 고르기 게임은 칸마다 섞으면 한쪽의 묶음에 다른 쪽의 뽑기가 들어간다. 통째로 한쪽만 남긴다.
 * 더 많이 진행된 쪽(끝난 것 > 덜 끝난 것)을 쓰고, 똑같이 진행됐으면 두 기기가 같은 쪽을 고르도록 글자로 정한다.
 */
const miniProgress = (g: Dict): number => {
  const picks = Array.isArray(g.picks) ? g.picks.length : 0
  const draws = isDict(g.fate) && Array.isArray(g.fate.draws) ? g.fate.draws.length : 0
  return (g.done ? 1e6 : 0) + picks + draws
}
const pickMini = (mine: Dict, theirs: Dict): Dict => {
  const diff = miniProgress(mine) - miniProgress(theirs)
  if (diff) return diff > 0 ? mine : theirs
  return JSON.stringify(mine) <= JSON.stringify(theirs) ? mine : theirs
}

/** key는 지금 견주는 칸의 이름이다. 이름에 따라 합치는 법이 다른 것이 있다 */
export const merge3 = <T>(base: T | undefined, mine: T, theirs: T, key = ''): T => {
  if (same(mine, theirs) || same(base, theirs)) return mine
  if (same(base, mine)) return theirs
  // 경험치는 서로 다른 일로 번 것이라 양쪽에서 늘어난 만큼을 모두 더한다
  if (key === 'xp' && typeof base === 'number' && typeof mine === 'number' && typeof theirs === 'number') return (mine + theirs - base) as T
  if (mine === undefined || theirs === undefined) return CLOSED.has(key) ? (undefined as T) : (mine ?? theirs)
  // 누가 언제 했는지 적은 것을 양쪽에서 새로 만들었으면, 섞지 않고 먼저 한 쪽을 통째로 남긴다
  const [x, y] = [timeOf(mine), timeOf(theirs)]
  if (base === undefined && x !== undefined && y !== undefined && x !== y) return x < y ? mine : theirs
  if (key === 'mini' && isDict(mine) && isDict(theirs)) return pickMini(mine, theirs) as T
  if (isDict(mine) && isDict(theirs)) return mergeDict(isDict(base) ? base : {}, mine, theirs) as T
  if (Array.isArray(mine) && Array.isArray(theirs)) return mergeList(Array.isArray(base) ? base : [], mine, theirs) as T
  return mine
}

const mergeDict = (base: Dict, mine: Dict, theirs: Dict): Dict => {
  const out: Dict = {}
  for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const v = merge3(base[k], mine[k], theirs[k], k)
    if (v !== undefined) out[k] = v
  }
  return out
}

/* ---------------- 목록 ---------------- */

/** 목록에서 같은 항목을 알아보는 이름표. 활동 기록처럼 id가 없는 것은 언제 누가 무엇을 했는지로 알아본다 */
const tagOf = (x: unknown): string | undefined => {
  if (typeof x === 'string') return x
  if (!isDict(x)) return undefined
  const { id, at, who, by, what, taskId, personId, task } = x
  if (typeof id === 'string') return id
  if (typeof at === 'number') return [at, who ?? by, what, typeof task === 'string' ? task : ''].join('|')
  if (typeof taskId === 'string') return typeof personId === 'string' ? `${personId}|${taskId}` : taskId
  return isDict(task) && typeof task.id === 'string' ? task.id : undefined
}

/** 이름표를 붙인 목록. 똑같은 이름표가 또 나오면 몇 번째인지 붙인다. 이름표가 없는 항목이 있으면 null */
const tagged = (list: unknown[]): Map<string, unknown> | null => {
  const out = new Map<string, unknown>()
  for (const x of list) {
    const tag = tagOf(x)
    if (tag === undefined) return null
    let k = tag
    for (let n = 2; out.has(k); n++) k = `${tag}#${n}`
    out.set(k, x)
  }
  return out
}

const mergeList = (base: unknown[], mine: unknown[], theirs: unknown[]): unknown[] => {
  const [b, m, t] = [base, mine, theirs].map(tagged)
  if (b && m && t) return mergeTagged(b, m, t)
  if ([...base, ...mine, ...theirs].every(isDict)) return mergePlain(base, mine, theirs)
  // 설문의 답처럼 몇 번째 칸인지가 뜻인 목록은 섞으면 틀린다
  return mine
}

/** 이름표로 짝을 지어 합친다. 한쪽이 지운 것은 다른 쪽이 손대지 않았을 때만 지운다 */
const mergeTagged = (b: Map<string, unknown>, m: Map<string, unknown>, t: Map<string, unknown>): unknown[] => {
  const merged = (k: string): unknown => {
    if (m.has(k) && t.has(k)) return merge3(b.get(k), m.get(k), t.get(k))
    const left = m.get(k) ?? t.get(k)
    return b.has(k) && same(b.get(k), left) ? undefined : left
  }
  // 같은 일을 양쪽에서 따로 적었으면(기한이 지나 정해진 제안 등) 하나만 남긴다
  const fresh = [...m].filter(([k]) => !b.has(k) && !t.has(k)).map(([, x]) => x)
  const twice = (k: string): boolean => {
    const x = t.get(k)
    if (b.has(k) || !isDict(x) || x.id !== undefined || timeOf(x) === undefined) return false
    const i = fresh.findIndex((y) => isDict(y) && same({ ...x, at: 0 }, { ...y, at: 0 }))
    if (i >= 0) fresh.splice(i, 1)
    return i >= 0
  }

  const out: { k: string; v: unknown }[] = []
  for (const k of m.keys()) {
    const v = merged(k)
    if (v !== undefined) out.push({ k, v })
  }
  // 저쪽에만 있는 것은 저쪽에서 바로 앞에 있던 것 뒤에 끼운다
  let next = 0
  for (const k of t.keys()) {
    const i = out.findIndex((x) => x.k === k)
    if (i >= 0) {
      next = i + 1
      continue
    }
    const v = twice(k) ? undefined : merged(k)
    if (v !== undefined) out.splice(next++, 0, { k, v })
  }
  const all = out.map((x) => x.v)
  if (!all.every((x) => timeOf(x) !== undefined)) return all
  // 대화나 기록처럼 때가 적힌 것은, 함께 알던 마지막 것 뒤에 새로 생긴 것끼리 시간 순서로 놓는다
  const known = out.reduce((n, x, i) => (b.has(x.k) ? i + 1 : n), 0)
  return [...all.slice(0, known), ...all.slice(known).sort((x, y) => timeOf(x)! - timeOf(y)!)]
}

/** 이름표도 때도 없는 목록(과제의 날짜). 개수가 그대로거나 늘었으면 자리끼리 견주고, 줄었으면 내용으로 지운 것과 더한 것을 가린다 */
const mergePlain = (base: unknown[], mine: unknown[], theirs: unknown[]): unknown[] => {
  const n = base.length
  const has = (list: unknown[], x: unknown) => list.some((y) => same(x, y))
  const added = theirs.slice(n).filter((x) => !has(mine.slice(n), x))
  if (mine.length >= n && theirs.length >= n) return [...base.map((x, i) => merge3(x, mine[i], theirs[i])), ...mine.slice(n), ...added]
  return [...mine.filter((x) => !has(base, x) || has(theirs, x)), ...theirs.filter((x) => !has(base, x) && !has(mine, x))]
}

/* ---------------- 옮겨 담기 ---------------- */

/**
 * next의 내용을 target에 옮겨 담는다. 화면과 버튼이 들고 있는 객체가 계속 살아 있도록,
 * 같은 것은 새 객체로 바꾸지 않고 그 안을 고친다.
 * 둘로 나눈 작업처럼 객체 하나를 두 곳에서 함께 쓰기도 한다. 한 번 고친 객체(used)는 다시 쓰지 않아야 서로 덮어쓰지 않는다.
 */
export const pour = <T>(target: T, next: T, used = new WeakSet<object>()): T => {
  const fit = (a: unknown, b: unknown): unknown => {
    if (!(isDict(a) && isDict(b)) && !(Array.isArray(a) && Array.isArray(b))) return b
    if (used.has(a)) return b
    used.add(a)
    return pour<unknown>(a, b, used)
  }
  if (Array.isArray(target) && Array.isArray(next)) {
    const [old, now] = [tagged(target), tagged(next)]
    const items = old && now ? [...now].map(([k, x]) => fit(old.get(k), x)) : next.map((x, i) => fit(target[i], x))
    target.splice(0, target.length, ...items)
  } else if (isDict(target) && isDict(next)) {
    for (const k of Object.keys(target)) if (next[k] === undefined) delete target[k]
    for (const [k, v] of Object.entries(next)) if (v !== undefined) (target as Dict)[k] = fit(target[k], v)
  }
  return target
}
