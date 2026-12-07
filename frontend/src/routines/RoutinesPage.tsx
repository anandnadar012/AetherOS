import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Archive, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Clock3, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { useProfile } from '../profile/profile-context'
import { browserTimezone, formatDateKey, formatTaskTime, getLocalDateKey, resolveTimezone, shiftDateKey } from '../tasks/task-date'
import { useRoutineData } from './routine-context'
import { routineProgress } from './routine-logic'
import type { RoutineInput, RoutineOccurrence, RoutineStep, RoutineStepInput } from './routine-service'

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
type DraftStep = { id?: string; title: string; description: string; scheduled_time: string }
const blankStep = (): DraftStep => ({ title: '', description: '', scheduled_time: '' })

export function RoutinesPage() {
  const { profile } = useProfile()
  const { userId, stateForDate, loadDate, historyForRange, loadHistory, create, update, archive, reorder, remove, setStepCompleted } = useRoutineData()
  const timezone = resolveTimezone(profile?.timezone || browserTimezone())
  const [today, setToday] = useState('')
  const [date, setDate] = useState('')
  const [editing, setEditing] = useState<RoutineOccurrence | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [time, setTime] = useState('')
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7])
  const [steps, setSteps] = useState<DraftStep[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [deleting, setDeleting] = useState<RoutineOccurrence | null>(null)
  const state = stateForDate(date)
  const historyFrom = date ? shiftDateKey(date, -29) : ''
  const history = historyForRange(historyFrom, date)

  useEffect(() => {
    const sync = () => { const current = getLocalDateKey(new Date(), timezone); setToday(current); setDate(value => value || current) }
    sync()
    const timer = window.setInterval(sync, 60_000)
    return () => window.clearInterval(timer)
  }, [timezone])
  useEffect(() => { if (date && userId) void loadDate(date) }, [date, userId, loadDate])
  useEffect(() => { if (date && historyFrom && userId) void loadHistory(historyFrom, date) }, [date, historyFrom, userId, loadHistory])

  const scheduled = useMemo(() => state.routines.filter(item => item.scheduled).sort((a, b) => a.sort_order - b.sort_order), [state.routines])
  const archived = state.routines.filter(item => !item.is_active)
  const overviewProgress = routineProgress(scheduled.flatMap(routine => routine.steps))
  const totalSteps = overviewProgress.total
  const completeSteps = overviewProgress.completed

  function begin(template: 'morning' | 'evening' | 'custom') {
    setEditing(null); setFormOpen(true); setError('')
    if (template === 'morning') {
      setTitle('Morning routine'); setDescription('Start the day with intention.'); setTime('07:00'); setWeekdays([1, 2, 3, 4, 5, 6, 7])
      setSteps([{ title: 'Drink a glass of water', description: '', scheduled_time: '' }, { title: 'Review today’s priorities', description: '', scheduled_time: '' }, { title: 'Take a few minutes to stretch', description: '', scheduled_time: '' }])
    } else if (template === 'evening') {
      setTitle('Evening routine'); setDescription('Create a calmer transition into rest.'); setTime('21:00'); setWeekdays([1, 2, 3, 4, 5, 6, 7])
      setSteps([{ title: 'Prepare for tomorrow', description: '', scheduled_time: '' }, { title: 'Put devices away', description: '', scheduled_time: '' }, { title: 'Read for a few minutes', description: '', scheduled_time: '' }])
    } else { setTitle(''); setDescription(''); setTime(''); setWeekdays([1, 2, 3, 4, 5, 6, 7]); setSteps([]) }
    setFormOpen(true)
  }
  function edit(routine: RoutineOccurrence) {
    setEditing(routine); setTitle(routine.title); setDescription(routine.description || ''); setTime(routine.scheduled_time?.slice(0, 5) || '')
    setWeekdays(routine.weekdays); setSteps(routine.steps.map(step => ({ id: step.id, title: step.title, description: step.description || '', scheduled_time: step.scheduled_time?.slice(0, 5) || '' })))
    setError(''); setFormOpen(true)
  }
  function closeForm() { setEditing(null); setFormOpen(false); setTitle(''); setDescription(''); setTime(''); setSteps([]); setError('') }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const input: RoutineInput = { title, description: description || null, scheduled_time: time || null, weekdays, sort_order: editing?.sort_order ?? state.routines.length, is_active: true }
    const stepInputs: RoutineStepInput[] = steps.filter(step => step.title.trim()).map((step, index) => ({ id: step.id, title: step.title, description: step.description || null, scheduled_time: step.scheduled_time || null, sort_order: index, is_active: true }))
    try {
      if (editing) await update(editing.id, input, stepInputs); else await create(input, stepInputs)
      closeForm(); await loadDate(date, true)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'We could not save this routine. Please try again.') }
    finally { setBusy(false) }
  }
  async function run(action: () => Promise<void>) {
    setActionError('')
    try { await action(); await loadDate(date, true) }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'We could not update this routine. Please try again.') }
  }
  function moveRoutine(index: number, delta: number) {
    const next = index + delta
    if (next < 0 || next >= scheduled.length) return
    const reordered = state.routines.filter(item => item.is_active).sort((a, b) => a.sort_order - b.sort_order)
    const from = reordered.findIndex(item => item.id === scheduled[index].id)
    const to = reordered.findIndex(item => item.id === scheduled[next].id)
    if (from < 0 || to < 0) return
    ;[reordered[from], reordered[to]] = [reordered[to], reordered[from]]
    void run(() => reorder(reordered))
  }
  function moveStep(index: number, delta: number) {
    setSteps(current => { const next = index + delta; if (next < 0 || next >= current.length) return current; const reordered = [...current]; [reordered[index], reordered[next]] = [reordered[next], reordered[index]]; return reordered })
  }
  const currentTime = date === today ? localClock(timezone) : '00:00'
  const nextRoutine = scheduled.filter(item => item.scheduled_time && item.scheduled_time.slice(0, 5) >= currentTime).sort((a, b) => (a.scheduled_time || '').localeCompare(b.scheduled_time || ''))[0]

  return <div className="routine-page">
    <section className="welcome-row subpage-welcome">
      <div><div className="eyebrow"><span className="eyebrow-line"/>DAILY STRUCTURE</div><h1>Routines</h1><p className="welcome-sub">Build a few dependable steps into the moments that matter.</p></div>
      <div className="routine-date-controls"><button className="icon-button" aria-label="Previous day" onClick={() => setDate(shiftDateKey(date, -1))}><ArrowLeft size={16}/></button><input aria-label="Selected routine date" type="date" value={date} onChange={event => setDate(event.target.value)}/><button className="icon-button" aria-label="Next day" onClick={() => setDate(shiftDateKey(date, 1))}><ArrowRight size={16}/></button><button className="text-action" onClick={() => setDate(today)}>Today</button></div>
    </section>

    <section className="panel routine-overview">
      <div><div className="section-kicker">{date ? formatDateKey(date, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase() : 'YOUR DAILY PLAN'}</div><h3>Scheduled routines</h3><p>{completeSteps} of {totalSteps} steps complete{totalSteps ? ' · ' + Math.round(completeSteps / totalSteps * 100) + '%' : ''}</p></div>
      <div className="routine-overview-side"><strong>{completeSteps}/{totalSteps}</strong><span>steps complete</span>{nextRoutine && <small><Clock3 size={12}/>Next: {nextRoutine.title} · {formatTaskTime(nextRoutine.scheduled_time)}</small>}</div>
    </section>

    {actionError && <div className="task-error" role="alert">{actionError}<button className="text-action" onClick={() => setActionError('')}>Dismiss</button></div>}
    {state.error && <div className="task-error" role="alert">{state.error}<button className="text-action" onClick={() => void loadDate(date, true)}>Try again</button></div>}

    {formOpen && <form className="panel routine-editor" onSubmit={event => { void submit(event) }}>
      <div className="panel-header"><div><div className="section-kicker">{editing ? 'EDIT ROUTINE' : 'CREATE ROUTINE'}</div><h3>{editing ? 'Update your routine' : 'Set up a routine'}</h3></div><button type="button" className="icon-button" aria-label="Close editor" onClick={closeForm}><X size={16}/></button></div>
      {error && <p className="task-error" role="alert">{error}</p>}
      <div className="routine-form-grid">
        <label>Routine name<input required maxLength={100} value={title} onChange={event => setTitle(event.target.value)} placeholder="e.g. Morning reset"/></label>
        <label>Start time <span className="routine-hint">optional</span><input type="time" value={time} onChange={event => setTime(event.target.value)}/></label>
        <label className="routine-description-field">Description <span className="routine-hint">optional</span><textarea maxLength={1000} value={description} onChange={event => setDescription(event.target.value)} placeholder="What is this routine for?"/></label>
      </div>
      <fieldset className="routine-weekdays"><legend>Scheduled days</legend>{days.map((day, index) => <label key={day}><input type="checkbox" checked={weekdays.includes(index + 1)} onChange={event => setWeekdays(current => event.target.checked ? [...current, index + 1].sort() : current.filter(value => value !== index + 1))}/><span>{day}</span></label>)}</fieldset>
      {!weekdays.length && <p className="routine-hint" role="alert">Choose at least one day to save this routine.</p>}
      <div className="routine-step-editor-heading"><span><strong>Steps</strong><small>Optional. A routine with no steps can still be scheduled.</small></span><button type="button" className="secondary-button" onClick={() => setSteps(current => [...current, blankStep()])}><Plus size={14}/>Add step</button></div>
      {steps.map((step, index) => <div className="routine-step-edit-row" key={step.id || 'draft-' + index}>
        <span className="routine-step-order">{index + 1}</span>
        <div className="routine-step-fields">
          <input aria-label={'Step ' + (index + 1) + ' name'} required value={step.title} maxLength={160} placeholder="Step name" onChange={event => setSteps(current => current.map((item, i) => i === index ? { ...item, title: event.target.value } : item))}/>
          <input aria-label={'Step ' + (index + 1) + ' description'} value={step.description} maxLength={1000} placeholder="Optional description" onChange={event => setSteps(current => current.map((item, i) => i === index ? { ...item, description: event.target.value } : item))}/>
          <input aria-label={'Step ' + (index + 1) + ' time'} type="time" value={step.scheduled_time} onChange={event => setSteps(current => current.map((item, i) => i === index ? { ...item, scheduled_time: event.target.value } : item))}/>
        </div>
        <div className="routine-step-actions"><button type="button" className="icon-button" aria-label={'Move step ' + (index + 1) + ' up'} disabled={index === 0} onClick={() => moveStep(index, -1)}><ArrowUp size={14}/></button><button type="button" className="icon-button" aria-label={'Move step ' + (index + 1) + ' down'} disabled={index === steps.length - 1} onClick={() => moveStep(index, 1)}><ArrowDown size={14}/></button><button type="button" className="icon-button danger-icon" aria-label={'Delete step ' + (index + 1)} onClick={() => setSteps(current => current.filter((_, i) => i !== index))}><Trash2 size={14}/></button></div>
      </div>)}
      <div className="form-footer"><span>Times use your local timezone.</span><div><button type="button" className="secondary-button" onClick={closeForm}>Cancel</button><button type="submit" className="primary-button" disabled={busy || !weekdays.length}>{busy ? 'Saving…' : editing ? 'Save routine' : 'Create routine'}</button></div></div>
    </form>}

    {!formOpen && <section className="routine-template-row" aria-label="Routine templates">
      <button className="panel routine-template-card" onClick={() => begin('morning')}><span className="routine-template-symbol morning-symbol">AM</span><span><strong>Morning routine</strong><small>Start your day with intention</small></span><Plus size={15}/></button>
      <button className="panel routine-template-card" onClick={() => begin('evening')}><span className="routine-template-symbol evening-symbol">PM</span><span><strong>Evening routine</strong><small>Settle into a calmer finish</small></span><Plus size={15}/></button>
      <button className="panel routine-template-card" onClick={() => begin('custom')}><span className="routine-template-symbol custom-symbol"><Plus size={15}/></span><span><strong>Custom routine</strong><small>Start with a blank structure</small></span><Plus size={15}/></button>
    </section>}

    <section className="panel routine-list-panel">
      <div className="panel-header"><div><div className="section-kicker">{date ? formatDateKey(date, { weekday: 'long' }).toUpperCase() + ' · ' + date : 'YOUR DAY'}</div><h3>Scheduled routines <span className="count-pill">{scheduled.length}</span></h3></div>{!formOpen && <button className="subtle-link" onClick={() => begin('custom')}><Plus size={15}/>Add routine</button>}</div>
      {!date || state.loading && !state.loaded ? <p className="task-state" role="status">Loading your routines…</p> : scheduled.length === 0 ? <div className="task-state"><strong>No routines scheduled for this day</strong><p>Choose a template or create a custom routine to add a little structure.</p>{!formOpen && <button className="text-action" onClick={() => begin('custom')}>Create a routine →</button>}</div> : <div className="routine-list">{scheduled.map((routine, index) => {
        const progress = routineProgress(routine.steps)
        const done = progress.completed
        const percent = progress.percentage
        const complete = progress.isComplete
        return <article className={'routine-card ' + (complete ? 'routine-complete' : '')} key={routine.id}>
          <header className="routine-card-header"><span className="routine-card-index">{String(index + 1).padStart(2, '0')}</span><div className="routine-card-title"><strong>{routine.title}</strong><small>{routine.description || 'A routine for your day'}</small></div>{routine.scheduled_time && <span className="routine-time"><Clock3 size={13}/>{formatTaskTime(routine.scheduled_time)}</span>}<div className="routine-card-actions"><button className="icon-button" aria-label={'Move ' + routine.title + ' up'} disabled={index === 0} onClick={() => moveRoutine(index, -1)}><ArrowUp size={14}/></button><button className="icon-button" aria-label={'Move ' + routine.title + ' down'} disabled={index === scheduled.length - 1} onClick={() => moveRoutine(index, 1)}><ArrowDown size={14}/></button><button className="icon-button" aria-label={'Edit ' + routine.title} onClick={() => edit(routine)}><Pencil size={14}/></button><button className="icon-button" aria-label={'Archive ' + routine.title} onClick={() => void run(() => archive(routine.id, true))}><Archive size={14}/></button><button className="icon-button danger-icon" aria-label={'Delete ' + routine.title} onClick={() => setDeleting(routine)}><Trash2 size={14}/></button></div></header>
          {!routine.steps.length ? <div className="routine-no-steps"><span>No active steps yet</span><button className="text-action" onClick={() => edit(routine)}>Add steps</button></div> : <><div className="routine-progress-row"><span>{done} of {routine.steps.length} steps complete</span><strong>{percent}%</strong></div><div className="routine-progress-track" role="progressbar" aria-label={routine.title + ' progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: percent + '%' }}/></div><div className="routine-steps-list">{routine.steps.map(step => <RoutineStepRow key={step.id} step={step} onToggle={completed => void run(() => setStepCompleted(routine.id, step.id, date, completed))}/>)}</div></>}
        </article>
      })}</div>}
    </section>

    <section className="panel routine-management-panel"><div className="panel-header"><div><div className="section-kicker">YOUR ROUTINE LIBRARY</div><h3>Archived routines <span className="count-pill">{archived.length}</span></h3></div></div>{archived.length ? <div className="routine-archived-list">{archived.map(routine => <div className="routine-archived-row" key={routine.id}><span><strong>{routine.title}</strong><small>{routine.steps.length} saved steps · {weekdayLabel(routine.weekdays)}</small></span><button className="secondary-button" onClick={() => void run(() => archive(routine.id, false))}><RotateCcw size={13}/>Restore</button></div>)}</div> : <p className="task-state">Archived routines will appear here.</p>}</section>

    <section className="panel routine-history-panel"><div className="panel-header"><div><div className="section-kicker">LAST 30 DAYS</div><h3>Completion history</h3></div><span className="count-pill">{history.items.length}</span></div>{history.error ? <p className="task-state" role="alert">{history.error}</p> : history.loading && !history.loaded ? <p className="task-state" role="status">Loading routine history…</p> : history.items.length === 0 ? <p className="task-state">Completed steps will appear here as you build your routine history.</p> : <div className="routine-history-list">{history.items.slice(0, 12).map((item, index) => <div className="routine-history-row" key={item.occurrence_date + item.completed_at + index}><span className="routine-history-check"><Check size={13}/></span><span><strong>{item.step_title}</strong><small>{item.routine_title} · {formatDateKey(item.occurrence_date, { weekday: 'short', month: 'short', day: 'numeric' })}</small></span><time>{new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: timezone }).format(new Date(item.completed_at))}</time></div>)}</div>}</section>

    {deleting && <div className="routine-dialog-backdrop" role="presentation"><section className="routine-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="routine-delete-title"><button className="icon-button routine-dialog-close" aria-label="Close confirmation" onClick={() => setDeleting(null)}><X size={16}/></button><div className="section-kicker">DELETE ROUTINE</div><h3 id="routine-delete-title">Delete “{deleting.title}”?</h3><p>This deletes the routine, its steps and all dated step completion history. This cannot be undone.</p><div><button className="secondary-button" onClick={() => setDeleting(null)}>Cancel</button><button className="danger-button" onClick={() => { const target = deleting; setDeleting(null); void run(() => remove(target.id)) }}><Trash2 size={14}/>Delete routine</button></div></section></div>}
  </div>
}

export function DashboardRoutines({ date, navigate }: { date: string; navigate: () => void }) {
  const { profile } = useProfile()
  const { userId, stateForDate, loadDate } = useRoutineData()
  const timezone = resolveTimezone(profile?.timezone || browserTimezone())
  const state = stateForDate(date)
  const routines = state.routines.filter(item => item.scheduled)
  const progress = routineProgress(routines.flatMap(routine => routine.steps))
  const steps = progress.total
  const completed = progress.completed
  useEffect(() => { if (date && userId) void loadDate(date) }, [date, userId, loadDate])
  const currentTime = localClock(timezone)
  const next = routines.filter(routine => routine.scheduled_time && routine.scheduled_time.slice(0, 5) >= currentTime).sort((a, b) => (a.scheduled_time || '').localeCompare(b.scheduled_time || ''))[0]
  return <section className="panel dashboard-routines-section" aria-labelledby="dashboard-routines-title">
    <div className="panel-header"><div><div className="section-kicker">A FEW STEADY ANCHORS</div><h3 id="dashboard-routines-title">Today’s Routines <span className="count-pill">{routines.length}</span></h3></div><button className="subtle-link" onClick={navigate}>Manage routines <ArrowRight size={15}/></button></div>
    {state.error ? <p className="task-state" role="alert">Routine data is unavailable. Open Routines to retry.</p> : !state.loaded || state.loading ? <p className="task-state" role="status">Loading today’s routines…</p> : routines.length === 0 ? <p className="task-state">No routines scheduled today. <button className="text-action" onClick={navigate}>Set up a routine →</button></p> : <><div className="dashboard-routine-summary"><strong>{completed} / {steps} steps</strong><span>{steps ? progress.percentage + '% complete' : 'No steps added yet'}</span>{next ? <small><Clock3 size={12}/>Next: {next.title} · {formatTaskTime(next.scheduled_time)}</small> : <small>Nothing else scheduled today</small>}</div><div className="dashboard-routine-list">{routines.map(routine => { const progress = routineProgress(routine.steps); return <div className="dashboard-routine-row" key={routine.id}><span><strong>{routine.title}</strong><small>{routine.steps.length ? progress.completed + ' / ' + routine.steps.length + ' steps complete' : 'No steps added yet'}</small></span><div className="routine-progress-track" role="progressbar" aria-label={routine.title + ' progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percentage}><span style={{ width: progress.percentage + '%' }}/></div></div> })}</div></>}
  </section>
}

function RoutineStepRow({ step, onToggle }: { step: RoutineStep; onToggle: (completed: boolean) => void }) {
  return <label className={'routine-step-row ' + (step.completed ? 'step-done' : '')}><input type="checkbox" checked={step.completed} onChange={event => onToggle(event.target.checked)}/><span className="routine-step-copy"><strong>{step.title}</strong>{step.description && <small>{step.description}</small>}</span>{step.scheduled_time && <span className="routine-step-time">{formatTaskTime(step.scheduled_time)}</span>}</label>
}
function weekdayLabel(weekdays: number[]) { return weekdays.slice().sort((a, b) => a - b).map(day => days[day - 1]).filter(Boolean).join(', ') }
function localClock(timezone: string) { return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: timezone }).format(new Date()) }
