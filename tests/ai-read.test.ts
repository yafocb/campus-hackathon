// 실행: npx tsx --test tests/*.test.ts
// 올린 문서에서 AI에게 보여 줄 글을 꺼내는 일. 문서는 이 브라우저 안에서 읽고, 가린 글만 나간다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deflateRawSync } from 'node:zlib'
import { pdfHome, readFile, whyUnread } from '../src/ai/readFile'

pdfHome.url = new URL('../public/pdf/', import.meta.url).href
// pdf.js가 그림을 그릴 때 쓰는, 브라우저에만 있는 것. 글만 꺼낼 때는 쓰지 않는다
Object.assign(globalThis, { DOMMatrix: class {} })

/* ---------------- 시험용 파일 만들기 ---------------- */

const u16 = (n: number) => Buffer.from([n & 255, n >> 8])
const u32 = (n: number) => Buffer.concat([u16(n & 65535), u16(n >>> 16)])

/** 외부 패키지 없이 zip을 만든다. 하나씩 번갈아 압축하고 그대로 담는다 */
const zip = (files: Record<string, string>, name = '결과.docx'): File => {
  const parts: Buffer[] = []
  const list: Buffer[] = []
  let at = 0
  Object.entries(files).forEach(([path, text], i) => {
    const raw = Buffer.from(text)
    const packed = i % 2 ? raw : deflateRawSync(raw)
    const same = Buffer.concat([u16(20), u16(0), u16(i % 2 ? 0 : 8), u32(0), u32(0), u32(packed.length), u32(raw.length), u16(Buffer.byteLength(path)), u16(0)])
    const local = Buffer.concat([u32(0x04034b50), same, Buffer.from(path), packed])
    list.push(Buffer.concat([u32(0x02014b50), u16(20), same, u16(0), u16(0), u16(0), u32(0), u32(at), Buffer.from(path)]))
    parts.push(local)
    at += local.length
  })
  const index = Buffer.concat(list)
  const end = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(list.length), u16(list.length), u32(index.length), u32(at), u16(0)])
  return new File([Buffer.concat([...parts, index, end])], name)
}

const rels = (list: [id: string, kind: string, target: string, out?: boolean][]) =>
  `<Relationships>${list.map(([id, kind, target, out]) => `<Relationship Id="${id}" Type="http://x/${kind}" Target="${target}"${out ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`

const para = (text: string) => `<w:p><w:pPr><w:tabs><w:tab w:val="left"/></w:tabs></w:pPr><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`

/** 쪽마다 글 몇 줄이 든 가장 단순한 PDF */
const pdf = (...pages: string[][]): string => {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...pages.flatMap((lines, i) => {
      const drawn = `BT /F1 12 Tf 72 720 Td ${lines.map((l) => `(${l}) Tj 0 -20 Td`).join(' ')} ET`
      return [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`]
    }),
  ]
  return `%PDF-1.7\n${objects.map((o, i) => `${i + 1} 0 obj\n${o}\nendobj`).join('\n')}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n%%EOF\n`
}
const file = (body: string | Buffer, name: string) => new File([body], name)

/* ---------------- 파일 읽기 ---------------- */

test('글 파일: 이름과 연락처를 가리고, 예전 메모장 글도 읽는다', async () => {
  const r = await readFile(file('작성자: 김민수 (20231234)\n문의 010-1234-5678\n축제 사례 정리', '정리.txt'))
  assert.ok(!/김민수|20231234|010-1234/.test(r.text), r.text)
  assert.ok(r.text.includes('축제 사례 정리'))
  assert.match(r.facts.join(), /글자 수 \d+자/)
  // '가나다'를 EUC-KR로 적은 것
  assert.equal((await readFile(file(Buffer.from([0xb0, 0xa1, 0xb3, 0xaa, 0xb4, 0xd9]), '옛글.txt'))).text, '가나다')
  assert.deepEqual((await readFile(file('\ufeff번호,의견\r\n1,좋아요\r\n\r\n2,별로\r\n', '응답.csv'))).facts, ['내용이 있는 줄 3개 (제목 줄 포함)'])
})

test('표지에 흔한 이름과 나라 번호가 붙은 전화번호도 가린다', async () => {
  const r = await readFile(file('작성자: 김민수\n발표자: 이영희, 박철수\n담당자: 전원\n연락 +82 10-1234-5678, 82-2-123-4567\n방문객 8210명, 2026년 82개', '표지.txt'))
  assert.equal(r.text, '작성자: [이름]\n발표자: [이름]\n담당자: 전원\n연락 [전화번호], [전화번호]\n방문객 8210명, 2026년 82개')
})

test('워드: 문단, 각주, 걸린 링크를 읽고 쪽수와 표를 센다', async () => {
  const r = await readFile(zip({
    'word/document.xml': `<w:document><w:body>${para('첫 문단 &amp; &lt;꺾쇠&gt;')}<w:tbl><w:tr><w:tc>${para('항목')}</w:tc></w:tr></w:tbl>
      <mc:AlternateContent><mc:Choice>${para('글상자')}</mc:Choice><mc:Fallback>${para('글상자')}</mc:Fallback></mc:AlternateContent></w:body></w:document>`,
    'word/footnotes.xml': `<w:footnotes>${para('각주에 적은 출처')}</w:footnotes>`,
    'word/_rels/document.xml.rels': rels([['rId1', 'hyperlink', 'https://example.com/a?x=1&amp;y=2', true], ['rId2', 'styles', 'styles.xml']]),
    'docProps/app.xml': '<Properties><Pages>12</Pages></Properties>',
  }))
  assert.equal(r.text, '첫 문단 & <꺾쇠>\n항목\n글상자\n\n[각주]\n각주에 적은 출처\n\n[글에 걸린 링크]\nhttps://example.com/a?x=1&y=2')
  assert.ok(r.facts.includes('워드가 저장할 때 적어 둔 쪽수 12쪽'))
  assert.ok(r.facts.includes('표 1개'))
  assert.ok(r.facts.includes('인터넷 주소 1개'))
})

test('파워포인트: 화면 순서대로 읽고 발표자 메모를 붙인다', async () => {
  const slide = (text: string) => `<p:sld><a:p><a:r><a:t>${text}</a:t></a:r></a:p><a:p><a:fld type="slidenum"><a:t>9</a:t></a:fld></a:p></p:sld>`
  const r = await readFile(zip({
    'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="257" r:id="rId3"/><p:sldId id="256" r:id="rId2"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': rels([['rId2', 'slide', 'slides/slide1.xml'], ['rId3', 'slide', '/ppt/slides/slide2.xml']]),
    'ppt/slides/slide1.xml': slide('나중 장'),
    'ppt/slides/slide2.xml': slide('먼저 장'),
    'ppt/slides/_rels/slide2.xml.rels': rels([['rId1', 'notesSlide', '../notesSlides/notesSlide1.xml']]),
    'ppt/notesSlides/notesSlide1.xml': slide('천천히 말하기'),
  }, '발표.pptx'))
  assert.equal(r.text, '[슬라이드 1]\n먼저 장\n[발표자 메모]\n천천히 말하기\n\n[슬라이드 2]\n나중 장')
  assert.deepEqual(r.facts, ['슬라이드 2장'])
})

test('엑셀: 시트마다 이름과 줄 수를 알려 준다', async () => {
  const r = await readFile(zip({
    'xl/workbook.xml': '<x:workbook><x:sheets><x:sheet name="응답" sheetId="1" r:id="rId1"/><x:sheet name="빈 시트" sheetId="2" r:id="rId2"/></x:sheets></x:workbook>',
    'xl/_rels/workbook.xml.rels': rels([['rId1', 'worksheet', 'worksheets/sheet1.xml'], ['rId2', 'worksheet', 'worksheets/sheet2.xml']]),
    'xl/sharedStrings.xml': '<x:sst><x:si><x:t>번호</x:t></x:si><x:si><x:r><x:t>의</x:t></x:r><x:r><x:t>견</x:t></x:r></x:si></x:sst>',
    'xl/worksheets/sheet1.xml': `<x:worksheet><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="s"><x:v>1</x:v></x:c></x:row>
      <x:row r="2"><x:c r="A2"><x:v>1</x:v></x:c><x:c r="B2" t="inlineStr"><x:is><x:t>좋아요</x:t></x:is></x:c></x:row><x:row r="3"><x:c r="A3" s="1"/></x:row></x:sheetData></x:worksheet>`,
    'xl/worksheets/sheet2.xml': '<x:worksheet><x:sheetData/></x:worksheet>',
  }, '설문.xlsx'))
  assert.equal(r.text, '[시트 응답]\n번호\t의견\n1\t좋아요')
  assert.deepEqual(r.facts, ['시트 ‘응답’에서 내용이 있는 줄 2개 (제목 줄 포함)'])
})

test('한글(hwpx): 구역을 차례로 읽는다', async () => {
  const section = (text: string) => `<hs:sec><hp:p id="0"><hp:run><hp:t>${text}<hp:lineBreak/>둘째 줄</hp:t><hp:t charPrIDRef="1"/></hp:run></hp:p></hs:sec>`
  const r = await readFile(zip({
    mimetype: 'application/hwp+zip', 'Contents/section10.xml': section('열째'), 'Contents/section0.xml': section('처음'), 'Contents/section2.xml': section('셋째'),
  }, '보고서.hwpx'))
  assert.equal(r.text, '처음\n둘째 줄\n\n셋째\n둘째 줄\n\n열째\n둘째 줄')
})

test('PDF: 브라우저에서 글을 꺼내 이름과 연락처를 가리고, 쪽수를 센다', async () => {
  const r = await readFile(file(pdf(['Festival report', 'call 010-1234-5678 or fake@example.com'], ['Page two']), '보고서_홍길동.pdf'))
  assert.equal(r.text, '[1쪽]\nFestival report\ncall [전화번호] or [이메일]\n\n[2쪽]\nPage two')
  assert.deepEqual(r.facts, ['PDF 2쪽'])
  await assert.rejects(readFile(file(pdf([], []), '스캔.pdf')), /글을 찾지 못했어요/)
  await assert.rejects(readFile(file('%PDF-1.7\n깨진 파일', '깨짐.pdf')), /깨졌거나 암호가/)
})

test('읽을 수 없는 파일은 어떻게 하면 되는지 알려 준다', async () => {
  const old = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(600)])
  const whole = Buffer.from(await zip({ 'word/document.xml': `<w:body>${para('글이 충분히 긴 문단'.repeat(30))}</w:body>` }).arrayBuffer())
  for (const [body, name, why] of [
    [old, '보고서.hwp', /PDF로 저장해/], [old, '암호.docx', /암호/], [Buffer.alloc(0), '빈.docx', /빈 파일/],
    [whole.subarray(0, 60), '깨짐.docx', /깨졌거나/], [Buffer.alloc(80, 1), '깨짐.pptx', /깨졌거나/], [Buffer.alloc(80, 1), '모름.bin', /읽지 못하는 형식/],
    [Buffer.from('\x89PNG\r\n\x1a\n\0'), '그림.png', /그림은/], [Buffer.from('\0\0\0 ftyp'), '영상.mp4', /영상과 소리/],
  ] as [Buffer, string, RegExp][]) await assert.rejects(readFile(file(body, name)), why, name)
  await assert.rejects(readFile(zip({ 'a.txt': '안녕' }, '묶음.zip')), /압축 파일/)
  await assert.rejects(readFile(zip({ 'word/document.xml': '<w:body><w:p/></w:body>' })), /글을 찾지 못했어요/)
  assert.equal(whyUnread('보고서.docx'), '')
  assert.equal(whyUnread('정리.pdf'), '')
})
