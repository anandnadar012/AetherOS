import { useState } from 'react'
import { Activity, CheckCircle2, CircleAlert, RotateCcw, Smartphone, Trash2 } from 'lucide-react'
import { useProfile } from '../profile/profile-context'
import { browserTimezone, resolveTimezone } from '../tasks/task-date'
import { useStepTracking } from './step-tracking-context'
import { StepSensor } from './step-sensor'
import type { DailyStepRecord } from './step-sensor'

function FitnessHeader() {
  return <section className="welcome-row subpage-welcome"><div><div className="eyebrow"><span className="eyebrow-line"/>MOVE WITH INTENTION</div><h1>Fitness</h1><p className="welcome-sub">Track steps from this Android device. Counts are stored locally and never uploaded.</p></div></section>
}

function FitnessCard({ title, kicker, children }: { title: string; kicker: string; children: React.ReactNode }) {
  return <section className="panel subpage-card"><div className="section-kicker">{kicker}</div><h3>{title}</h3>{children}</section>
}

export function FitnessPage() {
  const { profile } = useProfile()
  const timezone = resolveTimezone(profile?.timezone || browserTimezone())
  const { isAndroid, loading, diagnostics, state, error, refresh, enable, stop, setGoal, clearHistory } = useStepTracking()
  const [consentOpen, setConsentOpen] = useState(false)
  const [permissionMessage, setPermissionMessage] = useState('')
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [goalDraftOverride, setGoalDraftOverride] = useState<string | null>(null)
  const [goalError, setGoalError] = useState('')
  const [clearConfirm, setClearConfirm] = useState(false)

  const goalDraft = goalDraftOverride ?? state?.dailyGoal?.toString() ?? ''
  const historyByDate = new Map((state?.history ?? []).map(item => [item.date, item]))
  const weekDates = state?.todayDate ? Array.from({ length: 7 }, (_, index) => addDateDays(state.todayDate, index - 6)) : []
  const today = state?.today ?? null
  const goal = state?.dailyGoal ?? null
  const progress = goal && today ? Math.min(100, Math.round(today.steps / goal * 100)) : null
  const remaining = goal && today ? Math.max(0, goal - today.steps) : null
  const sensorAvailable = diagnostics?.stepCounter.available === true
  const canEnable = Boolean(isAndroid && !loading && sensorAvailable)
  const trackingActive = Boolean(state?.trackingRunning)

  const enableTracking = async () => {
    setBusy(true)
    setActionError('')
    setPermissionMessage('')
    try {
      const parsedGoal = goalDraft.trim() ? Number(goalDraft) : null
      if (parsedGoal !== null && (!Number.isSafeInteger(parsedGoal) || parsedGoal < 1)) {
        setGoalError('Enter a whole-number daily goal greater than zero, or leave it blank.')
        return
      }
      const result = await enable(parsedGoal)
      setConsentOpen(false)
      if (result.started) setGoalDraftOverride(null)
      else if (result.permissionDenied) setPermissionMessage('Activity Recognition permission was denied. Tracking stays off until you grant permission.')
      else if (result.notificationPermissionDenied) setPermissionMessage('Notification permission is needed so Android can show the ongoing tracking notice and Stop action.')
      else if (!result.started) setActionError(reasonMessage(result.reason))
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Tracking could not be enabled. Please try again.')
    } finally { setBusy(false) }
  }

  const stopTracking = async () => {
    setBusy(true)
    setActionError('')
    try { await stop() } catch { setActionError('Tracking could not be stopped from AetherOS. Use the notification Stop action or Android Settings.') }
    finally { setBusy(false) }
  }

  const saveGoal = async () => {
    const parsed = goalDraft.trim() ? Number(goalDraft) : null
    if (parsed !== null && (!Number.isSafeInteger(parsed) || parsed < 1)) {
      setGoalError('Enter a whole-number daily goal greater than zero, or leave it blank.')
      return
    }
    setGoalError('')
    setBusy(true)
    try { await setGoal(parsed); setGoalDraftOverride(null) } catch { setGoalError('The goal could not be saved on this device.') }
    finally { setBusy(false) }
  }

  const confirmClearHistory = async () => {
    setBusy(true)
    setActionError('')
    try { await clearHistory(); setGoalDraftOverride(null); setClearConfirm(false); setPermissionMessage('Local step history and the goal were cleared. Tracking is off.') }
    catch { setActionError('Local step history could not be cleared. Please try again.') }
    finally { setBusy(false) }
  }

  return <>
    <FitnessHeader />
    <div className="page-columns fitness-diagnostic-columns">
      <FitnessCard title="Automatic step tracking" kicker="ON-DEVICE ACTIVITY">
        {!isAndroid ? <div className="fitness-browser-state"><Smartphone size={19}/><div><strong>Android device not connected</strong><p>Automatic step tracking is available in the AetherOS Android app. Browser and PC data remains marked Not connected.</p></div></div>
          : loading && !diagnostics ? <p className="task-state" role="status">Checking this device…</p>
            : error && !diagnostics ? <div className="task-error" role="alert">{error}<button className="text-action" onClick={() => void refresh()}>Try again</button></div>
              : <>
                {diagnostics && <div className="fitness-device-details"><span>Device<strong>{diagnostics.manufacturer} {diagnostics.model}</strong></span><span>Android<strong>{diagnostics.androidVersion} · API {diagnostics.apiLevel}</strong></span><span>Step counter<strong>{sensorAvailable ? diagnostics.stepCounter.name || 'Available' : 'Unavailable'}</strong></span></div>}
                {!sensorAvailable && !loading && <div className="fitness-empty-state">This device does not provide a step counter to Android. AetherOS will not estimate or invent a step count.</div>}
                {sensorAvailable && <>
                  <div className="fitness-tracking-status"><span className={trackingActive ? 'status-running' : 'status-paused'} aria-hidden="true"/><div><strong>{trackingActive ? 'Tracking is on' : state?.needsResume ? 'Tracking paused' : state?.trackingEnabled ? 'Starting tracking…' : 'Tracking is off'}</strong><small>{trackingActive ? 'Step counter is active in the background' : state?.needsResume ? statusReason(state?.today?.partialReason) : state?.trackingEnabled ? 'Waiting for Android to start the foreground service' : 'Enable tracking when you are ready'}</small></div></div>

                  <section className="fitness-today-card" aria-labelledby="fitness-today-heading">
                    <div className="fitness-today-heading"><div><div className="section-kicker">{state?.todayDate ?? 'TODAY'}</div><h4 id="fitness-today-heading">Today’s steps</h4></div><Activity size={17}/></div>
                    <strong className="fitness-step-total">{today ? today.steps.toLocaleString() : trackingActive ? 'Waiting…' : '—'}</strong>
                    {goal && today ? <><div className="fitness-goal-line"><span>{today.steps.toLocaleString()} / {goal.toLocaleString()} steps</span><b>{progress}%</b></div><div className="fitness-goal-track" role="progressbar" aria-label="Today's step goal progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress ?? 0}><span style={{ width: `${progress}%` }}/></div><small className="fitness-goal-remaining">{remaining ? `${remaining.toLocaleString()} steps remaining` : 'Daily goal reached'}</small></> : <p className="fitness-goal-remaining">{goal ? 'No step count has been recorded today.' : 'Set a daily goal to see progress.'}</p>}
                    {today && <div className="fitness-coverage-notice">{today.partial ? <><CircleAlert size={13}/><span>Partial day · tracking began or resumed at {formatTime(today.coverageStartAt, timezone)}. Steps before then are not included.</span></> : <><CheckCircle2 size={13}/><span>Tracking coverage began at local midnight.</span></>}</div>}
                    {today && <small className="fitness-updated">Last updated {formatTime(today.updatedAt, timezone)}</small>}
                  </section>

                  <div className="fitness-goal-editor"><label htmlFor="step-goal">Daily step goal <span>(optional)</span></label><div><input id="step-goal" type="number" min="1" max="100000" step="1" inputMode="numeric" placeholder="e.g. 8000" value={goalDraft} onChange={event => { setGoalDraftOverride(event.target.value); setGoalError('') }}/><button className="secondary-button" onClick={() => void saveGoal()} disabled={busy}>Save goal</button></div>{goalError && <small className="fitness-inline-error" role="alert">{goalError}</small>}</div>

                  <div className="fitness-tracking-actions">{trackingActive ? <button className="danger-button" onClick={() => void stopTracking()} disabled={busy}>Stop tracking</button> : <button className="primary-button" onClick={() => setConsentOpen(true)} disabled={!canEnable || busy}>{state?.needsResume ? <><RotateCcw size={14}/>Resume tracking</> : 'Enable automatic step tracking'}</button>}<button className="text-action" onClick={() => void refresh()} disabled={busy}>Refresh</button></div>
                  {state?.needsResume && <p className="fitness-empty-state">Android stopped the tracker or the device restarted. Resume to establish a fresh baseline; time without tracking is not backfilled.</p>}
                  {consentOpen && <div className="fitness-permission-prompt" role="group" aria-label="Automatic step tracking consent"><strong>About automatic step tracking</strong><p>AetherOS reads the device step counter while tracking is enabled, including while you use other apps or lock the screen. Daily counts, counter baselines, dates, tracking times and your optional goal are stored only in this app on this device. Nothing is uploaded to Supabase.</p><p>Android will show an ongoing notification while tracking is on. Its Stop action or the Fitness page can turn tracking off. Android may pause tracking after a restart or due to battery restrictions; incomplete days will be labelled.</p><div><button className="secondary-button" onClick={() => setConsentOpen(false)} disabled={busy}>Cancel</button><button className="primary-button" onClick={() => void enableTracking()} disabled={busy}>{busy ? 'Requesting…' : 'Agree and enable'}</button></div></div>}
                </>}
              </>}
        {permissionMessage && <div className="fitness-empty-state" role="status">{permissionMessage}<div className="fitness-settings-actions"><button className="text-action" onClick={() => void StepSensor.openAppSettings().catch(() => setActionError('Android Settings could not be opened. Find AetherOS in Settings → Apps → Permissions.'))}>Open app settings</button><button className="text-action" onClick={() => setPermissionMessage('')}>Dismiss</button></div></div>}
        {actionError && <p className="task-error" role="alert">{actionError}</p>}
      </FitnessCard>

      <FitnessCard title="This week" kicker="LOCAL HISTORY · LAST 7 DAYS">
        {!isAndroid ? <p className="task-state">Weekly device activity is unavailable in this browser.</p> : state && weekDates.length ? <div className="fitness-history-list">{weekDates.map(date => <HistoryRow key={date} date={date} record={historyByDate.get(date) ?? null} timezone={timezone} todayDate={state.todayDate}/>)}</div> : loading ? <p className="task-state" role="status">Loading local step history…</p> : <p className="task-state">Recorded days will appear here after tracking starts.</p>}
        {isAndroid && state && (state.history.length > 0 || state.trackingEnabled || state.dailyGoal !== null) ? <button className="text-action fitness-clear-action" onClick={() => setClearConfirm(true)} disabled={busy}><Trash2 size={13}/>Clear local step history</button> : null}
        {clearConfirm && <div className="fitness-permission-prompt" role="alertdialog" aria-label="Clear local activity history"><p>This stops tracking and permanently deletes the step history and daily goal stored on this device. Continue?</p><div><button className="secondary-button" onClick={() => setClearConfirm(false)} disabled={busy}>Cancel</button><button className="danger-button" onClick={() => void confirmClearHistory()} disabled={busy}>{busy ? 'Clearing…' : 'Clear history'}</button></div></div>}
      </FitnessCard>

      <FitnessCard title="How tracking works" kicker="DEVICE PRIVACY">
        <p className="page-copy">The Android step counter reports a cumulative value since device reboot while it is activated. AetherOS stores the starting baseline and adds only positive counter changes. The step detector is not counted, so steps are not doubled.</p>
        <p className="page-copy">If tracking starts or resumes partway through a day, that date is marked partial. A reboot, permission loss, interruption or timezone change resets the baseline instead of filling in unknown activity.</p>
        <p className="page-copy">Android’s foreground service shows a persistent notification while active. Battery saver and manufacturer background limits can still stop a service; use the Fitness page to resume it. Automatic Health Connect access is not implemented.</p>
        {diagnostics && <p className="fitness-permission-state"><span className={diagnostics.activityRecognitionGranted ? 'granted' : 'needed'}>{diagnostics.activityRecognitionGranted ? <CheckCircle2 size={14}/> : <CircleAlert size={14}/>}Activity Recognition {diagnostics.activityRecognitionGranted ? 'granted' : 'not granted'}</span><span className={diagnostics.notificationsAllowed ? 'granted' : 'needed'}>{diagnostics.notificationsAllowed ? <CheckCircle2 size={14}/> : <CircleAlert size={14}/>}Notifications {diagnostics.notificationsAllowed ? 'enabled' : 'not enabled'}</span></p>}
      </FitnessCard>
    </div>
  </>
}

function HistoryRow({ date, record, timezone, todayDate }: { date: string; record: DailyStepRecord | null; timezone: string; todayDate: string }) {
  return <div className="fitness-history-row"><div><strong>{formatDay(date, todayDate)}</strong><small>{record ? record.partial ? `Partial · from ${formatTime(record.coverageStartAt, timezone)}` : date === todayDate ? 'Tracking since local midnight' : 'Tracked from local midnight' : 'No recorded data'}</small></div><b>{record ? `${record.steps.toLocaleString()} steps` : '—'}</b></div>
}

function formatTime(timestamp: number, timezone: string) {
  try { return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: timezone }).format(new Date(timestamp)) }
  catch { return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(timestamp)) }
}

function formatDay(date: string, today: string) {
  if (date === today) return 'Today'
  const [year, month, day] = date.split('-').map(Number)
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day, 12)))
}

function addDateDays(date: string, amount: number) {
  const [year, month, day] = date.split('-').map(Number)
  const value = new Date(Date.UTC(year, month - 1, day + amount))
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`
}

function reasonMessage(reason?: string) {
  if (reason === 'sensor-unavailable') return 'This device does not provide a step counter to Android.'
  if (reason === 'foreground-permission-required') return 'Android could not start the health tracking service. Check app permissions and try again.'
  if (reason === 'foreground-service-unavailable') return 'Android could not start the tracking service. Keep AetherOS visible and try again.'
  return 'Tracking could not be enabled. Check permissions and try again.'
}

function statusReason(reason?: string | null) {
  if (reason === 'device-restarted') return 'Device restarted; resume to set a new counter baseline.'
  if (reason === 'permission-revoked' || reason === 'permission-denied') return 'Activity Recognition permission is needed to resume.'
  if (reason === 'notifications-disabled' || reason === 'notifications-denied') return 'Enable notifications so Android can show the tracking notice.'
  if (reason === 'account-switched' || reason === 'signed-out') return 'Tracking stopped when the signed-in account changed.'
  return 'Tracking was interrupted. Resume to set a new counter baseline.'
}
