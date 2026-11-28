import { describe, it, expect } from 'vitest'
import {
  getTodaysClasses,
  getNextClassToday,
  getExamCountdownDays,
  formatExamCountdown,
  getNearestExam,
  getTasksDueWithin48Hours,
  isValidHexColor,
  isValidSlotTimeRange,
  resolveActiveCourseByCode,
} from '../lib/courses'
import { escapeIcsText, generateCoursesIcs } from '../lib/ics'
import { parseQuickAdd } from '../lib/quickAdd'
import type { Course, Exam, Task, TimetableSlot } from '../types'

const makeCourse = (overrides: Partial<Course> = {}): Course => ({
  id: 'course-1',
  user_id: 'user-1',
  name: 'Data Structures & Algorithms',
  code: 'CS101',
  color: '#6366f1',
  instructor: 'Prof. Lin',
  archived: false,
  created_at: '2026-01-01T00:00:00Z',
  ...overrides,
})

const makeSlot = (overrides: Partial<TimetableSlot> = {}): TimetableSlot => ({
  id: 'slot-1',
  user_id: 'user-1',
  course_id: 'course-1',
  weekday: 1,
  start_time: '09:00:00',
  end_time: '10:30:00',
  location: 'Hall 101',
  ...overrides,
})

const makeExam = (overrides: Partial<Exam> = {}): Exam => ({
  id: 'exam-1',
  user_id: 'user-1',
  course_id: 'course-1',
  title: 'Midterm Exam',
  exam_date: '2026-05-15',
  exam_time: null,
  location: null,
  weight_pct: 30,
  ...overrides,
})

const makeTask = (overrides: Partial<Task> = {}): Task => ({
  id: 'task-1',
  user_id: 'user-1',
  title: 'Problem Set 1',
  priority: 'medium',
  category: 'college',
  status: 'not_started',
  due_date: '2026-05-15',
  due_time: null,
  estimate_min: 45,
  is_overdue: false,
  pin_to_today: false,
  auto_escalate: false,
  description: null,
  resources_url: null,
  energy_level: null,
  course_id: 'course-1',
  recurrence_rule: null,
  recurrence_until: null,
  recurrence_source_id: null,
  created_at: '2026-05-01T00:00:00Z',
  updated_at: '2026-05-01T00:00:00Z',
  completed_at: null,
  ...overrides,
})

describe('P4-4: Courses, timetable, exams & ICS', () => {
  describe("Today's classes selection across weekday boundaries (0 = Sunday)", () => {
    const cs101 = makeCourse({ id: 'c-cs', code: 'CS101', archived: false })
    const math201 = makeCourse({ id: 'c-math', code: 'MATH201', archived: false })
    const archivedCourse = makeCourse({ id: 'c-old', code: 'OLD101', archived: true })
    const courses = [cs101, math201, archivedCourse]

    const slots: TimetableSlot[] = [
      makeSlot({ id: 'sat-slot', course_id: 'c-cs', weekday: 6, start_time: '14:00:00', end_time: '15:30:00' }),
      makeSlot({ id: 'sun-late', course_id: 'c-math', weekday: 0, start_time: '16:00:00', end_time: '17:00:00' }),
      makeSlot({ id: 'sun-early', course_id: 'c-cs', weekday: 0, start_time: '09:00:00', end_time: '10:00:00' }),
      makeSlot({ id: 'sun-archived', course_id: 'c-old', weekday: 0, start_time: '11:00:00', end_time: '12:00:00' }),
      makeSlot({ id: 'mon-slot', course_id: 'c-math', weekday: 1, start_time: '08:30:00', end_time: '09:45:00' }),
    ]

    it('switches cleanly from Saturday 23:59:59 (weekday 6) to Sunday 00:00:00 (weekday 0) in local time', () => {
      // 2026-05-09 is Saturday; 2026-05-10 is Sunday in every timezone (local Date constructor)
      const satEnd = new Date(2026, 4, 9, 23, 59, 59)
      const sunStart = new Date(2026, 4, 10, 0, 0, 0)

      expect(satEnd.getDay()).toBe(6)
      expect(sunStart.getDay()).toBe(0)

      const satClasses = getTodaysClasses(slots, courses, satEnd)
      expect(satClasses.map((c) => c.slot.id)).toEqual(['sat-slot'])
      expect(satClasses[0].status).toBe('completed')

      const sunClasses = getTodaysClasses(slots, courses, sunStart)
      // Sorted chronologically and excludes archived course slot
      expect(sunClasses.map((c) => c.slot.id)).toEqual(['sun-early', 'sun-late'])
      expect(sunClasses.every((c) => c.status === 'upcoming')).toBe(true)
    })

    it('switches cleanly from Sunday 23:59:59 (weekday 0) to Monday 00:00:00 (weekday 1)', () => {
      const sunEnd = new Date(2026, 4, 10, 23, 59, 59)
      const monStart = new Date(2026, 4, 11, 0, 0, 0)

      expect(sunEnd.getDay()).toBe(0)
      expect(monStart.getDay()).toBe(1)

      const sunClasses = getTodaysClasses(slots, courses, sunEnd)
      expect(sunClasses.map((c) => c.slot.id)).toEqual(['sun-early', 'sun-late'])
      expect(sunClasses.every((c) => c.status === 'completed')).toBe(true)
      expect(getNextClassToday(slots, courses, sunEnd)).toBeNull()

      const monClasses = getTodaysClasses(slots, courses, monStart)
      expect(monClasses.map((c) => c.slot.id)).toEqual(['mon-slot'])
      expect(getNextClassToday(slots, courses, monStart)?.slot.id).toBe('mon-slot')
    })

    it('identifies in_progress and next upcoming class accurately in local time', () => {
      const duringEarly = new Date(2026, 4, 10, 9, 30, 0)
      const classes = getTodaysClasses(slots, courses, duringEarly)
      expect(classes[0].status).toBe('in_progress')
      expect(classes[1].status).toBe('upcoming')
      expect(getNextClassToday(slots, courses, duringEarly)?.slot.id).toBe('sun-early')

      const afterEarly = new Date(2026, 4, 10, 10, 0, 0)
      expect(getNextClassToday(slots, courses, afterEarly)?.slot.id).toBe('sun-late')
    })
  })

  describe('Exam countdown at local midnight', () => {
    it('returns 1 at 23:59:59 the night before, 0 at 00:00:00 and 23:59:59 on exam day, and -1 at next midnight', () => {
      const examDate = '2026-05-15'

      const nightBefore = new Date(2026, 4, 14, 23, 59, 59)
      const examMidnight = new Date(2026, 4, 15, 0, 0, 0)
      const examLateNight = new Date(2026, 4, 15, 23, 59, 59)
      const dayAfterMidnight = new Date(2026, 4, 16, 0, 0, 0)

      expect(getExamCountdownDays(examDate, nightBefore)).toBe(1)
      expect(formatExamCountdown(getExamCountdownDays(examDate, nightBefore))).toBe('Tomorrow')

      expect(getExamCountdownDays(examDate, examMidnight)).toBe(0)
      expect(formatExamCountdown(getExamCountdownDays(examDate, examMidnight))).toBe('Today')

      expect(getExamCountdownDays(examDate, examLateNight)).toBe(0)
      expect(formatExamCountdown(getExamCountdownDays(examDate, examLateNight))).toBe('Today')

      expect(getExamCountdownDays(examDate, dayAfterMidnight)).toBe(-1)
      expect(formatExamCountdown(getExamCountdownDays(examDate, dayAfterMidnight))).toBe('Yesterday')
    })

    it('picks the nearest upcoming exam and skips past exams at local midnight', () => {
      const exams = [
        makeExam({ id: 'past', title: 'Past Quiz', exam_date: '2026-05-14' }),
        makeExam({ id: 'today-late', title: 'Afternoon Final', exam_date: '2026-05-15', exam_time: '14:00:00' }),
        makeExam({ id: 'today-early', title: 'Morning Midterm', exam_date: '2026-05-15', exam_time: '09:00:00' }),
        makeExam({ id: 'future', title: 'Future Exam', exam_date: '2026-05-20' }),
      ]
      const now = new Date(2026, 4, 15, 0, 0, 0)
      const nearest = getNearestExam(exams, [makeCourse()], now)
      expect(nearest?.exam.id).toBe('today-early')
      expect(nearest?.daysUntil).toBe(0)

      const nextDay = new Date(2026, 4, 16, 0, 0, 0)
      const nearestAfter = getNearestExam(exams, [makeCourse()], nextDay)
      expect(nearestAfter?.exam.id).toBe('future')
      expect(nearestAfter?.daysUntil).toBe(4)
    })
  })

  describe('Quick-add #CODE resolution', () => {
    const courses = [
      { id: 'uuid-cs101', code: 'CS101', archived: false },
      { id: 'uuid-math204', code: 'MATH204', archived: false },
      { id: 'uuid-arch', code: 'OLD100', archived: true },
    ]
    const refDate = new Date(2026, 4, 10, 10, 0, 0)

    it('resolves #CODE case-insensitively to active course id and strips token from title', () => {
      const res = parseQuickAdd('Finish problem set #cs101 !high', refDate, { courses })
      expect(res.courseId).toBe('uuid-cs101')
      expect(res.courseCode).toBe('CS101')
      expect(res.title).toBe('Finish problem set')
      expect(res.priority).toBe('high')
    })

    it('ignores archived course codes and keeps them as plain text in title', () => {
      const res = parseQuickAdd('Review notes #old100', refDate, { courses })
      expect(res.courseId).toBeUndefined()
      expect(res.title).toBe('Review notes #old100')
    })

    it('keeps unmatched #CODE tokens verbatim in title', () => {
      const res = parseQuickAdd('Prep slides #BIO999', refDate, { courses })
      expect(res.courseId).toBeUndefined()
      expect(res.title).toBe('Prep slides #BIO999')
    })

    it('preserves #123 as plain text even when courses list is provided', () => {
      const res = parseQuickAdd('Fix issue #123 for lab', refDate, { courses })
      expect(res.courseId).toBeUndefined()
      expect(res.title).toBe('Fix issue #123 for lab')
    })

    it('resolveActiveCourseByCode ignores archived and matches case-insensitively', () => {
      expect(resolveActiveCourseByCode('math204', courses)?.id).toBe('uuid-math204')
      expect(resolveActiveCourseByCode('OLD100', courses)).toBeNull()
      expect(resolveActiveCourseByCode('UNKNOWN', courses)).toBeNull()
    })
  })

  describe('.ics generation, RFC 5545 escaping, VALUE=DATE and no timezone shift', () => {
    it('escapes backslashes, semicolons, commas, and newlines per RFC 5545', () => {
      expect(escapeIcsText('Room A; Wing B, Floor 2\\3\nBring calculator\r\nNo notes')).toBe(
        'Room A\\; Wing B\\, Floor 2\\\\3\\nBring calculator\\nNo notes'
      )
    })

    it('uses VALUE=DATE with exclusive next-day DTEND and no UTC shift for date-only exams and tasks', () => {
      const course = makeCourse({ id: 'c1', code: 'CS101', name: 'Algorithms, Trees & Graphs' })
      const exam = makeExam({
        id: 'ex-date-only',
        course_id: 'c1',
        title: 'Final; Part 1, Written',
        exam_date: '2026-12-31',
        exam_time: null,
        location: 'Hall A, Room 2; North\\Wing',
        weight_pct: 40,
      })
      const task = makeTask({
        id: 't-date-only',
        course_id: 'c1',
        title: 'Submit thesis, final draft',
        due_date: '2026-05-31',
        due_time: null,
        description: 'Line 1\nLine 2; check refs',
      })
      const doneTask = makeTask({
        id: 't-done',
        status: 'done',
        due_date: '2026-05-20',
      })

      const ics = generateCoursesIcs({
        exams: [exam],
        tasks: [task, doneTask],
        courses: [course],
        now: new Date('2026-05-10T12:00:00Z'),
      })

      // Year-boundary date-only exam: 2026-12-31 -> DTEND 20270101, no Z
      expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\n')
      expect(ics).toContain('DTEND;VALUE=DATE:20270101\r\n')
      expect(ics).toContain('SUMMARY:[CS101] Final\\; Part 1\\, Written\r\n')
      expect(ics).toContain('LOCATION:Hall A\\, Room 2\\; North\\\\Wing\r\n')

      // Month-boundary date-only task: 2026-05-31 -> DTEND 20260601
      expect(ics).toContain('DTSTART;VALUE=DATE:20260531\r\n')
      expect(ics).toContain('DTEND;VALUE=DATE:20260601\r\n')
      expect(ics).toContain('SUMMARY:[CS101] Submit thesis\\, final draft\r\n')
      const unfoldedIcs = ics.replace(/\r\n /g, '')
      expect(unfoldedIcs).toContain(
        'DESCRIPTION:Course: CS101 — Algorithms\\, Trees & Graphs\\nLine 1\\nLine 2\\; check refs\r\n'
      )

      // Done tasks excluded
      expect(ics).not.toContain('UID:task-t-done@focusos.app')
    })

    it('formats timed exams and tasks as floating local DATE-TIME with no trailing Z shift', () => {
      const exam = makeExam({
        id: 'ex-timed',
        course_id: null,
        title: 'Oral Defense',
        exam_date: '2026-06-01',
        exam_time: '09:30:00',
      })
      const task = makeTask({
        id: 't-timed',
        course_id: null,
        title: 'Lab Submission',
        due_date: '2026-06-01',
        due_time: '23:30:00',
        estimate_min: 45,
      })

      const ics = generateCoursesIcs({
        exams: [exam],
        tasks: [task],
        courses: [],
        now: new Date('2026-05-10T12:00:00Z'),
      })

      // Exam: 09:30 -> 11:30 floating local time (no Z)
      expect(ics).toContain('DTSTART:20260601T093000\r\n')
      expect(ics).toContain('DTEND:20260601T113000\r\n')
      expect(ics).not.toContain('DTSTART:20260601T093000Z')

      // Task: 23:30 + 45m wraps to 2026-06-02 00:15:00 local floating time
      expect(ics).toContain('DTSTART:20260601T233000\r\n')
      expect(ics).toContain('DTEND:20260602T001500\r\n')
    })
  })

  describe('Validation & 48-hour upcoming tasks', () => {
    it('validates 6-digit hex colours strictly', () => {
      expect(isValidHexColor('#6366f1')).toBe(true)
      expect(isValidHexColor('#ABCDEF')).toBe(true)
      expect(isValidHexColor('#fff')).toBe(false)
      expect(isValidHexColor('6366f1')).toBe(false)
      expect(isValidHexColor('#gggggg')).toBe(false)
      expect(isValidHexColor('indigo')).toBe(false)
    })

    it('validates start_time < end_time strictly', () => {
      expect(isValidSlotTimeRange('09:00', '10:30')).toBe(true)
      expect(isValidSlotTimeRange('09:00:00', '09:00:01')).toBe(true)
      expect(isValidSlotTimeRange('10:00', '10:00')).toBe(false)
      expect(isValidSlotTimeRange('11:00', '10:00')).toBe(false)
      expect(isValidSlotTimeRange('25:00', '26:00')).toBe(false)
    })

    it('selects incomplete tasks due within 48 hours in local time', () => {
      const now = new Date(2026, 4, 10, 12, 0, 0)
      const tasks: Task[] = [
        makeTask({ id: 'overdue', due_date: '2026-05-09' }),
        makeTask({ id: 'done-soon', due_date: '2026-05-11', status: 'done' }),
        makeTask({ id: 'no-date', due_date: null }),
        makeTask({ id: 'today-date-only', due_date: '2026-05-10', due_time: null }),
        makeTask({ id: 'tomorrow-timed', due_date: '2026-05-11', due_time: '18:00:00' }),
        makeTask({ id: 'in-47h', due_date: '2026-05-12', due_time: '11:00:00' }),
        makeTask({ id: 'in-49h', due_date: '2026-05-12', due_time: '13:00:00' }),
      ]

      const result = getTasksDueWithin48Hours(tasks, now)
      expect(result.map((t) => t.id)).toEqual(['today-date-only', 'tomorrow-timed', 'in-47h'])
    })
  })
})
