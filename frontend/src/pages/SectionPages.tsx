import { useEffect, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Clock3, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useProfile } from '../profile/profile-context'
import { useTaskData } from '../tasks/task-context'
import { browserTimezone, formatDateKey, formatTaskTime, getLocalDateKey, recurrenceDescription, resolveTimezone, shiftDateKey } from '../tasks/task-date'
import type { RecurringTaskInput, Task } from '../tasks/task-service'
import { HabitsPage } from '../habits/HabitsPage'
import { UnifiedPlannerPage } from '../planner/UnifiedPlannerPage'
import { FitnessPage as FitnessDiagnosticsPage } from '../fitness/FitnessPage'

export type PageName = 'Planner' | 'Habits' | 'Analytics' | 'Fitness' | 'Library' | 'Music' | 'Journal' | 'AI Coach'

type PageProps = { navigate: (page: string) => void }

const samplePill = <span className="sample-pill">SAMPLE DATA</span>

export function PageHeader({ eyebrow, title, description, action, sample = true }: { eyebrow: string; title: string; description: string; action?: React.ReactNode; sample?: boolean }) {
  return <section className="welcome-row subpage-welcome"><div><div className="eyebrow"><span className="eyebrow-line" />{eyebrow}{sample && ' · SAMPLE DATA'}</div><h1>{title}</h1><p className="welcome-sub">{description}</p></div>{action}</section>
}
export function PageCard({ title, kicker, children, className = '' }: { title: string; kicker?: string; children: React.ReactNode; className?: string }) {
  return <section className={`panel subpage-card ${className}`}>{kicker && <div className="section-kicker">{kicker}</div>}<h3>{title}</h3>{children}</section>
}
function PlannerPage({ navigate }: PageProps) {
  const { profile } = useProfile()
  const { userId, stateForDate, loadDate, createOneTime, createRecurring, updateOneTime, updateRecurring, removeOneTime, removeRecurring, skipRecurring, restoreRecurring, stopRecurring, setCompleted, reorder } = useTaskData()
  const timezone = resolveTimezone(profile?.timezone || browserTimezone())
  const [today, setToday] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
  const { tasks, loading, error, loaded } = stateForDate(selectedDate)
  const [showForm, setShowForm] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [title, setTitle] = useState('')
  const [details, setDetails] = useState('')
  const [scheduledTime, setScheduledTime] = useState('')
  const [repeat, setRepeat] = useState<'none' | 'daily' | 'weekly'>('none')
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Extract<Task, { taskType: 'recurring' }> | null>(null)
  const [skippedOccurrence, setSkippedOccurrence] = useState<Extract<Task, { taskType: 'recurring' }> | null>(null)

  useEffect(() => {
    const updateToday = () => {
      const current = getLocalDateKey(new Date(), timezone)
      setToday(current)
      setSelectedDate(value => value || current)
    }
    updateToday()
    const timer = window.setInterval(updateToday, 60_000)
    return () => window.clearInterval(timer)
  }, [timezone])
  useEffect(() => { if (selectedDate && userId) void loadDate(selectedDate).catch(() => undefined) }, [selectedDate, userId, loadDate])

  const resetForm = () => { setShowForm(false); setEditingTask(null); setTitle(''); setDetails(''); setScheduledTime(''); setRepeat('none'); setWeekdays([]); setStartDate(''); setEndDate(''); setFormError('') }
  const beginCreate = () => { resetForm(); setStartDate(today); setShowForm(true) }
  const beginEdit = (task: Task) => {
    setEditingTask(task); setTitle(task.title); setDetails(task.details ?? ''); setScheduledTime(task.scheduled_time?.slice(0, 5) ?? '')
    if (task.taskType === 'recurring') {
      setRepeat(task.recurrence_type); setWeekdays(task.weekdays); setStartDate(task.start_date); setEndDate(task.end_date ?? '')
    } else {
      setRepeat('none'); setWeekdays([]); setStartDate(shiftDateKey(task.task_date, 1)); setEndDate('')
    }
    setShowForm(true); setFormError('')
  }
  const submitTask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true); setFormError('')
    try {
      const input = { title, details: details || null, scheduled_time: scheduledTime || null }
      if (editingTask?.taskType === 'recurring') {
        if (repeat === 'none') {
          const stopInput: RecurringTaskInput = { ...input, recurrence_type: editingTask.recurrence_type, weekdays: editingTask.weekdays, start_date: editingTask.start_date, end_date: selectedDate }
          await updateRecurring(selectedDate, editingTask, stopInput)
        }
        else {
          const recurringInput: RecurringTaskInput = { ...input, recurrence_type: repeat, weekdays: repeat === 'weekly' ? weekdays : [], start_date: startDate, end_date: endDate || null }
          await updateRecurring(selectedDate, editingTask, recurringInput)
        }
      } else if (editingTask?.taskType === 'one_time') {
        if (repeat === 'none') await updateOneTime(selectedDate, editingTask, input)
        else {
          if (startDate <= editingTask.task_date) throw new Error('To preserve this one-time task and its completion history, start the repeat after its date.')
          const recurringInput: RecurringTaskInput = { ...input, recurrence_type: repeat, weekdays: repeat === 'weekly' ? weekdays : [], start_date: startDate, end_date: endDate || null }
          await createRecurring(selectedDate, recurringInput)
        }
      } else if (repeat === 'none') await createOneTime(selectedDate, input)
      else {
        const recurringInput: RecurringTaskInput = { ...input, recurrence_type: repeat, weekdays: repeat === 'weekly' ? weekdays : [], start_date: startDate, end_date: endDate || null }
        await createRecurring(selectedDate, recurringInput)
      }
      resetForm()
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'We could not save this task. Please try again.')
    } finally { setSaving(false) }
  }
  const doTaskAction = async (action: () => Promise<void>) => {
    setFormError('')
    try { await action() } catch (requestError) { setFormError(requestError instanceof Error ? requestError.message : 'We could not update your tasks. Please try again.') }
  }
  const deleteTaskRow = (task: Task) => {
    if (task.taskType === 'one_time') {
      void doTaskAction(() => removeOneTime(task))
      return
    }
    setDeleteTarget(task)
  }
  const shiftTask = (index: number, offset: number) => {
    const destination = index + offset
    if (destination < 0 || destination >= tasks.length) return
    const reordered = [...tasks]
    const [moved] = reordered.splice(index, 1)
    reordered.splice(destination, 0, moved)
    void doTaskAction(() => reorder(selectedDate, reordered))
  }

  return <><PageHeader eyebrow="PLAN YOUR NEXT STEP" title="Planner" description="Shape your day around the things that matter." sample={false} action={<button className="date-button" onClick={beginCreate}><Plus size={15} /> Add task</button>} />
    {skippedOccurrence && <div className="task-state" role="status">Occurrence removed for {formatDateKey(skippedOccurrence.occurrence_date, { month: 'long', day: 'numeric', year: 'numeric' })}. <button className="text-action" onClick={() => void doTaskAction(async () => { await restoreRecurring(skippedOccurrence.occurrence_date, skippedOccurrence); setSkippedOccurrence(null) })}>Undo</button></div>}
    <div className="task-date-nav" aria-label="Choose task date"><button className="icon-button" aria-label="Previous day" disabled={!selectedDate} onClick={() => setSelectedDate(shiftDateKey(selectedDate, -1))}><ArrowLeft size={16} /></button><div><strong>{selectedDate === today ? 'Today' : selectedDate ? formatDateKey(selectedDate, { weekday: 'long' }) : 'Loading date…'}</strong><span>{selectedDate ? formatDateKey(selectedDate, { month: 'long', day: 'numeric', year: 'numeric' }) : ' '} · {timezone}</span></div><button className="icon-button" aria-label="Next day" disabled={!selectedDate} onClick={() => setSelectedDate(shiftDateKey(selectedDate, 1))}><ArrowRight size={16} /></button>{selectedDate && selectedDate !== today && <button className="text-action" onClick={() => setSelectedDate(today)}>Back to today</button>}</div>
    {showForm && <form className="task-editor panel" onSubmit={submitTask}>
      <div className="task-editor-heading"><strong>{editingTask ? 'Edit task' : 'Add a task'}</strong><button type="button" className="icon-button" aria-label="Close task form" onClick={resetForm}><X size={16} /></button></div>
      <label>Task title<input maxLength={160} required autoFocus value={title} onChange={event => setTitle(event.target.value)} placeholder="What would you like to do?" /></label>
      <label>Description <span>(optional)</span><textarea maxLength={2000} value={details} onChange={event => setDetails(event.target.value)} placeholder="Add a little context" /></label>
      <label className="task-time-field">Scheduled time <span>(optional, local time)</span><input type="time" value={scheduledTime} onChange={event => setScheduledTime(event.target.value)} /></label>
      <label>Repeat<select value={repeat} onChange={event => setRepeat(event.target.value as 'none' | 'daily' | 'weekly')}><option value="none">Does not repeat</option><option value="daily">Every day</option><option value="weekly">Selected days of the week</option></select></label>
      {repeat !== 'none' && <>
        {repeat === 'weekly' && <fieldset className="weekday-field"><legend>Repeat on</legend><div>{[['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5], ['Sat', 6], ['Sun', 7]].map(([day, value]) => <label key={value}><input type="checkbox" checked={weekdays.includes(Number(value))} onChange={() => setWeekdays(current => current.includes(Number(value)) ? current.filter(item => item !== Number(value)) : [...current, Number(value)].sort((a, b) => a - b))} />{day}</label>)}</div></fieldset>}
        <div className="task-date-fields"><label>Start date<input required type="date" min={editingTask?.taskType === 'one_time' ? shiftDateKey(editingTask.task_date, 1) : undefined} value={startDate} onChange={event => setStartDate(event.target.value)} /></label><label>End date <span>(optional; leave blank to repeat indefinitely)</span><input type="date" min={startDate || undefined} value={endDate} onChange={event => setEndDate(event.target.value)} /></label></div>
        {editingTask?.taskType === 'one_time' && <p className="task-recurrence-note">The existing one-time task and completion remain unchanged. Repeating starts on the chosen start date.</p>}
      </>}
      {editingTask?.taskType === 'recurring' && <button type="button" className="stop-repeat-button" onClick={() => void doTaskAction(async () => { await stopRecurring(selectedDate, editingTask, selectedDate); resetForm() })}>Stop repeating after this date</button>}
      {formError && <p className="task-error" role="alert">{formError}</p>}
      <div className="task-editor-actions"><button type="button" className="text-action" onClick={resetForm}>Cancel</button><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : editingTask ? 'Save changes' : 'Add task'}</button></div>
    </form>}
    <div className="page-columns"><PageCard title="Your plan" kicker={`DAILY TASKS · ${tasks.filter(task => task.completed).length}/${tasks.length} COMPLETE`}>
      {error && <div className="task-error" role="alert">{error}<button className="text-action" onClick={() => { void loadDate(selectedDate, true).catch(() => undefined) }}>Try again</button></div>}
      {!selectedDate || loading && !loaded ? <p className="task-state" role="status">Loading your tasks…</p> : tasks.length === 0 ? <div className="task-state"><strong>{loaded ? 'Nothing planned yet' : 'Tasks will appear here'}</strong><p>Add a task to give this day a little structure.</p><button className="text-action" onClick={beginCreate}>Create your first task →</button></div> : <div className="task-manage-list">{tasks.map((task, index) => <article className={`task-manage-row ${task.completed ? 'is-complete' : ''}`} key={`${task.taskType}:${task.id}`}>
        <button className={`task-check ${task.completed ? 'checked' : ''}`} aria-label={task.completed ? `Mark ${task.title} incomplete` : `Mark ${task.title} complete`} aria-pressed={task.completed} onClick={() => void doTaskAction(() => setCompleted(task, !task.completed))}>{task.completed && <Check size={13} />}</button>
        <div className="task-manage-copy"><strong>{task.title}{task.taskType === 'recurring' && <span className="recurrence-label">{recurrenceDescription(task.recurrence_type, task.weekdays)}</span>}</strong>{task.details && <span>{task.details}</span>}<small><Clock3 size={12} />{formatTaskTime(task.scheduled_time)}</small></div>
        <div className="task-manage-actions"><button className="icon-button" aria-label={`Move ${task.title} up`} disabled={index === 0} onClick={() => shiftTask(index, -1)}><ArrowUp size={14} /></button><button className="icon-button" aria-label={`Move ${task.title} down`} disabled={index === tasks.length - 1} onClick={() => shiftTask(index, 1)}><ArrowDown size={14} /></button><button className="icon-button" aria-label={`Edit ${task.title}`} onClick={() => beginEdit(task)}><Pencil size={14} /></button><button className="icon-button delete-task-button" aria-label={task.taskType === 'recurring' ? `Delete occurrence or series for ${task.title}` : `Delete ${task.title}`} onClick={() => deleteTaskRow(task)}><Trash2 size={14} /></button></div>
      </article>)}</div>}
      <div className="task-footer"><span>{tasks.length - tasks.filter(task => task.completed).length} pending</span><span>{tasks.filter(task => task.completed).length} of {tasks.length} complete</span></div>
    </PageCard>
      <PageCard title="Make space for what matters" kicker="A GENTLE REMINDER"><p className="page-copy">Your plan is flexible. Leave room for breaks, changes, and rest.</p><button className="text-action" onClick={() => navigate('Journal')}>Reflect on your day →</button></PageCard></div>
    {deleteTarget && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDeleteTarget(null) }}><section className="panel task-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-recurring-title" aria-describedby="delete-recurring-description"><div className="section-kicker">REPEATING TASK</div><h3 id="delete-recurring-title">Remove “{deleteTarget.title}”?</h3><p id="delete-recurring-description">Choose whether to hide only the occurrence on {formatDateKey(deleteTarget.occurrence_date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} or delete the entire series.</p><div className="task-editor-actions"><button className="text-action" onClick={() => setDeleteTarget(null)}>Cancel</button><button className="text-action" onClick={() => void doTaskAction(async () => { await skipRecurring(selectedDate, deleteTarget); setSkippedOccurrence(deleteTarget); setDeleteTarget(null) })}>Delete only this occurrence</button><button className="primary-button destructive-button" onClick={() => void doTaskAction(async () => { await removeRecurring(selectedDate, deleteTarget); setDeleteTarget(null); setSkippedOccurrence(null) })}>Delete entire series</button></div><small>Deleting the entire series also deletes all associated completion history. Stop repeating remains available in Edit.</small></section></div>}
  </>
}

function PlannerRoute({ navigate }: PageProps) {
  const [manageTasks, setManageTasks] = useState(false)
  if (manageTasks) return <div className="planner-manage-shell"><button className="text-action planner-back-unified" onClick={() => setManageTasks(false)}><ArrowLeft size={14}/>Back to unified planner</button><PlannerPage navigate={navigate}/></div>
  return <UnifiedPlannerPage navigate={navigate} onManageTasks={() => setManageTasks(true)}/>
}
function AnalyticsPage() {
 const [range, setRange] = useState('7 days')
 return <><PageHeader eyebrow="NOTICE YOUR PROGRESS" title="Analytics" description="Patterns from your sample activity. No device data is connected." action={<select className="select-period" aria-label="Time range" value={range} onChange={e=>setRange(e.target.value)}><option>7 days</option><option>30 days</option><option>90 days</option></select>} /><div className="page-columns analytics-columns"><PageCard title="Daily completion" kicker={`${range.toUpperCase()} · SAMPLE`} className="wide-card"><div className="analytics-bars">{[62,78,54,88,72,96,0].map((n,i)=><div className="analytics-bar" key={i}><span>{n ? `${n}` : '—'}</span><i style={{height:`${Math.max(n,3)}%`}}/><small>{['MON','TUE','WED','THU','FRI','SAT','SUN'][i]}</small></div>)}</div></PageCard><PageCard title="Your snapshot" kicker="SAMPLE AVERAGES"><div className="mini-stat-grid"><span><b>74</b><small>Completion / day</small></span><span><b>6.2k</b><small>Steps / day</small></span><span><b>4.8</b><small>Habits / week</small></span></div></PageCard><PageCard title="A steady trend" kicker="INSIGHT"><p className="page-copy">Sample completion is strongest on weekends. Try protecting one small routine during busier weekdays.</p></PageCard></div></>
}
function FitnessPage() {
 return <FitnessDiagnosticsPage />
}
function LibraryPage() {
 const [query,setQuery]=useState('')
 const items=[['The Power of Tiny Habits','James Clear · 8 min read','Reading'],['A beginner’s guide to mindful breaks','AetherOS · 5 min read','Wellbeing'],['Designing a calmer morning','AetherOS · 6 min read','Focus']].filter(item=>item.join(' ').toLowerCase().includes(query.toLowerCase()))
 return <><PageHeader eyebrow="COLLECT IDEAS THAT MOVE YOU" title="Library" description="A small sample shelf for things worth learning." action={<input className="page-search" aria-label="Search library" placeholder="Search your library" value={query} onChange={e=>setQuery(e.target.value)} />} /><div className="resource-grid">{items.map(([title,meta,tag])=><article className="panel resource-card" key={title}><div className="resource-cover"><span>FIELD<br/>NOTES</span></div><span className="resource-tag">{tag}</span><h3>{title}</h3><p>{meta}</p><button className="text-action">Open reading preview →</button></article>)}{items.length===0&&<PageCard title="No matches" kicker="EMPTY SEARCH"><p className="page-copy">Try another title or topic.</p></PageCard>}</div></>
}
function MusicPage() {
 const [playing,setPlaying]=useState(false)
 const tracks=[['Soft focus','Ambient · 32 min'],['A slower morning','Piano · 18 min'],['Reset between tasks','Nature · 12 min']]
 return <><PageHeader eyebrow="SET THE TONE" title="Music" description="Sample focus soundscapes. Audio playback is not connected yet." /><PageCard title="A little room to focus" kicker="SAMPLE PLAYLIST" className="music-feature"><p className="page-copy">A calm set for your next deep work session.</p><button className="primary-button" onClick={()=>setPlaying(!playing)}>{playing?'Ⅱ  Pause preview':'▶  Preview playlist'}</button><span className="sample-note">{playing?'Preview state only — no audio is streaming.':'Sample playlist · 3 tracks · 62 min'}</span></PageCard><PageCard title="Made for this moment" kicker="YOUR MIX"><div className="track-list">{tracks.map(([name,meta],i)=><button className="track-row" key={name} onClick={()=>setPlaying(!playing)}><span className="track-number">{String(i+1).padStart(2,'0')}</span><span><b>{name}</b><small>{meta}</small></span><span>▶</span></button>)}</div></PageCard></>
}
function JournalPage() {
 const [entry,setEntry]=useState('');const [saved,setSaved]=useState(false)
 return <><PageHeader eyebrow="MAKE SPACE TO REFLECT" title="Journal" description="A private place to notice what’s working and what you need." /><div className="page-columns"><PageCard title="A note for today" kicker="MONDAY · SAMPLE ENTRY"><label className="field-label" htmlFor="journal-entry">What felt like a small win today?</label><textarea id="journal-entry" className="journal-editor" placeholder="Start wherever you are…" value={entry} onChange={e=>{setEntry(e.target.value);setSaved(false)}}/><div className="form-footer"><span>{saved?'Saved locally for this session.':'Your writing stays in this browser session.'}</span><button className="primary-button" onClick={()=>setSaved(true)} disabled={!entry.trim()}>Save entry</button></div></PageCard><PageCard title="Recent reflections" kicker="SAMPLE ENTRIES"><div className="reflection-item"><small>YESTERDAY · SAMPLE</small><p>“I made time for a walk and came back with a clearer head.”</p></div><div className="reflection-item"><small>SATURDAY · SAMPLE</small><p>“A little progress still counts as progress.”</p></div></PageCard></div></>
}
function CoachPage() {
 const [prompt,setPrompt]=useState('');const [submitted,setSubmitted]=useState(false)
 return <><PageHeader eyebrow="SUPPORT FOR YOUR NEXT STEP" title="AI Coach" description="A coaching interface preview. No AI model is connected and no prompts are sent." /><div className="coach-banner"><span className="coach-spark">✦</span><div><b>Your coach preview</b><p>This sample space can help you shape a goal or find a gentler next step once a coach is connected.</p></div>{samplePill}</div><PageCard title="What would you like to work through?" kicker="LOCAL PREVIEW"><div className="suggestion-list"><button onClick={()=>setPrompt('Help me make a habit feel easier')}>Make a routine feel easier</button><button onClick={()=>setPrompt('Help me plan a balanced day')}>Plan a balanced day</button><button onClick={()=>setPrompt('I need a little motivation')}>Find a little motivation</button></div><textarea className="page-textarea coach-input" aria-label="Message for coach preview" placeholder="Write a thought… (stays in this page)" value={prompt} onChange={e=>{setPrompt(e.target.value);setSubmitted(false)}}/><button className="primary-button" disabled={!prompt.trim()} onClick={()=>setSubmitted(true)}>Preview message</button>{submitted&&<p className="sample-note">Preview only: your message has not been sent to an AI service.</p>}</PageCard></>
}
export function SectionPage({ page, navigate }: { page: PageName } & PageProps) {
 switch(page){case 'Planner':return <PlannerRoute navigate={navigate}/>;case 'Habits':return <HabitsPage/>;case 'Analytics':return <AnalyticsPage/>;case 'Fitness':return <FitnessPage/>;case 'Library':return <LibraryPage/>;case 'Music':return <MusicPage/>;case 'Journal':return <JournalPage/>;case 'AI Coach':return <CoachPage/>}
}

