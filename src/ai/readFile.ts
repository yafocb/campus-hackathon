import { scrub } from '../core/safety'

/** AI에게 보여 줄 수 있게 파일에서 꺼낸 것 */
export interface Reading {
  /** 꺼낸 글. 이름과 연락처는 가렸다 */
  text: string
  /** AI가 세면 틀리기 쉬워서 미리 세어 둔 것. 예: '슬라이드 12장' */
  facts: string[]
}

type Bytes = Uint8Array<ArrayBuffer>

/** 이보다 크면 브라우저가 멈출 수 있다 */
const FILE_MAX = 60 * 1024 * 1024

const EMPTY = '빈 파일이에요. 저장이 됐는지 확인하고 다시 올려 주세요.'
const BROKEN = '파일이 깨졌거나 암호가 걸려 있어서 AI가 열지 못했어요.'
const NO_TEXT = '파일에서 글을 찾지 못했어요. 그림 속 글자는 AI가 읽지 못해요.'
const UNKNOWN = 'AI가 읽지 못하는 형식이에요. PDF로 저장해 올리면 읽을 수 있어요.'

/** 읽을 수 없는 종류와, 어떻게 하면 되는지 */
const UNREAD: [find: RegExp, how: string][] = [
  [/\.hwp$/i, '한글 파일(.hwp)은 AI가 읽지 못해요. 한글에서 PDF로 저장해 올리면 읽을 수 있어요.'],
  [/\.(doc|ppt|xls)$/i, '예전 형식은 AI가 읽지 못해요. PDF나 새 형식(.docx, .pptx, .xlsx)으로 저장해 올려 주세요.'],
  [/\.(png|jpe?g|gif|webp|heic|bmp|tiff?|svg|psd|ai|fig)$/i, '그림은 AI가 읽지 못해요. 무엇을 그렸는지 메모에 적어 두면 그것을 읽어요.'],
  [/\.(mp4|mov|avi|mkv|webm|wmv|mp3|wav|m4a|aac|ogg)$/i, '영상과 소리는 AI가 보지 못해요. 팀원이 직접 확인해 주세요.'],
  [/\.(zip|7z|rar|egg|alz|tar|gz)$/i, '압축 파일은 AI가 열지 못해요. 안에 든 문서를 따로 올려 주세요.'],
]

/** 이름만 보고 읽을 수 없는 파일이면 어떻게 하면 되는지 알려 준다. 읽을 수 있으면 빈 글자 */
export const whyUnread = (name: string): string => UNREAD.find(([find]) => find.test(name))?.[1] ?? ''

/* ---------------- 글자와 압축 ---------------- */

/** 메모장으로 저장한 예전 글은 UTF-8이 아닐 수 있다 */
const decode = (bytes: Bytes): string => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('euc-kr').decode(bytes)
  }
}

const inflate = async (bytes: Bytes): Promise<Bytes> =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())

/** docx, pptx, xlsx, hwpx는 모두 XML을 담은 zip이다. 이름마다 그 글을 꺼내는 함수를 돌려준다 */
type Zip = Map<string, () => Promise<string>>

const unzip = (bytes: Bytes): Zip => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = (at: number) => view.getUint16(at, true)
  const u32 = (at: number) => view.getUint32(at, true)
  // 목록이 어디 있는지는 맨 끝에 적혀 있다
  let end = bytes.length - 22
  while (end >= 0 && u32(end) !== 0x06054b50) end--
  if (end < 0) throw new Error(BROKEN)
  const zip: Zip = new Map()
  let at = u32(end + 16)
  for (let left = u16(end + 10); left > 0; left--) {
    const [method, size, full, name, local] = [u16(at + 10), u32(at + 20), u32(at + 24), u16(at + 28), u32(at + 42)]
    zip.set(decode(bytes.subarray(at + 46, at + 46 + name)), async () => {
      if (full > FILE_MAX) throw new Error(BROKEN)
      const from = local + 30 + u16(local + 26) + u16(local + 28)
      const packed = bytes.subarray(from, from + size)
      return decode(method ? await inflate(packed) : packed)
    })
    at += 46 + name + u16(at + 30) + u16(at + 32)
  }
  return zip
}

const read = (zip: Zip, path: string): Promise<string> => zip.get(path)?.() ?? Promise.resolve('')

/* ---------------- XML에서 글 꺼내기 ---------------- */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const plain = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, n, x, name) => (name ? (ENTITIES[name] ?? all) : String.fromCodePoint(n ? Number(n) : parseInt(x, 16))))

/** 워드, 파워포인트, 한글 모두 글은 t, 문단은 p에 들어 있다. 쪽 번호(fld), 같은 글을 한 번 더 적은 것(Fallback), 탭 간격(tabs)은 뺀다 */
const textOf = (xml: string): string => {
  let out = ''
  let inside = 0
  let skip = 0
  for (const [, close, tag, self, words] of xml.matchAll(/<(\/?)(?:[\w.-]+:)?([\w.-]+)[^<>]*?(\/?)>|([^<]+)/g)) {
    if (words) {
      if (inside && !skip) out += plain(words)
      continue
    }
    const step = self ? 0 : close ? -1 : 1
    if (tag === 't') inside += step
    else if (tag === 'fld' || tag === 'Fallback' || tag === 'tabs') skip += step
    else if (tag === 'p') out += close || self ? '\n' : ''
    else if (tag === 'br' || tag === 'lineBreak') out += '\n'
    else if (tag === 'tab' && !skip) out += '\t'
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

const attr = (tag: string, name: string): string => plain(new RegExp(`\\s(?:[\\w.-]+:)?${name}="([^"]*)"`).exec(tag)?.[1] ?? '')

/** 다른 파일을 가리키는 이름표. <p:sldId id="256" r:id="rId3"/> 에서 rId3 */
const refOf = (tag: string): string => /\s\w+:id="([^"]*)"/.exec(tag)?.[1] ?? ''

/** 이름표마다 어느 파일인지. 바깥 주소면 out이 true다 */
const linksOf = async (zip: Zip, path: string) => {
  const cut = path.lastIndexOf('/') + 1
  const xml = await read(zip, `${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`)
  return [...xml.matchAll(/<(?:\w+:)?Relationship\s[^>]*>/g)].map(([tag]) => {
    const out = attr(tag, 'TargetMode') === 'External'
    const target = attr(tag, 'Target')
    return { id: attr(tag, 'Id'), kind: attr(tag, 'Type'), out, path: out ? target : decodeURIComponent(new URL(target, `http://zip/${path}`).pathname.slice(1)) }
  })
}

/** 글로는 볼 수 없는 것이 몇 개인지. "표나 그래프 3개 이상" 같은 조건에 쓴다 */
const countThings = (xml: string): string[] => {
  const count = (tag: string) => xml.match(new RegExp(`<(?:\\w+:)?${tag}[\\s>/]`, 'g'))?.length ?? 0
  return [['표', count('tbl')], ['차트', count('chart')], ['그림', count('pic')]].flatMap(([name, n]) => (n ? [`${name} ${n}개`] : []))
}

/* ---------------- 형식마다 ---------------- */

type Found = Pick<Reading, 'text' | 'facts'>

const commas = (n: number) => n.toLocaleString('ko-KR')

/** 글자 수. "2,000자 이상" 같은 조건에 쓴다 */
const letters = (body: string) => `글자 수 ${commas(body.length)}자 (빈칸을 빼면 ${commas(body.replace(/\s/g, '').length)}자)`

const readDocx = async (zip: Zip): Promise<Found> => {
  const main = await read(zip, 'word/document.xml')
  const body = textOf(main)
  const notes = textOf(await read(zip, 'word/footnotes.xml'))
  const links = (await linksOf(zip, 'word/document.xml')).filter((l) => l.out).map((l) => l.path)
  const pages = Number(/<Pages>(\d+)<\/Pages>/.exec(await read(zip, 'docProps/app.xml'))?.[1] ?? 0)
  return {
    text: [body, notes && `[각주]\n${notes}`, links.length ? `[글에 걸린 링크]\n${[...new Set(links)].join('\n')}` : ''].filter(Boolean).join('\n\n'),
    facts: [...(pages ? [`워드가 저장할 때 적어 둔 쪽수 ${pages}쪽`] : []), letters(body), ...countThings(main)],
  }
}

const readPptx = async (zip: Zip): Promise<Found> => {
  const where = new Map((await linksOf(zip, 'ppt/presentation.xml')).map((l) => [l.id, l.path]))
  const order = [...(await read(zip, 'ppt/presentation.xml')).matchAll(/<(?:\w+:)?sldId\s[^>]*>/g)].flatMap(([tag]) => where.get(refOf(tag)) ?? [])
  const slides = await Promise.all(order.map(async (path, i) => {
    const xml = await read(zip, path)
    const memo = (await linksOf(zip, path)).find((l) => l.kind.endsWith('/notesSlide'))
    const said = memo ? textOf(await read(zip, memo.path)) : ''
    return { xml, text: `[슬라이드 ${i + 1}]\n${textOf(xml)}${said ? `\n[발표자 메모]\n${said}` : ''}` }
  }))
  return { text: slides.map((s) => s.text).join('\n\n'), facts: [`슬라이드 ${slides.length}장`, ...countThings(slides.map((s) => s.xml).join())] }
}

const readXlsx = async (zip: Zip): Promise<Found> => {
  // 태그 앞에 x: 를 붙이는 프로그램이 있다
  const sheet = async (path: string) => (await read(zip, path)).replace(/<(\/?)\w+:/g, '<$1')
  const shared = [...(await sheet('xl/sharedStrings.xml')).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(([, si]) => textOf(si))
  const where = new Map((await linksOf(zip, 'xl/workbook.xml')).map((l) => [l.id, l.path]))
  const text: string[] = []
  const facts: string[] = []
  for (const [tag] of (await sheet('xl/workbook.xml')).matchAll(/<sheet\s[^>]*>/g)) {
    const xml = await sheet(where.get(refOf(tag)) ?? '')
    const rows = [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)]
      .map(([, row]) => [...row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, how, cell = '']) => {
        const value = plain(/<v[^>]*>([\s\S]*?)<\/v>/.exec(cell)?.[1] ?? '')
        return / t="s"/.test(how) ? (shared[Number(value)] ?? '') : / t="inlineStr"/.test(how) ? textOf(cell) : value
      }).join('\t').trimEnd())
      .filter((row) => row.trim())
    if (!rows.length) continue
    text.push(`[시트 ${attr(tag, 'name')}]\n${rows.join('\n')}`)
    facts.push(`시트 ‘${attr(tag, 'name')}’에서 내용이 있는 줄 ${rows.length}개 (제목 줄 포함)`)
  }
  const charts = [...zip.keys()].filter((k) => /^xl\/charts\/chart\d+\.xml$/.test(k)).length
  return { text: text.join('\n\n'), facts: [...facts, ...(charts ? [`차트 ${charts}개`] : [])] }
}

const readHwpx = async (zip: Zip): Promise<Found> => {
  const names = [...zip.keys()].filter((k) => /^Contents\/section\d+\.xml$/.test(k)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const all = await Promise.all(names.map((k) => read(zip, k)))
  const text = all.map(textOf).join('\n\n')
  return { text, facts: [letters(text), ...countThings(all.join())] }
}

/* ---------------- PDF ---------------- */

/** pdf.js를 둔 곳(public/pdf). 한글 글꼴 표까지 있어서 무겁다. PDF를 처음 읽을 때만 내려받는다 */
export const pdfHome = { url: '/pdf/' }

/** pdf.js에서 쓰는 것만 적은 모양 */
interface PdfDoc {
  numPages: number
  getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: { str?: string; hasEOL?: boolean; transform?: number[] }[] }> }>
}
interface PdfTool {
  GlobalWorkerOptions: { workerSrc: string }
  getDocument: (o: object) => { promise: Promise<PdfDoc>; destroy: () => Promise<void> }
}
let tool: Promise<PdfTool> | undefined

/** 이보다 뒤쪽은 읽지 않는다. AI에게 보내는 글은 그 전에 넘친다 */
const PDF_PAGES = 60

/**
 * PDF에서 글을 꺼낸다. 파일을 통째로 보내지 않아서, 다른 파일처럼 이름과 연락처를 가리고 보낼 수 있다.
 * 글자의 높이가 바뀌면 줄을 바꾼다.
 */
const readPdf = async (bytes: Bytes): Promise<Found> => {
  const at = (name: string) => new URL(name, new URL(pdfHome.url, globalThis.location?.href)).href
  tool ??= import(/* @vite-ignore */ at('pdf.min.mjs')) as Promise<PdfTool>
  const pdf = await tool.catch(() => {
    tool = undefined
    throw new Error('PDF를 읽는 도구를 불러오지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.')
  })
  pdf.GlobalWorkerOptions.workerSrc = at('pdf.worker.min.mjs')
  const task = pdf.getDocument({ data: bytes.slice(), cMapUrl: at('cmaps/'), cMapPacked: true })
  try {
    const doc = await task.promise
    const pages: string[] = []
    for (let n = 1; n <= Math.min(doc.numPages, PDF_PAGES); n++) {
      const { items } = await (await doc.getPage(n)).getTextContent()
      let text = ''
      let line: number | undefined
      for (const { str, hasEOL, transform } of items) {
        if (str === undefined || !transform) continue
        if (line !== undefined && Math.abs(transform[5] - line) > 2 && !text.endsWith('\n')) text += '\n'
        text += str + (hasEOL ? '\n' : '')
        if (str.trim()) line = transform[5]
      }
      if (text.trim()) pages.push(`[${n}쪽]\n${text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()}`)
    }
    return { text: pages.join('\n\n'), facts: [`PDF ${doc.numPages}쪽`] }
  } catch {
    throw new Error(BROKEN)
  } finally {
    void task.destroy()
  }
}

const finish = ({ text, facts }: Found): Reading => {
  if (!text.replace(/^\[[^\]]*\]$/gm, '').trim()) throw new Error(NO_TEXT)
  const links = new Set(text.match(/https?:\/\/[^\s<>"')\]]+/g)).size
  return { text: scrub(text).text, facts: [...facts, ...(links ? [`인터넷 주소 ${links}개`] : [])] }
}

/** 파일을 읽는다. 읽을 수 없는 종류면 까닭을 적은 오류를 던진다. 이름이 틀려도 되도록 앞의 몇 글자를 보고 형식을 안다 */
export const readFile = async (file: File): Promise<Reading> => {
  if (!file.size) throw new Error(EMPTY)
  if (file.size > FILE_MAX) throw new Error('파일이 너무 커서 AI가 읽지 못해요. PDF로 줄여서 올려 주세요.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024))
  if (head.includes('%PDF-')) return finish(await readPdf(bytes))
  if (head.startsWith('PK')) {
    let found: Found | null = null
    try {
      const zip = unzip(bytes)
      if (zip.has('word/document.xml')) found = await readDocx(zip)
      else if (zip.has('ppt/presentation.xml')) found = await readPptx(zip)
      else if (zip.has('xl/workbook.xml')) found = await readXlsx(zip)
      else if (zip.has('Contents/section0.xml')) found = await readHwpx(zip)
    } catch {
      throw new Error(BROKEN)
    }
    if (!found) throw new Error(whyUnread(file.name) || UNKNOWN)
    return finish(found)
  }
  // 예전 한글과 오피스, 암호를 건 새 오피스 파일은 모두 이렇게 시작한다
  if (head.startsWith('ÐÏ\u0011à')) throw new Error(whyUnread(file.name) || BROKEN)
  const why = whyUnread(file.name)
  if (why) throw new Error(why)
  const text = decode(bytes)
  if (/[\0-\x08\x0e-\x1a]/.test(text.slice(0, 4000))) throw new Error(/\.(docx|pptx|xlsx|hwpx|pdf)$/i.test(file.name) ? BROKEN : UNKNOWN)
  const table = /\.[ct]sv$/i.test(file.name)
  const rows = text.split(/\r?\n/).filter((l) => l.trim()).length
  return finish({ text: text.trim(), facts: [table ? `내용이 있는 줄 ${commas(rows)}개 (제목 줄 포함)` : letters(text.trim())] })
}
