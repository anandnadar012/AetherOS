import { supabase } from '../lib/supabase'
import { isValidDateKey, shiftDateKey } from '../tasks/task-date'
import { routineOccursOnDate } from './routine-logic'

export interface Routine {
  id: string
  user_id: string
  title: string
  description: string | null
  scheduled_time: string | null
  weekdays: number[]
  sort_order: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface RoutineStep {
  id: string
  user_id: string
  routine_id: string
  title: string
  description: string | null
  scheduled_time: string | null
  sort_order: number
  is_active: boolean
  created_at: string
  updated_at: string
  completed: boolean
  completed_at: string | null
}

export interface RoutineOccurrence extends Routine {
  occurrence_date: string
  scheduled: boolean
  steps: RoutineStep[]
}

export interface RoutineInput {
  title: string
  description: string | null
  scheduled_time: string | null
  weekdays: number[]
  sort_order: number
  is_active: boolean
}

export interface RoutineStepInput {
  id?: string
  title: string
  description: string | null
  scheduled_time: string | null
  sort_order: number
  is_active: boolean
}

export interface RoutineHistoryItem {
  occurrence_date: string
  completed_at: string
  routine_title: string
  step_title: string
}

export class RoutineServiceError extends Error {
  constructor(message: string) { super(message); this.name = 'RoutineServiceError' }
}

function client() {
  if (!supabase) throw new RoutineServiceError('Routine management is not configured. Check your Supabase setup.')
  return supabase
}

async function authenticatedUserId(expectedUserId?: string) {
  const api = client()
  const { data, error } = await api.auth.getUser()
  if (error || !data.user) throw new RoutineServiceError('Your session could not be verified. Please sign in again.')
  if (expectedUserId && data.user.id !== expectedUserId) throw new RoutineServiceError('Your account changed. Please retry this routine action.')
  return data.user.id
}

function validDate(date: string) {
  if (!isValidDateKey(date)) throw new RoutineServiceError('Choose a valid calendar date.')
}

function cleanRoutine(input: RoutineInput) {
  const title = input.title.trim()
  const description = input.description?.trim() || null
  const weekdays = [...new Set(input.weekdays)].sort((a, b) => a - b)
  if (!title || title.length > 100 || (description?.length ?? 0) > 1000) throw new RoutineServiceError('Add a routine name up to 100 characters and keep its description under 1,000 characters.')
  if (!weekdays.length || weekdays.some(day => !Number.isInteger(day) || day < 1 || day > 7)) throw new RoutineServiceError('Select at least one valid weekday.')
  if (!Number.isInteger(input.sort_order)) throw new RoutineServiceError('Routine order is invalid.')
  if (input.scheduled_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.scheduled_time)) throw new RoutineServiceError('Choose a valid local start time.')
  return { title, description, scheduled_time: input.scheduled_time || null, weekdays, sort_order: input.sort_order, is_active: input.is_active }
}

function cleanSteps(steps: RoutineStepInput[]) {
  return steps.map((step, index) => {
    const title = step.title.trim()
    const description = step.description?.trim() || null
    if (!title || title.length > 160 || (description?.length ?? 0) > 1000) throw new RoutineServiceError('Each step needs a name up to 160 characters and a description under 1,000 characters.')
    if (step.scheduled_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(step.scheduled_time)) throw new RoutineServiceError('Choose a valid local step time.')
    return { ...step, title, description, scheduled_time: step.scheduled_time || null, sort_order: index }
  })
}

export async function fetchRoutinesForDate(date: string, expectedUserId?: string): Promise<RoutineOccurrence[]> {
  const range = await fetchRoutinesForDateRange(date, date, expectedUserId)
  return range[date] ?? []
}

export async function fetchRoutinesForDateRange(from: string, to: string, expectedUserId?: string): Promise<Record<string, RoutineOccurrence[]>> {
  validDate(from); validDate(to)
  if (from > to) throw new RoutineServiceError('Choose a valid routine date range.')
  const dates: string[] = []
  for (let date = from; date && date <= to; date = shiftDateKey(date, 1)) dates.push(date)
  if (!dates.length || dates.length > 45) throw new RoutineServiceError('Load no more than 45 planner dates at a time.')
  const api = client()
  const userId = await authenticatedUserId(expectedUserId)
  const [{ data: routines, error: routinesError }, { data: steps, error: stepsError }, { data: completions, error: completionsError }] = await Promise.all([
    api.from('routines').select('id,user_id,title,description,scheduled_time,weekdays,sort_order,is_active,created_at,updated_at').eq('user_id', userId).order('sort_order').order('created_at'),
    api.from('routine_steps').select('id,user_id,routine_id,title,description,scheduled_time,sort_order,is_active,created_at,updated_at').eq('user_id', userId).order('sort_order'),
    api.from('routine_step_completions').select('id,user_id,routine_id,step_id,occurrence_date,completed_at').eq('user_id', userId).gte('occurrence_date', from).lte('occurrence_date', to),
  ])
  if (routinesError || stepsError || completionsError) throw new RoutineServiceError('We could not load your routines. Please try again.')
  const completedByDateAndStep = new Map((completions ?? []).map(item => [`${item.occurrence_date}:${item.step_id}`, item.completed_at]))
  return Object.fromEntries(dates.map(date => [date, (routines ?? []).map(routine => ({
    ...routine,
    weekdays: [...(routine.weekdays ?? [])],
    occurrence_date: date,
    scheduled: routine.is_active && routineOccursOnDate(routine.weekdays ?? [], date),
    steps: (steps ?? []).filter(step => step.routine_id === routine.id && step.is_active).map(step => {
      const completedAt = completedByDateAndStep.get(`${date}:${step.id}`) ?? null
      return { ...step, completed: completedAt !== null, completed_at: completedAt } as RoutineStep
    }).sort((a, b) => a.sort_order - b.sort_order),
  })) as RoutineOccurrence[]]))
}

export async function fetchRoutineHistory(from: string, to: string, expectedUserId?: string): Promise<RoutineHistoryItem[]> {
  validDate(from); validDate(to)
  if (from > to) throw new RoutineServiceError('Choose a valid history range.')
  const api = client()
  const userId = await authenticatedUserId(expectedUserId)
  const { data: completions, error } = await api.from('routine_step_completions')
    .select('routine_id,step_id,occurrence_date,completed_at').eq('user_id', userId).gte('occurrence_date', from).lte('occurrence_date', to)
    .order('occurrence_date', { ascending: false }).order('completed_at', { ascending: false })
  if (error) throw new RoutineServiceError('We could not load routine history. Please try again.')
  const ids = [...new Set((completions ?? []).map(row => row.step_id))]
  const routineIds = [...new Set((completions ?? []).map(row => row.routine_id))]
  if (!ids.length || !routineIds.length) return []
  const [{ data: steps, error: stepError }, { data: routines, error: routineError }] = await Promise.all([
    api.from('routine_steps').select('id,title').eq('user_id', userId).in('id', ids),
    api.from('routines').select('id,title').eq('user_id', userId).in('id', routineIds),
  ])
  if (stepError || routineError) throw new RoutineServiceError('We could not load routine history. Please try again.')
  const stepNames = new Map((steps ?? []).map(row => [row.id, row.title]))
  const routineNames = new Map((routines ?? []).map(row => [row.id, row.title]))
  return (completions ?? []).flatMap(row => {
    const routineTitle = routineNames.get(row.routine_id)
    const stepTitle = stepNames.get(row.step_id)
    return routineTitle && stepTitle ? [{ occurrence_date: row.occurrence_date, completed_at: row.completed_at, routine_title: routineTitle, step_title: stepTitle }] : []
  })
}

async function saveSteps(routineId: string, userId: string, inputs: RoutineStepInput[]) {
  const api = client()
  const steps = cleanSteps(inputs)
  const { data: existing, error: fetchError } = await api.from('routine_steps').select('id').eq('user_id', userId).eq('routine_id', routineId)
  if (fetchError) throw new RoutineServiceError('The routine was saved, but its steps could not be loaded.')
  const desiredIds = new Set(steps.flatMap(step => step.id ? [step.id] : []))
  const removeIds = (existing ?? []).map(row => row.id).filter(id => !desiredIds.has(id))
  if (removeIds.length) {
    const { error } = await api.from('routine_steps').delete().eq('user_id', userId).eq('routine_id', routineId).in('id', removeIds)
    if (error) throw new RoutineServiceError('The routine was saved, but removed steps could not be deleted.')
  }
  for (const step of steps) {
    const { id, ...values } = step
    const result = id
      ? await api.from('routine_steps').update(values).eq('id', id).eq('user_id', userId).eq('routine_id', routineId)
      : await api.from('routine_steps').insert({ ...values, user_id: userId, routine_id: routineId })
    if (result.error) throw new RoutineServiceError('The routine was saved, but a step could not be saved.')
  }
}

export async function createRoutine(input: RoutineInput, steps: RoutineStepInput[], expectedUserId?: string) {
  const api = client()
  const userId = await authenticatedUserId(expectedUserId)
  const { data: routine, error } = await api.from('routines').insert({ ...cleanRoutine(input), user_id: userId }).select('id').single()
  if (error || !routine) throw new RoutineServiceError('We could not create that routine. Please try again.')
  try { await saveSteps(routine.id, userId, steps) }
  catch (cause) {
    await api.from('routines').delete().eq('id', routine.id).eq('user_id', userId)
    throw cause
  }
}

export async function updateRoutine(routineId: string, input: RoutineInput, steps: RoutineStepInput[], expectedUserId?: string) {
  const api = client()
  const userId = await authenticatedUserId(expectedUserId)
  const { error } = await api.from('routines').update(cleanRoutine(input)).eq('id', routineId).eq('user_id', userId)
  if (error) throw new RoutineServiceError('We could not save that routine. Please try again.')
  await saveSteps(routineId, userId, steps)
}

export async function setRoutineArchived(routineId: string, archived: boolean, expectedUserId?: string) {
  const api = client(); const userId = await authenticatedUserId(expectedUserId)
  const { error } = await api.from('routines').update({ is_active: !archived }).eq('id', routineId).eq('user_id', userId)
  if (error) throw new RoutineServiceError(archived ? 'We could not archive this routine.' : 'We could not restore this routine.')
}

export async function reorderRoutines(routineIds: string[], expectedUserId?: string) {
  const api = client(); const userId = await authenticatedUserId(expectedUserId)
  for (const [sort_order, id] of routineIds.entries()) {
    const { error } = await api.from('routines').update({ sort_order }).eq('id', id).eq('user_id', userId).eq('is_active', true)
    if (error) throw new RoutineServiceError('We could not reorder your routines. Please try again.')
  }
}

export async function deleteRoutine(routineId: string, expectedUserId?: string) {
  const api = client(); const userId = await authenticatedUserId(expectedUserId)
  const { error } = await api.from('routines').delete().eq('id', routineId).eq('user_id', userId)
  if (error) throw new RoutineServiceError('We could not delete this routine. Please try again.')
}

export async function setRoutineStepCompleted(routineId: string, stepId: string, date: string, completed: boolean, expectedUserId?: string) {
  validDate(date)
  const api = client(); const userId = await authenticatedUserId(expectedUserId)
  if (completed) {
    const { data: existing, error: lookupError } = await api.from('routine_step_completions').select('id').eq('user_id', userId).eq('routine_id', routineId).eq('step_id', stepId).eq('occurrence_date', date).maybeSingle()
    if (lookupError) throw new RoutineServiceError('We could not update this routine step.')
    if (existing) return
    const { error } = await api.from('routine_step_completions').insert({ user_id: userId, routine_id: routineId, step_id: stepId, occurrence_date: date })
    if (error && error.code !== '23505') throw new RoutineServiceError('We could not update this routine step.')
  } else {
    const { error } = await api.from('routine_step_completions').delete().eq('user_id', userId).eq('routine_id', routineId).eq('step_id', stepId).eq('occurrence_date', date)
    if (error) throw new RoutineServiceError('We could not undo this routine step.')
  }
}
