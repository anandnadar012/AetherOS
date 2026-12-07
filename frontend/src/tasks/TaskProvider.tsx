import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { TaskContext, type TaskListState } from './task-context'
import { shiftDateKey } from './task-date'
import { createRecurringTask, createTask, deleteRecurringTask, deleteTask, fetchTasksForDate, fetchTasksForDateRange, reorderTasks, setTaskCompleted, skipRecurringTaskOccurrence, restoreRecurringTaskOccurrence, stopRecurringTask, TaskServiceError, updateRecurringTask, updateTask, type OneTimeTask, type RecurringTaskInput, type RecurringTaskOccurrence, type Task, type TaskInput } from './task-service'
import { TaskSessionScope } from './task-session-scope'

const emptyState: TaskListState = { tasks: [], loading: false, error: null, loaded: false }

export function TaskProvider({ children }: { children: ReactNode }) {
  const [states, setStates] = useState<Record<string, TaskListState>>({})
  const [authUserId, setAuthUserId] = useState<string | null>(null)
  const sessionScope = useRef(new TaskSessionScope<Task[]>())
  const authEventRevision = useRef(0)
  const inFlight = useRef(new Map<string, Promise<void>>())
  const rangeRequests = useRef(new Map<string, Promise<void>>())

  useEffect(() => {
    if (!supabase) return
    let active = true
    const taskCache = sessionScope.current
    const pendingRequests = inFlight.current
    const pendingRangeRequests = rangeRequests.current
    const applyUserId = (nextUserId: string | null) => {
      if (!active || !taskCache.switchUser(nextUserId)) return
      // Change the ref synchronously so a render cannot read the previous user's cache.
      pendingRequests.clear()
      pendingRangeRequests.clear()
      setStates({})
      setAuthUserId(nextUserId)
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventRevision.current += 1
      applyUserId(session?.user.id ?? null)
    })
    const initialRevision = authEventRevision.current
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active || authEventRevision.current !== initialRevision) return
      applyUserId(error ? null : data.session?.user.id ?? null)
    }).catch(() => {
      if (active && authEventRevision.current === initialRevision) applyUserId(null)
    })

    return () => {
      active = false
      taskCache.switchUser(null)
      subscription.unsubscribe()
      pendingRequests.clear()
      pendingRangeRequests.clear()
    }
  }, [])

  const loadRange = useCallback(async (from: string, to: string, force = false) => {
    const userId = sessionScope.current.userId
    if (!userId || !from || !to || from > to) return
    const rangeKey = `${userId}:${from}:${to}`
    const generation = sessionScope.current.generation
    const dates: string[] = []
    for (let date = from; date && date <= to; date = shiftDateKey(date, 1)) dates.push(date)
    if (dates.length > 45) return
    if (!force && dates.every(date => sessionScope.current.has(userId, date))) {
      setStates(current => ({ ...current, ...Object.fromEntries(dates.map(date => [sessionScope.current.key(userId, date), { tasks: sessionScope.current.get(userId, date) ?? [], loading: false, error: null, loaded: true }])) }))
      return
    }
    const pending = rangeRequests.current.get(rangeKey)
    if (pending && !force) return pending
    if (pending && force) await pending.catch(() => undefined)
    if (!sessionScope.current.isCurrent(userId, generation)) return
    setStates(current => ({ ...current, ...Object.fromEntries(dates.map(date => { const key = sessionScope.current.key(userId, date); return [key, { ...(current[key] ?? emptyState), loading: true, error: null }] })) }))
    const request = Promise.resolve().then(async () => {
      try {
        const result = await fetchTasksForDateRange(from, to, userId)
        if (!sessionScope.current.isCurrent(userId, generation)) return
        for (const date of dates) sessionScope.current.set(userId, date, result[date] ?? [])
        setStates(current => ({ ...current, ...Object.fromEntries(dates.map(date => [sessionScope.current.key(userId, date), { tasks: result[date] ?? [], loading: false, error: null, loaded: true }])) }))
      } catch (error) {
        if (sessionScope.current.isCurrent(userId, generation)) {
          const message = error instanceof TaskServiceError ? error.message : 'We could not load your planner dates. Please try again.'
          setStates(current => ({ ...current, ...Object.fromEntries(dates.map(date => { const key = sessionScope.current.key(userId, date); return [key, { ...(current[key] ?? emptyState), loading: false, error: message, loaded: false }] })) }))
        }
      } finally { if (rangeRequests.current.get(rangeKey) === request) rangeRequests.current.delete(rangeKey) }
    })
    rangeRequests.current.set(rangeKey, request)
    return request
  }, [])

  const loadDate = useCallback(async (date: string, force = false) => {
    const userId = sessionScope.current.userId
    if (!userId || !date) return
    const requestKey = sessionScope.current.key(userId, date)
    const requestGeneration = sessionScope.current.generation
    if (!force && sessionScope.current.has(userId, date)) {
      setStates(current => ({ ...current, [requestKey]: { tasks: sessionScope.current.get(userId, date) ?? [], loading: false, error: null, loaded: true } }))
      return
    }
    const pending = inFlight.current.get(requestKey)
    if (pending && !force) return pending
    if (pending && force) await pending.catch(() => undefined)
    if (!sessionScope.current.isCurrent(userId, requestGeneration)) return
    setStates(current => ({ ...current, [requestKey]: { ...(current[requestKey] ?? emptyState), loading: true, error: null } }))

    const request = Promise.resolve().then(async () => {
      try {
        const tasks = await fetchTasksForDate(date, userId)
        if (!sessionScope.current.isCurrent(userId, requestGeneration)) return
        sessionScope.current.set(userId, date, tasks)
        setStates(current => ({ ...current, [requestKey]: { tasks, loading: false, error: null, loaded: true } }))
      } catch (error) {
        if (!sessionScope.current.isCurrent(userId, requestGeneration)) throw error
        const message = error instanceof TaskServiceError ? error.message : 'We could not load your tasks. Please try again.'
        setStates(current => ({ ...current, [requestKey]: { ...(current[requestKey] ?? emptyState), loading: false, error: message, loaded: false } }))
        throw new TaskServiceError(message)
      } finally {
        if (inFlight.current.get(requestKey) === request) inFlight.current.delete(requestKey)
      }
    })
    inFlight.current.set(requestKey, request)
    return request
  }, [])

  const mutate = useCallback(async (date: string, operation: (userId: string) => Promise<void>) => {
    const userId = sessionScope.current.userId
    const requestGeneration = sessionScope.current.generation
    if (!userId) throw new TaskServiceError('Your session could not be verified. Please sign in again.')
    const requestKey = sessionScope.current.key(userId, date)
    try {
      await operation(userId)
      if (!sessionScope.current.isCurrent(userId, requestGeneration)) return
      sessionScope.current.invalidate()
      const prefix = `${userId}:`
      sessionScope.current.deleteUser(userId)
      inFlight.current.clear()
      rangeRequests.current.clear()
      setStates(current => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(prefix))))
      await loadDate(date, true)
    } catch (error) {
      if (sessionScope.current.isCurrent(userId, requestGeneration)) {
        const message = error instanceof TaskServiceError ? error.message : 'We could not save your task. Please try again.'
        setStates(current => ({ ...current, [requestKey]: { ...(current[requestKey] ?? emptyState), error: message } }))
      }
      throw error instanceof TaskServiceError ? error : new TaskServiceError('We could not save your task. Please try again.')
    }
  }, [loadDate])

  const createOneTime = useCallback((date: string, input: TaskInput) => mutate(date, userId => createTask(date, input, userId)), [mutate])
  const createRecurring = useCallback((date: string, input: RecurringTaskInput) => mutate(date, userId => createRecurringTask(input, userId)), [mutate])
  const updateOneTime = useCallback((date: string, task: OneTimeTask, input: TaskInput) => mutate(date, userId => updateTask(task, input, userId)), [mutate])
  const updateRecurring = useCallback((date: string, task: RecurringTaskOccurrence, input: RecurringTaskInput) => mutate(date, userId => updateRecurringTask(task, input, userId)), [mutate])
  const removeOneTime = useCallback((task: OneTimeTask) => mutate(task.task_date, userId => deleteTask(task, userId)), [mutate])
  const removeRecurring = useCallback((date: string, task: RecurringTaskOccurrence) => mutate(date, userId => deleteRecurringTask(task, userId)), [mutate])
  const skipRecurring = useCallback((date: string, task: RecurringTaskOccurrence) => mutate(date, userId => skipRecurringTaskOccurrence(task, userId)), [mutate])
  const restoreRecurring = useCallback((date: string, task: RecurringTaskOccurrence) => mutate(date, userId => restoreRecurringTaskOccurrence(task, userId)), [mutate])
  const stopRecurring = useCallback((date: string, task: RecurringTaskOccurrence, endDate: string) => mutate(date, userId => stopRecurringTask(task, endDate, userId)), [mutate])
  const setCompleted = useCallback((task: Task, completed: boolean) => {
    const date = task.taskType === 'one_time' ? task.task_date : task.occurrence_date
    return mutate(date, userId => setTaskCompleted(task, completed, userId))
  }, [mutate])
  const reorder = useCallback((date: string, tasks: Task[]) => mutate(date, userId => reorderTasks(tasks, userId)), [mutate])
  const stateForDate = useCallback((date: string) => {
    const userId = sessionScope.current.userId
    return userId ? states[sessionScope.current.key(userId, date)] ?? emptyState : emptyState
  }, [states])
  const value = useMemo(() => ({ userId: authUserId, stateForDate, loadDate, loadRange, createOneTime, createRecurring, updateOneTime, updateRecurring, removeOneTime, removeRecurring, skipRecurring, restoreRecurring, stopRecurring, setCompleted, reorder }), [authUserId, stateForDate, loadDate, loadRange, createOneTime, createRecurring, updateOneTime, updateRecurring, removeOneTime, removeRecurring, skipRecurring, restoreRecurring, stopRecurring, setCompleted, reorder])

  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>
}

export type { Task }
