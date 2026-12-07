import { supabase } from '../lib/supabase'
import { isValidDateKey, recurringTaskOccursOnDate, shiftDateKey } from './task-date'

interface TaskBase {
  id: string
  user_id: string
  title: string
  details: string | null
  scheduled_time: string | null
  sort_order: number
  created_at: string
  completed: boolean
  completed_at: string | null
}

export interface OneTimeTask extends TaskBase {
  taskType: 'one_time'
  task_date: string
  is_active: boolean
  updated_at: string
}

export interface RecurringTaskOccurrence extends TaskBase {
  taskType: 'recurring'
  occurrence_date: string
  recurrence_type: 'daily' | 'weekly'
  weekdays: number[]
  start_date: string
  end_date: string | null
  updated_at: string
}

export type Task = OneTimeTask | RecurringTaskOccurrence

export interface TaskInput {
  title: string
  details: string | null
  scheduled_time: string | null
}

export interface RecurringTaskInput extends TaskInput {
  recurrence_type: 'daily' | 'weekly'
  weekdays: number[]
  start_date: string
  end_date: string | null
}

type OneTimeTaskRow = Omit<OneTimeTask, 'taskType' | 'completed' | 'completed_at'>
type RecurringTaskRow = Omit<RecurringTaskOccurrence, 'taskType' | 'occurrence_date' | 'completed' | 'completed_at'>
const ONE_TIME_COLUMNS = 'id,user_id,task_date,title,details,scheduled_time,sort_order,is_active,created_at,updated_at'
const RECURRING_COLUMNS = 'id,user_id,title,details,scheduled_time,recurrence_type,weekdays,start_date,end_date,sort_order,created_at,updated_at'

export class TaskServiceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TaskServiceError'
  }
}

async function authenticatedUserId(expectedUserId?: string) {
  if (!supabase) throw new TaskServiceError('Task services are not configured. Check your Supabase setup.')
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) throw new TaskServiceError('Your session could not be verified. Please sign in again.')
  if (expectedUserId && data.user.id !== expectedUserId) {
    throw new TaskServiceError('Your account changed. Please retry this task action.')
  }
  return data.user.id
}

function requireClient() {
  if (!supabase) throw new TaskServiceError('Task services are not configured. Check your Supabase setup.')
  return supabase
}

function validateDate(date: string) {
  if (!isValidDateKey(date)) throw new TaskServiceError('Choose a valid calendar date.')
}

function validateInput(input: TaskInput) {
  const title = input.title.trim()
  const details = input.details?.trim() || null
  if (!title || title.length > 160 || (details?.length ?? 0) > 2000) {
    throw new TaskServiceError('Add a task title up to 160 characters and keep details under 2,000 characters.')
  }
  if (input.scheduled_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.scheduled_time)) {
    throw new TaskServiceError('Choose a valid local time.')
  }
  return { title, details, scheduled_time: input.scheduled_time || null }
}

function validateRecurringInput(input: RecurringTaskInput) {
  const values = validateInput(input)
  validateDate(input.start_date)
  if (input.end_date) {
    validateDate(input.end_date)
    if (input.end_date < input.start_date) throw new TaskServiceError('The end date must be on or after the start date.')
  }
  let weekdays: number[] = []
  if (input.recurrence_type === 'weekly') {
    weekdays = [...new Set(input.weekdays)].sort((a, b) => a - b)
    if (!weekdays.length || weekdays.some(day => !Number.isInteger(day) || day < 1 || day > 7)) {
      throw new TaskServiceError('Choose at least one valid weekday for a weekly task.')
    }
  } else if (input.recurrence_type !== 'daily') {
    throw new TaskServiceError('Choose a valid repeat schedule.')
  }
  return { ...values, recurrence_type: input.recurrence_type, weekdays, start_date: input.start_date, end_date: input.end_date }
}

function compareTasks(a: Task, b: Task) {
  const timeA = a.scheduled_time?.slice(0, 5) ?? '99:99'
  const timeB = b.scheduled_time?.slice(0, 5) ?? '99:99'
  return timeA.localeCompare(timeB) || a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at) || a.taskType.localeCompare(b.taskType)
}

export async function fetchTasksForDate(taskDate: string, expectedUserId?: string): Promise<Task[]> {
  const tasks = await fetchTasksForDateRange(taskDate, taskDate, expectedUserId)
  return tasks[taskDate] ?? []
}

export async function fetchTasksForDateRange(from: string, to: string, expectedUserId?: string): Promise<Record<string, Task[]>> {
  validateDate(from); validateDate(to)
  if (from > to) throw new TaskServiceError('Choose a valid task date range.')
  const dates: string[] = []
  for (let date = from; date && date <= to; date = shiftDateKey(date, 1)) dates.push(date)
  if (!dates.length || dates.length > 45) throw new TaskServiceError('Load no more than 45 planner dates at a time.')
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  const [oneTimeResult, recurringResult] = await Promise.all([
    client.from('daily_tasks').select(ONE_TIME_COLUMNS)
      .eq('user_id', userId).gte('task_date', from).lte('task_date', to).eq('is_active', true)
      .order('task_date', { ascending: true }).order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
    client.from('recurring_tasks').select(RECURRING_COLUMNS)
      .eq('user_id', userId).lte('start_date', to)
      .or(`end_date.is.null,end_date.gte.${from}`)
      .order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
  ])
  if (oneTimeResult.error || recurringResult.error) throw new TaskServiceError('We could not load your tasks. Please try again.')

  const oneTimeRows = (oneTimeResult.data ?? []) as OneTimeTaskRow[]
  const recurringRows = (recurringResult.data ?? []) as RecurringTaskRow[]
  const recurringIds = recurringRows.map(task => task.id)
  const recurringSkips = recurringRows.length
    ? await client.from('recurring_task_skips').select('recurring_task_id,occurrence_date')
      .eq('user_id', userId).gte('occurrence_date', from).lte('occurrence_date', to).in('recurring_task_id', recurringIds)
    : { data: [], error: null }
  if (recurringSkips.error) throw new TaskServiceError('We could not load task availability. Please try again.')
  const skippedKeys = new Set((recurringSkips.data ?? []).map(item => `${item.recurring_task_id}:${item.occurrence_date}`))
  const oneTimeCompletions = oneTimeRows.length
    ? await client.from('task_completions').select('task_id,completed_at').eq('user_id', userId).in('task_id', oneTimeRows.map(task => task.id))
    : { data: [], error: null }
  const recurringCompletions = recurringRows.length
    ? await client.from('recurring_task_completions').select('recurring_task_id,occurrence_date,completed_at')
      .eq('user_id', userId).gte('occurrence_date', from).lte('occurrence_date', to).in('recurring_task_id', recurringIds)
    : { data: [], error: null }
  if (oneTimeCompletions.error || recurringCompletions.error) throw new TaskServiceError('We could not load task completion status. Please try again.')

  const oneTimeDone = new Map((oneTimeCompletions.data ?? []).map(item => [item.task_id, item.completed_at]))
  const recurringDone = new Map((recurringCompletions.data ?? []).map(item => [`${item.recurring_task_id}:${item.occurrence_date}`, item.completed_at]))
  return Object.fromEntries(dates.map(taskDate => {
    const oneTimeTasks: OneTimeTask[] = oneTimeRows.filter(task => task.task_date === taskDate).map(task => ({
      ...task, taskType: 'one_time', completed: oneTimeDone.has(task.id), completed_at: oneTimeDone.get(task.id) ?? null,
    }))
    const recurringTasks: RecurringTaskOccurrence[] = recurringRows.filter(task => recurringTaskOccursOnDate(task, taskDate) && !skippedKeys.has(`${task.id}:${taskDate}`)).map(task => {
      const key = `${task.id}:${taskDate}`
      return { ...task, taskType: 'recurring', occurrence_date: taskDate, completed: recurringDone.has(key), completed_at: recurringDone.get(key) ?? null }
    })
    return [taskDate, [...oneTimeTasks, ...recurringTasks].sort(compareTasks)]
  }))
}

async function nextSortOrder(userId: string, taskDate: string) {
  const client = requireClient()
  const [oneTime, recurring] = await Promise.all([
    client.from('daily_tasks').select('sort_order').eq('user_id', userId).eq('task_date', taskDate).eq('is_active', true).order('sort_order', { ascending: false }).limit(1).maybeSingle(),
    client.from('recurring_tasks').select('sort_order').eq('user_id', userId).lte('start_date', taskDate).or(`end_date.is.null,end_date.gte.${taskDate}`).order('sort_order', { ascending: false }).limit(1).maybeSingle(),
  ])
  if (oneTime.error || recurring.error) throw new TaskServiceError('We could not prepare the new task. Please try again.')
  return Math.max(oneTime.data?.sort_order ?? -1, recurring.data?.sort_order ?? -1) + 1
}

export async function createTask(taskDate: string, input: TaskInput, expectedUserId?: string) {
  validateDate(taskDate)
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  const values = validateInput(input)
  const sortOrder = await nextSortOrder(userId, taskDate)
  const { error } = await client.from('daily_tasks').insert({ ...values, user_id: userId, task_date: taskDate, sort_order: sortOrder })
  if (error) throw new TaskServiceError('We could not add that task. Please try again.')
}

export async function createRecurringTask(input: RecurringTaskInput, expectedUserId?: string) {
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  const values = validateRecurringInput(input)
  const sortOrder = await nextSortOrder(userId, values.start_date)
  const { error } = await client.from('recurring_tasks').insert({ ...values, user_id: userId, sort_order: sortOrder })
  if (error) throw new TaskServiceError('We could not add this repeating task. Please try again.')
}

export async function updateTask(task: OneTimeTask, input: TaskInput, expectedUserId?: string) {
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  const { error } = await client.from('daily_tasks').update(validateInput(input)).eq('id', task.id).eq('user_id', userId)
  if (error) throw new TaskServiceError('We could not save that task. Please try again.')
}

export async function updateRecurringTask(task: RecurringTaskOccurrence, input: RecurringTaskInput, expectedUserId?: string) {
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  const { error } = await client.from('recurring_tasks').update(validateRecurringInput(input)).eq('id', task.id).eq('user_id', userId)
  if (error) throw new TaskServiceError('We could not save this repeating task. Please try again.')
}

export async function stopRecurringTask(task: RecurringTaskOccurrence, endDate: string, expectedUserId?: string) {
  validateDate(endDate)
  if (endDate < task.start_date) throw new TaskServiceError('The stop date must be on or after this task’s start date.')
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  const { error } = await client.from('recurring_tasks').update({ end_date: endDate }).eq('id', task.id).eq('user_id', userId)
  if (error) throw new TaskServiceError('We could not stop this repeating task. Please try again.')
}

export async function deleteTask(task: OneTimeTask, expectedUserId?: string) {
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  const { error } = await client.from('daily_tasks').delete().eq('id', task.id).eq('user_id', userId)
  if (error) throw new TaskServiceError('We could not delete that task. Please try again.')
}

export async function deleteRecurringTask(task: RecurringTaskOccurrence, expectedUserId?: string) {
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  const { error } = await client.from('recurring_tasks').delete().eq('id', task.id).eq('user_id', userId)
  if (error) throw new TaskServiceError('We could not delete this repeating task. Please try again.')
}

export async function skipRecurringTaskOccurrence(task: RecurringTaskOccurrence, expectedUserId?: string) {
  validateDate(task.occurrence_date)
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  const { error: skipError } = await client.from('recurring_task_skips').insert({
    user_id: userId, recurring_task_id: task.id, occurrence_date: task.occurrence_date,
  })
  if (skipError && skipError.code !== '23505') throw new TaskServiceError('We could not remove this occurrence. Please try again.')
  const { error: completionError } = await client.from('recurring_task_completions').delete()
    .eq('user_id', userId).eq('recurring_task_id', task.id).eq('occurrence_date', task.occurrence_date)
  if (completionError) {
    // Roll back a newly added skip so a failed completion cleanup does not hide a partially changed occurrence.
    if (!skipError) await client.from('recurring_task_skips').delete()
      .eq('user_id', userId).eq('recurring_task_id', task.id).eq('occurrence_date', task.occurrence_date)
    throw new TaskServiceError('We could not remove this occurrence. Please try again.')
  }
}

export async function restoreRecurringTaskOccurrence(task: RecurringTaskOccurrence, expectedUserId?: string) {
  validateDate(task.occurrence_date)
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  const { error } = await client.from('recurring_task_skips').delete()
    .eq('user_id', userId).eq('recurring_task_id', task.id).eq('occurrence_date', task.occurrence_date)
  if (error) throw new TaskServiceError('We could not restore this occurrence. Please try again.')
}

export async function setTaskCompleted(task: Task, completed: boolean, expectedUserId?: string) {
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  if (task.taskType === 'one_time') {
    if (completed) {
      const { error } = await client.from('task_completions').insert({ user_id: userId, task_id: task.id })
      if (error && error.code !== '23505') throw new TaskServiceError('We could not complete that task. Please try again.')
      return
    }
    const { error } = await client.from('task_completions').delete().eq('user_id', userId).eq('task_id', task.id)
    if (error) throw new TaskServiceError('We could not update that task. Please try again.')
    return
  }

  if (completed) {
    const { error } = await client.from('recurring_task_completions').insert({ user_id: userId, recurring_task_id: task.id, occurrence_date: task.occurrence_date })
    if (error && error.code !== '23505') throw new TaskServiceError('We could not complete this occurrence. Please try again.')
    return
  }
  const { error } = await client.from('recurring_task_completions').delete()
    .eq('user_id', userId).eq('recurring_task_id', task.id).eq('occurrence_date', task.occurrence_date)
  if (error) throw new TaskServiceError('We could not update this occurrence. Please try again.')
}

export async function reorderTasks(tasks: Task[], expectedUserId?: string) {
  const client = requireClient()
  const userId = await authenticatedUserId(expectedUserId)
  for (const [sortOrder, task] of tasks.entries()) {
    const table = task.taskType === 'one_time' ? 'daily_tasks' : 'recurring_tasks'
    const { error } = await client.from(table).update({ sort_order: sortOrder }).eq('id', task.id).eq('user_id', userId)
    if (error) throw new TaskServiceError('We could not save the new task order. Please try again.')
  }
}
