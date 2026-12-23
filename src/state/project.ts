import { takeTold, tell } from './told'
import type { Member, Quest, RoleKey } from './types'
import { applyToMembers } from '../core/adapter'
import { analyzeBrief, mergeAnswer, readAiAnswer } from '../core/brief'
import { addDays, LAST_TIME, todayText } from '../core/dates'
import { assignFairly } from '../core/fair'
import { BASE_SUITS, FINISH_BONUS, SUITS, TITLE_MAX, TROPHY, trophyChecks, XP_PER_POINT } from '../core/growth'
import * as help from '../core/help'
import { miniFixed, miniPickedRoles, miniReason } from '../core/mini'
import { assignPlan, countTasks, dropTask, planFrom, splitTask, type Parts, type Piece } from '../core/plan'
import { accept, askJudges, cancelBlock, extend, judgesFor, newWork, sendBack, startWorks, submit, unaccept, type Output, type Work } from '../core/progress'
import { movedDays, pushDays, targetDays } from '../core/schedule'
import { fileName, isScrapped } from '../core/shared'
import { checksOf } from '../core/terms'
import { changeText, decide, editText, WAIT_DAYS, type Change, type Edit, type Motion } from '../core/vote'
import type { WorldId } from '../core/worlds'
import { DONE_TEXT, emotes, suitOf } from './growth'
import { hide } from './hide'
import { drawTrophyParts } from './trophy'
import { mockMembers, mockProfiles, newMember } from './mock'
import { FILE_MAX, fetchFile } from './remote'
import { dropFiles, getFile, putFile, wipe } from './save'
import { forget, startOver } from './sync'
import {
  allDone, canHandOver, canLookAs, contribution, dateOf, dueDay, emit, go, goHome, goneOf, lateOf, locked, me, memberById, newQuest, openMotions, openProject, overallProgress,
  planTask, profileOf, quest, refresh, reviewers, startedQuests, state, teamOf, uid, votersIn, within,
} from './store'
import { changeTeam, TEAM_MIN, type TeamChange } from './team'

/** 프로젝트를 바꾸는 일: 만들기 → 배정 → 결과물과 확인 → 도움 요청 → 팀 제안 → 마치기 */

/** 활동 기록에 남긴다. 내가 한 일이면 화면에도 잠깐 알린다 */
const note = (what: string, taskId?: string, who = me().id) => {
  quest().log.push({ at: Date.now(), who, what, task: taskId && planTask(taskId)?.title })
  if (who === me().id) tell(what)
}

/* ---------------- 만들기 ---------------- */

/** 새 프로젝트를 만든다. 만들다 만 것이 있으면 이어서 연다. 팀과 함께 만드는 중인 것은 따로 이어서 연다 */
export const newProject = () => {
  let draft = state.quests.find((q) => !q.startedAt && !q.shared)
  if (!draft) {
    // 처음에는 지난번에 함께한 사람을 넣어 둔다. 다른 기기의 팀원은 초대 코드로 직접 들어온다
    state.quests.push((draft = newQuest(state.members.filter(canLookAs).map((m) => m.id))))
    for (const m of state.people) m.relief = undefined
  }
  if (!draft.team.includes(me().id)) draft.team.push(me().id)
  state.current = draft.id
  go('landing')
}

/** 책상이 7개라서 7명까지 */
export const TEAM_MAX = 7

/** 함께할 사람을 넣거나 뺀다. 나는 뺄 수 없다 */
export const toggleMember = (id: string) => {
  const { team } = quest()
  if (id === me().id || quest().startedAt) return
  if (team.includes(id)) team.splice(team.indexOf(id), 1)
  else if (team.length < TEAM_MAX) team.push(id)
}

/** 별명만 적어 새 팀원을 더한다. 실명이나 연락처는 받지 않는다 */
export const addMember = (name: string, id = uid('m'), known = state.people) => {
  const nick = hide(name.trim()).slice(0, 8)
  if (!nick || known.some((p) => p.name === nick) || quest().team.length >= TEAM_MAX) return
  const m = newMember(id, nick, state.people.length)
  // 지금 팀원과 겹치지 않는 옷을 입혀 구별되게 한다
  const worn = quest().team.map(suitOf)
  state.people.push(m)
  profileOf(m.id).wear.suit = [...BASE_SUITS, ...SUITS].find((s) => !worn.includes(s))
  quest().team.push(m.id)
}

/** 안내문을 읽어 할 일, 날짜, 제출 조건을 뽑는다. 원문은 저장하지 않고 가린 글만 남긴다 */
export const readBrief = (text: string) => {
  const a = analyzeBrief(text)
  const game = state.plan.miniChoice // 고른 게임은 안내문을 다시 읽어도 지키고, 뽑아 둔 결과(mini)만 비운다
  state.plan = planFrom(a)
  if (game) state.plan.miniChoice = game
  state.project.dates = a.dates
}

/** AI의 답변으로 바꾼다. 답변에 없는 날짜와 조건은 규칙으로 찾은 것을 남긴다. 쓰던 목록은 건드리지 않아 되돌릴 수 있다 */
export const applyAnswer = (answer: string) => {
  const { brief, miniChoice } = state.plan
  const a = readAiAnswer(answer, brief)
  state.plan = { ...planFrom({ ...mergeAnswer(a, state.plan), safeText: brief }), reader: 'ai', miniChoice }
  state.project.dates = a.dates ?? structuredClone(state.project.dates)
}

/** 최종 제출일을 정한다. 이미 시작했으면 남은 작업의 목표일도 다시 잡는다 */
export const setDue = (day: string, time = LAST_TIME) => {
  const due = dateOf('final')
  if (due) Object.assign(due, { day, time })
  else state.project.dates.push({ kind: 'final', day, time, evidence: '' })
  if (!locked()) planDays()
}

const planDays = () => {
  const { tasks, works, days } = state.plan
  const rest = tasks.filter((t) => works[t.id].status !== 'done')
  const doers = Object.fromEntries(rest.map((t) => [t.id, works[t.id].doer]))
  Object.assign(days, targetDays(rest, doers, todayText(), dueDay(), dateOf('talk')?.day))
}

/** 몫을 줄이면 나머지 모두의 몫이 늘어난다. 그래서 나머지 전원이 동의해야 한다 */
export const reliefAgreed = (m: Member, q: Quest = quest()): boolean =>
  !!m.relief && q.team.every((id) => id === m.id || m.relief!.yes.includes(id))

export const RELIEF = 50

export const askRelief = () => {
  me().relief = { percent: RELIEF, yes: [] }
}

export const dropRelief = () => {
  me().relief = undefined
}

export const agreeRelief = (id: string) => {
  const m = state.members.find((x) => x.id === id)
  if (m?.relief && m !== me() && !m.relief.yes.includes(me().id)) m.relief.yes.push(me().id)
}

/**
 * 지금 팀·할 일로 담당을 정한다. 정했으면 true.
 * 게임으로 나눈 프로젝트는 뽑은 묶음 그대로만 정하고, 자동 배정으로는 절대 넘어가지 않는다.
 * 뽑은 것이 지금 팀·할 일과 맞지 않으면(그사이 팀원이 들어오는 등) 아무것도 바꾸지 않고 false를 돌려준다.
 */
export const assignAll = (): boolean => {
  // 그사이 다른 기기에서 시작했으면 배정을 새로 하지 않는다
  if (quest().startedAt) return true
  const { plan } = state
  if (state.mode === 'game') {
    // 게임에서는 거부권·가산점·몫 감면을 쓰지 않는다
    const fixed = plan.mini?.done ? miniFixed(plan, state.members) : null
    if (!fixed) return false
    const r = assignFairly({ people: state.members.map((m) => ({ ...m, easing: 0 })), tasks: plan.tasks, fixed })
    const reason = miniReason(plan.mini!)
    for (const t of plan.tasks) r.reasons[t.id] = { text: reason }
    plan.result = r
    applyToMembers(state.members, plan.tasks, plan.result, miniPickedRoles(plan))
    return true
  }
  const people = state.members.map((m) => ({ ...m, easing: reliefAgreed(m) ? m.relief!.percent : 0 }))
  plan.result = assignPlan(plan, people)
  applyToMembers(state.members, plan.tasks, plan.result, miniPickedRoles(plan))
  return true
}

export const startProject = () => {
  const { plan } = state
  // 다시 시작하면 그사이 올라온 결과물이 지워진다
  if (quest().startedAt) return openProject(state.current, 'mine')
  if (!plan.result || !dueDay()) return
  plan.works = startWorks(plan.tasks, plan.result)
  quest().startedAt = Date.now()
  planDays()
  note('프로젝트를 시작했어요')
  openProject(state.current, 'mine')
}

/* ---------------- 결과물과 확인 ---------------- */

/** 두 기기에서 올린 것을 합치면 순서가 바뀔 수 있어서, 몇 번째인지가 아니라 올린 때로 이름을 붙인다 */
export const fileKey = (taskId: string, at: number, questId = state.current) => `${questId}/${taskId}/${at}`

/** 올린 파일의 내용. round는 몇 번째로 올린 것인지 (0부터). 이 기기에 없으면 함께 쓰는 서버에서 받아 온다 */
export const fileOf = async (taskId: string, round: number): Promise<File | undefined> => {
  const [q, sent] = [quest(), state.plan.works[taskId]?.rounds[round]]
  if (!sent) return undefined
  const key = fileKey(taskId, sent.at)
  // 예전에는 순서로 이름을 붙였다
  const mine = (await getFile(key)) ?? (await getFile(`${q.id}/${taskId}/${round}`))
  if (mine || !sent.file || !q.shared) return mine
  const got = await fetchFile(q.project.inviteCode, fileName(taskId, sent.at), sent.file.name)
  if (got) void putFile(key, got)
  return got
}

/** 적거나 체크하는 동안 화면을 그대로 두어서, 그사이 팀이 지운 작업을 누를 수도 있다 */
export const REMOVED = '그사이 팀이 지운 작업이에요'
const workOf = (taskId: string): Work => {
  const w = state.plan.works[taskId]
  if (!w) throw new Error(REMOVED)
  return w
}

/** 작업 하나의 상태를 규칙에 따라 바꾼다. 규칙에 어긋나면 fn이 오류를 던진다. what은 활동 기록에 남길 말 */
const change = (taskId: string, fn: (w: Work) => Work, what = '', who = me().id): boolean => {
  if (locked()) return false
  state.plan.works[taskId] = fn(workOf(taskId))
  if (what) note(what, taskId, who)
  return true
}

/** 결과물에 따라 제안이 필요 없어질 수 있어서, 결정을 다시 살핀 뒤 화면을 고친다. 이때 저절로 정해진 일은 알리지 않는다 */
const done = () => {
  const said = takeTold()
  settle()
  takeTold()
  tell(said)
  emit()
}

export interface Upload extends Omit<Output, 'file'> {
  file?: File
}

export const submitTask = (taskId: string, { file, link, memo }: Upload) => {
  if (quest().shared && file && file.size > FILE_MAX && !link?.trim()) throw new Error(`다른 기기에서는 ${FILE_MAX / 1024}KB까지만 열 수 있어요. 큰 파일은 링크로 올려 주세요`)
  workOf(taskId)
  const late = lateOf(taskId)?.days
  const out: Output = { ...(file && { file: { name: hide(file.name), size: file.size } }), ...(link?.trim() && { link: link.trim() }), ...(memo?.trim() && { memo: hide(memo.trim()) }) }
  if (!change(taskId, (w) => submit(w, me().id, out), late ? `결과물을 올렸어요 (목표일보다 ${late}일 늦음)` : '결과물을 올렸어요')) return
  if (file) void putFile(fileKey(taskId, state.plan.works[taskId].rounds.at(-1)!.at), file)
  done()
}

/** 이 작업을 확인할 때 하나씩 체크할 조건 */
export const checks = (taskId: string): string[] => checksOf(planTask(taskId)!, state.plan.terms)

/** missing은 체크하지 않은 완료 조건 */
export const acceptTask = (taskId: string, missing: string[] = []) => {
  const { plan } = state
  if (!change(taskId, (w) => accept(w, me().id, reviewers(taskId), missing), '결과물을 확인했어요')) return
  const w = plan.works[taskId]
  const was = plan.days
  plan.days = pushDays(taskId, todayText(new Date(w.rounds.at(-1)!.at)), plan.tasks, was, dueDay(), dateOf('talk')?.day)
  const days = movedDays(was, plan.days)
  if (Object.keys(days).length) w.rounds.at(-1)!.ok!.days = days
  // 끝낸 사람이 3D 공간에서 기뻐한다
  emotes.set(w.doer, { text: DONE_TEXT, until: Date.now() + 4000 })
  done()
}

/** 이 작업을 이어받는 작업들 */
const nextWorks = (taskId: string): Work[] =>
  state.plan.tasks.filter((t) => t.after.includes(taskId)).map((t) => state.plan.works[t.id])

/** 내가 누른 확인을 아직 취소할 수 있는지 */
export const canCancelAccept = (taskId: string): boolean =>
  !locked() && !quest().handed && !cancelBlock(state.plan.works[taskId], me().id, nextWorks(taskId))

/** 잘못 누른 확인을 취소해 확인 대기로 돌린다. 확인하면서 밀린 목표일도, 그 뒤에 팀이 바꾸지 않았으면 되돌린다 */
export const cancelAccept = (taskId: string) => {
  if (quest().handed) throw new Error('제출했다고 알린 뒤에는 확인을 취소할 수 없어요')
  const { plan } = state
  const { doer, rounds } = workOf(taskId)
  const moved = rounds.at(-1)?.ok?.days ?? {}
  if (!change(taskId, (w) => unaccept(w, me().id, nextWorks(taskId)), '확인을 취소했어요')) return
  for (const [id, [was, now]] of Object.entries(moved)) if (plan.days[id] === now) plan.days[id] = was
  emotes.delete(doer)
  done()
}

export const sendBackTask = (taskId: string, missing: string[], text: string) => {
  const why = hide(text.trim())
  const back = (w: Work) => {
    const next = sendBack(w, me().id, reviewers(taskId), missing, why)
    // 올린 사람이 팀에서 나갔으면 고칠 사람이 없다. 맡을 사람을 새로 찾는다
    return quest().team.includes(next.doer) ? next : help.release(next)
  }
  if (change(taskId, back, `다시 부탁했어요: ${why}`)) done()
}

/** 여러 번 되돌아온 작업의 판단을 다른 팀원에게 맡길 수 있는지 */
export const canAskJudges = (taskId: string): boolean => !locked() && judgesFor(state.plan.works[taskId], state.members).length > 0

export const askJudgesFor = (taskId: string) => {
  if (change(taskId, (w) => askJudges(w, me().id, state.members), '다른 팀원에게 판단을 맡겼어요')) done()
}

/* ---------------- 도움 요청 → 나서기 → 수락 · 거절 ---------------- */

/** 새로 맡은 사람에게는 적어도 며칠은 준다. 앞사람이 늦은 것을 떠안지 않게 */
const giveTime = (taskId: string) => {
  const { days } = state.plan
  const soon = addDays(todayText(), WAIT_DAYS)
  if ((days[taskId] ?? '') < soon) days[taskId] = dueDay() >= todayText() && dueDay() < soon ? dueDay() : soon
}

export const askHelp = (taskId: string, text = '') => {
  if (change(taskId, (w) => help.ask(w, me().id, hide(text)), '도움을 요청했어요')) done()
}

export const closeHelp = (taskId: string) => {
  if (!change(taskId, (w) => help.close(w, me().id))) return
  tell('도움 요청을 취소했어요')
  done()
}

export const offerHelp = (taskId: string) => {
  if (change(taskId, (w) => help.offer(w, me().id), '돕겠다고 했어요')) done()
}

export const withdrawHelp = (taskId: string) => {
  if (!change(taskId, (w) => help.withdraw(w, me().id))) return
  tell('돕겠다는 말을 취소했어요')
  done()
}

/** 수락하면 도와준 사람이 새 담당자가 되고, 끝냈을 때 점수와 경험치도 그 사람에게 간다 */
export const answerHelp = (taskId: string, helperId: string, yes: boolean) => {
  if (!yes) {
    if (!change(taskId, (w) => help.decline(w, me().id, helperId))) return
    tell('거절했어요. 도움 요청은 그대로 열려 있어요')
    done()
  } else if (change(taskId, (w) => help.accept(w, me().id, helperId), '이어서 맡았어요', helperId)) {
    giveTime(taskId)
    tell(`수락했어요. 이제 ${state.people.find((m) => m.id === helperId)!.name}님이 맡아요`)
    done()
  }
}

/** 맡을 사람을 찾는 작업에 스스로 나선다 */
export const takeTask = (taskId: string) => {
  if (!change(taskId, (w) => help.take(w, me().id), '이 작업을 맡았어요')) return
  giveTime(taskId)
  done()
}

/** 늦은 작업을 계속하겠다고 한다. 시간을 더 받고, 넘기자는 제안은 끝난다 */
export const extendTask = (taskId: string) => {
  if (!change(taskId, (w) => extend(w, me().id), `${WAIT_DAYS}일만 더 달라고 했어요`)) return
  giveTime(taskId)
  done()
}

/** 지금 맡고 있는 부담 점수 */
const burdenOf = (id: string): number => {
  const { tasks, works, result } = state.plan
  return tasks.reduce((a, t) => a + (works[t.id].doer === id ? (result?.points[t.id] ?? 0) : 0), 0)
}

/** 이 작업을 넘기면 남은 일로는 트로피 조건(내 몫의 절반)을 채울 수 없는지 */
export const losesTrophy = (taskId: string): boolean => {
  const { works, result } = state.plan
  const id = works[taskId].doer
  return burdenOf(id) - (result?.points[taskId] ?? 0) < contribution(id).assigned * TROPHY.share
}

/* ---------------- 팀 제안: 혼자 정할 수 없는 일 ---------------- */

/** 지난 날로 바꾸면 담당자는 늦은 사람이 되고, 팀은 그 일을 바로 넘길 수 있게 된다 */
const badDay = (day: string): string => (!day ? '날짜를 골라 주세요' : day < todayText() ? '지난 날짜로는 바꿀 수 없어요' : '')

/** 지금은 이렇게 바꿀 수 없는 이유. 바꿀 수 있으면 빈 글자 */
export const blocked = (c: Change): string => {
  const { works, removed } = state.plan
  const { team } = quest()
  switch (c.kind) {
    case 'remove':
      return works[c.taskId] && works[c.taskId].status !== 'done' ? '' : '확인까지 끝난 작업은 지울 수 없어요'
    case 'edit': {
      const t = planTask(c.taskId)
      if (!t || works[c.taskId].status === 'done') return '확인까지 끝난 작업은 고칠 수 없어요'
      if (!c.title) return '작업 이름을 적어 주세요'
      if (clampHours(c.hours) !== c.hours) return '시간은 1부터 20까지 적을 수 있어요'
      if (!c.doneWhen.length) return '완료 조건은 하나 이상 있어야 해요'
      return editText(t, c) ? '' : '바뀐 내용이 없어요'
    }
    case 'restore':
      return removed.some((r) => r.task.id === c.taskId) ? '' : '지운 작업이 아니에요'
    case 'handover':
      return works[c.taskId] && canHandOver(c.taskId) ? '' : `목표일이 ${WAIT_DAYS}일 넘게 지난 작업만 넘길 수 있어요`
    case 'day':
      if (works[c.taskId]?.status !== 'todo') return '아직 올리지 않은 작업의 목표일만 바꿀 수 있어요'
      return badDay(c.day) || (c.day <= dueDay() ? '' : '목표일은 최종 제출일보다 늦을 수 없어요')
    case 'leave':
      if (!team.includes(c.who)) return '이미 팀에 없는 사람이에요'
      // 다 끝난 뒤에 빼면 나눌 일은 없고 트로피만 못 받게 된다
      return allDone() ? '모든 작업이 끝나서 다시 나눌 일이 없어요' : team.length > TEAM_MIN ? '' : `팀은 ${TEAM_MIN}명보다 적어질 수 없어요`
    case 'join':
      if (!c.name) return '별명을 적어 주세요'
      if (team.includes(c.who)) return '이미 함께하는 사람이에요'
      // 이 팀에서만 견준다. 이 기기가 다른 프로젝트에서 만난 같은 별명까지 따지면 기기마다 결정이 달라진다
      if (state.members.some((p) => p.name === c.name && p.id !== c.who)) return '같은 별명을 쓰는 사람이 있어요'
      return allDone() ? '모든 작업이 끝나서 다시 나눌 일이 없어요' : team.length < TEAM_MAX ? '' : `팀은 ${TEAM_MAX}명까지예요`
    case 'due':
      return badDay(c.day)
    case 'scrap':
      return ''
  }
}

const apply = (c: Exclude<Change, { kind: 'scrap' }>) => {
  const { plan } = state
  switch (c.kind) {
    case 'remove':
      plan.removed.push({
        task: planTask(c.taskId)!,
        work: plan.works[c.taskId],
        day: plan.days[c.taskId] ?? '',
        next: plan.tasks.filter((t) => t.after.includes(c.taskId)).map((t) => t.id),
      })
      plan.tasks = dropTask(plan.tasks, c.taskId)
      delete plan.works[c.taskId]
      delete plan.days[c.taskId]
      break
    case 'edit': {
      const t = planTask(c.taskId)!
      // 점수는 시간에 가산점 배율을 곱한 값이라, 배율을 지키려고 시간과 같은 비율로 바꾼다
      plan.result!.points[t.id] *= c.hours / t.hours
      Object.assign(t, { title: c.title, hours: c.hours, doneWhen: c.doneWhen })
      break
    }
    case 'restore': {
      const { task, work, day, next } = plan.removed.find((r) => r.task.id === c.taskId)!
      plan.removed = plan.removed.filter((r) => r.task.id !== c.taskId)
      plan.tasks = [...plan.tasks, task].map((t) => (next.includes(t.id) ? { ...t, after: [...t.after, task.id] } : t))
      plan.works[task.id] = work
      plan.days[task.id] = day
      if (work.doer) giveTime(task.id)
      quest().handed = undefined
      break
    }
    case 'handover':
      plan.works[c.taskId] = help.release(plan.works[c.taskId])
      break
    case 'day':
      plan.days[c.taskId] = c.day
      break
    case 'leave':
    case 'join':
      if (c.kind === 'join' && !memberById(c.who)) addMember(c.name, c.who, state.members)
      reshare(c)
      break
    case 'due':
      setDue(c.day, c.time)
  }
}

/** 팀원이 바뀐 대로 남은 일을 옮기고, 목표일을 다시 잡고, 무엇이 달라졌는지 기록에 남긴다 */
const reshare = (c: TeamChange) => {
  const moved = changeTeam(c)
  if (moved.length) planDays()
  note(c.kind === 'leave' ? '팀에서 나갔어요' : '팀에 들어왔어요', undefined, c.who)
  for (const { task, to } of moved) note('이어서 맡았어요', task.id, to)
  // 나간 사람이 낸 제안은 물어볼 사람이 없어서 거둔다
  for (const m of quest().motions.filter((x) => c.kind === 'leave' && !x.end && x.by === c.who)) {
    m.end = { at: Date.now(), passed: false }
    note(`나가면서 제안을 거뒀어요: ${changeText(m.change)}`, 'taskId' in m.change ? m.change.taskId : undefined, c.who)
  }
}

const countVotes = (m: Motion) => {
  const votes = votersIn(m).map((id) => m.votes[id])
  return `찬성 ${votes.filter((v) => v === true).length}, 반대 ${votes.filter((v) => v === false).length}`
}

/** 결정된 제안을 반영한다. 기한이 지난 제안은 답한 사람끼리 정한다. 앱을 열 때와 무언가 바뀔 때마다 살핀다 */
export const settle = () => {
  // 함께 쓰는 프로젝트는 다른 기기에서 지우기로 정해져 올 수도 있다
  const scrapped = state.quests.filter(isScrapped).map((q) => q.id)
  for (const q of state.quests.filter((x) => !locked(x)))
    within(q.id, () => {
      for (const m of q.motions.filter((x) => !x.end)) {
        // 앞의 제안이 통과되면서 함께 거둬진 제안
        if (m.end) continue
        const passed = blocked(m.change) ? false : decide(m, votersIn(m), Date.now())
        if (passed === null) continue
        m.end = { at: Date.now(), passed }
        const taskId = 'taskId' in m.change ? m.change.taskId : undefined
        note(`낸 제안이 ${passed ? '통과됐어요' : '부결됐어요'}: ${changeText(m.change)} (${countVotes(m)})`, taskId, m.by)
        if (!passed) continue
        if (m.change.kind === 'scrap') scrapped.push(q.id)
        else apply(m.change)
        refresh()
      }
    })
  new Set(scrapped).forEach(dropQuest)
  refresh()
}

/** 팀에 제안한다. 제안한 사람은 찬성 한 표로 센다 */
export const propose = (asked: Change, why: string) => {
  if (locked()) return
  const c = asked.kind === 'edit' ? tidy(asked) : asked
  const no = blocked(c)
  if (no) throw new Error(no)
  if (!why.trim()) throw new Error('이유를 적어 주세요')
  const { motions } = quest()
  const about = (x: Change) => ('taskId' in x ? x.taskId : 'name' in x ? x.name : '')
  const same = (x: Change) => x.kind === c.kind && about(x) === about(c)
  if (motions.some((m) => !m.end && same(m.change))) throw new Error('같은 제안이 이미 있어요')
  const m: Motion = { id: uid('v'), by: me().id, at: Date.now(), why: hide(why.trim()).slice(0, 100), change: c, votes: {} }
  // 내가 빠지겠다는 말은 할 수 있지만, 정하는 것은 나머지 팀원이다
  if (votersIn(m).includes(me().id)) m.votes[me().id] = true
  else if (c.kind !== 'leave') throw new Error('내 작업은 도움 요청으로 넘길 수 있어요')
  motions.push(m)
  const how = c.kind === 'edit' ? `, ${editText(planTask(c.taskId)!, c)}` : ''
  note(`제안했어요: ${changeText(c)}${how} (${m.why})`, 'taskId' in c ? c.taskId : undefined)
  done()
}

/** 빈칸과 겹치는 조건을 빼고, 연락처를 가린다 */
const tidy = (c: Edit): Edit => ({
  ...c, title: hide(c.title.trim()), doneWhen: [...new Set(c.doneWhen.map((x) => hide(x.trim())).filter((x) => !!x))],
})

/** 이 작업을 고치자는 제안에 아직 답을 모으고 있는지. 그 사이에 이름이나 시간이 바뀌면 제안한 내용과 어긋난다 */
const editing = (taskId: string): boolean => openMotions(taskId).some((m) => m.change.kind === 'edit')

/** 팀에 묻지 않고 바로 고칠 수 있는지: 담당자가 이름만 바꿀 때. 시간은 모두의 몫에, 완료 조건은 확인하는 사람에게 영향을 준다 */
export const canEditNow = (asked: Edit): boolean => {
  const c = tidy(asked)
  const t = planTask(c.taskId)
  return !!t && state.plan.works[t.id].doer === me().id && !editText({ ...t, title: c.title }, c)
}

/** 시작한 뒤에 작업을 고친다. 이름만 바꾸는 담당자는 바로, 나머지는 팀에 제안한다 */
export const editTask = (asked: Edit, why = '') => {
  if (locked()) return
  if (!canEditNow(asked)) return propose(asked, why)
  const c = tidy(asked)
  const no = blocked(c)
  if (no) throw new Error(no)
  if (editing(c.taskId)) throw new Error('이 작업을 고치자는 제안이 끝난 뒤에 바꿀 수 있어요')
  const was = planTask(c.taskId)!.title
  apply(c)
  note(`작업 이름을 바꿨어요: ${was} → ${c.title}`, c.taskId)
  done()
}

/** 답한 것을 알린다. 그 한 표로 정해졌으면 결과까지 */
const answered = (m: Motion, said: string) => {
  settle()
  tell(m.end ? `${said} · 제안이 ${m.end.passed ? '통과됐어요' : '부결됐어요'}` : said)
  emit()
}

export const vote = (motionId: string, yes: boolean) => {
  const m = quest().motions.find((x) => x.id === motionId)
  if (locked() || !m || m.end) return
  if (!votersIn(m).includes(me().id)) throw new Error('이 제안은 나머지 팀원이 정해요')
  m.votes[me().id] = yes
  answered(m, yes ? '찬성했어요' : '반대했어요')
}

/* ---------------- 작업 추가 · 나누기 ---------------- */

export const ADDED = '팀이 직접 추가함'

const clampHours = (n: number) => Math.min(20, Math.max(1, Math.round(n) || 1))

/** 시작한 뒤에 더한 작업은 담당자 없이 열린다. 누구에게 떠넘기지 않고, 나선 사람이 맡는다 */
export const addTask = (subId: string, title: string, hours: number) => {
  const { plan } = state
  const topic = state.project.topics.find((t) => t.subs.some((s) => s.id === subId))
  const sub = topic?.subs.find((s) => s.id === subId)
  if (!topic || !sub || !title.trim() || !plan.result || locked()) return
  const id = uid('t')
  const h = clampHours(hours)
  plan.tasks.push({
    id, topic: topic.title, sub: sub.title, title: hide(title.trim()), role: sub.role, hours: h, after: [],
    doneWhen: ['결과물 파일이나 링크', '이어받는 사람이 바로 쓸 수 있음'], evidence: ADDED,
  })
  plan.result.points[id] = h
  plan.works[id] = newWork('')
  plan.days[id] = dueDay()
  quest().handed = undefined
  note(`작업을 추가했어요 (${h}시간)`, id)
  done()
}

/** 작업을 둘로 나눈다. 시작한 뒤에는 내 작업만 나눌 수 있고, 점수도 시간만큼 나뉜다. parts는 AI가 나눠 준 완료 조건 */
export const splitWork = (taskId: string, first: string, rest: Piece, parts?: Parts) => {
  const { plan } = state
  const title = hide(first)
  const second = { ...rest, title: hide(rest.title) }
  const id = uid('t')
  const task = planTask(taskId)!
  const cut = () => {
    plan.tasks = splitTask(plan.tasks, taskId, title, second, id, parts && { first: parts.first.map(hide), second: parts.second.map(hide) })
    // 분량이나 형식 같은 제출 조건은 다 만든 뒤에야 볼 수 있어서 나중 조각에서 확인한다
    if (parts) for (const c of plan.terms) if (c.taskId === taskId) c.taskId = id
  }
  if (!quest().startedAt) return cut()
  if (locked()) return
  const w = plan.works[taskId]
  if (w.doer !== me().id || w.status !== 'todo') throw new Error('아직 올리지 않은 내 작업만 나눌 수 있어요')
  if (editing(taskId)) throw new Error('이 작업을 고치자는 제안이 끝난 뒤에 나눌 수 있어요')
  cut()
  const r = plan.result!
  r.points[id] = (r.points[taskId] * second.hours) / task.hours
  r.points[taskId] -= r.points[id]
  if (r.owner[taskId]) r.owner[id] = r.owner[taskId]
  plan.works[id] = newWork(w.doer)
  plan.days[id] = plan.days[taskId]
  note(`‘${task.title}’을 둘로 나눴어요: ${title.trim()} ${task.hours - second.hours}시간, ${second.title.trim()} ${second.hours}시간`)
  tell('작업을 둘로 나눴어요')
  done()
}

export const addSubTopic = (topicId: string, title: string, role: RoleKey) => {
  const topic = state.project.topics.find((t) => t.id === topicId)
  if (!topic || !title.trim() || locked()) return
  topic.subs.push({ id: uid('s'), title: hide(title.trim()), role, tasks: [] })
  tell('소주제를 추가했어요')
  emit()
}

export const addTopic = (title: string) => {
  if (!title.trim() || locked()) return
  state.project.topics.push({ id: uid('g'), title: hide(title.trim()), subs: [] })
  tell('대주제를 추가했어요')
  emit()
}

/** 토론에서 나온 일이 모이는 대주제. 그 안의 소주제는 분야마다 하나씩이다 */
export const FROM_CHAT = '토론에서 나온 일'

/** 토론에서 고른 일을 작업으로 넣는다. 직접 더한 작업처럼 담당자 없이 열리고, 나선 사람이 맡는다 */
export const addFromChat = (items: { title: string; hours: number; role: RoleKey; sub: string }[]) => {
  if (locked()) return
  const topicOf = () => state.project.topics.find((t) => t.title === FROM_CHAT)
  for (const { title, hours, role, sub } of items) {
    if (!topicOf()) addTopic(FROM_CHAT)
    const { id, subs } = topicOf()!
    const subOf = () => subs.find((s) => s.title === sub)
    if (!subOf()) addSubTopic(id, sub, role)
    addTask(subOf()!.id, title, hours)
  }
}

/* ---------------- 그 밖에 ---------------- */

export const say = (text: string) => {
  if (!text.trim()) return
  state.chat.push({ id: uid('c'), authorId: me().id, text: hide(text.trim()), at: Date.now() })
  emit()
}

export const setStatus = (text: string) => {
  me().status = hide(text)
  emit()
}

export const setWorld = (id: WorldId) => {
  state.project.world = id
  emit()
}

/** 프로젝트와 올린 파일을 지운다. 마친 프로젝트의 경험치와 트로피는 사람에게 남는다 */
const dropQuest = (id: string) => {
  void dropFiles(`${id}/`)
  const gone = state.quests.find((q) => q.id === id)!
  const { team } = gone
  forget(gone)
  state.quests = state.quests.filter((q) => q.id !== id)
  if (!state.quests.length) state.quests = [newQuest(team)]
  if (state.current !== id) return
  state.current = (startedQuests().at(-1) ?? state.quests[0]).id
  if (state.screen === 'project') state.screen = 'home'
}

/** 마친 프로젝트를 목록에서 지운다. 진행 중인 프로젝트는 팀에 제안해야 한다 */
export const removeProject = () => {
  if (!quest().finishedAt) return
  dropQuest(state.current)
  tell('프로젝트를 지웠어요')
  goHome()
}

/** 둘러보기용 예시만 지운다. 직접 만든 프로젝트와 경험치, 방은 그대로 둔다 */
export const dropExamples = () => {
  for (const q of state.quests.filter((x) => x.demo)) {
    void dropFiles(`${q.id}/`)
    forget(q)
  }
  state.quests = state.quests.filter((q) => !q.demo)
  state.current = (startedQuests().at(-1) ?? state.quests[0]).id
  tell('예시를 지웠어요')
  goHome()
}

/* ---------------- 제출 → 확인 → 마치기 ---------------- */

/** 이 사람이 트로피 조건을 하나하나 채웠는지 */
export const trophyStatus = (id = me().id) => {
  const { assigned, finished } = contribution(id)
  // 나간 사람도 함께한 사람으로 센다. 남아서 일을 더 한 사람이 트로피까지 잃지 않게
  return trophyChecks({ people: quest().team.length + goneOf(quest()).length, tasks: countTasks(state.plan.tasks), progress: overallProgress(), assigned, finished })
}

export const winners = (): Member[] => state.members.filter((m) => trophyStatus(m.id).every((c) => c.ok))

/** 최종 결과물을 실제로 냈다고 알린다. missing은 체크하지 않은 제출 조건 */
export const handIn = (where: string, missing: string[] = []) => {
  if (locked() || !allDone()) return
  if (missing.length) throw new Error('제출 조건을 모두 확인한 뒤에 눌러 주세요')
  if (!where.trim()) throw new Error('어디에 냈는지 적어 주세요')
  const place = hide(where.trim()).slice(0, 100)
  quest().handed = { by: me().id, at: Date.now(), where: place }
  note(`최종 결과물을 냈다고 알렸어요: ${place}`)
  done()
}

export const cancelHandIn = () => {
  if (locked() || quest().handed?.by !== me().id) return
  quest().handed = undefined
  note('제출했다고 알린 것을 취소했어요')
  done()
}

/** 낸 사람이 아닌 팀원이 제출을 확인하고 프로젝트를 마친다. 조건을 채운 사람만 트로피와 완주 보너스를 받는다 */
export const finishProject = (title: string) => {
  const q = quest()
  if (locked() || !allDone() || !q.handed || q.handed.by === me().id) return
  const name = hide(title.trim() || q.project.name).slice(0, TITLE_MAX)
  const won = winners()
  // 나간 사람은 트로피는 없지만, 끝낸 일의 경험치는 그대로 가져간다
  for (const m of new Set([...teamOf(q), ...goneOf(q)])) {
    const p = profileOf(m.id)
    const got = contribution(m.id, q).finished * XP_PER_POINT + (won.includes(m) ? FINISH_BONUS : 0)
    p.xp += got
    p.earned = { ...p.earned, [q.id]: got }
    // 획득하는 그 시점에 파츠 5부위를 무작위로 조합해 넣는다. 아직 안 본 상태로 두면
    // 그 트로피의 주인이 화면을 볼 때 획득 장면이 한 번 뜬다 (state/trophy.ts의 pendingReveal)
    if (won.includes(m)) p.trophies.push({ id: q.id, title: name, project: q.project.name, at: Date.now(), ...drawTrophyParts(), revealed: false })
  }
  note('제출을 확인하고 프로젝트를 마쳤어요')
  q.finishedAt = Date.now()
  emit()
}

/* ---------------- 처음 상태로 ---------------- */

/** 저장한 것을 지우고 새로 연다. 처음 온 것과 같아서 시연용 프로젝트가 다시 채워진다 */
export const resetAll = async () => {
  await wipe()
  location.reload()
}

/** 프로젝트도 기록도 없는 상태로 시작한다 */
export const startEmpty = () => {
  const { name } = state.people[0]
  state.people = mockMembers()
  // 적고 들어온 닉네임은 남긴다
  state.people[0].name = name
  state.quests = [newQuest(state.people.map((p) => p.id))]
  state.current = state.quests[0].id
  state.profiles = mockProfiles()
  startOver()
  goHome()
}
