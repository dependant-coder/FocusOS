import { differenceInCalendarDays } from 'date-fns'
import type { Course, Exam, Task, TimetableSlot } from '../types'
import { localDateString, parseLocalDate } from './dates'
import { PRIORITY_ORDER } from './constants'

export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/

export const COURSE_COLORS = [
  '#6366f1', // Indigo
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#8b5cf6', // Violet
  '#ef4444', // Red
  '#3b82f6', // Blue
  '#14b8a6', // Teal
  '#f97316', // Orange
] as const

/** Weekdays using 0 = Sunday .. 6 = Saturday everywhere */
export const WEEKDAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

export const WEEKDAY_SHORT_LABELS = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_REGEX.test(value.trim())
}

/**
 * Parse a time string ("HH:MM" or "HH:MM:SS") to total minutes from midnight.
 * Returns null if invalid.
 */
export function parseTimeToMinutes(timeStr: string | null | undefined): number | null {
  if (!timeStr) return null
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = match[3] !== undefined ? Number(match[3]) : 0
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    !Number.isInteger(seconds) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59 ||
    seconds < 0 ||
    seconds > 59
  ) {
    return null
  }
  return hours * 60 + minutes + seconds / 60
}

/** Validate that both times are valid and start_time < end_time */
export function isValidSlotTimeRange(startTime: string, endTime: string): boolean {
  const start = parseTimeToMinutes(startTime)
  const end = parseTimeToMinutes(endTime)
  if (start === null || end === null) return false
  return start < end
}

/** Normalize "HH:MM" or "HH:MM:SS" to "HH:MM:SS" for Postgres time columns */
export function normalizeTimeForDb(timeStr: string | null | undefined): string | null {
  if (!timeStr || !timeStr.trim()) return null
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = match[3] !== undefined ? Number(match[3]) : 0
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
    return null
  }
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** Format "HH:MM" or "HH:MM:SS" to input[type="time"] value "HH:MM" */
export function toTimeInputValue(timeStr: string | null | undefined): string {
  if (!timeStr) return ''
  const parts = timeStr.split(':')
  if (parts.length < 2) return ''
  return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`
}

/** Format "HH:MM" or "HH:MM:SS" into human-friendly 12-hour time like "9:30 AM" */
export function formatTimeShort(timeStr: string | null | undefined): string {
  if (!timeStr) return ''
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim())
  if (!match) return timeStr
  const rawHour = Number(match[1])
  const min = match[2]
  if (Number.isNaN(rawHour) || rawHour < 0 || rawHour > 23) return timeStr
  const period = rawHour >= 12 ? 'PM' : 'AM'
  const hour12 = rawHour % 12 || 12
  return `${hour12}:${min} ${period}`
}

/** Get the local weekday (0 = Sunday .. 6 = Saturday) without UTC shifting */
export function getLocalWeekday(now: Date = new Date()): number {
  return now.getDay()
}

export type ClassSlotStatus = 'completed' | 'in_progress' | 'upcoming'

export interface TodayClassItem {
  slot: TimetableSlot
  course: Course
  status: ClassSlotStatus
}

/**
 * Returns today's scheduled classes in the user's local timezone (0 = Sunday),
 * sorted chronologically by start_time. Archived courses are excluded.
 */
export function getTodaysClasses(
  slots: TimetableSlot[],
  courses: Course[],
  now: Date = new Date()
): TodayClassItem[] {
  const weekday = getLocalWeekday(now)
  const nowMinutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60
  const activeCourseMap = new Map<string, Course>()
  for (const c of courses) {
    if (!c.archived) {
      activeCourseMap.set(c.id, c)
    }
  }

  const items: TodayClassItem[] = []
  for (const slot of slots) {
    if (slot.weekday !== weekday) continue
    const course = activeCourseMap.get(slot.course_id)
    if (!course) continue

    const startMin = parseTimeToMinutes(slot.start_time) ?? 0
    const endMin = parseTimeToMinutes(slot.end_time) ?? 0
    let status: ClassSlotStatus = 'upcoming'
    if (nowMinutes >= endMin) {
      status = 'completed'
    } else if (nowMinutes >= startMin) {
      status = 'in_progress'
    }

    items.push({ slot, course, status })
  }

  return items.sort((a, b) => {
    const startDiff = (parseTimeToMinutes(a.slot.start_time) ?? 0) - (parseTimeToMinutes(b.slot.start_time) ?? 0)
    if (startDiff !== 0) return startDiff
    const endDiff = (parseTimeToMinutes(a.slot.end_time) ?? 0) - (parseTimeToMinutes(b.slot.end_time) ?? 0)
    if (endDiff !== 0) return endDiff
    return a.slot.id.localeCompare(b.slot.id)
  })
}

/**
 * Returns the currently running or next upcoming class today in local time,
 * or null if there are no remaining classes today.
 */
export function getNextClassToday(
  slots: TimetableSlot[],
  courses: Course[],
  now: Date = new Date()
): TodayClassItem | null {
  const todays = getTodaysClasses(slots, courses, now)
  return todays.find((item) => item.status !== 'completed') ?? null
}

/**
 * Computes whole calendar days from `now`'s local date until `examDate` (YYYY-MM-DD).
 * Uses local calendar dates only (never toISOString()).
 * Returns 0 on exam day (including at local midnight 00:00:00), 1 for tomorrow, negative if past.
 */
export function getExamCountdownDays(examDate: string, now: Date = new Date()): number {
  const todayStr = localDateString(now)
  const todayMidnight = parseLocalDate(todayStr)
  const examMidnight = parseLocalDate(examDate)
  return differenceInCalendarDays(examMidnight, todayMidnight)
}

export function formatExamCountdown(days: number): string {
  if (days < 0) {
    const abs = Math.abs(days)
    return abs === 1 ? 'Yesterday' : `${abs}d ago`
  }
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return `In ${days} days`
}

export interface NearestExamItem {
  exam: Exam
  course: Course | null
  daysUntil: number
}

/**
 * Finds the nearest upcoming exam (today or future in local time).
 */
export function getNearestExam(
  exams: Exam[],
  courses: Course[],
  now: Date = new Date()
): NearestExamItem | null {
  const courseMap = new Map(courses.map((c) => [c.id, c]))

  const upcoming = exams
    .map((exam) => ({
      exam,
      course: exam.course_id ? courseMap.get(exam.course_id) ?? null : null,
      daysUntil: getExamCountdownDays(exam.exam_date, now),
    }))
    .filter((item) => item.daysUntil >= 0)
    .sort((a, b) => {
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil
      const ta = a.exam.exam_time ? parseTimeToMinutes(a.exam.exam_time) ?? 1440 : 1440
      const tb = b.exam.exam_time ? parseTimeToMinutes(b.exam.exam_time) ?? 1440 : 1440
      if (ta !== tb) return ta - tb
      return a.exam.id.localeCompare(b.exam.id)
    })

  return upcoming[0] ?? null
}

/**
 * Returns incomplete tasks due within the next 48 hours from `now` in local time.
 * Excludes past/overdue tasks and tasks without a due_date.
 */
export function getTasksDueWithin48Hours(
  tasks: Task[],
  now: Date = new Date()
): Task[] {
  const nowMs = now.getTime()
  const horizonMs = nowMs + 48 * 60 * 60 * 1000

  const filtered = tasks.filter((task) => {
    if (task.status === 'done' || !task.due_date) return false

    if (task.due_time) {
      const normalized = normalizeTimeForDb(task.due_time)
      if (normalized) {
        const dueDt = new Date(`${task.due_date}T${normalized}`)
        if (!Number.isNaN(dueDt.getTime())) {
          const dueMs = dueDt.getTime()
          return dueMs >= nowMs && dueMs <= horizonMs
        }
      }
    }

    // Date-only task: must be today or future, and its local start-of-day is within 48h
    const daysUntil = getExamCountdownDays(task.due_date, now)
    if (daysUntil < 0) return false
    const startOfDueDayMs = parseLocalDate(task.due_date).getTime()
    return startOfDueDayMs <= horizonMs
  })

  return filtered.sort((a, b) => {
    const dateCmp = (a.due_date ?? '').localeCompare(b.due_date ?? '')
    if (dateCmp !== 0) return dateCmp
    const ta = a.due_time ? parseTimeToMinutes(a.due_time) ?? 1440 : 1440
    const tb = b.due_time ? parseTimeToMinutes(b.due_time) ?? 1440 : 1440
    if (ta !== tb) return ta - tb
    const pa = PRIORITY_ORDER[a.priority as keyof typeof PRIORITY_ORDER] ?? 99
    const pb = PRIORITY_ORDER[b.priority as keyof typeof PRIORITY_ORDER] ?? 99
    if (pa !== pb) return pa - pb
    return a.id.localeCompare(b.id)
  })
}

export interface CourseCodeCandidate {
  id: string
  code: string | null
  archived: boolean
}

/**
 * Resolves a course code case-insensitively against active (non-archived) courses.
 */
export function resolveActiveCourseByCode<T extends CourseCodeCandidate>(
  rawCode: string,
  courses: T[]
): T | null {
  const target = rawCode.trim().toLowerCase()
  if (!target) return null
  for (const course of courses) {
    if (course.archived || !course.code) continue
    if (course.code.trim().toLowerCase() === target) {
      return course
    }
  }
  return null
}

/** Runtime type guard for safely handling mocked useQuery responses in tests */
export function isCourseRecord(value: unknown): value is Course {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'name' in value &&
    'color' in value &&
    typeof (value as Course).color === 'string'
  )
}
