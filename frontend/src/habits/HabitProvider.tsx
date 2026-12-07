import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { HabitContext, type HabitContextValue } from './habit-context'
import { HabitSessionScope } from './habit-session-scope'
import { setHabitArchived, createHabit as createHabitRecord, fetchHabits, fetchHabitLogs, HabitServiceError, saveHabitLog, undoHabitCompletion, updateHabit as updateHabitRecord, type Habit, type HabitLog } from './habit-service'

type LogRangeState = { logs: HabitLog[]; loading: boolean; loaded: boolean; error: string | null }
const emptyRange: LogRangeState = { logs: [], loading: false, loaded: false, error: null }

export function HabitProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null)
  const [habits, setHabits] = useState<Habit[]>([])
  const [habitsLoading, setHabitsLoading] = useState(false)
  const [habitsLoaded, setHabitsLoaded] = useState(false)
  const [habitsError, setHabitsError] = useState<string | null>(null)
  const [rangeStates, setRangeStates] = useState<Record<string, LogRangeState>>({})
  const loadedRanges = useRef(new Set<string>())
  const userRef = useRef<string | null>(null)
  const sessionScope = useRef(new HabitSessionScope())
  const authRevision = useRef(0)
  const habitRequest = useRef<Promise<Habit[]> | null>(null)
  const rangeRequests = useRef(new Map<string, Promise<void>>())
  const rangeSpecs = useRef(new Map<string, { from: string; to: string }[]>())

  useEffect(() => {
    if (!supabase) return
    let alive = true
    const sessionScopeForEffect = sessionScope.current
    const rangeRequestsForEffect = rangeRequests.current
    const rangeSpecsForEffect = rangeSpecs.current
    const loadedRangesForEffect = loadedRanges.current
    const applyUser = (nextUserId: string | null) => {
      if (!alive || !sessionScope.current.switchUser(nextUserId)) return
      userRef.current = nextUserId
      habitRequest.current = null
      rangeRequests.current.clear()
      rangeSpecs.current.clear()
      loadedRangesForEffect.clear()
      setUserId(nextUserId)
      setHabits([])
      setHabitsLoading(false)
      setHabitsLoaded(false)
      setHabitsError(null)
      setRangeStates({})
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      authRevision.current += 1
      applyUser(session?.user.id ?? null)
    })
    const revision = authRevision.current
    void supabase.auth.getSession().then(({ data, error }) => {
      if (alive && authRevision.current === revision) applyUser(error ? null : data.session?.user.id ?? null)
    }).catch(() => { if (alive && authRevision.current === revision) applyUser(null) })
    return () => {
      alive = false
      sessionScopeForEffect.switchUser(null)
      userRef.current = null
      subscription.unsubscribe()
      rangeRequestsForEffect.clear()
      rangeSpecsForEffect.clear()
      loadedRangesForEffect.clear()
    }
  }, [])

  const refreshHabits = useCallback(async (expectedUserId?: string) => {
    const currentId = userRef.current
    const requestGeneration = sessionScope.current.generation
    if (!currentId) return []
    if (expectedUserId && expectedUserId !== currentId) throw new HabitServiceError('Your account changed. Please retry this habit action.')
    if (habitRequest.current) return habitRequest.current
    setHabitsLoading(true)
    setHabitsError(null)
    const request = fetchHabits(true, currentId).then(data => {
      if (sessionScope.current.isCurrent(currentId, requestGeneration)) {
        setHabits(data)
        setHabitsLoaded(true)
      }
      return data
    }).catch(error => {
      if (sessionScope.current.isCurrent(currentId, requestGeneration)) {
        setHabitsError(error instanceof HabitServiceError ? error.message : 'We could not load your habits. Please try again.')
        setHabitsLoaded(true)
      }
      throw error
    }).finally(() => {
      if (sessionScope.current.isCurrent(currentId, requestGeneration)) setHabitsLoading(false)
      if (habitRequest.current === request) habitRequest.current = null
    })
    habitRequest.current = request
    return request
  }, [])

  const loadLogs = useCallback(async (from: string, to: string, force = false) => {
    const currentId = userRef.current
    const requestGeneration = sessionScope.current.generation
    if (!currentId) return
    const key = `${currentId}:${from}:${to}`
    const specs = rangeSpecs.current.get(currentId) ?? []
    if (!specs.some(item => item.from === from && item.to === to)) rangeSpecs.current.set(currentId, [...specs, { from, to }])
    if (!force && loadedRanges.current.has(key)) return
    const pending = rangeRequests.current.get(key)
    if (pending && !force) return pending
    if (pending && force) await pending.catch(() => undefined)
    if (!sessionScope.current.isCurrent(currentId, requestGeneration)) return
    setRangeStates(current => ({ ...current, [key]: { ...(current[key] ?? emptyRange), loading: true, error: null } }))
    const request = fetchHabitLogs(from, to, currentId).then(data => {
      if (!sessionScope.current.isCurrent(currentId, requestGeneration)) return
      loadedRanges.current.add(key)
      setRangeStates(current => ({ ...current, [key]: { logs: data, loading: false, loaded: true, error: null } }))
    }).catch(error => {
      loadedRanges.current.delete(key)
      if (sessionScope.current.isCurrent(currentId, requestGeneration)) {
        setRangeStates(current => ({ ...current, [key]: { ...(current[key] ?? emptyRange), loading: false, error: error instanceof HabitServiceError ? error.message : 'We could not load your habit history. Please try again.' } }))
      }
      throw error
    }).finally(() => { if (rangeRequests.current.get(key) === request) rangeRequests.current.delete(key) })
    rangeRequests.current.set(key, request)
    return request
  }, [])

  const mutate = useCallback(async (operation: (ownerId: string) => Promise<void>) => {
    const ownerId = userRef.current
    const requestGeneration = sessionScope.current.generation
    if (!ownerId) throw new HabitServiceError('Your session could not be verified. Please sign in again.')
    await operation(ownerId)
    if (!sessionScope.current.isCurrent(ownerId, requestGeneration)) return
    setHabitsLoaded(false)
    setRangeStates(current => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(`${ownerId}:`))))
    for (const key of loadedRanges.current) if (key.startsWith(`${ownerId}:`)) loadedRanges.current.delete(key)
    rangeRequests.current.clear()
    await refreshHabits(ownerId)
    const specs = rangeSpecs.current.get(ownerId) ?? []
    await Promise.all(specs.map(spec => loadLogs(spec.from, spec.to, true).catch(() => undefined)))
  }, [loadLogs, refreshHabits])

  const create = useCallback((input: Parameters<typeof createHabitRecord>[0]) => mutate(ownerId => createHabitRecord(input, ownerId)), [mutate])
  const update = useCallback((habitId: string, input: Parameters<typeof updateHabitRecord>[1]) => mutate(ownerId => updateHabitRecord(habitId, input, ownerId)), [mutate])
  const archive = useCallback((habitId: string, archived: boolean) => mutate(ownerId => setHabitArchived(habitId, archived, ownerId)), [mutate])
  const saveLog = useCallback((habitId: string, date: string, input: Parameters<typeof saveHabitLog>[2]) => mutate(ownerId => saveHabitLog(habitId, date, input, ownerId)), [mutate])
  const undoLog = useCallback((habitId: string, date: string) => mutate(ownerId => undoHabitCompletion(habitId, date, ownerId)), [mutate])

  const logsForRange = useCallback((from: string, to: string) => {
    if (!userId) return []
    return rangeStates[`${userId}:${from}:${to}`]?.logs ?? []
  }, [rangeStates, userId])
  const logsLoadingForRange = useCallback((from: string, to: string) => !!userId && (rangeStates[`${userId}:${from}:${to}`]?.loading ?? false), [rangeStates, userId])
  const logsLoadedForRange = useCallback((from: string, to: string) => !!userId && (rangeStates[`${userId}:${from}:${to}`]?.loaded ?? false), [rangeStates, userId])
  const logsErrorForRange = useCallback((from: string, to: string) => userId ? rangeStates[`${userId}:${from}:${to}`]?.error ?? null : null, [rangeStates, userId])

  const value = useMemo<HabitContextValue>(() => ({ userId, habits, habitsLoading, habitsLoaded, habitsError, refreshHabits, logsForRange, loadLogs, logsLoadingForRange, logsLoadedForRange, logsErrorForRange, createHabit: create, updateHabit: update, archiveHabit: archive, saveLog, undoLog }), [userId, habits, habitsLoading, habitsLoaded, habitsError, refreshHabits, logsForRange, loadLogs, logsLoadingForRange, logsLoadedForRange, logsErrorForRange, create, update, archive, saveLog, undoLog])
  return <HabitContext.Provider value={value}>{children}</HabitContext.Provider>
}
