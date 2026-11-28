import { addDaysLocal, parseLocalDate } from './dates'
import type { DailyTodoWithTask, Subtask } from '../types'

/** Exact regex enforced by Postgres check constraint `tasks_recurrence_rule_format` in 0015_task_depth.sql */
export const RECURRENCE_RULE_REGEX =
  /^(daily|weekdays|weekly:(mon|tue|wed|thu|fri|sat|sun)(,(mon|tue|wed|thu|fri|sat|sun))*|monthly:([1-9]|[12][0-9]|3[01]))$/

export const RECURRENCE_WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type RecurrenceWeekday = (typeof RECURRENCE_WEEKDAYS)[number]

export type RecurrenceKind = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly'

export const WEEKDAY_LABELS: Record<RecurrenceWeekday, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
}

export const MAX_SUBTASKS_PER_TASK = 50
export const MAX_SUBTASK_TITLE_LENGTH = 200
export const MIN_DAILY_CAPACITY_MIN = 30
export const MAX_DAILY_CAPACITY_MIN = 960

export interface ParsedRecurrenceRule {
  kind: RecurrenceKind
  weekdays: RecurrenceWeekday[]
  monthDay: number
}

export function isValidRecurrenceRule(rule: string | null | undefined): boolean {
  if (!rule) return false
  return RECURRENCE_RULE_REGEX.test(rule)
}

export function parseRecurrenceRule(rule: string | null | undefined, fallbackDueDate?: string | null): ParsedRecurrenceRule {
  const defaultDay = fallbackDueDate ? parseLocalDate(fallbackDueDate).getDate() : 1
  if (!rule) {
    return { kind: 'none', weekdays: ['mon'], monthDay: defaultDay }
  }
  if (rule === 'daily') {
    return { kind: 'daily', weekdays: ['mon'], monthDay: defaultDay }
  }
  if (rule === 'weekdays') {
    return { kind: 'weekdays', weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'], monthDay: defaultDay }
  }
  if (rule.startsWith('weekly:')) {
    const raw = rule.slice('weekly:'.length).split(',').filter(Boolean)
    const unique = Array.from(new Set(raw)).filter((d): d is RecurrenceWeekday =>
      (RECURRENCE_WEEKDAYS as readonly string[]).includes(d)
    )
    const ordered = RECURRENCE_WEEKDAYS.filter((d) => unique.includes(d))
    return {
      kind: 'weekly',
      weekdays: ordered.length > 0 ? ordered : ['mon'],
      monthDay: defaultDay,
    }
  }
  if (rule.startsWith('monthly:')) {
    const n = Number(rule.slice('monthly:'.length))
    const clamped = Number.isInteger(n) && n >= 1 && n <= 31 ? n : defaultDay
    return { kind: 'monthly', weekdays: ['mon'], monthDay: clamped }
  }
  return { kind: 'none', weekdays: ['mon'], monthDay: defaultDay }
}

export function buildRecurrenceRule(input: {
  kind: RecurrenceKind
  weekdays?: RecurrenceWeekday[]
  monthDay?: number | string | null
}): string | null {
  if (input.kind === 'none') return null
  if (input.kind === 'daily') return 'daily'
  if (input.kind === 'weekdays') return 'weekdays'
  if (input.kind === 'weekly') {
    const selected = RECURRENCE_WEEKDAYS.filter((d) => (input.weekdays ?? []).includes(d))
    if (selected.length === 0) return null
    return `weekly:${selected.join(',')}`
  }
  if (input.kind === 'monthly') {
    const raw = typeof input.monthDay === 'string' ? Number(input.monthDay.trim()) : input.monthDay
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 31) {
      return null
    }
    return `monthly:${raw}`
  }
  return null
}

export interface RecurrenceValidationInput {
  kind: RecurrenceKind
  dueDate: string | null | undefined
  weekdays?: RecurrenceWeekday[]
  monthDay?: number | string | null
  untilDate?: string | null
}

export interface RecurrenceValidationResult {
  valid: boolean
  rule: string | null
  until: string | null
  error: string | null
}

/**
 * Validates recurrence form fields against the exact DB constraints in 0015_task_depth.sql.
 */
export function validateRecurrenceInput(input: RecurrenceValidationInput): RecurrenceValidationResult {
  const dueDate = input.dueDate?.trim() || null
  const untilDate = input.untilDate?.trim() || null

  if (input.kind === 'none') {
    return { valid: true, rule: null, until: null, error: null }
  }

  if (!dueDate) {
    return {
      valid: false,
      rule: null,
      until: null,
      error: 'Set a due date before enabling repeat.',
    }
  }

  if (input.kind === 'weekly') {
    const validDays = (input.weekdays ?? []).filter((d) =>
      (RECURRENCE_WEEKDAYS as readonly string[]).includes(d)
    )
    if (validDays.length === 0) {
      return {
        valid: false,
        rule: null,
        until: null,
        error: 'Pick at least one day of the week.',
      }
    }
  }

  if (input.kind === 'monthly') {
    const parsedDay =
      typeof input.monthDay === 'string' ? Number(input.monthDay.trim()) : input.monthDay
    if (
      parsedDay === null ||
      parsedDay === undefined ||
      !Number.isInteger(parsedDay) ||
      parsedDay < 1 ||
      parsedDay > 31
    ) {
      return {
        valid: false,
        rule: null,
        until: null,
        error: 'Enter a day of the month between 1 and 31.',
      }
    }
  }

  const rule = buildRecurrenceRule({
    kind: input.kind,
    weekdays: input.weekdays,
    monthDay: input.monthDay,
  })

  if (!rule || !isValidRecurrenceRule(rule)) {
    return {
      valid: false,
      rule: null,
      until: null,
      error: 'Invalid repeat rule.',
    }
  }

  if (untilDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(untilDate)) {
      return {
        valid: false,
        rule: null,
        until: null,
        error: 'Repeat end date must be a valid date.',
      }
    }
    if (untilDate < dueDate) {
      return {
        valid: false,
        rule: null,
        until: null,
        error: 'Repeat end date must be on or after the due date.',
      }
    }
  }

  return {
    valid: true,
    rule,
    until: untilDate,
    error: null,
  }
}

export function formatRecurrenceLabel(rule: string | null | undefined): string {
  if (!rule) return ''
  if (rule === 'daily') return 'Daily'
  if (rule === 'weekdays') return 'Weekdays'
  if (rule.startsWith('weekly:')) {
    const days = rule
      .slice('weekly:'.length)
      .split(',')
      .map((d) => WEEKDAY_LABELS[d as RecurrenceWeekday] ?? d)
    return `Weekly (${days.join(', ')})`
  }
  if (rule.startsWith('monthly:')) {
    const day = Number(rule.slice('monthly:'.length))
    return Number.isInteger(day) ? `Monthly (day ${day})` : 'Monthly'
  }
  return 'Repeats'
}

const ISO_DOW_MAP: Record<RecurrenceWeekday, number> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7,
}

function isoDow(dateStr: string): number {
  const dow = parseLocalDate(dateStr).getDay()
  return dow === 0 ? 7 : dow
}

/**
 * Pure local-date mirror of `public.next_occurrence(p_rule text, p_after date)` in 0015_task_depth.sql.
 * Used by the offline mock client and unit tests.
 */
export function nextOccurrenceLocal(rule: string | null | undefined, afterDate: string | null | undefined): string | null {
  if (!rule || !afterDate || !isValidRecurrenceRule(rule)) return null

  if (rule === 'daily') {
    return addDaysLocal(afterDate, 1)
  }

  if (rule === 'weekdays') {
    let d = addDaysLocal(afterDate, 1)
    while (isoDow(d) > 5) {
      d = addDaysLocal(d, 1)
    }
    return d
  }

  if (rule.startsWith('weekly:')) {
    const rawDays = rule.slice('weekly:'.length).split(',') as RecurrenceWeekday[]
    const targetIsoDays = new Set(rawDays.map((d) => ISO_DOW_MAP[d]).filter(Boolean))
    if (targetIsoDays.size === 0) return null
    for (let i = 1; i <= 7; i++) {
      const candidate = addDaysLocal(afterDate, i)
      if (targetIsoDays.has(isoDow(candidate))) {
        return candidate
      }
    }
    return null
  }

  if (rule.startsWith('monthly:')) {
    const dom = Number(rule.slice('monthly:'.length))
    if (!Number.isInteger(dom) || dom < 1 || dom > 31) return null
    const parsed = parseLocalDate(afterDate)
    let year = parsed.getFullYear()
    let monthIdx = parsed.getMonth() // 0-based

    for (let i = 0; i < 2; i++) {
      const lastDay = new Date(year, monthIdx + 1, 0).getDate()
      const clampedDay = Math.min(dom, lastDay)
      const targetStr = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`
      if (targetStr > afterDate) {
        return targetStr
      }
      monthIdx += 1
      if (monthIdx > 11) {
        monthIdx = 0
        year += 1
      }
    }
    return null
  }

  return null
}

/**
 * Sums `estimate_min` across all not-done daily todos that have a positive task estimate.
 */
export function calculatePlannedMinutes(todos: readonly DailyTodoWithTask[]): number {
  let total = 0
  for (const todo of todos) {
    if (todo.done) continue
    const est = todo.tasks?.estimate_min
    if (typeof est === 'number' && Number.isFinite(est) && est > 0) {
      total += est
    }
  }
  return total
}

/**
 * Formats planned minutes as `"≈ 3h 20m planned"`, `"≈ 2h planned"`, or `"≈ 45m planned"`.
 * Returns `null` when minutes <= 0.
 */
export function formatPlannedMinutes(totalMinutes: number): string | null {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return null
  const rounded = Math.round(totalMinutes)
  const hours = Math.floor(rounded / 60)
  const mins = rounded % 60
  if (hours > 0 && mins > 0) {
    return `≈ ${hours}h ${mins}m planned`
  }
  if (hours > 0) {
    return `≈ ${hours}h planned`
  }
  return `≈ ${mins}m planned`
}

/**
 * Returns true strictly when planned minutes exceed a configured daily capacity (30..960).
 */
export function isOverDailyCapacity(
  plannedMinutes: number,
  dailyCapacityMin: number | null | undefined
): boolean {
  if (dailyCapacityMin === null || dailyCapacityMin === undefined) return false
  if (!Number.isFinite(dailyCapacityMin) || dailyCapacityMin <= 0) return false
  return plannedMinutes > dailyCapacityMin
}

/**
 * Validates a daily capacity setting (null = no limit, or integer between 30 and 960).
 */
export function validateDailyCapacityMin(value: number | null): { valid: boolean; error: string | null } {
  if (value === null) return { valid: true, error: null }
  if (!Number.isInteger(value) || value < MIN_DAILY_CAPACITY_MIN || value > MAX_DAILY_CAPACITY_MIN) {
    return {
      valid: false,
      error: `Daily capacity must be between ${MIN_DAILY_CAPACITY_MIN} minutes and ${MAX_DAILY_CAPACITY_MIN / 60} hours.`,
    }
  }
  return { valid: true, error: null }
}

/** Runtime guard so mocked queries in tests never crash subtask widgets */
export function isSubtaskRecord(value: unknown): value is Subtask {
  if (!value || typeof value !== 'object') return false
  const rec = value as Record<string, unknown>
  return (
    typeof rec.id === 'string' &&
    typeof rec.task_id === 'string' &&
    typeof rec.title === 'string' &&
    typeof rec.done === 'boolean' &&
    typeof rec.sort_order === 'number'
  )
}
