import { describe, it, expect, vi, beforeEach } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import {
  isValidRecurrenceRule,
  parseRecurrenceRule,
  buildRecurrenceRule,
  validateRecurrenceInput,
  formatRecurrenceLabel,
  nextOccurrenceLocal,
  calculatePlannedMinutes,
  formatPlannedMinutes,
  isOverDailyCapacity,
  validateDailyCapacityMin,
} from '../lib/taskDepth'
import { foldIcsLine, generateCoursesIcs } from '../lib/ics'
import { MUTATION_KEYS, MUTATION_SCOPE, registerMutationDefaults } from '../lib/mutationDefaults'
import { supabase } from '../lib/supabase'
import type { DailyTodoWithTask, Exam, Task } from '../types'

const utf8Bytes = (s: string) => new TextEncoder().encode(s).length

function makeDailyTodo(overrides: Partial<DailyTodoWithTask> = {}): DailyTodoWithTask {
  return {
    id: 'todo-1',
    user_id: 'u1',
    task_id: 'task-1',
    habit_id: null,
    title: 'Sample task',
    type: 'due_today',
    category: 'college',
    priority: 'medium',
    done: false,
    must_do: false,
    carry_over: false,
    carry_count: 0,
    date: '2026-05-15',
    created_at: '2026-05-15T08:00:00Z',
    tasks: {
      description: null,
      resources_url: null,
      estimate_min: 30,
      due_time: null,
      course_id: null,
      status: 'not_started',
      due_date: '2026-05-15',
      recurrence_rule: null,
      recurrence_until: null,
    },
    ...overrides,
  }
}

describe('P4-5: Task depth pure logic, ICS folding & offline replay', () => {
  describe('Recurrence rule grammar & validation', () => {
    it('accepts exact DB grammar rules and rejects malformed rules', () => {
      expect(isValidRecurrenceRule('daily')).toBe(true)
      expect(isValidRecurrenceRule('weekdays')).toBe(true)
      expect(isValidRecurrenceRule('weekly:mon')).toBe(true)
      expect(isValidRecurrenceRule('weekly:mon,wed,fri')).toBe(true)
      expect(isValidRecurrenceRule('monthly:1')).toBe(true)
      expect(isValidRecurrenceRule('monthly:15')).toBe(true)
      expect(isValidRecurrenceRule('monthly:31')).toBe(true)

      expect(isValidRecurrenceRule(null)).toBe(false)
      expect(isValidRecurrenceRule('')).toBe(false)
      expect(isValidRecurrenceRule('weekly:')).toBe(false)
      expect(isValidRecurrenceRule('weekly:monday')).toBe(false)
      expect(isValidRecurrenceRule('weekly:mon,')).toBe(false)
      expect(isValidRecurrenceRule('monthly:0')).toBe(false)
      expect(isValidRecurrenceRule('monthly:32')).toBe(false)
      expect(isValidRecurrenceRule('yearly')).toBe(false)
    })

    it('builds, parses, and formats rules consistently', () => {
      expect(buildRecurrenceRule({ kind: 'weekly', weekdays: ['fri', 'mon', 'wed'] })).toBe(
        'weekly:mon,wed,fri'
      )
      expect(buildRecurrenceRule({ kind: 'monthly', monthDay: 15 })).toBe('monthly:15')
      expect(buildRecurrenceRule({ kind: 'monthly', monthDay: 35 })).toBeNull()
      expect(buildRecurrenceRule({ kind: 'weekly', weekdays: [] })).toBeNull()

      expect(parseRecurrenceRule('weekly:wed,mon')).toEqual({
        kind: 'weekly',
        weekdays: ['mon', 'wed'],
        monthDay: 1,
      })
      expect(parseRecurrenceRule('monthly:28')).toEqual({
        kind: 'monthly',
        weekdays: ['mon'],
        monthDay: 28,
      })
      expect(formatRecurrenceLabel('weekly:mon,wed')).toBe('Weekly (Mon, Wed)')
      expect(formatRecurrenceLabel('monthly:15')).toBe('Monthly (day 15)')
    })

    it('enforces due_date requirement, weekly days, monthly range, and until >= due_date', () => {
      expect(
        validateRecurrenceInput({ kind: 'daily', dueDate: null }).valid
      ).toBe(false)

      expect(
        validateRecurrenceInput({ kind: 'weekly', dueDate: '2026-05-15', weekdays: [] }).valid
      ).toBe(false)

      expect(
        validateRecurrenceInput({ kind: 'monthly', dueDate: '2026-05-15', monthDay: 0 }).valid
      ).toBe(false)
      expect(
        validateRecurrenceInput({ kind: 'monthly', dueDate: '2026-05-15', monthDay: 32 }).valid
      ).toBe(false)

      expect(
        validateRecurrenceInput({
          kind: 'daily',
          dueDate: '2026-05-15',
          untilDate: '2026-05-14',
        }).valid
      ).toBe(false)

      const validRes = validateRecurrenceInput({
        kind: 'weekly',
        dueDate: '2026-05-15',
        weekdays: ['wed', 'mon'],
        untilDate: '2026-06-30',
      })
      expect(validRes).toEqual({
        valid: true,
        rule: 'weekly:mon,wed',
        until: '2026-06-30',
        error: null,
      })
    })

    it('computes nextOccurrenceLocal across weekdays, weekend wraps, and short months', () => {
      // daily across year end
      expect(nextOccurrenceLocal('daily', '2026-12-31')).toBe('2027-01-01')

      // weekdays: 2026-05-15 is Friday -> skips Sat/Sun -> Monday 2026-05-18
      expect(nextOccurrenceLocal('weekdays', '2026-05-15')).toBe('2026-05-18')
      expect(nextOccurrenceLocal('weekdays', '2026-05-16')).toBe('2026-05-18')
      expect(nextOccurrenceLocal('weekdays', '2026-05-18')).toBe('2026-05-19')

      // weekly:mon,wed: 2026-05-11 is Monday -> Wed 2026-05-13 -> Mon 2026-05-18
      expect(nextOccurrenceLocal('weekly:mon,wed', '2026-05-11')).toBe('2026-05-13')
      expect(nextOccurrenceLocal('weekly:mon,wed', '2026-05-13')).toBe('2026-05-18')

      // monthly:31 clamps to Feb 28 (non-leap), Feb 29 (leap 2028), and Apr 30
      expect(nextOccurrenceLocal('monthly:31', '2026-01-31')).toBe('2026-02-28')
      expect(nextOccurrenceLocal('monthly:31', '2028-01-31')).toBe('2028-02-29')
      expect(nextOccurrenceLocal('monthly:31', '2026-03-31')).toBe('2026-04-30')
    })
  })

  describe('Planned estimates & daily capacity math', () => {
    it('sums only undone todos with positive estimates', () => {
      const todos = [
        makeDailyTodo({ id: '1', done: false, tasks: { ...makeDailyTodo().tasks!, estimate_min: 90 } }),
        makeDailyTodo({ id: '2', done: false, tasks: { ...makeDailyTodo().tasks!, estimate_min: 110 } }),
        makeDailyTodo({ id: '3', done: true, tasks: { ...makeDailyTodo().tasks!, estimate_min: 60 } }),
        makeDailyTodo({ id: '4', done: false, tasks: null }),
      ]
      expect(calculatePlannedMinutes(todos)).toBe(200)
      expect(formatPlannedMinutes(200)).toBe('≈ 3h 20m planned')
      expect(formatPlannedMinutes(120)).toBe('≈ 2h planned')
      expect(formatPlannedMinutes(45)).toBe('≈ 45m planned')
      expect(formatPlannedMinutes(0)).toBeNull()
    })

    it('detects over-capacity strictly when planned > capacity and validates 30..960 range', () => {
      expect(isOverDailyCapacity(200, null)).toBe(false)
      expect(isOverDailyCapacity(180, 180)).toBe(false)
      expect(isOverDailyCapacity(181, 180)).toBe(true)

      expect(validateDailyCapacityMin(null).valid).toBe(true)
      expect(validateDailyCapacityMin(30).valid).toBe(true)
      expect(validateDailyCapacityMin(960).valid).toBe(true)
      expect(validateDailyCapacityMin(29).valid).toBe(false)
      expect(validateDailyCapacityMin(961).valid).toBe(false)
    })
  })

  describe('RFC 5545 75-octet UTF-8 safe line folding', () => {
    it('leaves lines <= 75 octets unchanged and folds longer ASCII lines with CRLF + SPACE', () => {
      const exact75 = 'A'.repeat(75)
      expect(foldIcsLine(exact75)).toBe(exact75)

      const longAscii = `SUMMARY:${'X'.repeat(160)}`
      const folded = foldIcsLine(longAscii)
      const physicalLines = folded.split('\r\n')
      expect(physicalLines.length).toBeGreaterThan(2)
      for (let i = 0; i < physicalLines.length; i++) {
        expect(utf8Bytes(physicalLines[i])).toBeLessThanOrEqual(75)
        if (i > 0) {
          expect(physicalLines[i].startsWith(' ')).toBe(true)
        }
      }
      // RFC 5545 unfolding recovers exact original string
      expect(folded.replace(/\r\n /g, '')).toBe(longAscii)
    })

    it('never splits multi-byte UTF-8 characters (2-byte, 3-byte CJK, 4-byte emoji) across fold boundaries', () => {
      const cases = [
        // 2-byte UTF-8 (é = 2 bytes) positioned right across 75-octet boundary
        `SUMMARY:${'a'.repeat(66)}éééééééééé`,
        // 3-byte UTF-8 CJK characters (3 bytes each)
        `DESCRIPTION:${'日本語の課題と試験スケジュール'.repeat(8)}`,
        // 4-byte UTF-8 emoji (surrogate pairs in JS UTF-16) positioned at byte 73..76
        `SUMMARY:${'b'.repeat(65)}🎉🚀📚✨🔥🎯🏆💡🧠⚡`,
      ]

      const decoder = new TextDecoder('utf-8', { fatal: true })
      for (const line of cases) {
        const folded = foldIcsLine(line)
        const physicalLines = folded.split('\r\n')
        expect(physicalLines.length).toBeGreaterThan(1)
        for (let i = 0; i < physicalLines.length; i++) {
          const seg = physicalLines[i]
          const encoded = new TextEncoder().encode(seg)
          expect(encoded.length).toBeLessThanOrEqual(75)
          // Round-tripping UTF-8 bytes with fatal decoder proves no split multi-byte sequences or lone surrogates
          expect(decoder.decode(encoded)).toBe(seg)
          if (i > 0) {
            expect(seg.startsWith(' ')).toBe(true)
          }
        }
        expect(folded.replace(/\r\n /g, '')).toBe(line)
      }
    })

    it('produces an .ics document where every physical line is <= 75 UTF-8 octets', () => {
      const longTitle = `Advanced Quantum Mechanics Midterm Review — ${'日本語🎉'.repeat(20)}`
      const exam: Exam = {
        id: 'ex-long',
        user_id: 'u1',
        course_id: null,
        title: longTitle,
        exam_date: '2026-06-15',
        exam_time: null,
        location: 'Engineering Auditorium Building West Wing, Floor 4, Lecture Hall 402B — North Campus',
        weight_pct: 50,
      }
      const task: Task = {
        id: 'task-long',
        user_id: 'u1',
        title: 'Long deadline task',
        priority: 'high',
        category: 'college',
        status: 'not_started',
        due_date: '2026-06-16',
        due_time: null,
        estimate_min: 60,
        is_overdue: false,
        pin_to_today: false,
        auto_escalate: false,
        description: `Notes: ${'🚀'.repeat(40)}`,
        resources_url: null,
        energy_level: null,
        course_id: null,
        recurrence_rule: null,
        recurrence_until: null,
        recurrence_source_id: null,
        created_at: '2026-05-01T00:00:00Z',
        updated_at: '2026-05-01T00:00:00Z',
        completed_at: null,
      }

      const ics = generateCoursesIcs({ exams: [exam], tasks: [task], courses: [] })
      const lines = ics.split('\r\n').filter((l) => l.length > 0)
      for (const physicalLine of lines) {
        expect(utf8Bytes(physicalLine)).toBeLessThanOrEqual(75)
      }
      const unfolded = ics.replace(/\r\n /g, '')
      expect(unfolded).toContain(`SUMMARY:${longTitle}`)
    })
  })

  describe('Offline mutationDefaults replay for complete_task', () => {
    beforeEach(() => {
      vi.restoreAllMocks()
    })

    it('registers MUTATION_KEYS.completeTask with user-writes scope and replays idempotently on already-done tasks', async () => {
      const qc = new QueryClient()
      registerMutationDefaults(qc)

      const defaults = qc.getMutationDefaults(MUTATION_KEYS.completeTask)
      expect(defaults?.scope).toEqual(MUTATION_SCOPE)
      expect(typeof defaults?.mutationFn).toBe('function')

      // Simulate replay against a task that is already done: RPC returns null cleanly
      const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValue({
        data: null,
        error: null,
      } as never)

      const result = await defaults!.mutationFn!({ taskId: 'task-already-done' }, {} as never)
      expect(rpcSpy).toHaveBeenCalledWith('complete_task', { p_task_id: 'task-already-done' })
      expect(result).toEqual({ newTaskId: null, nextDueDate: null })
    })
  })
})
