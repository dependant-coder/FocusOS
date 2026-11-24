import { addDaysLocal, parseLocalDate, todayLocal } from './dates'

export interface HabitLike {
  id?: string
  name?: string
  frequency: 'daily' | 'weekdays' | 'weekends' | 'custom' | string
  custom_days?: string[] | null
  created_at?: string | null
}

const WEEKDAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

/**
 * Convert YYYY-MM-DD into a DST-safe UTC day number.
 */
function dateToDayNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000)
}

/**
 * Check if a habit is due on a given local date (YYYY-MM-DD).
 * Accounts for frequency, custom_days, and habit.created_at.
 */
export function isHabitDue(habit: HabitLike, dateStr: string): boolean {
  if (habit.created_at) {
    const createdLocal = habit.created_at.slice(0, 10)
    if (dateStr < createdLocal) return false
  }

  const d = parseLocalDate(dateStr)
  const dayIndex = d.getDay() // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  const dayName = WEEKDAY_NAMES[dayIndex]
  const isWeekday = dayIndex >= 1 && dayIndex <= 5
  const isWeekend = dayIndex === 0 || dayIndex === 6

  switch (habit.frequency) {
    case 'daily':
      return true
    case 'weekdays':
      return isWeekday
    case 'weekends':
      return isWeekend
    case 'custom': {
      if (!habit.custom_days || habit.custom_days.length === 0) return false
      const normalized = habit.custom_days.map((c) => c.toLowerCase().slice(0, 3))
      return normalized.includes(dayName)
    }
    default:
      return true
  }
}

export interface StreakResult {
  streak: number
  graceUsed: number
}

export interface StreakOptions {
  graceDays?: number
  maxLookbackDays?: number
}

/**
 * Calculate current streak walking backwards over DUE days only.
 * - Grace = at most `graceDays` forgiven missed due days in any rolling 7-day calendar window
 *   (greedy from the most recent day backwards).
 * - A miss is forgiven only if the streak continues with a completion before it;
 *   forgiven misses at the old end of a chain are not counted in graceUsed.
 * - When today is due and not yet completed, starts from yesterday and applies grace there too.
 */
export function currentStreak(
  habit: HabitLike,
  completedDates: Set<string> | string[],
  todayStr: string,
  opts: StreakOptions = {}
): StreakResult {
  const completedSet = completedDates instanceof Set ? completedDates : new Set(completedDates)
  if (completedSet.size === 0) {
    return { streak: 0, graceUsed: 0 }
  }

  const graceLimit = Math.max(0, opts.graceDays ?? 1)
  const maxLookback = opts.maxLookbackDays ?? 3650
  const createdLocal = habit.created_at ? habit.created_at.slice(0, 10) : null

  let cursor = todayStr
  const todayDue = isHabitDue(habit, cursor)
  const todayCompleted = completedSet.has(cursor)

  // If today is due and not completed yet, start from yesterday without breaking the streak
  if (todayDue && !todayCompleted) {
    cursor = addDaysLocal(cursor, -1)
  }

  let streak = 0
  let graceUsed = 0
  let tentativeGrace = 0
  let daysChecked = 0
  // Stores UTC day numbers of forgiven misses in descending order
  const forgivenDayNums: number[] = []

  while (daysChecked < maxLookback) {
    if (createdLocal && cursor < createdLocal) {
      break
    }

    if (isHabitDue(habit, cursor)) {
      if (completedSet.has(cursor)) {
        streak++
        // Any tentative misses newer than this completion are now backed by a completion before them
        if (tentativeGrace > 0) {
          graceUsed += tentativeGrace
          tentativeGrace = 0
        }
      } else {
        if (graceLimit === 0) {
          break
        }
        const dayNum = dateToDayNumber(cursor)
        // Count already-forgiven misses within the rolling 7-day window [dayNum, dayNum + 6]
        let missesInWindow = 0
        for (let i = forgivenDayNums.length - 1; i >= 0; i--) {
          if (forgivenDayNums[i] - dayNum < 7) {
            missesInWindow++
          } else {
            break
          }
        }

        if (missesInWindow < graceLimit) {
          forgivenDayNums.push(dayNum)
          tentativeGrace++
        } else {
          break
        }
      }
    }

    cursor = addDaysLocal(cursor, -1)
    daysChecked++
  }

  return { streak, graceUsed }
}

/**
 * Calculate longest streak across history walking over due days only,
 * honouring the same rolling 7-day window graceDays rule.
 */
export function longestStreak(
  habit: HabitLike,
  completedDates: Set<string> | string[],
  fromStr?: string,
  toStr?: string,
  opts: { graceDays?: number } = {}
): number {
  const completedSet = completedDates instanceof Set ? completedDates : new Set(completedDates)
  if (completedSet.size === 0) return 0

  const graceLimit = Math.max(0, opts.graceDays ?? 1)
  const start = fromStr || (habit.created_at ? habit.created_at.slice(0, 10) : '2024-01-01')
  const end = toStr || todayLocal()

  if (start > end) return 0

  // Collect all due days in [start, end] in ascending order
  interface DueEntry {
    dayNum: number
    done: boolean
  }
  const dueDays: DueEntry[] = []
  let cursor = start
  while (cursor <= end) {
    if (isHabitDue(habit, cursor)) {
      dueDays.push({
        dayNum: dateToDayNumber(cursor),
        done: completedSet.has(cursor),
      })
    }
    cursor = addDaysLocal(cursor, 1)
  }

  let maxStreak = 0
  let doneCount = 0
  let left = 0
  // Queue of missed due day indices currently inside dueDays[left..right]
  const activeMissIndices: number[] = []

  for (let right = 0; right < dueDays.length; right++) {
    const entry = dueDays[right]
    if (entry.done) {
      doneCount++
      if (doneCount > maxStreak) {
        maxStreak = doneCount
      }
    } else {
      if (graceLimit === 0) {
        left = right + 1
        doneCount = 0
        activeMissIndices.length = 0
        continue
      }

      // Find all misses in activeMissIndices inside the 7-day window [entry.dayNum - 6, entry.dayNum]
      let firstInWindowIdx = activeMissIndices.length
      for (let i = activeMissIndices.length - 1; i >= 0; i--) {
        if (entry.dayNum - dueDays[activeMissIndices[i]].dayNum < 7) {
          firstInWindowIdx = i
        } else {
          break
        }
      }

      const recentMissCount = activeMissIndices.length - firstInWindowIdx
      if (recentMissCount >= graceLimit) {
        // Must drop enough oldest misses in this 7-day window so fewer than graceLimit remain
        const dropCount = recentMissCount - graceLimit + 1
        const dropPos = firstInWindowIdx + dropCount - 1
        const newLeft = activeMissIndices[dropPos] + 1

        while (left < newLeft) {
          if (dueDays[left].done) doneCount--
          left++
        }
        // Remove dropped misses from activeMissIndices
        activeMissIndices.splice(0, dropPos + 1)
      }

      activeMissIndices.push(right)
    }
  }

  return maxStreak
}

/**
 * Calculate completion rate percentage (0-100) across a date range [fromStr, toStr].
 * Evaluates completed due days / total due days.
 */
export function completionRate(
  habit: HabitLike,
  completedDates: Set<string> | string[],
  fromStr: string,
  toStr: string
): number {
  const completedSet = completedDates instanceof Set ? completedDates : new Set(completedDates)
  let dueCount = 0
  let completedDueCount = 0

  let cursor = fromStr
  while (cursor <= toStr) {
    if (isHabitDue(habit, cursor)) {
      dueCount++
      if (completedSet.has(cursor)) {
        completedDueCount++
      }
    }
    cursor = addDaysLocal(cursor, 1)
  }

  if (dueCount === 0) return 0
  return Math.round((completedDueCount / dueCount) * 100)
}

/**
 * Supportive, non-shaming nudge copy for a habit that is due and pending today.
 * - Yesterday (previous due day) missed and today pending -> "Never miss twice. Today keeps your streak going."
 * - Two or more consecutive recent due days missed -> "Back on track today?"
 */
export function getHabitNudge(
  habit: HabitLike,
  completedDates: Set<string> | string[],
  todayStr: string
): string | null {
  const completedSet = completedDates instanceof Set ? completedDates : new Set(completedDates)
  if (!isHabitDue(habit, todayStr) || completedSet.has(todayStr)) {
    return null
  }

  const createdLocal = habit.created_at ? habit.created_at.slice(0, 10) : null
  let consecutiveMisses = 0
  let cursor = addDaysLocal(todayStr, -1)

  for (let i = 0; i < 14; i++) {
    if (createdLocal && cursor < createdLocal) break
    if (isHabitDue(habit, cursor)) {
      if (completedSet.has(cursor)) {
        break
      }
      consecutiveMisses++
      if (consecutiveMisses >= 2) break
    }
    cursor = addDaysLocal(cursor, -1)
  }

  if (consecutiveMisses === 1) {
    return 'Never miss twice. Today keeps your streak going.'
  }
  if (consecutiveMisses >= 2) {
    return 'Back on track today?'
  }
  return null
}
