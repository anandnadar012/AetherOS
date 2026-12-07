# AetherOS Phase 4A — Dashboard Data Audit

Audit date: 2026-11-13

## Dashboard data audit

| Dashboard item | Classification | Current source and accuracy |
| --- | --- | --- |
| Display name, username and timezone | Real Supabase data | Private `profiles` row through ProfileProvider. |
| Today’s date | Local calculation | Calculated from the profile IANA timezone; not device activity. |
| Task completion overview and today’s task list | Real Supabase data | TaskProvider reads the user’s dated one-time tasks, recurring occurrences, skip records and completion rows. The percentage is completed occurrences divided by planned occurrences; no tasks means no percentage. |
| Habit consistency and Today’s Habits | Real Supabase data | HabitProvider reads active habits and dated `habit_logs`; daily numeric progress reuses `habit-progress.ts`, and weekly goals use its weekly calculation. |
| Today’s Routines | Real Supabase data | RoutineProvider reads weekday-scheduled routines, active steps and occurrence-specific completion records; progress reuses `routine-logic.ts`. |
| Weekly task completion chart | Real Supabase data | Uses one user-scoped TaskProvider date-range load and dated task completion status. Days with no task records have no percentage. It is not a blended task/habit score. |
| Today’s activity | Real Supabase data | Lists completed task and routine-step records using their stored completion timestamps. Habit progress remains in its dedicated widget; `habit_logs` has no updated/completed timestamp suitable for a reliable event timeline. |
| Reading time | Not connected | The Library page currently uses a local hardcoded sample shelf. There is no reading-session table or saved reading progress in migrations. |
| Steps, exercise, calories and activity | Requires device/external integration | No fitness provider, sensor integration or dated activity table exists. The Fitness page’s sample content is not a data source. |
| Device-wide screen time | Requires Android native integration | A browser-only React app cannot call Android `UsageStatsManager`. There is no usage data table or native Android bridge in this repository. |
| Habit streak | Removed sample | The previous “7-day habit streak” was a hardcoded value, not derived from habit logs. |
| Fixed motivational quote and 1% slogan | Static editorial content | These are text content, not user metrics or activity records. |

## Fabricated Dashboard values removed

- Reading time: `24 min`, 30-minute goal, 80% bar and `+8 min` trend.
- Activity: `8,432 steps`, 10,000-step goal and 84% bar.
- Screen time: `3h 24m`, five-hour goal, 68% bar and `−12%` trend.
- Weekly chart sample percentages, sample 75% average and `+14%` comparison.
- Hardcoded 7-day streak and `7d` indicator.
- Hardcoded workout, deep-work and outdoor-walk timeline entries.

Unavailable sources now display “Not connected” or an empty state. The Dashboard does not infer progress for reading, fitness or screen time.

## Future integrations

### Android steps, workouts and calories

Prefer Android Health Connect over maintaining a custom pedometer or workout sensor pipeline. A native Android client must declare only the data-type permissions it actually reads (for example, steps, exercise sessions and total calories), explain the reason in context, and request user approval through Health Connect. Users may deny or revoke access; the UI must preserve manual use and show source/permission status. Store only the metrics and date ranges needed for the Dashboard, with an explicit `source` and import timestamp so device readings are distinguishable from manual records. Health Connect can expose device-derived steps on supported Android versions when an app has permission; availability is version and SDK-extension dependent.

The current repository is a React/Vite web application and has no Android project. A future Android deliverable therefore needs a native Android shell (for example, a Capacitor Android wrapper) and a small typed bridge from React to Kotlin/Java Health Connect APIs. Keep permission checks and synchronization in that bridge; return normalized dated records to the authenticated app. Do not make the web build claim device tracking.

### Device-wide screen time

`UsageStatsManager` is a native Android API and requires `android.permission.PACKAGE_USAGE_STATS`. Declaring it is not sufficient: the person must explicitly enable Usage access in Android Settings, typically opened with `Settings.ACTION_USAGE_ACCESS_SETTINGS`; handle devices that do not resolve that settings intent and re-check permission when the app resumes. `queryUsageStats` returns interval-aggregated usage and may expand requested bounds to interval boundaries, so define the local-day boundary in the profile/device timezone and reconcile those buckets carefully. `queryEvents` can support event-level processing, but screen/app usage is sensitive data.

Recommended architecture: native Android bridge obtains only daily aggregate duration by default, avoids uploading package names or an installed-app inventory, and returns a permission/source status plus date-keyed aggregates. Only sync to a future owner-scoped table if cross-device history is a product requirement; use authenticated Supabase access, RLS, minimal retention and a deletion path. Provide prominent disclosure and affirmative consent before opening Usage access settings. Keep the web experience in a clearly labelled “Not connected” state.

### Reading-time sessions

Manual reading duration is feasible without device access. A future Library flow can start/pause/finish a session, or let a user enter elapsed minutes. To persist actual sessions, add a forward-only migration for a private `reading_sessions` table (for example: `id`, `user_id`, optional library item/reference, `started_at`, `ended_at`, `duration_seconds`, `created_at`; constraints for positive duration and sensible timestamps; `(user_id, started_at)` index; owner-only RLS and grants). Use the authenticated user ID from the session, never a client-supplied owner, and derive daily totals by converting timestamps to the profile timezone. No table or UI persistence was added in this phase because there are currently no reading-session records or library database source.

## Security and performance notes

- Dashboard data continues to use the normal authenticated Supabase client and existing RLS.
- Task and routine data are read through their existing user/date-scoped providers; habit data comes from HabitProvider. Provider account-switch invalidation remains the cache boundary.
- The weekly chart requests a single bounded Monday–Sunday date range and reuses TaskProvider’s per-user/per-date cache. It does not query per day.
- No migration, database setting or remote project was changed.

## Official Android references

- [UsageStatsManager API](https://developer.android.com/reference/android/app/usage/UsageStatsManager)
- [Android Settings.ACTION_USAGE_ACCESS_SETTINGS](https://developer.android.com/reference/android/provider/Settings#ACTION_USAGE_ACCESS_SETTINGS)
- [Health Connect: steps](https://developer.android.com/health-and-fitness/health-connect/features/steps)
- [Health Connect: get started and request permissions](https://developer.android.com/health-and-fitness/health-connect/get-started)
- [Google Play user data policy](https://support.google.com/googleplay/android-developer/answer/10144311)
