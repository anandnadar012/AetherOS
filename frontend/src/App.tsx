import { useEffect, useState } from 'react'
import { SectionPage, type PageName } from './pages/SectionPages'
import { useAuth } from './auth/auth-context'
import { useProfile } from './profile/profile-context'
import { useTaskData } from './tasks/task-context'
import { useHabitData } from './habits/habit-context'
import { formatHabitNumber, targetValueProgress, weeklyHabitProgress } from './habits/habit-progress'
import type { Habit, HabitLog } from './habits/habit-service'
import { DashboardRoutines, RoutinesPage } from './routines/RoutinesPage'
import { useRoutineData } from './routines/routine-context'
import { useStepTracking } from './fitness/step-tracking-context'
import { browserTimezone, formatDateKey, formatTaskTime, getLocalDateKey, recurrenceDescription, resolveTimezone, shiftDateKey } from './tasks/task-date'
import './App.css'

type IconName = 'grid' | 'calendar' | 'chart' | 'fitness' | 'book' | 'music' | 'journal' | 'spark' | 'bell' | 'search' | 'arrow' | 'check' | 'clock' | 'foot' | 'moon' | 'play' | 'sun' | 'target' | 'more' | 'leaf'

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></>,
    chart: <><path d="M3 3v18h18M7 14l4-4 4 3 6-7"/></>,
    fitness: <><path d="M6.5 6.5h11M6.5 17.5h11M4 9v6m16-6v6M2 10v4m20-4v4M6.5 4v16m11-16v16"/></>,
    book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></>,
    music: <><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></>,
    journal: <><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></>,
    spark: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z"/><path d="m19 14 1 2.5 2.5 1-2.5 1L19 21l-1-2.5-2.5-1 2.5-1 1-2.5Z"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    foot: <><path d="M12 22c-3 0-5-2-5-5 0-2 1-4 2-5l1-4a2 2 0 0 1 4 0l1 4c2 2 3 4 3 6 0 2-2 4-6 4ZM8 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM12 4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM16 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z"/></>,
    moon: <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>,
    play: <><circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4V8Z"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    leaf: <><path d="M20 4c-8 0-14 3-14 10a6 6 0 0 0 6 6c7 0 10-6 8-16Z"/><path d="M4 21c3-5 7-8 12-11"/></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

const nav = [
  { label: 'Dashboard', icon: 'grid' }, { label: 'Planner', icon: 'calendar' }, { label: 'Habits', icon: 'leaf' }, { label: 'Analytics', icon: 'chart' },
  { label: 'Fitness', icon: 'fitness' }, { label: 'Library', icon: 'book' }, { label: 'Music', icon: 'music' },
  { label: 'Routines', icon: 'clock' }, { label: 'Journal', icon: 'journal' }, { label: 'AI Coach', icon: 'spark' },
] as const
const pagePaths: Record<string, string> = { Dashboard: '/', Planner: '/planner', Habits: '/habits', Routines: '/routines', Analytics: '/analytics', Fitness: '/fitness', Library: '/library', Music: '/music', Journal: '/journal', 'AI Coach': '/ai-coach' }
const pageFromPath = () => Object.entries(pagePaths).find(([, path]) => path === window.location.pathname)?.[0] ?? 'Dashboard'

function App() {
  const { signOut } = useAuth()
  const { profile } = useProfile()
  const stepTracking = useStepTracking()
  const { userId, stateForDate, loadRange, setCompleted } = useTaskData()
  const { habits, habitsLoaded, habitsLoading, habitsError, refreshHabits, logsForRange, loadLogs, logsErrorForRange, logsLoadingForRange, logsLoadedForRange, saveLog } = useHabitData()
  const routineData = useRoutineData()
  const displayName = profile?.display_name ?? 'Your account'
  const username = profile?.username ?? ''
  const profileInitials = displayName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || username.slice(0, 2).toUpperCase()
  const timezone = resolveTimezone(profile?.timezone || browserTimezone())
  const stepRecord = stepTracking.state?.today ?? null
  const stepGoal = stepTracking.state?.dailyGoal ?? null
  const activityValue = !stepTracking.isAndroid ? 'Not connected'
    : stepTracking.loading ? 'Loading…'
      : stepRecord ? `${stepRecord.steps.toLocaleString()} steps`
        : stepTracking.state?.trackingRunning ? 'Waiting for sensor'
          : 'No steps recorded'
  const activityGoal = !stepTracking.isAndroid ? 'Android device required'
    : stepGoal ? `${stepGoal.toLocaleString()} daily goal`
      : 'No daily goal configured'
  const activityTrend = !stepTracking.isAndroid ? 'Device source unavailable'
    : stepTracking.state?.needsResume ? 'Resume tracking in Fitness'
      : stepTracking.state?.trackingRunning ? stepRecord?.partial
        ? `Partial · since ${formatActivityTime(new Date(stepRecord.coverageStartAt).toISOString(), timezone)}`
        : stepRecord ? `Updated ${formatActivityTime(new Date(stepRecord.updatedAt).toISOString(), timezone)}`
          : 'Tracking · waiting for sensor'
        : stepTracking.state?.trackingEnabled ? 'Tracking will resume when ready' : 'Enable tracking in Fitness'
  const activityProgress = stepGoal && stepRecord ? Math.min(100, Math.round(stepRecord.steps / stepGoal * 100)) : undefined
  const [todayKey, setTodayKey] = useState('')
  const [habitActionError, setHabitActionError] = useState('')
  const taskState = stateForDate(todayKey)
  const tasks = taskState.tasks
  const [active, setActive] = useState(pageFromPath)
  const [signOutError, setSignOutError] = useState('')
  const handleSignOut = async () => {
    const error = await signOut()
    setSignOutError(error ?? '')
  }
  const navigate = (page: string) => {
    const path = pagePaths[page] ?? '/'
    if (window.location.pathname !== path) window.history.pushState({}, '', path)
    setActive(pagePaths[page] ? page : 'Dashboard')
  }
  useEffect(() => {
    const syncRoute = () => setActive(pageFromPath())
    window.addEventListener('popstate', syncRoute)
    return () => window.removeEventListener('popstate', syncRoute)
  }, [])
  useEffect(() => {
    const updateToday = () => setTodayKey(getLocalDateKey(new Date(), timezone))
    updateToday()
    const timer = window.setInterval(updateToday, 60_000)
    return () => window.clearInterval(timer)
  }, [timezone])
  const weekDay = todayKey ? (new Date(`${todayKey}T12:00:00Z`).getUTCDay() || 7) : 1
  const habitWeekStart = todayKey ? shiftDateKey(todayKey, 1 - weekDay) : ''
  const habitWeekEnd = habitWeekStart ? shiftDateKey(habitWeekStart, 6) : ''
  const taskWeekDates = habitWeekStart ? Array.from({ length: 7 }, (_, index) => shiftDateKey(habitWeekStart, index)) : []
  const routineState = routineData.stateForDate(todayKey)
  const taskWeekRows = taskWeekDates.map((date) => ({ date, ...stateForDate(date) }))
  const taskWeekDays = taskWeekRows.map((row) => ({
    date: row.date,
    label: formatDateKey(row.date, { weekday: 'short' }).toUpperCase(),
    total: row.tasks.length,
    completed: row.tasks.filter((task) => task.completed).length,
    loaded: row.loaded,
    error: row.error,
  }))
  const taskWeekTotal = taskWeekDays.reduce((total, day) => total + day.total, 0)
  const taskWeekCompleted = taskWeekDays.reduce((total, day) => total + day.completed, 0)
  const taskWeekLoading = taskWeekDays.some((day) => !day.loaded && !day.error)
  const taskWeekError = taskWeekDays.some((day) => day.error)
  const habitLogsLoaded = !!(habitWeekStart && habitWeekEnd && logsLoadedForRange(habitWeekStart, habitWeekEnd))
  useEffect(() => {
    if (!userId || !todayKey) return
    if (!habitsLoaded && !habitsLoading) void refreshHabits(userId).catch(() => undefined)
    if (habitWeekStart && habitWeekEnd) void loadLogs(habitWeekStart, habitWeekEnd).catch(() => undefined)
  }, [userId, todayKey, habitWeekStart, habitWeekEnd, habitsLoaded, habitsLoading, refreshHabits, loadLogs])
  useEffect(() => {
    if (userId && habitWeekStart && habitWeekEnd) void loadRange(habitWeekStart, habitWeekEnd).catch(() => undefined)
  }, [userId, habitWeekStart, habitWeekEnd, loadRange, taskState.loaded])
  const activeHabits = habits.filter(habit => habit.is_active)
  const dashboardHabitLogs = todayKey ? logsForRange(habitWeekStart, habitWeekEnd) : []
  const todayHabitDone = activeHabits.filter(habit => dashboardHabitLogs.some(log => log.habit_id === habit.id && log.log_date === todayKey && log.completed)).length
  const weeklyTargetsMet = activeHabits.filter(habit => habit.cadence === 'weekly' && weeklyHabitProgress(habit, dashboardHabitLogs).met).length
  const tasksComplete = tasks.filter((task) => task.completed).length
  const completionPercent = tasks.length ? Math.round((tasksComplete / tasks.length) * 100) : 0
  const dashboardActivity = [
    ...tasks.filter((task) => task.completed && task.completed_at).map((task) => ({
      key: `task:${task.taskType}:${task.id}`,
      at: task.completed_at!,
      title: task.title,
      note: task.taskType === 'recurring' ? 'Repeating task completed' : 'Task completed',
      icon: 'check' as IconName,
      color: 'violet',
    })),
    ...routineState.routines.filter((routine) => routine.scheduled).flatMap((routine) => routine.steps.filter((step) => step.completed && step.completed_at).map((step) => ({
      key: `routine:${step.id}:${todayKey}`,
      at: step.completed_at!,
      title: step.title,
      note: `${routine.title} · routine step completed`,
      icon: 'clock' as IconName,
      color: 'amber',
    }))),
  ].sort((a, b) => b.at.localeCompare(a.at))
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate('Dashboard') }} aria-label="Aether home">
          <span className="brand-mark"><Icon name="spark" size={20} /></span><span>AETHER<span className="brand-os">OS</span></span>
        </a>
        <div className="profile-card">
          <div className="avatar">{profileInitials}<span className="online-dot" /></div>
          <div className="profile-copy"><strong>{displayName}</strong><span>@{username}</span></div>
          <button className="icon-button profile-menu" aria-label="Profile options"><Icon name="more" /></button>
        </div>
        <div className="nav-label">YOUR SPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {nav.map((item) => <button key={item.label} className={`nav-item ${active === item.label ? 'active' : ''}`} onClick={() => navigate(item.label)} aria-current={active === item.label ? 'page' : undefined}><Icon name={item.icon} /><span>{item.label}</span>{item.label === 'AI Coach' && <span className="nav-new">NEW</span>}</button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="streak-card"><span className="streak-icon"><Icon name="leaf" /></span><div><strong>Small steps</strong><span>1% better every day</span></div></div>
          <button className="sidebar-help" onClick={() => navigate('AI Coach')}><span className="help-icon"><Icon name="spark" /></span><span><strong>Reflect on a next step</strong><small>Open the coach preview</small></span><Icon name="arrow" size={16} /></button>
          <div className="sidebar-foot"><span>© 2024 AetherOS</span><button>Help center</button></div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar"><div className="breadcrumb"><span>YOUR SPACE</span><span className="crumb-slash">/</span><strong>{active.toUpperCase()}</strong></div><div className="top-actions"><span className="today-label"><span className="today-dot" /> PRIVATE DASHBOARD</span><button className="icon-button search-button" aria-label="Search"><Icon name="search" /></button><button className="icon-button notification-button" aria-label="Notifications"><Icon name="bell" /><i /></button><button className="logout-button" onClick={() => { void handleSignOut() }}>Log out</button><div className="top-avatar" aria-hidden="true">{profileInitials}</div></div></header>
        {signOutError && <div className="auth-action-error" role="alert">{signOutError}</div>}
        <div className="content-wrap">
          {active === 'Dashboard' ? <>
          <section className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-line" /> TODAY{todayKey ? ` · ${formatDateKey(todayKey, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}` : ''}</div><h1>Make today <span>count.</span></h1><p className="welcome-sub">Welcome back, {displayName}. Every small step forward adds up.</p></div><button className="date-button" onClick={() => navigate('Planner')}><Icon name="calendar" size={16} /> Today <span className="date-chevron">⌄</span></button></section>
          <section className="hero-card overview-card" aria-label="Personal overview and daily completion">
  <div className="hero-grid" />
  <div className="hero-content">
    <div className="hero-label"><span className="hero-label-dot" /> PERSONAL OVERVIEW</div>
    <h2>Small steps,<br /><span>steady progress.</span></h2>
    <p>{!taskState.loaded ? 'Loading today’s task summary…' : tasks.length ? `Today: ${tasksComplete} of ${tasks.length} planned tasks complete. Keep the next step manageable.` : 'No tasks planned for today yet. Add one small step when you are ready.'}</p>
    <div className="daily-progress"><div className="progress-label"><span>TODAY'S TASK COMPLETION</span><span>{taskState.loaded && tasks.length ? completionPercent : '—'}<small>{taskState.loaded && tasks.length ? '% complete' : 'no task data'}</small></span></div><div className="progress-track" role="progressbar" aria-label="Today's task completion" aria-valuenow={taskState.loaded && tasks.length ? completionPercent : undefined} aria-valuemin={0} aria-valuemax={100} aria-valuetext={!taskState.loaded ? 'Loading task completion' : tasks.length ? `${completionPercent}% complete` : 'No tasks planned'}><span style={{ width: (taskState.loaded && tasks.length ? completionPercent : 0) + '%' }} /></div><div className="progress-foot"><span>{taskState.loaded ? tasks.length - tasksComplete + ' tasks remaining' : 'Loading task records'}</span><span>From your plan</span></div></div>
  </div>
  <div className="completion-panel"><div className="completion-ring" style={{ '--progress': (taskState.loaded && tasks.length ? completionPercent : 0) * 3.6 + 'deg' } as React.CSSProperties}><div className="completion-inner"><span>TODAY</span><strong>{taskState.loaded && tasks.length ? completionPercent + '%' : '—'}</strong><small>{taskState.loaded && tasks.length ? 'COMPLETE' : 'NO TASK DATA'}</small></div></div><div className="completion-caption">Task completion</div><span className="hero-star star-one">✦</span><span className="hero-star star-two">✧</span></div>
</section>
          <section className="stat-grid" aria-label="Daily productivity metrics">
  <StatCard icon="check" label="HABIT CONSISTENCY" value={habitsLoaded && habitLogsLoaded ? activeHabits.length ? `${todayHabitDone} / ${activeHabits.length}` : 'No active habits' : 'Loading…'} goal="completed today · your habits" progress={habitsLoaded && habitLogsLoaded && activeHabits.length ? Math.round(todayHabitDone / activeHabits.length * 100) : undefined} color="mint" trend={habitsLoaded && habitLogsLoaded ? `${weeklyTargetsMet} weekly targets met` : 'Loading habit records'} />
  <StatCard icon="calendar" label="PLANNED TASKS" value={taskState.loaded ? tasks.length ? `${tasksComplete} / ${tasks.length}` : 'No tasks planned' : 'Loading…'} goal="completed today · from your plan" progress={taskState.loaded && tasks.length ? completionPercent : undefined} color="violet" trend={taskState.loaded ? `${tasks.length - tasksComplete} remaining` : 'Loading task records'} />
  <StatCard icon="book" label="READING TIME" value="Not connected" goal="No reading-session records" color="amber" trend="No sessions yet" />
  <StatCard icon="foot" label="ACTIVITY" value={activityValue} goal={activityGoal} progress={activityProgress} color="mint" trend={activityTrend} />
  <StatCard icon="moon" label="SCREEN TIME" value="Not connected" goal="No device usage source" color="rose" trend="Android app needed" />
</section>
          <section className="panel dashboard-habits-section" aria-labelledby="dashboard-habits-title"><div className="panel-header"><div><div className="section-kicker">SMALL ACTIONS, REPEATED</div><h3 id="dashboard-habits-title">Today’s Habits <span className="count-pill">{todayHabitDone}/{activeHabits.length}</span></h3></div><button className="subtle-link" onClick={() => navigate('Habits')}>Manage habits <Icon name="arrow" size={15}/></button></div>{(habitActionError || habitsError || logsErrorForRange(habitWeekStart, habitWeekEnd)) && <div className="task-error" role="alert">{habitActionError || habitsError || logsErrorForRange(habitWeekStart, habitWeekEnd)}<button className="text-action" onClick={() => { setHabitActionError(''); void refreshHabits(userId ?? undefined).catch(() => undefined); if (habitWeekStart && habitWeekEnd) void loadLogs(habitWeekStart, habitWeekEnd, true).catch(() => undefined) }}>Try again</button></div>}{!todayKey || habitsLoading && !habitsLoaded || userId && (!logsLoadedForRange(habitWeekStart, habitWeekEnd) || logsLoadingForRange(habitWeekStart, habitWeekEnd)) && !logsErrorForRange(habitWeekStart, habitWeekEnd) ? <p className="task-state" role="status">Loading your habits…</p> : habitsError || logsErrorForRange(habitWeekStart, habitWeekEnd) ? <p className="task-state">Your habit progress is unavailable. Use Try again to reload it.</p> : activeHabits.length === 0 ? <div className="task-state"><strong>No active habits yet</strong><p>Add a habit to start tracking daily progress.</p><button className="text-action" onClick={() => navigate('Habits')}>Create a habit →</button></div> : <div className="dashboard-habit-grid">{activeHabits.map(habit => { const log = dashboardHabitLogs.find(item => item.habit_id === habit.id && item.log_date === todayKey); return <DashboardHabitRow key={habit.id} habit={habit} log={log} logs={dashboardHabitLogs} navigate={navigate} onToggle={() => { setHabitActionError(''); void saveLog(habit.id, todayKey, { completed: !log?.completed }).catch(error => setHabitActionError(error instanceof Error ? error.message : 'We could not update this habit. Please try again.')) }} /> })}</div>}<div className="task-footer"><span>{todayHabitDone} completed today</span><span>{weeklyTargetsMet} weekly targets met</span></div></section>
          <DashboardRoutines date={todayKey} navigate={() => navigate('Routines')} />
          <div className="dashboard-grid"><section className="panel tasks-panel">
  <div className="panel-header"><div><div className="section-kicker">A PRACTICAL PLAN FOR TODAY</div><h3>Today's tasks <span className="count-pill">{tasksComplete}/{tasks.length}</span></h3></div><button className="subtle-link" onClick={() => navigate('Planner')}>Open planner <Icon name="arrow" size={15}/></button></div>
  {taskState.error && <div className="task-error" role="alert">{taskState.error}<button className="text-action" onClick={() => { if (habitWeekStart && habitWeekEnd) void loadRange(habitWeekStart, habitWeekEnd, true).catch(() => undefined) }}>Try again</button></div>}
  {!todayKey || taskState.loading && !taskState.loaded ? <p className="task-state" role="status">Loading your tasks…</p> : tasks.length === 0 ? <p className="task-state">No tasks planned for today yet. <button className="text-action" onClick={() => navigate('Planner')}>Add one in Planner →</button></p> : <div className="task-list">{tasks.map((task) => <button className={'task-row ' + (task.completed ? 'task-done' : '')} key={`${task.taskType}:${task.id}`} onClick={() => { void setCompleted(task, !task.completed).catch(() => undefined) }} aria-pressed={task.completed}><span className={'task-check ' + (task.completed ? 'checked' : '')}>{task.completed && <Icon name="check" size={14}/>}</span><span className="task-symbol"><Icon name="calendar" size={17}/></span><span className="task-copy"><strong>{task.title}{task.taskType === 'recurring' && <span className="recurrence-label">{recurrenceDescription(task.recurrence_type, task.weekdays)}</span>}</strong><small>{task.details || 'Planned task'} · {formatTaskTime(task.scheduled_time)}</small></span><span className="task-status">{task.completed ? 'Done' : 'To do'}</span></button>)}</div>}
  <div className="task-footer"><span><span className="footer-glow" />One step at a time</span><span>{tasksComplete} of {tasks.length} complete</span></div>
</section>
          <WeeklyTaskChart days={taskWeekDays} total={taskWeekTotal} completed={taskWeekCompleted} loading={taskWeekLoading} error={taskWeekError} onRetry={() => { if (habitWeekStart && habitWeekEnd) void loadRange(habitWeekStart, habitWeekEnd, true).catch(() => undefined) }} />
          <section className="panel activity-panel"><div className="panel-header"><div><div className="section-kicker">RECORDED TODAY</div><h3>Today's activity</h3></div><span className="count-pill">{dashboardActivity.length}</span></div>{!todayKey || taskState.loading && !taskState.loaded || routineState.loading && !routineState.loaded ? <p className="task-state" role="status">Loading today’s activity…</p> : taskState.error || routineState.error ? <div className="task-error" role="alert">Some activity records could not be loaded. <button className="text-action" onClick={() => { if (habitWeekStart && habitWeekEnd) void loadRange(habitWeekStart, habitWeekEnd, true).catch(() => undefined); void routineData.loadDate(todayKey, true) }}>Try again</button></div> : dashboardActivity.length ? <div className="timeline">{dashboardActivity.slice(0, 6).map((event) => <div className="timeline-row" key={event.key}><span className="timeline-time">{formatActivityTime(event.at, timezone)}</span><span className={`timeline-icon ${event.color}`}><Icon name={event.icon} size={16}/></span><span className="timeline-copy"><strong>{event.title}</strong><small>{event.note}</small></span><span className="event-check"><Icon name="check" size={13}/></span></div>)}</div> : <p className="task-state">No task completions or routine steps recorded today yet.</p>}</section>
          <section className="panel quote-panel"><span className="quote-mark">“</span><div className="section-kicker">A THOUGHT TO CARRY WITH YOU</div><blockquote>It always seems impossible until it's done.</blockquote><div className="quote-author"><span /> NELSON MANDELA</div><span className="quote-stars">✦<br/>✧</span></section></div>
          <footer className="page-footer"><span>YOUR DATA, YOUR DAY. <span>1% BETTER, EVERY DAY.</span></span><span>Made for progress, not perfection <b>✦</b></span></footer>
          </> : active === 'Routines' ? <RoutinesPage /> : <SectionPage page={active as PageName} navigate={navigate} />}
        </div>
      </main>
    </div>
  )
}
function DashboardHabitRow({ habit, log, logs, navigate, onToggle }: { habit: Habit; log: HabitLog | undefined; logs: HabitLog[]; navigate: (page: string) => void; onToggle: () => void }) {
  const numericProgress = targetValueProgress(log?.value, habit.target)
  const numericTarget = habit.cadence === 'daily' && numericProgress.target !== null
  const weeklyProgress = weeklyHabitProgress(habit, logs)
  const weeklyTarget = habit.cadence === 'weekly' && weeklyProgress.target > 0
  const completed = !!log?.completed
  return <article className={`dashboard-habit-card ${completed ? 'habit-is-complete' : ''}`}>
    <div className="dashboard-habit-heading"><span className="habit-dashboard-icon"><Icon name="leaf" size={16}/></span><strong>{habit.name}</strong><span className={`habit-dashboard-status ${completed ? 'complete' : ''}`}>{numericTarget ? numericProgress.reached ? 'Target reached' : 'In progress' : weeklyTarget ? weeklyProgress.met ? 'Target met' : 'In progress' : completed ? 'Complete' : 'Pending'}</span></div>
    {numericTarget ? <div className="dashboard-habit-details"><div className="habit-inline-value"><span>{formatHabitNumber(numericProgress.value)} / {formatHabitNumber(numericProgress.target!)}{habit.target_unit ? ` ${habit.target_unit}` : ''}</span><b>{numericProgress.percentage}%</b></div><div className="habit-inline-track" role="progressbar" aria-label={`${habit.name} daily target progress`} aria-valuenow={numericProgress.percentage} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${numericProgress.percentage}%` }}/></div><small className="habit-inline-remaining">{numericProgress.remaining > 0 ? `${formatHabitNumber(numericProgress.remaining)}${habit.target_unit ? ` ${habit.target_unit}` : ''} remaining` : 'Target reached'}</small><button type="button" className="habit-progress-action" onClick={() => navigate('Habits')}>Update progress</button></div>
      : weeklyTarget ? <div className="dashboard-habit-details"><div className="habit-inline-value"><span>{weeklyProgress.completed} / {weeklyProgress.target} {habit.target_unit || 'sessions'}</span><b>{weeklyProgress.percentage}%</b></div><div className="habit-inline-track" role="progressbar" aria-label={`${habit.name} weekly target progress`} aria-valuenow={weeklyProgress.percentage ?? 0} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${weeklyProgress.percentage ?? 0}%` }}/></div><small className="habit-inline-remaining">{weeklyProgress.remaining === 1 ? '1 session remaining' : `${weeklyProgress.remaining} sessions remaining`}</small><button type="button" className="habit-session-action" aria-pressed={completed} onClick={onToggle}>{completed ? 'Undo today’s session' : 'Mark today complete'}</button></div>
        : <div className="dashboard-habit-details manual-habit-details"><span>{habit.description || 'No numeric target set'}</span><button type="button" className={`habit-session-action ${completed ? 'checked' : ''}`} aria-pressed={completed} onClick={onToggle}>{completed ? 'Completed today' : 'Mark complete today'}</button></div>}
  </article>
}

function StatCard({icon,label,value,goal,progress,color,trend}:{icon:IconName;label:string;value:string;goal:string;progress?:number;color:string;trend:string}) { return <article className={`stat-card stat-${color}`}><div className="stat-top"><span className="stat-icon"><Icon name={icon} size={17}/></span><span className="stat-trend">{trend}</span></div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-goal">{goal}</div>{progress !== undefined && <div className="stat-progress"><span style={{width:`${progress}%`}}/></div>}</article> }

type TaskWeekDay = { date: string; label: string; total: number; completed: number; loaded: boolean; error: string | null }
function WeeklyTaskChart({ days, total, completed, loading, error, onRetry }: { days: TaskWeekDay[]; total: number; completed: number; loading: boolean; error: boolean; onRetry: () => void }) {
  const average = total ? Math.round(completed / total * 100) : null
  return <section className="panel week-panel">
    <div className="panel-header"><div><div className="section-kicker">YOUR CONSISTENCY</div><h3>Weekly task completion</h3></div></div>
    <div className="chart-legend"><span><i/>Daily tasks completed</span><span className="chart-average">Weekly average <b>{average === null ? '—' : `${average}%`}</b></span></div>
    {error ? <div className="task-error" role="alert">Weekly task records could not be loaded. <button className="text-action" onClick={onRetry}>Try again</button></div> : loading ? <p className="task-state" role="status">Loading this week’s task records…</p> : total === 0 ? <p className="task-state">No task records for this week yet.</p> : <div className="chart-wrap" role="img" aria-label={`Weekly task completion. ${completed} of ${total} tasks completed.`}>
      <div className="chart-y-labels"><span>100</span><span>75</span><span>50</span><span>25</span><span>0</span></div>
      <div className="chart-plot"><div className="chart-guides"><i/><i/><i/><i/><i/></div><div className="actual-week-bars">{days.map((day) => { const percentage = day.total ? Math.round(day.completed / day.total * 100) : null; return <div className="actual-week-column" key={day.date}><span>{percentage === null ? '—' : `${percentage}%`}</span><div className="actual-week-bar">{percentage !== null && <i style={{height: `${percentage}%`}}/>}</div><small>{day.label}</small></div> })}</div></div>
    </div>}
    <div className="chart-summary"><span><b>{completed} / {total}</b> tasks completed this week</span><span>Based on your dated task records</span></div>
  </section>
}

function formatActivityTime(value: string, timezone: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZone: timezone }).format(date)
}
export default App



