import { useEffect, useMemo, useState } from 'react'
import { Archive, ArrowLeft, ArrowRight, Check, Pencil, Plus, RotateCcw, X } from 'lucide-react'
import { useProfile } from '../profile/profile-context'
import { browserTimezone, formatDateKey, getLocalDateKey, resolveTimezone, shiftDateKey } from '../tasks/task-date'
import { useHabitData } from './habit-context'
import type { Habit, HabitCadence, HabitInput } from './habit-service'
import { formatHabitNumber, targetValueProgress, weeklyHabitProgress } from './habit-progress'

type HabitView = 'daily' | 'weekly' | 'flexible' | 'history'

function weekStart(date: string) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7
  return shiftDateKey(date, 1 - weekday)
}

function HabitCard({ children }: { children: React.ReactNode }) {
  return <section className="panel subpage-card habit-card">{children}</section>
}

export function HabitsPage() {
  const { profile } = useProfile()
  const { userId, habits, habitsLoading, habitsLoaded, habitsError, refreshHabits, logsForRange, loadLogs, logsLoadingForRange, logsLoadedForRange, logsErrorForRange, createHabit, updateHabit, archiveHabit, saveLog } = useHabitData()
  const timezone = resolveTimezone(profile?.timezone || browserTimezone())
  const initialToday = getLocalDateKey(new Date(), timezone)
  const [today, setToday] = useState(initialToday)
  const [selectedDate, setSelectedDate] = useState(initialToday)
  const [view, setView] = useState<HabitView>('daily')
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<Habit | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [cadence, setCadence] = useState<Exclude<HabitCadence, 'custom'>>('daily')
  const [target, setTarget] = useState('')
  const [unit, setUnit] = useState('')
  const [formError, setFormError] = useState('')
  const [actionError, setActionError] = useState('')
  const [saving, setSaving] = useState(false)
  const [progressDrafts, setProgressDrafts] = useState<Record<string, string>>({})

  useEffect(() => {
    const refreshToday = () => {
      const localToday = getLocalDateKey(new Date(), timezone)
      setToday(localToday)
      setSelectedDate(current => current || localToday)
    }
    refreshToday()
    const timer = window.setInterval(refreshToday, 60_000)
    return () => window.clearInterval(timer)
  }, [timezone])
  useEffect(() => { if (userId && !habitsLoaded && !habitsLoading) void refreshHabits(userId).catch(() => undefined) }, [userId, habitsLoaded, habitsLoading, refreshHabits])

  const startOfWeek = weekStart(selectedDate)
  const endOfWeek = shiftDateKey(startOfWeek, 6)
  const [historyFrom, setHistoryFrom] = useState(() => shiftDateKey(initialToday, -29))
  const [historyTo, setHistoryTo] = useState(initialToday)
  useEffect(() => { if (userId && selectedDate) void loadLogs(startOfWeek, endOfWeek).catch(() => undefined) }, [userId, selectedDate, startOfWeek, endOfWeek, loadLogs])
  useEffect(() => { if (userId && historyFrom && historyTo && view === 'history') void loadLogs(historyFrom, historyTo).catch(() => undefined) }, [userId, historyFrom, historyTo, view, loadLogs])

  const activeHabits = habits.filter(habit => habit.is_active)
  const visibleHabits = habits.filter(habit => showArchived ? !habit.is_active : habit.is_active)
  const filteredHabits = visibleHabits.filter(habit => view === 'daily' ? habit.cadence === 'daily' : view === 'weekly' ? habit.cadence === 'weekly' : view === 'flexible' ? habit.cadence === 'custom' : false)
  const weekLogs = logsForRange(startOfWeek, endOfWeek)
  const selectedLogMap = useMemo(() => new Map(weekLogs.filter(log => log.log_date === selectedDate).map(log => [log.habit_id, log])), [weekLogs, selectedDate])
  const rangeLogs = view === 'history' ? logsForRange(historyFrom, historyTo) : weekLogs
  const loadingRange = view === 'history' ? logsLoadingForRange(historyFrom, historyTo) : logsLoadingForRange(startOfWeek, endOfWeek)
  const loadedRange = view === 'history' ? logsLoadedForRange(historyFrom, historyTo) : logsLoadedForRange(startOfWeek, endOfWeek)
  const rangeError = view === 'history' ? logsErrorForRange(historyFrom, historyTo) : logsErrorForRange(startOfWeek, endOfWeek)
  const weeklyProgressFor = (habit: Habit) => weeklyHabitProgress(habit, weekLogs)
  const weeklyCompleted = (habitId: string) => weekLogs.filter(log => log.habit_id === habitId && log.completed).length
  const todayDone = activeHabits.filter(habit => selectedLogMap.get(habit.id)?.completed).length
  const weeklyDone = activeHabits.filter(habit => habit.cadence === 'weekly' && (habit.target ?? 0) > 0 && weeklyCompleted(habit.id) >= (habit.target ?? 0)).length

  const resetForm = () => { setShowForm(false); setEditing(null); setName(''); setDescription(''); setCadence('daily'); setTarget(''); setUnit(''); setFormError('') }
  const openCreate = () => { resetForm(); setShowForm(true) }
  const openEdit = (habit: Habit) => { setEditing(habit); setName(habit.name); setDescription(habit.description ?? ''); setCadence(habit.cadence === 'weekly' ? 'weekly' : 'daily'); setTarget(habit.target?.toString() ?? ''); setUnit(habit.target_unit ?? ''); setShowForm(true) }
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true); setFormError('')
    const input: HabitInput = { name, description: description || null, cadence: editing?.cadence === 'custom' ? 'custom' : cadence, target: target.trim() ? Number(target) : null, target_unit: unit || null }
    try { if (editing) await updateHabit(editing.id, input); else await createHabit(input); resetForm() }
    catch (error) { setFormError(error instanceof Error ? error.message : 'We could not save this habit. Please try again.') }
    finally { setSaving(false) }
  }
  const toggleCompletion = async (habit: Habit) => {
    const existing = selectedLogMap.get(habit.id)
    setActionError('')
    try { await saveLog(habit.id, selectedDate, { completed: !existing?.completed }) }
    catch (error) { setActionError(error instanceof Error ? error.message : 'We could not update this habit. Please try again.') }
  }
  const saveProgress = async (habit: Habit) => {
    const value = progressDrafts[habit.id]
    if (!value?.trim() && !selectedLogMap.has(habit.id)) return
    setActionError('')
    try { await saveLog(habit.id, selectedDate, { value: value?.trim() ? Number(value) : null }) }
    catch (error) { setActionError(error instanceof Error ? error.message : 'We could not update this progress. Please try again.') }
  }

  const historyRows = useMemo(() => {
    if (!historyFrom || !historyTo || historyFrom > historyTo) return []
    const lastHistoryDate = historyTo < today ? historyTo : today
    const items: { date: string; habit: Habit; log: (typeof rangeLogs)[number] | null; status: string }[] = []
    const dayHabits = habits.filter(habit => habit.cadence === 'daily')
    for (const habit of dayHabits) {
      const createdDate = getLocalDateKey(new Date(habit.created_at), timezone)
      const firstDate = createdDate > historyFrom ? createdDate : historyFrom
      for (let date = firstDate, index = 0; date && date <= lastHistoryDate && index < 366; date = shiftDateKey(date, 1), index += 1) {
        const log = rangeLogs.find(item => item.habit_id === habit.id && item.log_date === date) ?? null
        items.push({ date, habit, log, status: log?.completed ? 'Completed' : date === today ? 'Pending' : 'Missed' })
      }
    }
    for (const log of rangeLogs.filter(item => !dayHabits.some(habit => habit.id === item.habit_id))) {
      const habit = habits.find(item => item.id === log.habit_id)
      if (habit) items.push({ date: log.log_date, habit, log, status: log.completed ? 'Completed' : 'Incomplete' })
    }
    return items.sort((a, b) => b.date.localeCompare(a.date) || a.habit.name.localeCompare(b.habit.name))
  }, [historyFrom, historyTo, habits, rangeLogs, timezone, today])

  return <>
    <section className="welcome-row subpage-welcome"><div><div className="eyebrow"><span className="eyebrow-line" />SMALL ACTIONS, REPEATED</div><h1>Habits</h1><p className="welcome-sub">Build consistency with realistic steps and clear history.</p></div><button className="date-button" onClick={openCreate}><Plus size={15} /> Add habit</button></section>
    <div className="habit-summary-grid"><div className="panel habit-summary"><span>ACTIVE HABITS</span><strong>{activeHabits.length}</strong><small>Personal routines you’re tracking</small></div><div className="panel habit-summary"><span>COMPLETED ON SELECTED DAY</span><strong>{todayDone}<small> / {activeHabits.length}</small></strong><small>{selectedDate ? formatDateKey(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' }) : 'Local date loading'} · {timezone}</small></div><div className="panel habit-summary"><span>WEEKLY TARGETS MET</span><strong>{weeklyDone}<small> / {activeHabits.filter(h => h.cadence === 'weekly' && (h.target ?? 0) > 0).length}</small></strong><small>Based on completed sessions this week</small></div></div>
    <div className="habit-toolbar"><div className="page-tabs" role="tablist" aria-label="Habit views">{([['daily', 'Daily'], ['weekly', 'Weekly'], ['flexible', 'Flexible'], ['history', 'History']] as const).map(([value, label]) => <button role="tab" aria-selected={view === value} className={view === value ? 'selected' : ''} key={value} onClick={() => setView(value)}>{label}</button>)}</div><button className="text-action" onClick={() => setShowArchived(value => !value)}><Archive size={14} /> {showArchived ? 'Show active' : 'Archived habits'}</button></div>
    {showForm && <form className="task-editor panel habit-editor" onSubmit={submit}><div className="task-editor-heading"><strong>{editing ? 'Edit habit' : 'Add a habit'}</strong><button type="button" className="icon-button" aria-label="Close habit form" onClick={resetForm}><X size={16} /></button></div><label>Habit name<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Read every day" autoFocus /></label><label>Description <span>(optional)</span><textarea maxLength={1000} value={description} onChange={event => setDescription(event.target.value)} placeholder="A little context or reminder" /></label>{editing?.cadence === 'custom' ? <p className="habit-custom-note">Flexible cadence · its existing schedule label will be preserved while you edit this habit.</p> : <label>Cadence<select value={cadence} onChange={event => setCadence(event.target.value as 'daily' | 'weekly')}><option value="daily">Daily</option><option value="weekly">Weekly target</option></select></label>}<div className="task-date-fields"><label>{cadence === 'weekly' ? 'Sessions per week' : 'Daily target'} <span>(optional)</span><input type="number" min="0.01" step="any" value={target} onChange={event => setTarget(event.target.value)} placeholder={cadence === 'weekly' ? '3' : '20'} /></label><label>Unit <span>(optional)</span><input maxLength={32} value={unit} onChange={event => setUnit(event.target.value)} placeholder={cadence === 'weekly' ? 'sessions' : 'pages, minutes, litres…'} /></label></div>{formError && <p className="task-error" role="alert">{formError}</p>}<div className="task-editor-actions"><button type="button" className="text-action" onClick={resetForm}>Cancel</button><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add habit'}</button></div></form>}
    <HabitCard><div className="panel-header habit-page-header"><div><div className="section-kicker">{showArchived ? 'PAST ROUTINES' : view === 'history' ? 'YOUR RECORDED PROGRESS' : `${view.toUpperCase()} TRACKING`}</div><h3>{showArchived ? 'Archived habits' : view === 'history' ? 'Completion history' : view === 'weekly' ? 'Weekly habits' : view === 'flexible' ? 'Flexible habits' : 'Today’s habits'}</h3></div>{view !== 'history' && <div className="habit-date-picker"><button className="icon-button" aria-label="Previous day" onClick={() => setSelectedDate(shiftDateKey(selectedDate, -1))}><ArrowLeft size={15} /></button><input type="date" aria-label="Selected habit date" value={selectedDate} onChange={event => setSelectedDate(event.target.value)} /><button className="icon-button" aria-label="Next day" onClick={() => setSelectedDate(shiftDateKey(selectedDate, 1))}><ArrowRight size={15} /></button>{selectedDate !== today && <button className="text-action" onClick={() => setSelectedDate(today)}>Today</button>}</div>}</div>
      {habitsError && <div className="task-error" role="alert">{habitsError}<button className="text-action" onClick={() => { void refreshHabits(userId ?? undefined).catch(() => undefined) }}>Try again</button></div>}
      {actionError && <p className="task-error" role="alert">{actionError}</p>}
      {rangeError && <div className="task-error" role="alert">{rangeError}<button className="text-action" onClick={() => { void loadLogs(view === 'history' ? historyFrom : startOfWeek, view === 'history' ? historyTo : endOfWeek, true).catch(() => undefined) }}>Try again</button></div>}
      {view === 'history' ? <><div className="habit-history-range"><label>From<input type="date" value={historyFrom} onChange={event => setHistoryFrom(event.target.value)} /></label><label>To<input type="date" value={historyTo} onChange={event => setHistoryTo(event.target.value)} /></label></div>{loadingRange && !loadedRange ? <p className="task-state" role="status">Loading habit history…</p> : historyRows.length ? <div className="habit-history-list">{historyRows.map((row, index) => <div className="habit-history-row" key={`${row.habit.id}:${row.date}:${index}`}><span className="habit-history-date">{formatDateKey(row.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span><span className="habit-history-name"><strong>{row.habit.name}</strong>{row.log?.value !== null && row.log?.value !== undefined && <small>{row.log.value} {row.habit.target_unit ?? ''}</small>}</span><span className={`habit-history-status ${row.status.toLowerCase()}`}>{row.status}</span></div>)}</div> : <div className="task-state"><strong>No habit history for this range</strong><p>Entries will appear here as you track habits.</p></div>}</> : habitsLoading && !habitsLoaded ? <p className="task-state" role="status">Loading your habits…</p> : filteredHabits.length === 0 ? <div className="task-state"><strong>{showArchived ? 'No archived habits' : view === 'flexible' ? 'No flexible habits' : `No ${view} habits yet`}</strong><p>{showArchived ? 'Archived habits can be restored whenever you need them.' : 'Add one habit that feels useful and manageable.'}</p>{!showArchived && <button className="text-action" onClick={openCreate}>Create a habit →</button>}</div> : <div className="habit-list">{filteredHabits.map(habit => {
        const log = selectedLogMap.get(habit.id)
        const weeklyProgress = view === 'weekly' ? weeklyProgressFor(habit) : null
        const progress = weeklyProgress?.completed ?? null
        const progressPercent = weeklyProgress?.percentage ?? 0
        const targetMetrics = targetValueProgress(progressDrafts[habit.id] === undefined ? log?.value : progressDrafts[habit.id] === '' ? 0 : Number(progressDrafts[habit.id]), habit.target)
        const targetBased = habit.cadence === 'daily' && targetMetrics.target !== null
        return <article className="habit-row" key={habit.id}><button type="button" className={`task-check habit-check ${log?.completed ? 'checked' : ''}`} aria-label={targetBased ? `${habit.name} target ${log?.completed ? 'reached' : 'not reached'}` : log?.completed ? `Mark ${habit.name} incomplete on ${selectedDate}` : `Mark ${habit.name} complete on ${selectedDate}`} aria-pressed={!!log?.completed} disabled={showArchived || targetBased} onClick={() => void toggleCompletion(habit)}>{log?.completed && <Check size={13} />}</button><div className="habit-row-main"><div className="habit-row-title"><strong>{habit.name}</strong><span className="recurrence-label">{habit.cadence === 'custom' ? 'Flexible' : habit.cadence === 'weekly' ? 'Weekly' : 'Daily'}</span></div>{habit.description && <p>{habit.description}</p>}{habit.cadence === 'weekly' ? <div className="habit-target-progress"><div><span>{progress} / {habit.target ?? '—'} {habit.target_unit || 'sessions'} this week</span><small>{progressPercent}%</small></div><div className="wide-progress" role="progressbar" aria-label={`${habit.name} weekly target progress`} aria-valuenow={progressPercent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progressPercent}%` }} /></div></div> : habit.target !== null && <div className="habit-value-progress"><label htmlFor={`value-${habit.id}`}>Today's value</label><input id={`value-${habit.id}`} type="number" min="0" step="any" value={progressDrafts[habit.id] ?? (log?.value?.toString() ?? '')} onChange={event => setProgressDrafts(current => ({ ...current, [habit.id]: event.target.value }))} onBlur={() => { void saveProgress(habit) }} disabled={showArchived} placeholder="0" /><div className="habit-target-progress"><div><strong>{targetMetrics.target ? `${formatHabitNumber(targetMetrics.value)} / ${formatHabitNumber(targetMetrics.target)} ${habit.target_unit ?? ''}` : `Target unavailable${habit.target_unit ? ` · ${habit.target_unit}` : ''}`}</strong><small>{targetMetrics.percentage}%</small></div><div className="wide-progress" role="progressbar" aria-label={`${habit.name} daily target progress`} aria-valuenow={targetMetrics.percentage} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${targetMetrics.percentage}%` }} /></div><span className="habit-remaining">{targetMetrics.target ? targetMetrics.remaining > 0 ? `${formatHabitNumber(targetMetrics.remaining)} ${habit.target_unit ?? ''} remaining` : 'Target reached' : 'Enter a valid target in habit settings'}</span></div></div>}</div><div className="habit-row-actions"><span className={`habit-status ${log?.completed ? 'complete' : ''}`}>{log?.completed ? 'Complete' : targetBased ? 'In progress' : 'Pending'}</span><button className="icon-button" aria-label={`Edit ${habit.name}`} onClick={() => openEdit(habit)}><Pencil size={14} /></button><button className="icon-button" aria-label={showArchived ? `Restore ${habit.name}` : `Archive ${habit.name}`} onClick={() => { setActionError(''); void archiveHabit(habit.id, !showArchived).catch(error => setActionError(error instanceof Error ? error.message : 'We could not update this habit. Please try again.')) }}>{showArchived ? <RotateCcw size={14} /> : <Archive size={14} />}</button></div></article>
      })}</div>}
      <div className="task-footer"><span>{showArchived ? 'Archived habits' : `${todayDone} completed on selected day`}</span><span>{view === 'weekly' ? `${weeklyDone} weekly targets met` : `${activeHabits.length} active habits`}</span></div>
    </HabitCard>
  </>
}
