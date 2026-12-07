import { Capacitor, registerPlugin } from '@capacitor/core'

export type SensorDetails = { available: boolean; name?: string; vendor?: string; version?: number }

export type StepSensorDiagnostics = {
  isAndroid: true
  manufacturer: string
  model: string
  androidVersion: string
  apiLevel: number
  activityRecognitionGranted: boolean
  notificationsAllowed: boolean
  stepCounter: SensorDetails
}

export type DailyStepRecord = {
  date: string
  steps: number
  timezone: string
  coverageStartAt: number
  partial: boolean
  partialReason: string | null
  updatedAt: number
}

export type StepTrackingState = {
  isAndroid: true
  ownerId: string
  timezone: string
  todayDate: string
  trackingEnabled: boolean
  trackingRunning: boolean
  needsResume: boolean
  dailyGoal: number | null
  activityRecognitionGranted: boolean
  notificationsAllowed: boolean
  today: DailyStepRecord | null
  history: DailyStepRecord[]
}

export type EnableTrackingResult = {
  started: boolean
  enabled?: boolean
  permissionDenied?: boolean
  notificationPermissionDenied?: boolean
  reason?: string
}

type StepSensorPlugin = {
  getDiagnostics(): Promise<StepSensorDiagnostics>
  getState(options: { ownerId: string; timezone: string }): Promise<StepTrackingState>
  enableTracking(options: { ownerId: string; timezone: string; dailyGoal: number | null }): Promise<EnableTrackingResult>
  stopTracking(options: { ownerId: string }): Promise<unknown>
  stopForLogout(): Promise<void>
  setDailyGoal(options: { ownerId: string; dailyGoal: number | null }): Promise<unknown>
  clearHistory(options: { ownerId: string }): Promise<{ cleared: boolean }>
  openAppSettings(): Promise<void>
}

export const isNativeAndroid = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
export const StepSensor = registerPlugin<StepSensorPlugin>('StepSensor')

export async function stopNativeTrackingForLogout() {
  if (isNativeAndroid()) await StepSensor.stopForLogout()
}
