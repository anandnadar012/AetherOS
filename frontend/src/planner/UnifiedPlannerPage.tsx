import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, Check, Leaf, ListChecks, Plus, Repeat2, Sun, X } from 'lucide-react'
import { useProfile } from '../profile/profile-context'
import { useTaskData } from '../tasks/task-context'
import { browserTimezone, formatDateKey, formatTaskTime, getLocalDateKey, resolveTimezone, shiftDateKey } from '../tasks/task-date'
import type { Task } from '../tasks/task-service'
import { useHabitData } from '../habits/habit-context'
import { formatHabitNumber, targetValueProgress, weeklyHabitProgress } from '../habits/habit-progress'
import type { Habit, HabitLog } from '../habits/habit-service'
import { useRoutineData } from '../routines/routine-context'
import type { RoutineOccurrence } from '../routines/routine-service'
import { composeDayTimeline, datesInRange, plannerMonthRange, plannerWeekRange, shiftMonthKey, type PlannerFilter, type PlannerMode, type PlannerTimelineItem } from './planner-composition'
import './unified-planner.css'

type Props = { navigate: (page: string) => void; onManageTasks: () => void }
type QuickAction = 'task' | 'habit' | 'routine' | null

export function UnifiedPlannerPage({ navigate, onManageTasks }: Props) {
  const { profile } = useProfile()
  const tasks = useTaskData()
  const habits = useHabitData()
  const routines = useRoutineData()
  const { userId: taskUserId, loadDate: loadTaskDate, loadRange: loadTaskRange } = tasks
  const { userId: routineUserId, loadDate: loadRoutineDate, loadRange: loadRoutineRange } = routines
  const { userId: habitUserId, habitsLoaded, habitsLoading, refreshHabits, loadLogs, logsForRange, logsLoadingForRange, logsLoadedForRange, logsErrorForRange } = habits
  const timezone = resolveTimezone(profile?.timezone || browserTimezone())
  const [today, setToday] = useState(getLocalDateKey(new Date(), timezone))
  const [selectedDate, setSelectedDate] = useState(getLocalDateKey(new Date(), timezone))
  const [mode, setMode] = useState<PlannerMode>('day')
  const [filter, setFilter] = useState<PlannerFilter>('all')
  const [quickAction, setQuickAction] = useState<QuickAction>(null)
  const [quickTitle, setQuickTitle] = useState('')
  const [quickTime, setQuickTime] = useState('')
  const [quickDetails, setQuickDetails] = useState('')
  const [habitCadence, setHabitCadence] = useState<'daily' | 'weekly'>('daily')
  const [habitTarget, setHabitTarget] = useState('')
  const [habitUnit, setHabitUnit] = useState('')
  const [routineDays, setRoutineDays] = useState<number[]>([])
  const [actionError, setActionError] = useState('')
  const [saving, setSaving] = useState(false)

  const weekRange = useMemo(() => plannerWeekRange(selectedDate), [selectedDate])
  const monthRange = useMemo(() => plannerMonthRange(selectedDate), [selectedDate])
  const visibleRange = mode === 'month' ? monthRange : mode === 'week' ? weekRange : { from: selectedDate, to: selectedDate }
  const visibleDates = useMemo(() => datesInRange(visibleRange.from, visibleRange.to), [visibleRange.from, visibleRange.to])
  const habitRange = mode === 'month' ? monthRange : weekRange
  const logs = logsForRange(habitRange.from, habitRange.to)
  const activeHabits = habits.habits.filter(habit => habit.is_active)

  useEffect(() => {
    const timer = window.setInterval(() => setToday(getLocalDateKey(new Date(), timezone)), 60_000)
    return () => window.clearInterval(timer)
  }, [timezone])
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const localizedToday = getLocalDateKey(new Date(), timezone)
      setToday(localizedToday)
      setSelectedDate(localizedToday)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [timezone])
  useEffect(() => {
    if (!selectedDate || !taskUserId || !routineUserId) return
    if (mode === 'day') {
      void loadTaskDate(selectedDate).catch(() => undefined)
      void loadRoutineDate(selectedDate)
    } else {
      void loadTaskRange(visibleRange.from, visibleRange.to).catch(() => undefined)
      void loadRoutineRange(visibleRange.from, visibleRange.to)
    }
  }, [selectedDate, mode, visibleRange.from, visibleRange.to, taskUserId, routineUserId, loadTaskDate, loadTaskRange, loadRoutineDate, loadRoutineRange])
  useEffect(() => {
    if (!habitUserId || !habitRange.from || !habitRange.to) return
    if (!habitsLoaded && !habitsLoading) void refreshHabits(habitUserId).catch(() => undefined)
    void loadLogs(habitRange.from, habitRange.to).catch(() => undefined)
  }, [habitUserId, habitsLoaded, habitsLoading, refreshHabits, loadLogs, habitRange.from, habitRange.to])

  const tasksFor = (date: string) => tasks.stateForDate(date)
  const routinesFor = (date: string) => routines.stateForDate(date)
  const todayTaskState = tasksFor(selectedDate)
  const todayRoutineState = routinesFor(selectedDate)
  const scheduledRoutines = todayRoutineState.routines.filter(item => item.scheduled)
  const timeline = useMemo(() => composeDayTimeline(todayTaskState.tasks, todayRoutineState.routines), [todayTaskState.tasks, todayRoutineState.routines])
  const filteredTimeline = timeline.filter(item => filter === 'all' || (filter === 'tasks' ? item.kind === 'task' || item.kind === 'recurring_task' : item.kind === 'routine_step' || item.kind === 'routine'))
  const scheduledTimeline = filteredTimeline.filter(item => item.time)
  const unscheduledTimeline = filteredTimeline.filter(item => !item.time)
  const weekLabel = formatDateKey(weekRange.from, { month: 'short', day: 'numeric' }) + ' – ' + formatDateKey(weekRange.to, { month: 'short', day: 'numeric' })
  const monthLabel = formatDateKey(monthRange.from.slice(0, 7) + '-15', { month: 'long', year: 'numeric' })

  function shiftPeriod(direction: number) {
    if (mode === 'day') setSelectedDate(shiftDateKey(selectedDate, direction))
    else if (mode === 'week') setSelectedDate(shiftDateKey(selectedDate, direction * 7))
    else setSelectedDate(shiftMonthKey(selectedDate, direction))
  }
  function openQuick(action: Exclude<QuickAction, null>) {
    setQuickAction(action); setQuickTitle(''); setQuickTime(''); setQuickDetails(''); setActionError('')
    if (action === 'habit') { setHabitTarget(''); setHabitUnit(''); setHabitCadence('daily') }
    if (action === 'routine') {
      const weekday = new Date(selectedDate + 'T12:00:00Z').getUTCDay() || 7
      setRoutineDays([weekday])
    }
  }
  function closeQuick() { setQuickAction(null); setActionError('') }
  async function submitQuick(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setActionError('')
    try {
      if (quickAction === 'task') {
        await tasks.createOneTime(selectedDate, { title: quickTitle, details: quickDetails || null, scheduled_time: quickTime || null })
        await refreshTaskRange()
      } else if (quickAction === 'habit') {
        const value = habitTarget.trim() ? Number(habitTarget) : null
        await habits.createHabit({ name: quickTitle, description: quickDetails || null, cadence: habitCadence, target: value, target_unit: habitUnit.trim() || null })
      } else if (quickAction === 'routine') {
        await routines.create({ title: quickTitle, description: quickDetails || null, scheduled_time: quickTime || null, weekdays: routineDays, sort_order: todayRoutineState.routines.length, is_active: true }, [])
        await refreshRoutineRange()
      }
      closeQuick()
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'We could not save this item. Please try again.') }
    finally { setSaving(false) }
  }
  async function refreshTaskRange() {
    if (mode === 'day') await tasks.loadDate(selectedDate, true)
    else await tasks.loadRange(visibleRange.from, visibleRange.to, true)
  }
  async function refreshRoutineRange() {
    if (mode === 'day') await routines.loadDate(selectedDate, true)
    else await routines.loadRange(visibleRange.from, visibleRange.to, true)
  }
  async function completeTask(task: Task) {
    setActionError('')
    try { await tasks.setCompleted(task, !task.completed); if (mode !== 'day') await tasks.loadRange(visibleRange.from, visibleRange.to, true) }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'We could not update this task.') }
  }
  async function completeStep(routine: RoutineOccurrence, stepId: string, completed: boolean) {
    setActionError('')
    try { await routines.setStepCompleted(routine.id, stepId, selectedDate, completed); await refreshRoutineRange() }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'We could not update this routine step.') }
  }
  async function updateHabitLog(habit: Habit, date: string, log: HabitLog | undefined, input: { completed?: boolean; value?: number | null }) {
    setActionError('')
    try { await habits.saveLog(habit.id, date, input) }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'We could not update habit progress.') }
    void log
  }
  function selectDate(date: string) { setSelectedDate(date); setMode('day') }
  const nextSeven = plannerWeekRange(selectedDate)
  const weekDates = datesInRange(nextSeven.from, nextSeven.to)
  const selectedMonth = selectedDate.slice(0, 7)
  const monthDates = visibleDates
  const monthTasksLoading = monthDates.some(date => tasksFor(date).loading && !tasksFor(date).loaded)
  const monthRoutinesLoading = monthDates.some(date => routinesFor(date).loading && !routinesFor(date).loaded)
  const monthTasksError = monthDates.some(date => tasksFor(date).error)
  const monthRoutinesError = monthDates.some(date => routinesFor(date).error)

  return <div className="unified-planner">
    <section className="welcome-row subpage-welcome unified-planner-header">
      <div><div className="eyebrow"><span className="eyebrow-line"/>MAKE THE DAY WORK FOR YOU</div><h1>Planner</h1><p className="welcome-sub">Tasks, routines and habits in one view of your day.</p></div>
      <div className="unified-header-actions"><button className="secondary-button" onClick={onManageTasks}><ListChecks size={14}/>Manage tasks</button><button className="secondary-button" onClick={() => navigate('Habits')}><Leaf size={14}/>Manage habits</button><button className="secondary-button" onClick={() => navigate('Routines')}><Sun size={14}/>Manage routines</button></div>
    </section>

    <section className="panel unified-toolbar">
      <div className="unified-view-tabs" role="tablist" aria-label="Planner view">{(['day', 'week', 'month'] as PlannerMode[]).map(item => <button role="tab" aria-selected={mode === item} className={mode === item ? 'selected' : ''} key={item} onClick={() => setMode(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}</div>
      <div className="unified-date-nav"><button className="icon-button" aria-label="Previous period" onClick={() => shiftPeriod(-1)}><ArrowLeft size={16}/></button><strong>{mode === 'day' ? formatDateKey(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' }) : mode === 'week' ? weekLabel : monthLabel}</strong><button className="icon-button" aria-label="Next period" onClick={() => shiftPeriod(1)}><ArrowRight size={16}/></button>{selectedDate !== today && <button className="text-action" onClick={() => setSelectedDate(today)}>Today</button>}</div>
      <div className="unified-filters" role="group" aria-label="Show planner items">{(['all', 'tasks', 'habits', 'routines'] as PlannerFilter[]).map(item => <button key={item} className={filter === item ? 'selected' : ''} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}</div>
      {filter === 'all' && <div className="unified-quick-actions"><button className="text-action" onClick={() => openQuick('task')}><Plus size={14}/>Add task</button><button className="text-action" onClick={() => openQuick('habit')}><Plus size={14}/>Add habit</button><button className="text-action" onClick={() => openQuick('routine')}><Plus size={14}/>Add routine</button></div>}
    </section>

    {quickAction && <form className="panel unified-quick-form" onSubmit={event => { void submitQuick(event) }}>
      <div className="panel-header"><div><div className="section-kicker">QUICK ADD</div><h3>{quickAction === 'task' ? 'Add a task' : quickAction === 'habit' ? 'Add a habit' : 'Add a routine'}</h3></div><button type="button" className="icon-button" aria-label="Close quick add" onClick={closeQuick}><X size={15}/></button></div>
      {actionError && <div className="task-error" role="alert">{actionError}</div>}
      <div className="unified-form-grid"><label>Name<input required maxLength={quickAction === 'task' ? 160 : quickAction === 'habit' ? 100 : 100} value={quickTitle} onChange={event => setQuickTitle(event.target.value)}/></label>
        {quickAction !== 'habit' && <label>Scheduled time <span>(local time)</span><input type="time" value={quickTime} onChange={event => setQuickTime(event.target.value)}/></label>}
        {quickAction !== 'habit' && <label className="unified-form-wide">Description <span>(optional)</span><input value={quickDetails} onChange={event => setQuickDetails(event.target.value)} maxLength={quickAction === 'task' ? 2000 : 1000}/></label>}
        {quickAction === 'habit' && <><label>Cadence<select value={habitCadence} onChange={event => setHabitCadence(event.target.value as 'daily' | 'weekly')}><option value="daily">Daily</option><option value="weekly">Weekly target</option></select></label><label>Target <span>(optional)</span><input type="number" min="0.01" step="any" value={habitTarget} onChange={event => setHabitTarget(event.target.value)}/></label><label>Unit <span>(optional)</span><input value={habitUnit} onChange={event => setHabitUnit(event.target.value)}/></label><label className="unified-form-wide">Description <span>(optional)</span><input value={quickDetails} onChange={event => setQuickDetails(event.target.value)} maxLength={1000}/></label></>}
        {quickAction === 'routine' && <fieldset className="unified-form-wide routine-weekdays"><legend>Scheduled days</legend>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((day,index)=><label key={day}><input type="checkbox" checked={routineDays.includes(index + 1)} onChange={event => setRoutineDays(current => event.target.checked ? [...current,index + 1].sort() : current.filter(value => value !== index + 1))}/><span>{day}</span></label>)}</fieldset>}
      </div>
      {quickAction === 'task' && <p className="planner-form-note">This adds a one-time task. Use Manage tasks for repeat schedules, editing and other task controls.</p>}
      {quickAction === 'routine' && <p className="planner-form-note">This creates a scheduled routine without steps. Add steps in Manage routines.</p>}
      <div className="task-editor-actions"><button type="button" className="text-action" onClick={closeQuick}>Cancel</button><button type="submit" className="primary-button" disabled={saving || quickAction === 'routine' && routineDays.length === 0}>{saving ? 'Saving…' : 'Save'}</button></div>
    </form>}

    {actionError && !quickAction && <div className="task-error" role="alert">{actionError}<button className="text-action" onClick={() => setActionError('')}>Dismiss</button></div>}

    {mode === 'day' && <DailyView date={selectedDate} today={today} filter={filter} scheduledTimeline={scheduledTimeline} unscheduledTimeline={unscheduledTimeline} tasks={todayTaskState.tasks} taskState={todayTaskState} routines={scheduledRoutines} routineState={todayRoutineState} habits={activeHabits} logs={logs} logsState={{ loading: logsLoadingForRange(habitRange.from, habitRange.to), loaded: logsLoadedForRange(habitRange.from, habitRange.to), error: logsErrorForRange(habitRange.from, habitRange.to) }} onTask={completeTask} onStep={completeStep} onHabit={updateHabitLog} navigate={navigate} loadTask={() => void loadTaskDate(selectedDate, true)} loadRoutine={() => void loadRoutineDate(selectedDate, true)} loadHabits={() => void loadLogs(habitRange.from, habitRange.to, true).catch(() => undefined)}/>}
    {mode === 'week' && <section className="unified-week-grid" aria-label="Weekly planner">{weekDates.map(date => <WeeklyDay key={date} date={date} today={today} selected={date === selectedDate} filter={filter} tasks={tasksFor(date).tasks} routines={routinesFor(date).routines.filter(item => item.scheduled)} taskState={tasksFor(date)} routineState={routinesFor(date)} habits={activeHabits} logs={logs.filter(log => log.log_date === date)} onSelect={() => selectDate(date)} onTask={completeTask}/>)}</section>}
    {mode === 'month' && <section className="unified-month-panel panel" aria-label="Monthly planner">
      <div className="unified-month-weekdays">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day => <span key={day}>{day}</span>)}</div>
      {habits.logsLoadingForRange(habitRange.from, habitRange.to) && <p className="planner-inline-status" role="status">Loading monthly habit activity…</p>}
      {(monthTasksLoading || monthRoutinesLoading) && <p className="planner-inline-status" role="status">Loading scheduled activity…</p>}
      {habits.logsErrorForRange(habitRange.from, habitRange.to) && (filter === 'all' || filter === 'habits') && <p className="task-error" role="alert">Habit activity could not be loaded. <button className="text-action" onClick={() => void habits.loadLogs(habitRange.from, habitRange.to, true).catch(() => undefined)}>Try again</button></p>}
      {(filter === 'all' || filter === 'tasks') && monthTasksError && <p className="task-error" role="alert">Some task activity could not be loaded. <button className="text-action" onClick={() => void tasks.loadRange(monthRange.from, monthRange.to, true).catch(() => undefined)}>Try again</button></p>}
      {(filter === 'all' || filter === 'routines') && monthRoutinesError && <p className="task-error" role="alert">Some routine activity could not be loaded. <button className="text-action" onClick={() => void routines.loadRange(monthRange.from, monthRange.to, true)}>Try again</button></p>}
      <div className="unified-month-grid">{monthDates.map(date => {
        const dayTasks = tasksFor(date).tasks
        const dayRoutines = routinesFor(date).routines.filter(item => item.scheduled)
        const dayLogs = logs.filter(log => log.log_date === date && log.completed)
        const taskCount = dayTasks.length
        const taskDone = dayTasks.filter(item => item.completed).length
        const routineCount = dayRoutines.length
        const routineDone = dayRoutines.filter(item => item.steps.length > 0 && item.steps.every(step => step.completed)).length
        const habitDone = activeHabits.filter(habit => dayLogs.some(log => log.habit_id === habit.id)).length
        const inMonth = date.slice(0,7) === selectedMonth
        return <button key={date} className={'unified-month-day ' + (!inMonth ? 'outside-month ' : '') + (date === today ? 'is-today ' : '') + (date === selectedDate ? 'is-selected' : '')} onClick={() => selectDate(date)} aria-label={formatDateKey(date, { weekday:'long', month:'long', day:'numeric', year:'numeric' }) + ': ' + taskCount + ' tasks, ' + routineCount + ' routines, ' + habitDone + ' habits completed'}>
          <strong>{Number(date.slice(-2))}</strong>{inMonth && (filter === 'all' || filter === 'tasks') && <small className="month-task-marker"><i/>{taskDone}/{taskCount} tasks</small>}{inMonth && (filter === 'all' || filter === 'routines') && <small className="month-routine-marker"><i/>{routineDone}/{routineCount} routines</small>}{inMonth && (filter === 'all' || filter === 'habits') && <small className="month-habit-marker"><i/>{habitDone}/{activeHabits.length} habits</small>}
        </button>
      })}</div>
    </section>}
  </div>
}

function DailyView({ date, today, filter, scheduledTimeline, unscheduledTimeline, tasks, taskState, routines, routineState, habits, logs, logsState, onTask, onStep, onHabit, navigate, loadTask, loadRoutine, loadHabits }: {
  date: string; today: string; filter: PlannerFilter; scheduledTimeline: PlannerTimelineItem[]; unscheduledTimeline: PlannerTimelineItem[]; tasks: Task[]; taskState: ReturnType<ReturnType<typeof useTaskData>['stateForDate']>; routines: RoutineOccurrence[]; routineState: ReturnType<ReturnType<typeof useRoutineData>['stateForDate']>; habits: Habit[]; logs: HabitLog[]; logsState: { loading: boolean; loaded: boolean; error: string | null }; onTask: (task: Task) => void; onStep: (routine: RoutineOccurrence, stepId: string, completed: boolean) => void; onHabit: (habit: Habit, date: string, log: HabitLog | undefined, input: { completed?: boolean; value?: number | null }) => void; navigate: (page: string) => void; loadTask: () => void; loadRoutine: () => void; loadHabits: () => void
}) {
  const [draftValues, setDraftValues] = useState<Record<string, string>>({})
  const dayLogs = logs.filter(log => log.log_date === date)
  const completedTasks = tasks.filter(task => task.completed).length
  const routineSteps = routines.flatMap(routine => routine.steps)
  const completeRoutineSteps = routineSteps.filter(step => step.completed).length
  const completedHabits = habits.filter(habit => dayLogs.some(log => log.habit_id === habit.id && log.completed)).length
  const selectedWeek = plannerWeekRange(date)
  const weeklyLogs = useHabitData().logsForRange(selectedWeek.from, selectedWeek.to)
  const needsTasks = filter === 'all' || filter === 'tasks'
  const needsRoutines = filter === 'all' || filter === 'routines'
  const pending = !date || needsTasks && taskState.loading && !taskState.loaded || needsRoutines && routineState.loading && !routineState.loaded
  const timelineError = needsTasks && taskState.error || needsRoutines && routineState.error
  const timelineRows = (entries: PlannerTimelineItem[]) => entries.map(item => <TimelineRow key={item.id} item={item} onTask={onTask} onStep={onStep}/>)
  const showTasks = filter === 'all' || filter === 'tasks'
  const showRoutines = filter === 'all' || filter === 'routines'
  const showHabits = filter === 'all' || filter === 'habits'
  return <>
    <section className="panel unified-day-summary"><div><div className="section-kicker">{date === today ? 'TODAY' : formatDateKey(date, { weekday:'long' }).toUpperCase()} · {date}</div><h3>Your day at a glance</h3></div><div className="unified-summary-stats"><span><b>{completedTasks}/{tasks.length}</b><small>tasks</small></span><span><b>{completeRoutineSteps}/{routineSteps.length}</b><small>routine steps</small></span><span><b>{completedHabits}/{habits.length}</b><small>habits</small></span></div></section>
    <div className="unified-day-layout">
      <div className="unified-main-column">
        {showTasks || showRoutines ? <section className="panel unified-timeline-panel"><div className="panel-header"><div><div className="section-kicker">LOCAL SCHEDULE</div><h3>Daily timeline</h3></div><span className="count-pill">{scheduledTimeline.length}</span></div>
          {pending ? <p className="task-state" role="status">Loading your daily plan…</p> : timelineError ? <div className="task-error" role="alert">{timelineError}<button className="text-action" onClick={() => { if (needsTasks) loadTask(); if (needsRoutines) loadRoutine() }}>Try again</button></div> : scheduledTimeline.length ? <div className="unified-timeline">{timelineRows(scheduledTimeline)}</div> : <p className="task-state">Nothing is scheduled for a specific time yet.</p>}
          {unscheduledTimeline.length > 0 && <div className="unified-unscheduled"><div className="section-kicker">UNSCHEDULED</div>{timelineRows(unscheduledTimeline)}</div>}
        </section> : null}
        {showRoutines && <section className="panel unified-routine-panel"><div className="panel-header"><div><div className="section-kicker">BY WEEKDAY · {formatDateKey(date,{weekday:'long'}).toUpperCase()}</div><h3>Scheduled routines <span className="count-pill">{routines.length}</span></h3></div><button className="subtle-link" onClick={() => navigate('Routines')}>Manage routines <ArrowRight size={14}/></button></div>{routineState.error ? <p className="task-state">{routineState.error}<button className="text-action" onClick={loadRoutine}>Try again</button></p> : !routineState.loaded || routineState.loading ? <p className="task-state" role="status">Loading routines…</p> : routines.length === 0 ? <p className="task-state">No routines apply to this weekday.</p> : <div className="unified-routine-list">{routines.map(routine => <RoutineDailyCard key={routine.id} routine={routine}/>)}</div>}</section>}
      </div>
      {showHabits && <section className="panel unified-habits-panel"><div className="panel-header"><div><div className="section-kicker">PROGRESS, NOT EVENTS</div><h3>Habits</h3></div><button className="subtle-link" onClick={() => navigate('Habits')}>Manage <ArrowRight size={14}/></button></div>
        {logsState.error ? <p className="task-state" role="alert">{logsState.error}<button className="text-action" onClick={loadHabits}>Try again</button></p> : logsState.loading && !logsState.loaded ? <p className="task-state" role="status">Loading habit progress…</p> : habits.length === 0 ? <p className="task-state">No active habits yet. <button className="text-action" onClick={() => navigate('Habits')}>Add a habit</button></p> : <div className="unified-habit-list">{habits.map(habit => {
          const log = dayLogs.find(item => item.habit_id === habit.id)
          const isWeekly = habit.cadence === 'weekly'
          const weekly = weeklyHabitProgress(habit, weeklyLogs.filter(item => item.log_date >= selectedWeek.from && item.log_date <= selectedWeek.to))
          const target = targetValueProgress(log?.value, habit.target)
          const value = draftValues[habit.id] ?? (log?.value == null ? '' : String(log.value))
          return <article key={habit.id} className="unified-habit-row"><div className="unified-habit-top"><span className="planner-item-icon habit-icon"><Leaf size={15}/></span><span className="unified-habit-copy"><strong>{habit.name}</strong><small>{isWeekly ? 'Weekly target' : habit.target ? 'Daily target' : 'Daily habit'}</small></span>{isWeekly ? <span className="habit-day-status">{weekly.met ? 'Target met' : log?.completed ? 'Logged today' : 'In progress'}</span> : <span className="habit-day-status">{log?.completed ? 'Complete' : 'Pending'}</span>}</div>
            {isWeekly && weekly.target > 0 ? <><div className="habit-inline-value"><span>{weekly.completed} / {weekly.target} {habit.target_unit || 'sessions'}</span><b>{weekly.percentage ?? 0}%</b></div><div className="habit-inline-track" role="progressbar" aria-label={habit.name + ' weekly progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={weekly.percentage ?? 0}><i style={{width:(weekly.percentage ?? 0)+'%'}}/></div><button className="text-action" onClick={() => onHabit(habit,date,log,{completed:!log?.completed})}>{log?.completed ? 'Undo today’s session' : 'Log a session today'}</button></> : !isWeekly && target.target !== null ? <><div className="habit-inline-value"><span>{formatHabitNumber(target.value)} / {formatHabitNumber(target.target)}{habit.target_unit ? ' ' + habit.target_unit : ''}</span><b>{target.percentage}%</b></div><div className="habit-inline-track" role="progressbar" aria-label={habit.name + ' daily progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={target.percentage}><i style={{width:target.percentage+'%'}}/></div><small className="habit-inline-remaining">{target.remaining ? formatHabitNumber(target.remaining) + (habit.target_unit ? ' ' + habit.target_unit : '') + ' remaining' : 'Target reached'}</small><label className="unified-value-edit">Update value<input type="number" min="0" step="any" value={value} onChange={event => setDraftValues(current => ({...current,[habit.id]:event.target.value}))} onBlur={() => { const next = value.trim() ? Number(value) : null; if (next !== null && Number.isFinite(next) && next >= 0 && next !== (log?.value ?? 0) || next === null && log?.value !== null && log?.value !== undefined) onHabit(habit,date,log,{value:next}) }} /></label></> : <button className="text-action" onClick={() => onHabit(habit,date,log,{completed:!log?.completed})}>{log?.completed ? 'Undo completion' : 'Mark complete'}</button>}
          </article>
        })}</div>}
      </section>}
    </div>
  </>
}

function TimelineRow({ item, onTask, onStep }: { item: PlannerTimelineItem; onTask: (task: Task) => void; onStep: (routine: RoutineOccurrence, stepId: string, completed: boolean) => void }) {
  const isTask = item.kind === 'task' || item.kind === 'recurring_task'
  const icon = item.kind === 'routine_step' ? <ListChecks size={15}/> : item.kind === 'routine' ? <Sun size={15}/> : item.kind === 'recurring_task' ? <Repeat2 size={15}/> : <CalendarDays size={15}/>
  return <article className={'unified-timeline-row ' + (item.completed ? 'is-done' : '')}><time>{item.time ? formatTaskTime(item.time) : 'Any time'}</time><span className={'planner-item-icon ' + (item.kind === 'routine_step' || item.kind === 'routine' ? 'routine-icon' : 'task-icon')}>{icon}</span><span className="unified-timeline-copy"><strong>{item.title}{item.kind === 'recurring_task' && <small className="planner-type-label">REPEATING TASK</small>}{item.kind === 'routine_step' && <small className="planner-type-label">{item.routine.title} · ROUTINE STEP</small>}{item.kind === 'routine' && <small className="planner-type-label">ROUTINE START</small>}</strong></span>{isTask && <button className={'planner-completion-button ' + (item.completed ? 'is-complete' : '')} aria-label={item.completed ? 'Undo task completion' : 'Complete task'} aria-pressed={item.completed} onClick={() => onTask(item.task)}>{item.completed ? <Check size={15}/> : 'Done'}</button>}{item.kind === 'routine_step' && <button className={'planner-completion-button ' + (item.completed ? 'is-complete' : '')} aria-label={item.completed ? 'Undo routine step' : 'Complete routine step'} aria-pressed={item.completed} onClick={() => onStep(item.routine,item.stepId,!item.completed)}>{item.completed ? <Check size={15}/> : 'Done'}</button>}</article>
}
function RoutineDailyCard({ routine }: { routine: RoutineOccurrence }) {
  const done = routine.steps.filter(step => step.completed).length
  const percent = routine.steps.length ? Math.round(done / routine.steps.length * 100) : 0
  return <article className="unified-routine-card"><header><span><strong>{routine.title}</strong><small>{routine.description || 'Scheduled routine'}{routine.scheduled_time ? ' · Starts ' + formatTaskTime(routine.scheduled_time) : ''}</small></span><b>{done}/{routine.steps.length}</b></header>{routine.steps.length ? <div className="routine-progress-track" role="progressbar" aria-label={routine.title + ' completion'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{width:percent+'%'}}/></div> : <p>No steps added yet.</p>}</article>
}
function WeeklyDay({ date, today, selected, filter, tasks, routines, taskState, routineState, habits, logs, onSelect, onTask }: { date: string; today: string; selected: boolean; filter: PlannerFilter; tasks: Task[]; routines: RoutineOccurrence[]; taskState: ReturnType<ReturnType<typeof useTaskData>['stateForDate']>; routineState: ReturnType<ReturnType<typeof useRoutineData>['stateForDate']>; habits: Habit[]; logs: HabitLog[]; onSelect: () => void; onTask: (task: Task) => void }) {
  const taskDone = tasks.filter(task => task.completed).length
  const steps = routines.flatMap(routine => routine.steps)
  const stepDone = steps.filter(step => step.completed).length
  const habitDone = habits.filter(habit => logs.some(log => log.habit_id === habit.id && log.completed)).length
  return <article className={'unified-week-day ' + (date === today ? 'is-today ' : '') + (selected ? 'is-selected' : '')}>
    <button className="week-day-heading" onClick={onSelect}><span>{formatDateKey(date,{weekday:'short'}).toUpperCase()}</span><strong>{date.slice(-2)}</strong><small>{taskDone}/{tasks.length} tasks · {stepDone}/{steps.length} steps · {habitDone}/{habits.length} habits</small></button>
    {filter !== 'habits' && filter !== 'routines' && <div className="week-day-items">{taskState.loading && !taskState.loaded || taskState.error ? <small>{taskState.error ? 'Tasks unavailable' : 'Loading…'}</small> : tasks.length ? tasks.slice(0,3).map(task => <button key={task.taskType+task.id} className={'week-item ' + (task.completed?'done':'')} onClick={() => onTask(task)}><span>{task.scheduled_time ? formatTaskTime(task.scheduled_time) : 'Any time'}</span>{task.title}</button>) : <small>No tasks</small>}</div>}
    {(filter === 'all' || filter === 'routines') && <div className="week-day-routines">{routineState.loading && !routineState.loaded ? <small>Loading routines…</small> : routines.slice(0,2).map(routine => <button key={routine.id} onClick={onSelect}><Sun size={12}/>{routine.title}</button>)}</div>}
    {(filter === 'all' || filter === 'habits') && <div className="week-day-habit-summary"><Leaf size={12}/>{habitDone} / {habits.length} habits</div>}
    {taskState.error || routineState.error ? <small className="week-load-error">Some planner data could not be loaded.</small> : null}
  </article>
}
