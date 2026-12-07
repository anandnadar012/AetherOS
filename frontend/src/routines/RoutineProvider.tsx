import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { shiftDateKey } from '../tasks/task-date'
import { RoutineContext, type RoutineDateState, type RoutineHistoryState } from './routine-context'
import { RoutineSessionScope } from './routine-logic'
import { createRoutine, deleteRoutine, fetchRoutineHistory, fetchRoutinesForDate, fetchRoutinesForDateRange, reorderRoutines, RoutineServiceError, setRoutineArchived, setRoutineStepCompleted, updateRoutine, type RoutineInput, type RoutineOccurrence, type RoutineStepInput } from './routine-service'

const emptyDate: RoutineDateState = { routines: [], loading: false, loaded: false, error: null }
const emptyHistory: RoutineHistoryState = { items: [], loading: false, loaded: false, error: null }

export function RoutineProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null)
  const [dateStates, setDateStates] = useState<Record<string, RoutineDateState>>({})
  const [historyStates, setHistoryStates] = useState<Record<string, RoutineHistoryState>>({})
  const scope = useRef(new RoutineSessionScope())
  const revision = useRef(0)
  const dateRequests = useRef(new Map<string, Promise<void>>())
  const historyRequests = useRef(new Map<string, Promise<void>>())
  const rangeRequests = useRef(new Map<string, Promise<void>>())

  useEffect(() => {
    if (!supabase) return
    let alive = true
    const scopeForEffect = scope.current
    const dateRequestsForEffect = dateRequests.current
    const historyRequestsForEffect = historyRequests.current
    const rangeRequestsForEffect = rangeRequests.current
    const applyUser = (next: string | null) => {
      if (!alive || !scopeForEffect.switchUser(next)) return
      dateRequests.current.clear(); historyRequests.current.clear()
      rangeRequests.current.clear()
      setDateStates({}); setHistoryStates({}); setUserId(next)
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { revision.current++; applyUser(session?.user.id ?? null) })
    const initial = revision.current
    void supabase.auth.getSession().then(({ data, error }) => { if (alive && revision.current === initial) applyUser(error ? null : data.session?.user.id ?? null) }).catch(() => { if (alive && revision.current === initial) applyUser(null) })
    return () => { alive = false; scopeForEffect.switchUser(null); subscription.unsubscribe(); dateRequestsForEffect.clear(); historyRequestsForEffect.clear(); rangeRequestsForEffect.clear() }
  }, [])

  const loadRange = useCallback(async (from: string, to: string, force = false) => {
    const owner = scope.current.userId
    if (!owner || !from || !to || from > to) return
    const dates: string[] = []
    for (let date = from; date && date <= to; date = shiftDateKey(date, 1)) dates.push(date)
    if (!dates.length || dates.length > 45) return
    const key = `${owner}:${from}:${to}`; const generation = scope.current.generation
    if (!force && dates.every(date => dateStates[scope.current.key(owner, date)]?.loaded)) return
    const pending = rangeRequests.current.get(key)
    if (pending && !force) return pending
    if (pending && force) await pending.catch(() => undefined)
    if (!scope.current.isCurrent(owner, generation)) return
    setDateStates(current => ({ ...current, ...Object.fromEntries(dates.map(date => { const stateKey = scope.current.key(owner, date); return [stateKey, { ...(current[stateKey] ?? emptyDate), loading: true, error: null }] })) }))
    const request = fetchRoutinesForDateRange(from, to, owner).then(result => {
      if (!scope.current.isCurrent(owner, generation)) return
      setDateStates(current => ({ ...current, ...Object.fromEntries(dates.map(date => [scope.current.key(owner, date), { routines: result[date] ?? [], loading: false, loaded: true, error: null }])) }))
    }).catch(error => {
      if (scope.current.isCurrent(owner, generation)) {
        const message = error instanceof RoutineServiceError ? error.message : 'We could not load your planner dates.'
        setDateStates(current => ({ ...current, ...Object.fromEntries(dates.map(date => { const stateKey = scope.current.key(owner, date); return [stateKey, { ...(current[stateKey] ?? emptyDate), loading: false, loaded: true, error: message }] })) }))
      }
    }).finally(() => { if (rangeRequests.current.get(key) === request) rangeRequests.current.delete(key) })
    rangeRequests.current.set(key, request)
    return request
  }, [dateStates])

  const loadDate = useCallback(async (date: string, force = false) => {
    const owner = scope.current.userId
    if (!owner || !date) return
    const key = scope.current.key(owner, date); const generation = scope.current.generation
    if (!force && dateStates[key]?.loaded) return
    const pending = dateRequests.current.get(key)
    if (pending && !force) return pending
    if (pending && force) await pending.catch(() => undefined)
    if (!scope.current.isCurrent(owner, generation)) return
    setDateStates(current => ({ ...current, [key]: { ...(current[key] ?? emptyDate), loading: true, error: null } }))
    const request = fetchRoutinesForDate(date, owner).then(routines => {
      if (scope.current.isCurrent(owner, generation)) setDateStates(current => ({ ...current, [key]: { routines, loading: false, loaded: true, error: null } }))
    }).catch(error => {
      if (scope.current.isCurrent(owner, generation)) setDateStates(current => ({ ...current, [key]: { ...(current[key] ?? emptyDate), loading: false, loaded: true, error: error instanceof RoutineServiceError ? error.message : 'We could not load your routines.' } }))
    }).finally(() => { if (dateRequests.current.get(key) === request) dateRequests.current.delete(key) })
    dateRequests.current.set(key, request)
    return request
  }, [dateStates])

  const loadHistory = useCallback(async (from: string, to: string, force = false) => {
    const owner = scope.current.userId
    if (!owner || !from || !to) return
    const key = `${owner}:${from}:${to}`; const generation = scope.current.generation
    if (!force && historyStates[key]?.loaded) return
    const pending = historyRequests.current.get(key)
    if (pending && !force) return pending
    if (pending && force) await pending.catch(() => undefined)
    if (!scope.current.isCurrent(owner, generation)) return
    setHistoryStates(current => ({ ...current, [key]: { ...(current[key] ?? emptyHistory), loading: true, error: null } }))
    const request = fetchRoutineHistory(from, to, owner).then(items => {
      if (scope.current.isCurrent(owner, generation)) setHistoryStates(current => ({ ...current, [key]: { items, loading: false, loaded: true, error: null } }))
    }).catch(error => {
      if (scope.current.isCurrent(owner, generation)) setHistoryStates(current => ({ ...current, [key]: { ...(current[key] ?? emptyHistory), loading: false, loaded: true, error: error instanceof RoutineServiceError ? error.message : 'We could not load routine history.' } }))
    }).finally(() => { if (historyRequests.current.get(key) === request) historyRequests.current.delete(key) })
    historyRequests.current.set(key, request)
    return request
  }, [historyStates])

  const refreshUser = useCallback(async (owner: string, generation: number, date?: string) => {
    if (!scope.current.isCurrent(owner, generation)) return
    scope.current.invalidate()
    const refreshGeneration = scope.current.generation
    for (const key of dateRequests.current.keys()) if (key.startsWith(`${owner}:`)) dateRequests.current.delete(key)
    for (const key of rangeRequests.current.keys()) if (key.startsWith(`${owner}:`)) rangeRequests.current.delete(key)
    setDateStates(current => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(`${owner}:`))))
    setHistoryStates(current => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(`${owner}:`))))
    if (date && scope.current.isCurrent(owner, refreshGeneration)) await loadDate(date, true)
  }, [loadDate])

  const mutate = useCallback(async (action: (owner: string) => Promise<void>, date?: string) => {
    const owner = scope.current.userId; const generation = scope.current.generation
    if (!owner) throw new RoutineServiceError('Your session could not be verified. Please sign in again.')
    await action(owner)
    await refreshUser(owner, generation, date)
  }, [refreshUser])
  const create = useCallback((input: RoutineInput, steps: RoutineStepInput[]) => mutate(owner => createRoutine(input, steps, owner)), [mutate])
  const update = useCallback((id: string, input: RoutineInput, steps: RoutineStepInput[]) => mutate(owner => updateRoutine(id, input, steps, owner)), [mutate])
  const archive = useCallback((id: string, archived: boolean) => mutate(owner => setRoutineArchived(id, archived, owner)), [mutate])
  const reorder = useCallback((routines: RoutineOccurrence[]) => mutate(owner => reorderRoutines(routines.map(routine => routine.id), owner)), [mutate])
  const remove = useCallback((id: string) => mutate(owner => deleteRoutine(id, owner)), [mutate])
  const setStepCompleted = useCallback((routineId: string, stepId: string, date: string, completed: boolean) => mutate(owner => setRoutineStepCompleted(routineId, stepId, date, completed, owner)), [mutate])
  const stateForDate = useCallback((date: string) => userId ? dateStates[scope.current.key(userId, date)] ?? emptyDate : emptyDate, [dateStates, userId])
  const historyForRange = useCallback((from: string, to: string) => userId ? historyStates[`${userId}:${from}:${to}`] ?? emptyHistory : emptyHistory, [historyStates, userId])
  const value = useMemo(() => ({ userId, stateForDate, loadDate, loadRange, historyForRange, loadHistory, create, update, archive, reorder, remove, setStepCompleted }), [userId, stateForDate, loadDate, loadRange, historyForRange, loadHistory, create, update, archive, reorder, remove, setStepCompleted])
  return <RoutineContext.Provider value={value}>{children}</RoutineContext.Provider>
}

