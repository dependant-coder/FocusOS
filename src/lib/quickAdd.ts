import { z } from 'zod'
import { localDateString, addDaysLocal } from './dates'
import type { Priority, Category } from '../types'

export const QuickAddParsedSchema = z.object({
  title: z.string(),
  priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
  category: z.enum(['college', 'personal', 'skill']).optional(),
  courseId: z.string().optional(),
  courseCode: z.string().optional(),
  dueDate: z.string().optional(), // YYYY-MM-DD
  dueTime: z.string().optional(), // HH:MM:SS
  estimateMin: z.number().int().positive().optional(),
  toToday: z.boolean(),
})

export type QuickAddParsed = z.infer<typeof QuickAddParsedSchema>

export type QuickAddField = 'priority' | 'category' | 'course' | 'dueDate' | 'dueTime' | 'estimate'

export type DateOrder = 'dmy' | 'mdy'

export interface QuickAddCourseOption {
  id: string
  code: string | null
  archived: boolean
}

export interface ParseQuickAddOptions {
  ignore?: QuickAddField[]
  dateOrder?: DateOrder
  /**
   * When provided, `#CODE` tokens are matched case-insensitively against active
   * (`archived === false`) courses. Matching sets `courseId` to the course's `id`
   * and `courseCode` to its canonical code; unmatched or archived codes stay as
   * plain text in the title.
   */
  courses?: QuickAddCourseOption[]
}

/**
 * Detects whether the user's locale formats numeric dates as day-first ('dmy')
 * or month-first ('mdy'). Defaults to 'dmy' if locale cannot be determined.
 */
export function detectLocaleDateOrder(): DateOrder {
  try {
    const lang = typeof navigator !== 'undefined' ? navigator.language : undefined
    if (!lang) return 'dmy'
    const parts = new Intl.DateTimeFormat(lang).formatToParts(new Date(2000, 10, 25))
    const dayIdx = parts.findIndex((p) => p.type === 'day')
    const monthIdx = parts.findIndex((p) => p.type === 'month')
    if (dayIdx === -1 || monthIdx === -1) return 'dmy'
    return monthIdx < dayIdx ? 'mdy' : 'dmy'
  } catch {
    return 'dmy'
  }
}

const WEEKDAY_NAMES: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
}

const MONTH_NAMES: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
}

const WEEKDAY_PATTERN = Object.keys(WEEKDAY_NAMES).join('|')
const MONTH_PATTERN = Object.keys(MONTH_NAMES).join('|')
const DATE_PREPOSITION_PREFIX = '(?:(?:due\\s+)?(?:on|by|for|until|before)|due)'
const WEEKDAY_PREPOSITION_PREFIX = '(?:(?:due\\s+)?(?:on|by|next|this|until|before|for)|due)'
const CATEGORY_NAMES = new Set(['college', 'personal', 'skill'])

function isValidCalendarDate(year: number, monthIdx: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(monthIdx) || !Number.isInteger(day)) return false
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return false
  const dt = new Date(year, monthIdx, day)
  return dt.getFullYear() === year && dt.getMonth() === monthIdx && dt.getDate() === day
}

function getNextWeekdayDate(targetDay: number, fromDate: Date): string {
  const currentDay = fromDate.getDay()
  let daysAhead = targetDay - currentDay
  if (daysAhead <= 0) {
    daysAhead += 7
  }
  const target = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() + daysAhead)
  const y = target.getFullYear()
  const m = String(target.getMonth() + 1).padStart(2, '0')
  const d = String(target.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function resolveMonthDay(monthIdx: number, day: number, fromDate: Date): string | null {
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return null
  const refYear = fromDate.getFullYear()
  const refMonth = fromDate.getMonth()
  const refDay = fromDate.getDate()

  let targetYear = refYear
  if (monthIdx < refMonth || (monthIdx === refMonth && day < refDay)) {
    targetYear = refYear + 1
  }

  if (!isValidCalendarDate(targetYear, monthIdx, day)) {
    return null
  }

  const m = String(monthIdx + 1).padStart(2, '0')
  const d = String(day).padStart(2, '0')
  return `${targetYear}-${m}-${d}`
}

function parseValidTime(
  hStr: string,
  mStr: string | undefined,
  mer: string | undefined
): string | null {
  const rawHour = parseInt(hStr, 10)
  const min = mStr !== undefined ? parseInt(mStr, 10) : 0
  if (Number.isNaN(rawHour) || Number.isNaN(min) || min < 0 || min > 59) return null

  let hour = rawHour
  if (mer) {
    // 12-hour form requires 1..12 with am/pm
    if (rawHour < 1 || rawHour > 12) return null
    const isPm = mer.toLowerCase() === 'pm'
    if (isPm && hour < 12) hour += 12
    if (!isPm && hour === 12) hour = 0
  } else {
    // 24-hour form requires 0..23
    if (rawHour < 0 || rawHour > 23) return null
  }

  return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00`
}

function collapseSpaces(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

/**
 * Parses a free-form string into structured task properties.
 * Extracts tokens (!priority, #category, #course, dates, times, estimates) and cleans the title.
 * Never throws; invalid tokens remain untouched in the title.
 */
export function parseQuickAdd(
  input: string,
  referenceDate: Date = new Date(),
  options?: ParseQuickAddOptions
): QuickAddParsed {
  try {
    if (typeof input !== 'string' || !input.trim()) {
      return {
        title: '',
        toToday: true,
      }
    }

    const refDate =
      referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())
        ? referenceDate
        : new Date()
    const refTodayStr = localDateString(refDate)
    const ignored = new Set<QuickAddField>(options?.ignore ?? [])
    const dateOrder: DateOrder = options?.dateOrder ?? detectLocaleDateOrder()

    let text = input.trim()
    let priority: Priority | undefined
    let category: Category | undefined
    let courseId: string | undefined
    let courseCode: string | undefined
    let dueDate: string | undefined
    let dueTime: string | undefined
    let estimateMin: number | undefined
    let removedDateOrTime = false

    // 1. Priority: !crit, !critical, !1, !high, !2, !med, !medium, !3, !low, !4
    if (!ignored.has('priority')) {
      text = text.replace(
        /(?:^|\s)!(crit(?:ical)?|high|med(?:ium)?|low|[1-4])(?=\s|$)/i,
        (_, p: string) => {
          const val = p.toLowerCase()
          if (val === 'crit' || val === 'critical' || val === '1') priority = 'critical'
          else if (val === 'high' || val === '2') priority = 'high'
          else if (val === 'med' || val === 'medium' || val === '3') priority = 'medium'
          else if (val === 'low' || val === '4') priority = 'low'
          return ' '
        }
      )
    }

    // 2a. Category: #college, #personal, #skill
    if (!ignored.has('category')) {
      text = text.replace(/(?:^|\s)#(college|personal|skill)(?=\s|$)/i, (_, cat: string) => {
        category = cat.toLowerCase() as Category
        return ' '
      })
    }

    // 2b. Course: must start with a letter (e.g. #cs101); #123 stays plain text.
    // When options.courses is provided, match case-insensitively against ACTIVE courses only;
    // unmatched or archived codes stay verbatim in the title.
    if (!ignored.has('course')) {
      const providedCourses = options?.courses
      text = text.replace(/(?:^|\s)#([a-z][a-z0-9_-]*)(?=\s|$)/gi, (match, tag: string) => {
        if (courseId !== undefined) return match
        if (CATEGORY_NAMES.has(tag.toLowerCase())) return match

        if (providedCourses !== undefined) {
          const lower = tag.toLowerCase()
          const matched = providedCourses.find(
            (c) => !c.archived && typeof c.code === 'string' && c.code.trim().toLowerCase() === lower
          )
          if (!matched) {
            return match
          }
          courseId = matched.id
          courseCode = matched.code?.trim().toUpperCase() || tag.toUpperCase()
          return ' '
        }

        courseId = tag.toUpperCase()
        courseCode = tag.toUpperCase()
        return ' '
      })
    }

    // 3. Estimate: 1h30m, 2h, 45m, 90 min (must be > 0; 0m/0h stay in title)
    if (!ignored.has('estimate')) {
      text = text.replace(
        /(?:^|\s)(?:for\s+)?(?:approx\s+)?(\d+)\s*h(?:our)?s?\s*(\d+)\s*m(?:in)?s?(?=\s|$)/gi,
        (match, h: string, m: string) => {
          if (estimateMin !== undefined) return match
          const total = parseInt(h, 10) * 60 + parseInt(m, 10)
          if (!Number.isFinite(total) || total <= 0) return match
          estimateMin = total
          return ' '
        }
      )

      if (estimateMin === undefined) {
        text = text.replace(
          /(?:^|\s)(?:for\s+)?(?:approx\s+)?(\d+)\s*h(?:our)?s?(?=\s|$)/gi,
          (match, h: string) => {
            if (estimateMin !== undefined) return match
            const total = parseInt(h, 10) * 60
            if (!Number.isFinite(total) || total <= 0) return match
            estimateMin = total
            return ' '
          }
        )
      }

      if (estimateMin === undefined) {
        text = text.replace(
          /(?:^|\s)(?:for\s+)?(?:approx\s+)?(\d+)\s*m(?:in)?s?(?=\s|$)/gi,
          (match, m: string) => {
            if (estimateMin !== undefined) return match
            const total = parseInt(m, 10)
            if (!Number.isFinite(total) || total <= 0) return match
            estimateMin = total
            return ' '
          }
        )
      }
    }

    // 4. Time: by 5pm, at 17:30, 11:59pm, 9:00 am (validated 24h 0-23/0-59 or 12h 1-12 am/pm)
    if (!ignored.has('dueTime')) {
      text = text.replace(
        /(?:^|\s)(?:(?:due\s+)?(?:by|at|for|until|before)\s+|due\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?(?=\s|$)/gi,
        (match, h: string, m: string, mer?: string) => {
          if (dueTime !== undefined) return match
          const parsedTime = parseValidTime(h, m, mer)
          if (!parsedTime) return match
          dueTime = parsedTime
          removedDateOrTime = true
          return ' '
        }
      )

      if (dueTime === undefined) {
        text = text.replace(
          /(?:^|\s)(?:(?:due\s+)?(?:by|at|for|until|before)\s+|due\s+)?(\d{1,2})\s*(am|pm)(?=\s|$)/gi,
          (match, h: string, mer: string) => {
            if (dueTime !== undefined) return match
            const parsedTime = parseValidTime(h, undefined, mer)
            if (!parsedTime) return match
            dueTime = parsedTime
            removedDateOrTime = true
            return ' '
          }
        )
      }
    }

    // Normalize spaces before positional date matching
    text = collapseSpaces(text)

    // 5. Dates
    if (!ignored.has('dueDate')) {
      // 5a. today
      text = text.replace(
        new RegExp(`(?:^|\\s)(?:${DATE_PREPOSITION_PREFIX}\\s+)?today(?=\\s|$)`, 'i'),
        () => {
          dueDate = refTodayStr
          removedDateOrTime = true
          return ' '
        }
      )

      // 5b. tomorrow
      if (!dueDate) {
        text = text.replace(
          new RegExp(`(?:^|\\s)(?:${DATE_PREPOSITION_PREFIX}\\s+)?tomorrow(?=\\s|$)`, 'i'),
          () => {
            dueDate = addDaysLocal(refTodayStr, 1)
            removedDateOrTime = true
            return ' '
          }
        )
      }

      // 5c. next week
      if (!dueDate) {
        text = text.replace(
          new RegExp(`(?:^|\\s)(?:${DATE_PREPOSITION_PREFIX}\\s+)?next\\s+week(?=\\s|$)`, 'i'),
          () => {
            dueDate = addDaysLocal(refTodayStr, 7)
            removedDateOrTime = true
            return ' '
          }
        )
      }

      // 5d. in N days
      if (!dueDate) {
        text = text.replace(
          new RegExp(`(?:^|\\s)(?:${DATE_PREPOSITION_PREFIX}\\s+)?in\\s+(\\d+)\\s+days?(?=\\s|$)`, 'gi'),
          (match, daysStr: string) => {
            if (dueDate !== undefined) return match
            const days = parseInt(daysStr, 10)
            if (!Number.isFinite(days) || days < 0 || days > 36500) return match
            dueDate = addDaysLocal(refTodayStr, days)
            removedDateOrTime = true
            return ' '
          }
        )
      }

      // 5e. Month-first date: oct 30, october 30, oct 5th
      if (!dueDate) {
        const monthFirstRegex = new RegExp(
          `(?:^|\\s)(?:${DATE_PREPOSITION_PREFIX}\\s+)?(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?=\\s|$)`,
          'gi'
        )
        text = text.replace(monthFirstRegex, (match, mStr: string, dStr: string) => {
          if (dueDate !== undefined) return match
          const monthIdx = MONTH_NAMES[mStr.toLowerCase()]
          const day = parseInt(dStr, 10)
          const resolved = monthIdx !== undefined ? resolveMonthDay(monthIdx, day, refDate) : null
          if (!resolved) return match
          dueDate = resolved
          removedDateOrTime = true
          return ' '
        })
      }

      // 5f. Day-first date: 5 oct, 5th oct, 5 october
      if (!dueDate) {
        const dayFirstRegex = new RegExp(
          `(?:^|\\s)(?:${DATE_PREPOSITION_PREFIX}\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})(?=\\s|$)`,
          'gi'
        )
        text = text.replace(dayFirstRegex, (match, dStr: string, mStr: string) => {
          if (dueDate !== undefined) return match
          const monthIdx = MONTH_NAMES[mStr.toLowerCase()]
          const day = parseInt(dStr, 10)
          const resolved = monthIdx !== undefined ? resolveMonthDay(monthIdx, day, refDate) : null
          if (!resolved) return match
          dueDate = resolved
          removedDateOrTime = true
          return ' '
        })
      }

      // 5g. Numeric date: 30/10, 10/30, 3/11 (ambiguous dates follow dateOrder / user locale)
      if (!dueDate) {
        const numericDateRegex = new RegExp(
          `(?:^|\\s)(?:${DATE_PREPOSITION_PREFIX}\\s+)?(\\d{1,2})\\/(\\d{1,2})(?=\\s|$)`,
          'gi'
        )
        text = text.replace(numericDateRegex, (match, p1: string, p2: string) => {
          if (dueDate !== undefined) return match
          const n1 = parseInt(p1, 10)
          const n2 = parseInt(p2, 10)
          let monthIdx: number
          let day: number
          if (n1 > 12 && n2 <= 12) {
            // Unambiguous DD/MM (e.g. 25/12)
            day = n1
            monthIdx = n2 - 1
          } else if (n2 > 12 && n1 <= 12) {
            // Unambiguous MM/DD (e.g. 12/25)
            monthIdx = n1 - 1
            day = n2
          } else if (dateOrder === 'mdy') {
            monthIdx = n1 - 1
            day = n2
          } else {
            day = n1
            monthIdx = n2 - 1
          }
          const resolved = resolveMonthDay(monthIdx, day, refDate)
          if (!resolved) return match
          dueDate = resolved
          removedDateOrTime = true
          return ' '
        })
      }

      // 5h. Weekday: ONLY when after on/by/next/this/until/before/due/for, or first word, or last word
      text = collapseSpaces(text)
      if (!dueDate) {
        // After preposition
        const prepWeekdayRegex = new RegExp(
          `(?:^|\\s)${WEEKDAY_PREPOSITION_PREFIX}\\s+(${WEEKDAY_PATTERN})(?=\\s|$)`,
          'i'
        )
        text = text.replace(prepWeekdayRegex, (match, dayStr: string) => {
          const dayNum = WEEKDAY_NAMES[dayStr.toLowerCase()]
          if (dayNum === undefined) return match
          dueDate = getNextWeekdayDate(dayNum, refDate)
          removedDateOrTime = true
          return ' '
        })
      }

      if (!dueDate) {
        // First word
        const firstWeekdayRegex = new RegExp(`^(${WEEKDAY_PATTERN})(?=\\s|$)`, 'i')
        text = text.replace(firstWeekdayRegex, (match, dayStr: string) => {
          const dayNum = WEEKDAY_NAMES[dayStr.toLowerCase()]
          if (dayNum === undefined) return match
          dueDate = getNextWeekdayDate(dayNum, refDate)
          removedDateOrTime = true
          return ' '
        })
      }

      if (!dueDate) {
        // Last word
        const lastWeekdayRegex = new RegExp(`(?:^|\\s)(${WEEKDAY_PATTERN})$`, 'i')
        text = text.replace(lastWeekdayRegex, (match, dayStr: string) => {
          const dayNum = WEEKDAY_NAMES[dayStr.toLowerCase()]
          if (dayNum === undefined) return match
          dueDate = getNextWeekdayDate(dayNum, refDate)
          removedDateOrTime = true
          return ' '
        })
      }
    }

    // Collapse spaces and strip dangling prepositions left behind after removing a date/time token
    let cleanTitle = collapseSpaces(text)
    if (removedDateOrTime) {
      let prev: string
      do {
        prev = cleanTitle
        cleanTitle = cleanTitle.replace(/(?:^|\s)(?:for|on|by|at|until|before|due)$/i, '').trim()
      } while (cleanTitle !== prev)
    }

    cleanTitle = cleanTitle.replace(/^[,.-]\s*|\s*[,.-]$/g, '').trim()

    // Default toToday logic: if dueDate is today or no date specified, default toToday = true
    const toToday = !dueDate || dueDate === refTodayStr

    const candidate: QuickAddParsed = {
      title: cleanTitle,
      priority,
      category,
      courseId,
      courseCode,
      dueDate,
      dueTime,
      estimateMin,
      toToday,
    }

    const validated = QuickAddParsedSchema.safeParse(candidate)
    if (validated.success) {
      return validated.data
    }

    // Defensive fallback: never throw, drop invalid optional fields
    return {
      title: typeof cleanTitle === 'string' ? cleanTitle : input.trim(),
      toToday: true,
    }
  } catch {
    return {
      title: typeof input === 'string' ? input.trim() : '',
      toToday: true,
    }
  }
}
