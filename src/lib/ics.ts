import type { Course, Exam, Task } from '../types'
import { addDaysLocal } from './dates'
import { normalizeTimeForDb } from './courses'

/**
 * Escapes text per RFC 5545 Section 3.3.11:
 * backslash, semicolon, comma, and newlines.
 */
export function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

const utf8Encoder = new TextEncoder()

/**
 * Folds a single RFC 5545 content line so no physical line exceeds `maxOctets`
 * UTF-8 bytes (default 75). Continuation lines start with a single SPACE (' ')
 * after CRLF (`\r\n `), and multi-byte UTF-8 characters / surrogate pairs are
 * never split across fold boundaries.
 */
export function foldIcsLine(line: string, maxOctets = 75): string {
  const limit = Math.max(2, maxOctets)
  if (utf8Encoder.encode(line).length <= limit) {
    return line
  }

  const segments: string[] = []
  let current = ''
  let currentBytes = 0
  let currentLimit = limit

  for (const codePoint of Array.from(line)) {
    const cpBytes = utf8Encoder.encode(codePoint).length
    if (current.length > 0 && currentBytes + cpBytes > currentLimit) {
      segments.push(current)
      current = ` ${codePoint}`
      currentBytes = 1 + cpBytes
      currentLimit = limit
    } else {
      current += codePoint
      currentBytes += cpBytes
    }
  }

  if (current.length > 0) {
    segments.push(current)
  }

  return segments.join('\r\n')
}

/**
 * Formats a YYYY-MM-DD local date string to YYYYMMDD without any Date/UTC conversion.
 */
export function formatIcsDate(dateStr: string): string {
  return dateStr.replace(/-/g, '')
}

/**
 * Formats a local date (YYYY-MM-DD) and time (HH:MM or HH:MM:SS) into a floating
 * RFC 5545 DATE-TIME (YYYYMMDDTHHMMSS) with NO trailing 'Z' (no timezone shifting).
 */
export function formatIcsLocalDateTime(dateStr: string, timeStr: string): string {
  const normalized = normalizeTimeForDb(timeStr) ?? '00:00:00'
  const datePart = formatIcsDate(dateStr)
  const timePart = normalized.replace(/:/g, '')
  return `${datePart}T${timePart}`
}

/**
 * Adds durationMinutes to a local YYYY-MM-DD + HH:MM:SS pair without timezone shifting.
 */
function addMinutesToLocalDateTime(
  dateStr: string,
  timeStr: string,
  durationMinutes: number
): { date: string; time: string } {
  const normalized = normalizeTimeForDb(timeStr) ?? '00:00:00'
  const [h, m, s] = normalized.split(':').map(Number)
  const totalSec = h * 3600 + m * 60 + s + Math.max(1, Math.round(durationMinutes)) * 60
  const dayOffset = Math.floor(totalSec / 86400)
  const remSec = totalSec % 86400
  const endH = Math.floor(remSec / 3600)
  const endM = Math.floor((remSec % 3600) / 60)
  const endS = remSec % 60
  const endDate = dayOffset > 0 ? addDaysLocal(dateStr, dayOffset) : dateStr
  const endTime = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}:${String(endS).padStart(2, '0')}`
  return { date: endDate, time: endTime }
}

/** Format a Date as UTC DTSTAMP (YYYYMMDDTHHMMSSZ) per RFC 5545 */
function formatUtcStamp(d: Date): string {
  const y = d.getUTCFullYear()
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0')
  const da = String(d.getUTCDate()).padStart(2, '0')
  const h = String(d.getUTCHours()).padStart(2, '0')
  const mi = String(d.getUTCMinutes()).padStart(2, '0')
  const s = String(d.getUTCSeconds()).padStart(2, '0')
  return `${y}${mo}${da}T${h}${mi}${s}Z`
}

export interface GenerateIcsOptions {
  exams?: Exam[]
  tasks?: Task[]
  courses?: Course[]
  calendarName?: string
  now?: Date
}

/**
 * Generates an RFC 5545 .ics string locally for exams and task deadlines.
 * - Date-only items use VALUE=DATE with exclusive next-day DTEND and no timezone shifting.
 * - Timed items use floating local DATE-TIME (YYYYMMDDTHHMMSS) with no timezone shifting.
 */
export function generateCoursesIcs({
  exams = [],
  tasks = [],
  courses = [],
  calendarName = 'FocusOS Deadlines & Exams',
  now = new Date(),
}: GenerateIcsOptions): string {
  const courseMap = new Map(courses.map((c) => [c.id, c]))
  const dtstamp = formatUtcStamp(now)

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FocusOS//Courses & Deadlines//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ]

  for (const exam of exams) {
    if (!exam.exam_date) continue
    const course = exam.course_id ? courseMap.get(exam.course_id) : undefined
    const prefix = course?.code ? `[${course.code}] ` : ''
    const summary = `${prefix}${exam.title}`

    const descParts: string[] = []
    if (course) {
      descParts.push(`Course: ${course.code ? `${course.code} — ${course.name}` : course.name}`)
    }
    if (exam.weight_pct !== null && exam.weight_pct !== undefined) {
      descParts.push(`Weight: ${exam.weight_pct}%`)
    }

    lines.push('BEGIN:VEVENT')
    lines.push(`UID:exam-${exam.id}@focusos.app`)
    lines.push(`DTSTAMP:${dtstamp}`)

    if (exam.exam_time && normalizeTimeForDb(exam.exam_time)) {
      const startVal = formatIcsLocalDateTime(exam.exam_date, exam.exam_time)
      const end = addMinutesToLocalDateTime(exam.exam_date, exam.exam_time, 120)
      const endVal = formatIcsLocalDateTime(end.date, end.time)
      lines.push(`DTSTART:${startVal}`)
      lines.push(`DTEND:${endVal}`)
    } else {
      const startDate = formatIcsDate(exam.exam_date)
      const endDate = formatIcsDate(addDaysLocal(exam.exam_date, 1))
      lines.push(`DTSTART;VALUE=DATE:${startDate}`)
      lines.push(`DTEND;VALUE=DATE:${endDate}`)
    }

    lines.push(`SUMMARY:${escapeIcsText(summary)}`)
    if (exam.location) {
      lines.push(`LOCATION:${escapeIcsText(exam.location)}`)
    }
    if (descParts.length > 0) {
      lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`)
    }
    lines.push('END:VEVENT')
  }

  for (const task of tasks) {
    if (!task.due_date || task.status === 'done') continue
    const course = task.course_id ? courseMap.get(task.course_id) : undefined
    const prefix = course?.code ? `[${course.code}] ` : ''
    const summary = `${prefix}${task.title}`

    const descParts: string[] = []
    if (course) {
      descParts.push(`Course: ${course.code ? `${course.code} — ${course.name}` : course.name}`)
    }
    if (task.description) {
      descParts.push(task.description)
    }

    lines.push('BEGIN:VEVENT')
    lines.push(`UID:task-${task.id}@focusos.app`)
    lines.push(`DTSTAMP:${dtstamp}`)

    if (task.due_time && normalizeTimeForDb(task.due_time)) {
      const durationMin = task.estimate_min && task.estimate_min > 0 ? task.estimate_min : 60
      const startVal = formatIcsLocalDateTime(task.due_date, task.due_time)
      const end = addMinutesToLocalDateTime(task.due_date, task.due_time, durationMin)
      const endVal = formatIcsLocalDateTime(end.date, end.time)
      lines.push(`DTSTART:${startVal}`)
      lines.push(`DTEND:${endVal}`)
    } else {
      const startDate = formatIcsDate(task.due_date)
      const endDate = formatIcsDate(addDaysLocal(task.due_date, 1))
      lines.push(`DTSTART;VALUE=DATE:${startDate}`)
      lines.push(`DTEND;VALUE=DATE:${endDate}`)
    }

    lines.push(`SUMMARY:${escapeIcsText(summary)}`)
    if (descParts.length > 0) {
      lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`)
    }
    lines.push('END:VEVENT')
  }

  lines.push('END:VCALENDAR')
  return `${lines.map((line) => foldIcsLine(line)).join('\r\n')}\r\n`
}

/** Triggers a browser download of an .ics file */
export function downloadIcsFile(filename: string, content: string): void {
  const safeName = filename.endsWith('.ics') ? filename : `${filename}.ics`
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = safeName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
