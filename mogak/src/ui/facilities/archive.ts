import { addLink, addMaterial, extras, removeLink, removeMaterial, safeUrl } from '../../state/extras.ts'
import { isLocked, state, titleOf } from '../../state/store.js'
import { el, esc } from '../dom.js'
import { downloadFile } from '../panels/tasks.js'
import { nameOf, note, section, timeText, uploadButton, wire } from './parts.ts'

interface FileInfo {
  id: string
  name: string
  byId: string
  size: string
  at: number
}

/** 결과물이 지금 어디까지 왔는지 */
const stateOf = (id: string) => {
  const w = state.plan.works[id]
  return !w ? '' : w.status === 'done' ? '<em class="ok">검토 완료</em>' : w.status === 'submitted' ? '<em class="wait">검토 대기</em>' : '<em class="fix">고치는 중</em>'
}

/** 자료실: 결과물, 참고 파일, 링크, 업로드 이력 */
export const archiveView = () => {
  const root = el('div') as HTMLElement
  const e = extras()
  const open = !isLocked()
  const files = [...(state.files as FileInfo[])].sort((a, b) => b.at - a.at)

  const find = el('input', { type: 'search', class: 'find', placeholder: '이름으로 찾기', 'aria-label': '자료 이름으로 찾기', 'data-focus': 'find' }) as HTMLInputElement
  find.oninput = () => {
    const q = find.value.trim().toLowerCase()
    root.querySelectorAll<HTMLElement>('[data-name]').forEach((n) => (n.hidden = !!q && !n.dataset.name!.toLowerCase().includes(q)))
  }
  root.append(find)

  const results = section('결과물', files.length)
  const done = el(
    'ul',
    { class: 'store' },
    files.map((f) => `<li data-name="${esc(`${f.name} ${titleOf(f.id)}`)}"><button class="link" data-get="${f.id}">${esc(f.name)}</button>${stateOf(f.id)}<span class="owner">${esc(titleOf(f.id))} · ${nameOf(f.byId)} · ${esc(f.size)}</span></li>`).join(''),
  ) as HTMLElement
  wire(done, 'get', downloadFile)
  results.append(files.length ? done : note('업무에서 결과물을 올리면 여기에 모여요.'))
  root.append(results)

  const refs = section('파일', e.materials.length)
  const papers = el(
    'ul',
    { class: 'store' },
    e.materials.map((m) => `<li data-name="${esc(m.name)}"><button class="link" data-get="${m.id}">${esc(m.name)}</button><span class="owner">${nameOf(m.by)} · ${esc(m.size)} · ${timeText(m.at)}</span>${open ? `<button class="x" data-drop="${m.id}" aria-label="${esc(m.name)} 지우기">✕</button>` : ''}</li>`).join(''),
  ) as HTMLElement
  wire(papers, 'get', downloadFile)
  wire(papers, 'drop', removeMaterial)
  if (e.materials.length) refs.append(papers)
  else refs.append(note('같이 볼 참고 파일을 올려 두는 곳이에요.'))
  if (open) refs.append(uploadButton('파일 올리기', addMaterial))
  root.append(refs)

  const links = section('링크', e.links.length)
  const list = el(
    'ul',
    { class: 'store' },
    e.links.map((l) => `<li data-name="${esc(`${l.title} ${l.url}`)}"><a class="link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title)}</a><span class="owner">${nameOf(l.by)} · ${esc(new URL(l.url).hostname)}</span>${open ? `<button class="x" data-drop="${l.id}" aria-label="${esc(l.title)} 링크 지우기">✕</button>` : ''}</li>`).join(''),
  ) as HTMLElement
  wire(list, 'drop', removeLink)
  links.append(e.links.length ? list : note('자주 여는 주소를 모아 두세요.'))
  if (open) {
    const form = el('form', { class: 'add-row link-row' }) as HTMLFormElement
    form.innerHTML = `<input name="title" maxlength="60" placeholder="이름" aria-label="링크 이름" autocomplete="off" data-focus="link" /><input name="url" maxlength="600" required placeholder="https://" aria-label="주소" inputmode="url" autocomplete="off" /><button class="btn sm">추가</button><p class="form-error" role="alert" hidden>https:// 로 시작하는 주소를 넣어 주세요.</p>`
    form.onsubmit = (ev) => {
      ev.preventDefault()
      const v = new FormData(form)
      const url = String(v.get('url'))
      const good = !!safeUrl(url)
      form.querySelector<HTMLElement>('.form-error')!.hidden = good
      if (!good) return
      form.reset()
      addLink(String(v.get('title')), url)
    }
    links.append(form)
  }
  root.append(links)

  // 예전에 저장한 프로젝트는 업로드 이력이 없어서 지금 남은 결과물로 보여 준다
  const ups = [...e.uploads]
  for (const f of files) if (!ups.some((u) => u.taskId === f.id)) ups.push({ id: f.id, taskId: f.id, task: titleOf(f.id), name: f.name, size: f.size, by: f.byId, at: f.at })
  ups.sort((a, b) => b.at - a.at)
  const log = section('업로드 이력', ups.length)
  log.append(
    ups.length
      ? el('ol', { class: 'log' }, ups.slice(0, 40).map((u) => `<li data-name="${esc(`${u.name} ${u.task}`)}"><time>${timeText(u.at)}</time><span><b>${nameOf(u.by)}</b> ${esc(u.name)} <em>${esc(u.task)}</em></span></li>`).join(''))
      : note('아직 올린 파일이 없어요.'),
  )
  root.append(log)
  return root
}
