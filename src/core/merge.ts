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

/** 닫거나 거둔 요청. 그사이 다른 쪽이 거기에 답했더라도 닫힌 것이다 */
const CLOSED = new Set(['help', 'relief', 'handed'])

/** key는 지금 견주는 칸의 이름이다. 이름에 따라 합치는 법이 다른 것이 있다 */
export const merge3 = <T>(base: T | undefined, mine: T, theirs: T, key = ''): T => {
  if (same(mine, theirs) || same(base, theirs)) return mine
  if (same(base, mine)) return theirs
  // 경험치는 서로 다른 일로 번 것이라 양쪽에서 늘어난 만큼을 모두 더한다
  if (key === 'xp' && typeof base === 'number' && typeof mine === 'number' && typeof theirs === 'number') return (mine + theirs - base) as T
  if (mine === undefined || theirs === undefined) return CLOSED.has(key) ? (undefined as T) : (mine ?? theirs)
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

const timeOf = (x: unknown): number | undefined => (isDict(x) && typeof x.at === 'number' ? x.at : undefined)

/** 목록에서 같은 항목을 알아보는 이름표. 시각만 있고 id가 없는 것은 기록이라 이름표가 없다 */
const tagOf = (x: unknown): string | undefined => {
  if (typeof x === 'string') return x
  if (!isDict(x)) return undefined
  const { id, taskId, personId, task } = x
  if (typeof id === 'string') return id
  if (timeOf(x) !== undefined) return undefined
  if (typeof taskId === 'string') return typeof personId === 'string' ? `${personId}|${taskId}` : taskId
  return isDict(task) && typeof task.id === 'string' ? task.id : undefined
}

/** 모든 항목에 서로 다른 이름표가 있는지 */
const tagged = (list: unknown[]): boolean => {
  const tags = list.map(tagOf)
  return tags.every((t) => t !== undefined) && new Set(tags).size === tags.length
}

const mergeList = (base: unknown[], mine: unknown[], theirs: unknown[]): unknown[] => {
  if ([base, mine, theirs].every(tagged)) return mergeTagged(base, mine, theirs)
  if ([...base, ...mine, ...theirs].every(isDict)) return mergeRecords(base, mine, theirs)
  // 설문의 답처럼 몇 번째 칸인지가 뜻인 목록은 섞으면 틀린다
  return mine
}

/** 이름표로 짝을 지어 합친다. 한쪽이 지운 것은 다른 쪽이 손대지 않았을 때만 지운다 */
const mergeTagged = (base: unknown[], mine: unknown[], theirs: unknown[]): unknown[] => {
  const [b, m, t] = [base, mine, theirs].map((list) => new Map(list.map((x) => [tagOf(x)!, x])))
  const merged = (k: string): unknown => {
    if (m.has(k) && t.has(k)) return merge3(b.get(k), m.get(k), t.get(k))
    const left = m.get(k) ?? t.get(k)
    return b.has(k) && same(b.get(k), left) ? undefined : left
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
    const v = merged(k)
    if (v !== undefined) out.splice(next++, 0, { k, v })
  }
  if (!out.every((x) => timeOf(x.v) !== undefined)) return out.map((x) => x.v)
  // 대화나 제안처럼 때가 적힌 것은 새로 생긴 것끼리 시간 순서로 놓는다
  const old = out.filter((x) => b.has(x.k)).map((x) => x.v)
  return [...old, ...out.filter((x) => !b.has(x.k)).map((x) => x.v).sort(byTime)]
}

const byTime = (a: unknown, b: unknown): number => (timeOf(a) ?? 0) - (timeOf(b) ?? 0)

/** 이름표가 없는 기록. 뒤에 쌓기만 하므로, 함께 알던 앞부분은 자리끼리 견주고 새로 쌓인 것은 시간 순서로 잇는다 */
const mergeRecords = (base: unknown[], mine: unknown[], theirs: unknown[]): unknown[] => {
  const n = base.length
  const has = (list: unknown[], x: unknown) => list.some((y) => same(x, y))
  // 줄어들었으면 쌓기만 하는 기록이 아니다. 내용으로 지운 것과 더한 것을 가린다
  if (mine.length < n || theirs.length < n)
    return [...mine.filter((x) => !has(base, x) || has(theirs, x)), ...theirs.filter((x) => !has(base, x) && !has(mine, x))]

  const added = mine.slice(n)
  // 같은 일을 양쪽에서 따로 적었으면(기한이 지나 정해진 제안 등) 하나만 남긴다
  const pairs = [...added]
  const others = theirs.slice(n).filter((x) => {
    const i = pairs.findIndex((y) => same({ ...(x as Dict), at: 0 }, { ...(y as Dict), at: 0 }))
    if (i >= 0) pairs.splice(i, 1)
    return i < 0
  })
  return [...base.map((x, i) => merge3(x, mine[i], theirs[i])), ...[...added, ...others].sort(byTime)]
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
    const old = tagged(target) && tagged(next) ? new Map(target.map((x) => [tagOf(x), x])) : null
    const items = next.map((x, i) => fit(old ? old.get(tagOf(x)) : target[i], x))
    target.splice(0, target.length, ...items)
  } else if (isDict(target) && isDict(next)) {
    for (const k of Object.keys(target)) if (next[k] === undefined) delete target[k]
    for (const [k, v] of Object.entries(next)) if (v !== undefined) (target as Dict)[k] = fit(target[k], v)
  }
  return target
}
