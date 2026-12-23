import { timeOf } from './calendar'
import { addDays, DATE_NAMES } from './dates'
import type { Quest } from '../state/types'

/**
 * 달력 파일(.ics, RFC 5545)을 만든다.
 * 이 앱은 창을 닫으면 알려 줄 수 없어서, 그때의 알림은 휴대폰이나 컴퓨터의 달력에 맡긴다.
 */

/** 목표일은 하루 전 아침 이 시각에 알린다 */
export const REMIND_HOUR = 9

export interface IcsEvent {
  /** 다시 받아 넣어도 같은 일정으로 알아보게, 작업과 날짜마다 늘 같은 글자를 쓴다 */
  uid: string
  title: string
  note: string
  day: string
  /** 한국 시각 HH:MM. 비어 있으면 하루 종일 */
  time: string
}

/** 내가 아직 올리지 않은 작업의 목표일과, 지나지 않은 제출 · 중간 일정 · 발표 */
export const icsEvents = (q: Quest, id: string, today: string): IcsEvent[] => {
  const { tasks, works, days } = q.plan
  const { name, dates } = q.project
  const mine = tasks.filter((t) => works[t.id].doer === id && works[t.id].status === 'todo' && days[t.id])
  return [
    ...mine.map((t) => ({
      uid: `${q.id}-${t.id}`, title: `${t.title} · ${name}`, note: `내가 맡은 일이에요. ${t.hours}시간쯤 걸려요.\n완료 조건: ${t.doneWhen.join(', ')}`, day: days[t.id], time: '',
    })),
    ...dates.flatMap((d, i) => {
      if (!d.kind || d.day < today) return []
      const time = timeOf(d)
      return [{ uid: `${q.id}-${d.kind}-${i}`, title: `${DATE_NAMES[d.kind]} · ${name}`, note: d.kind === 'final' ? `${time}까지 내야 해요.` : '', day: d.day, time }]
    }),
  ]
}

const escapeText = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n').replace(/[\u0000-\u001f\u007f]/g, ' ')

const bytes = new TextEncoder()

/** 한 줄은 75바이트까지다. 한글은 한 글자가 3바이트라서, 글자가 중간에 잘리지 않게 글자 단위로 접는다 */
const fold = (line: string): string => {
  let out = ''
  let size = 0
  for (const ch of line) {
    const n = bytes.encode(ch).length
    if (size + n > 75) {
      out += '\r\n '
      size = 1
    }
    out += ch
    size += n
  }
  return out
}

const compact = (day: string) => day.replaceAll('-', '')
const utc = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d+/g, '')

/** 제출과 발표는 그 순간을 가리킨다. 끝나는 때가 있어야 읽는 달력이 있어서 1분만 준다 */
const when = ({ day, time }: IcsEvent): string[] => {
  if (!time) return [`DTSTART;VALUE=DATE:${compact(day)}`, `DTEND;VALUE=DATE:${compact(addDays(day, 1))}`]
  const at = Date.parse(`${day}T${time}:00+09:00`)
  return [`DTSTART:${utc(at)}`, `DTEND:${utc(at + 60_000)}`]
}

/** 하루 종일인 일정은 그날 0시부터 거꾸로 센다 */
const alarms = (e: IcsEvent): string[] => (e.time ? ['-P1D', '-PT2H'] : [`-PT${24 - REMIND_HOUR}H`])

export const buildIcs = (events: IcsEvent[], now = Date.now()): string =>
  [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//mogakteample//calendar//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    ...events.flatMap((e) => [
      'BEGIN:VEVENT', `UID:${e.uid}@mogakteample`, `DTSTAMP:${utc(now)}`,
      // 날짜가 바뀐 뒤 다시 넣었을 때 새것이 이기게, 받을 때마다 커지는 수를 쓴다
      `SEQUENCE:${Math.floor(now / 60_000)}`,
      ...when(e), `SUMMARY:${escapeText(e.title)}`, ...(e.note ? [`DESCRIPTION:${escapeText(e.note)}`] : []), 'TRANSP:TRANSPARENT',
      ...alarms(e).flatMap((t) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(e.title)}`, `TRIGGER:${t}`, 'END:VALARM']),
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].map((line) => `${fold(line)}\r\n`).join('')

/** 파일 이름에 쓸 수 없는 글자는 빼서 어느 기기에서나 저장되게 한다 */
export const icsName = (project: string): string => `모각팀플 ${project.replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, ' ').trim()}.ics`
