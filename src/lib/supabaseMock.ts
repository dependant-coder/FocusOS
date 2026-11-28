import type { Database } from "../types/database.types"
import { todayLocal, localDateString, addDaysLocal } from "./dates"
import { safeStorage } from "./safeStorage"
import { nextOccurrenceLocal } from "./taskDepth"
import { randomUUID } from "./uuid"

// In-memory + localStorage Mock Client for AI Studio standalone execution
export function createMockSupabaseClient() {
  console.info('[FocusOS] Running in local offline mode (in-memory & localStorage storage active)')

  const STORAGE_PREFIX = 'focusos_mock_'
  const todayStr = todayLocal()

  const getStorage = <T>(key: string, defaultVal: T): T => {
    try {
      const item = safeStorage.getItem(STORAGE_PREFIX + key)
      return item ? JSON.parse(item) : defaultVal
    } catch {
      return defaultVal
    }
  }

  const setStorage = <T>(key: string, val: T): void => {
    try {
      safeStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(val))
    } catch {
      // Storage unavailable or quota exceeded
    }
  }

  const DEMO_USER_ID = 'demo-student-id'
  const defaultUser = {
    id: DEMO_USER_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'alex.rivera@focusos.dev',
    user_metadata: {
      full_name: 'Alex Rivera',
      avatar_url: '',
    },
    created_at: new Date(Date.now() - 30 * 86400000).toISOString(),
  }

  // Generate recent Monday dates for weekly reviews
  const getRecentMondays = () => {
    const d = new Date()
    const day = d.getDay()
    const diff = d.getDate() - day + (day === 0 ? -6 : 1) // adjust when day is sunday
    const monday = new Date(d.setDate(diff))
    const mondays: string[] = []
    for (let i = 0; i < 5; i++) {
      const m = new Date(monday)
      m.setDate(monday.getDate() - i * 7)
      mondays.push(localDateString(m))
    }
    return mondays
  }
  const recentMondays = getRecentMondays()

  // Generate 30 days of habit logs with consistent streaks
  const generateInitialHabitLogs = () => {
    const logs: Database['public']['Tables']['habit_logs']['Row'][] = []
    const habitIds = ['habit-1', 'habit-2', 'habit-3']
    for (let i = 0; i < 30; i++) {
      const dateStr = addDaysLocal(todayStr, -i)
      habitIds.forEach((hId, index) => {
        // High completion rate (80%+) for realistic analytics
        const isCompleted = (i + index) % 5 !== 0
        logs.push({
          id: `log-${hId}-${dateStr}`,
          habit_id: hId,
          user_id: DEMO_USER_ID,
          date: dateStr,
          completed: isCompleted,
        })
      })
    }
    return logs
  }

  // Initial Seeds
  if (!safeStorage.getItem(STORAGE_PREFIX + 'initialized')) {
    const initialTasks: Database['public']['Tables']['tasks']['Row'][] = [
      {
        id: 'task-1',
        user_id: DEMO_USER_ID,
        course_id: 'course-cs101',
        title: 'Complete CS 101 Problem Set 3',
        description: 'Implement binary search tree algorithms and edge case unit tests.',
        category: 'college',
        priority: 'critical',
        status: 'in_progress',
        due_date: todayStr,
        energy_level: 'high',
        pin_to_today: true,
        is_overdue: false,
        auto_escalate: true,
        resources_url: 'https://cs.university.edu/hw3',
        completed_at: null,
        due_time: '17:00:00',
        estimate_min: 90,
        recurrence_rule: null,
        recurrence_until: null,
        recurrence_source_id: null,
        created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 'task-2',
        user_id: DEMO_USER_ID,
        course_id: 'course-bio204',
        title: 'Biology 204 Lab Report — Cellular Respiration',
        description: 'Format spectrophotometer charts and draft discussion section.',
        category: 'college',
        priority: 'high',
        status: 'not_started',
        due_date: addDaysLocal(todayStr, 1),
        energy_level: 'medium',
        pin_to_today: false,
        is_overdue: false,
        auto_escalate: true,
        resources_url: null,
        completed_at: null,
        due_time: '23:59:00',
        estimate_min: 60,
        recurrence_rule: null,
        recurrence_until: null,
        recurrence_source_id: null,
        created_at: new Date(Date.now() - 86400000).toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 'task-3',
        user_id: DEMO_USER_ID,
        course_id: null,
        title: 'Review React 19 Architecture Patterns',
        description: 'Analyze server actions, useActionState, and compiler optimization rules.',
        category: 'skill',
        priority: 'medium',
        status: 'not_started',
        due_date: null,
        energy_level: 'high',
        pin_to_today: false,
        is_overdue: false,
        auto_escalate: false,
        resources_url: 'https://react.dev/blog',
        completed_at: null,
        due_time: null,
        estimate_min: 45,
        recurrence_rule: null,
        recurrence_until: null,
        recurrence_source_id: null,
        created_at: new Date(Date.now() - 86400000 * 3).toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 'task-4',
        user_id: DEMO_USER_ID,
        course_id: null,
        title: 'Schedule Annual Wellness Checkup',
        description: 'Book morning appointment at campus student health center.',
        category: 'personal',
        priority: 'low',
        status: 'done',
        due_date: addDaysLocal(todayStr, -1),
        energy_level: 'low',
        pin_to_today: false,
        is_overdue: false,
        auto_escalate: false,
        resources_url: null,
        completed_at: new Date(Date.now() - 86400000).toISOString(),
        due_time: '09:00:00',
        estimate_min: 15,
        recurrence_rule: null,
        recurrence_until: null,
        recurrence_source_id: null,
        created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]

    const initialSubtasks: Database['public']['Tables']['subtasks']['Row'][] = [
      {
        id: 'sub-1',
        user_id: DEMO_USER_ID,
        task_id: 'task-1',
        title: 'Implement BST insert & delete',
        done: true,
        sort_order: 0,
        created_at: new Date(Date.now() - 86400000).toISOString(),
      },
      {
        id: 'sub-2',
        user_id: DEMO_USER_ID,
        task_id: 'task-1',
        title: 'Write edge-case unit tests',
        done: false,
        sort_order: 1,
        created_at: new Date(Date.now() - 86400000).toISOString(),
      },
    ]

    const initialHabits: Database['public']['Tables']['habits']['Row'][] = [
      {
        id: 'habit-1',
        user_id: DEMO_USER_ID,
        name: 'Hydrate 2.5L Water',
        icon: '💧',
        frequency: 'daily',
        custom_days: [],
        active: true,
        sort_order: 1,
        created_at: new Date(Date.now() - 86400000 * 30).toISOString(),
      },
      {
        id: 'habit-2',
        user_id: DEMO_USER_ID,
        name: 'Morning Workout / Jog',
        icon: '🏃',
        frequency: 'weekdays',
        custom_days: [],
        active: true,
        sort_order: 2,
        created_at: new Date(Date.now() - 86400000 * 30).toISOString(),
      },
      {
        id: 'habit-3',
        user_id: DEMO_USER_ID,
        name: 'Read 20 Mins',
        icon: '📚',
        frequency: 'daily',
        custom_days: [],
        active: true,
        sort_order: 3,
        created_at: new Date(Date.now() - 86400000 * 30).toISOString(),
      },
    ]

    const initialDailyTodos: Database['public']['Tables']['daily_todos']['Row'][] = [
      {
        id: 'dt-1',
        user_id: DEMO_USER_ID,
        task_id: 'task-1',
        habit_id: null,
        title: 'Complete CS 101 Problem Set 3',
        type: 'pinned',
        category: 'college',
        priority: 'critical',
        done: false,
        date: todayStr,
        carry_over: false,
        carry_count: 0,
        must_do: true,
        created_at: new Date().toISOString(),
      },
      {
        id: 'dt-2',
        user_id: DEMO_USER_ID,
        task_id: null,
        habit_id: 'habit-1',
        title: 'Hydrate 2.5L Water',
        type: 'habit',
        category: 'personal',
        priority: 'medium',
        done: true,
        date: todayStr,
        carry_over: false,
        carry_count: 0,
        must_do: false,
        created_at: new Date().toISOString(),
      },
      {
        id: 'dt-3',
        user_id: DEMO_USER_ID,
        task_id: null,
        habit_id: 'habit-2',
        title: 'Morning Workout / Jog',
        type: 'habit',
        category: 'personal',
        priority: 'high',
        done: true,
        date: todayStr,
        carry_over: false,
        carry_count: 0,
        must_do: false,
        created_at: new Date().toISOString(),
      },
      {
        id: 'dt-4',
        user_id: DEMO_USER_ID,
        task_id: null,
        habit_id: null,
        title: 'Pick up package at student union mail room',
        type: 'adhoc',
        category: null,
        priority: 'low',
        done: false,
        date: todayStr,
        carry_over: false,
        carry_count: 0,
        must_do: false,
        created_at: new Date().toISOString(),
      },
    ]

    const initialWeeklyReviews: Database['public']['Tables']['weekly_reviews']['Row'][] = [
      {
        id: 'wr-curr',
        user_id: DEMO_USER_ID,
        week_start: recentMondays[0],
        tasks_completed: 14,
        tasks_missed: 2,
        completion_rate: 88,
        habits_due: 21,
        habits_done: 19,
        habit_completion_rate: 90,
        focus_minutes: 320,
        carried_over_count: 3,
        wins: 'Crushed CS 101 Midterm exam and maintained gym streak!',
        blockers: 'Late night phone usage cut into sleep schedule.',
        next_priorities: 'Submit Biology lab and start Hackathon project prototype.',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 'wr-prev-1',
        user_id: DEMO_USER_ID,
        week_start: recentMondays[1],
        tasks_completed: 18,
        tasks_missed: 3,
        completion_rate: 86,
        habits_due: 21,
        habits_done: 18,
        habit_completion_rate: 85,
        focus_minutes: 410,
        carried_over_count: 2,
        wins: 'Finished algorithm problem set 2 days early.',
        blockers: 'Procrastinated on readings.',
        next_priorities: 'Study review session.',
        created_at: new Date(Date.now() - 7 * 86400000).toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 'wr-prev-2',
        user_id: DEMO_USER_ID,
        week_start: recentMondays[2],
        tasks_completed: 21,
        tasks_missed: 1,
        completion_rate: 95,
        habits_due: 21,
        habits_done: 20,
        habit_completion_rate: 95,
        focus_minutes: 500,
        carried_over_count: 1,
        wins: 'Best productivity week of the semester!',
        blockers: 'None!',
        next_priorities: 'Keep momentum going.',
        created_at: new Date(Date.now() - 14 * 86400000).toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 'wr-prev-3',
        user_id: DEMO_USER_ID,
        week_start: recentMondays[3],
        tasks_completed: 16,
        tasks_missed: 4,
        completion_rate: 80,
        habits_due: 21,
        habits_done: 16,
        habit_completion_rate: 76,
        focus_minutes: 280,
        carried_over_count: 5,
        wins: 'Started 20-min daily reading habit.',
        blockers: 'Overcommitted on weekend plans.',
        next_priorities: 'Organize project folders.',
        created_at: new Date(Date.now() - 21 * 86400000).toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]

    const initialProfile: Database['public']['Tables']['profiles']['Row'] = {
      id: DEMO_USER_ID,
      name: 'Alex Rivera',
      notif_on: true,
      notif_time: '08:00:00',
      push_subscription: null,
      theme: 'system',
      timezone: 'UTC',
      last_reset_date: null,
      last_weekly_date: null,
      last_reminder_date: null,
      weekly_reminder_day: 0,
      weekly_reminder_on: true,
      weekly_reminder_time: '18:00:00',
      habit_grace_days: 1,
      daily_capacity_min: null,
      created_at: new Date(Date.now() - 30 * 86400000).toISOString(),
    }

    const initialFocusSessions: Database['public']['Tables']['focus_sessions']['Row'][] = [
      {
        id: 'fs-demo-1',
        user_id: DEMO_USER_ID,
        task_id: 'task-1',
        kind: 'focus',
        planned_seconds: 1500,
        actual_seconds: 1500,
        started_at: new Date(Date.now() - 3600000 * 3).toISOString(),
        ended_at: new Date(Date.now() - 3600000 * 3 + 1500000).toISOString(),
        paused_at: null,
        paused_seconds: 0,
        status: 'completed',
        interruptions: 0,
        note: 'Completed problem set 3',
      },
      {
        id: 'fs-demo-2',
        user_id: DEMO_USER_ID,
        task_id: 'task-2',
        kind: 'focus',
        planned_seconds: 2700,
        actual_seconds: 2400,
        started_at: new Date(Date.now() - 3600000 * 24).toISOString(),
        ended_at: new Date(Date.now() - 3600000 * 24 + 2400000).toISOString(),
        paused_at: null,
        paused_seconds: 0,
        status: 'completed',
        interruptions: 1,
        note: 'Biology lab report draft',
      },
    ]

    const initialCourses: Database['public']['Tables']['courses']['Row'][] = [
      {
        id: 'course-cs101',
        user_id: DEMO_USER_ID,
        name: 'Data Structures & Algorithms',
        code: 'CS101',
        color: '#6366f1',
        instructor: 'Prof. Hannah Lin',
        archived: false,
        created_at: new Date(Date.now() - 86400000 * 25).toISOString(),
      },
      {
        id: 'course-bio204',
        user_id: DEMO_USER_ID,
        name: 'Cellular Biology',
        code: 'BIO204',
        color: '#10b981',
        instructor: 'Dr. Marcus Vance',
        archived: false,
        created_at: new Date(Date.now() - 86400000 * 20).toISOString(),
      },
    ]

    const initialTimetableSlots: Database['public']['Tables']['timetable_slots']['Row'][] = [
      {
        id: 'slot-cs-mon',
        user_id: DEMO_USER_ID,
        course_id: 'course-cs101',
        weekday: 1,
        start_time: '10:00:00',
        end_time: '11:15:00',
        location: 'Gates Hall 204',
      },
      {
        id: 'slot-cs-wed',
        user_id: DEMO_USER_ID,
        course_id: 'course-cs101',
        weekday: 3,
        start_time: '10:00:00',
        end_time: '11:15:00',
        location: 'Gates Hall 204',
      },
      {
        id: 'slot-cs-fri',
        user_id: DEMO_USER_ID,
        course_id: 'course-cs101',
        weekday: 5,
        start_time: '10:00:00',
        end_time: '11:15:00',
        location: 'Gates Hall 204',
      },
      {
        id: 'slot-bio-tue',
        user_id: DEMO_USER_ID,
        course_id: 'course-bio204',
        weekday: 2,
        start_time: '14:00:00',
        end_time: '15:30:00',
        location: 'Life Sciences 110',
      },
      {
        id: 'slot-bio-thu',
        user_id: DEMO_USER_ID,
        course_id: 'course-bio204',
        weekday: 4,
        start_time: '14:00:00',
        end_time: '15:30:00',
        location: 'Life Sciences 110',
      },
    ]

    const initialExams: Database['public']['Tables']['exams']['Row'][] = [
      {
        id: 'exam-1',
        user_id: DEMO_USER_ID,
        course_id: 'course-cs101',
        title: 'Midterm Exam',
        exam_date: addDaysLocal(todayStr, 5),
        exam_time: '09:30:00',
        location: 'Main Auditorium',
        weight_pct: 25,
      },
      {
        id: 'exam-2',
        user_id: DEMO_USER_ID,
        course_id: 'course-bio204',
        title: 'Lab Practical',
        exam_date: addDaysLocal(todayStr, 12),
        exam_time: null,
        location: 'Lab 3B',
        weight_pct: 15,
      },
    ]

    setStorage('courses', initialCourses)
    setStorage('timetable_slots', initialTimetableSlots)
    setStorage('exams', initialExams)
    setStorage('tasks', initialTasks)
    setStorage('subtasks', initialSubtasks)
    setStorage('habits', initialHabits)
    setStorage('habit_logs', generateInitialHabitLogs())
    setStorage('daily_todos', initialDailyTodos)
    setStorage('weekly_reviews', initialWeeklyReviews)
    setStorage('focus_sessions', initialFocusSessions)
    setStorage('profiles', [initialProfile])
    setStorage('auth_user', defaultUser)
    setStorage('initialized', true)
  }

  // Auth state & listeners
  const authListeners = new Set<(event: string, session: unknown) => void>()
  const channelListeners = new Map<string, Set<() => void>>()

  const notifyChannels = (tableName: string) => {
    channelListeners.forEach((callbacks, channelKey) => {
      if (channelKey.includes(tableName) || channelKey.includes('focusos-')) {
        callbacks.forEach(cb => cb())
      }
    })
  }

  const getSession = () => {
    const user = getStorage('auth_user', defaultUser)
    if (!user) return null
    return {
      access_token: 'mock-access-token',
      token_type: 'bearer',
      expires_in: 3600,
      refresh_token: 'mock-refresh-token',
      user,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    }
  }

  const auth = {
    async getSession() {
      const session = getSession()
      return { data: { session }, error: null }
    },
    async getUser() {
      const user = getStorage('auth_user', defaultUser)
      return { data: { user }, error: null }
    },
    onAuthStateChange(callback: (event: string, session: unknown) => void) {
      authListeners.add(callback)
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authListeners.delete(callback)
            },
          },
        },
      }
    },
    async signInWithPassword({ email }: { email: string; password?: string }) {
      const user = {
        ...defaultUser,
        email,
        user_metadata: {
          full_name: email.split('@')[0] || 'FocusOS User',
          avatar_url: '',
        },
      }
      setStorage('auth_user', user)
      const session = getSession()
      authListeners.forEach(cb => cb('SIGNED_IN', session))
      return { data: { user, session }, error: null }
    },
    async signUp({ email }: { email: string; password?: string; options?: Record<string, unknown> }) {
      const user = {
        ...defaultUser,
        email,
        user_metadata: {
          full_name: email.split('@')[0] || 'FocusOS User',
          avatar_url: '',
        },
      }
      setStorage('auth_user', user)
      const session = getSession()
      authListeners.forEach(cb => cb('SIGNED_IN', session))
      return { data: { user, session }, error: null }
    },
    async signInWithOAuth({ provider: _provider }: { provider: string; options?: Record<string, unknown> }) {
      setStorage('auth_user', defaultUser)
      const session = getSession()
      authListeners.forEach(cb => cb('SIGNED_IN', session))
      return { data: { url: window.location.origin }, error: null }
    },
    async signOut() {
      setStorage('auth_user', null)
      authListeners.forEach(cb => cb('SIGNED_OUT', null))
      return { error: null }
    },
    async resetPasswordForEmail(_email: string) {
      return { data: {}, error: null }
    },
  }

  // Generic Query Builder
  class MockQueryBuilder {
    private table: string
    private filters: Array<(row: Record<string, unknown>) => boolean> = []
    private sorts: Array<{ col: string; asc: boolean }> = []
    private limitCount: number | null = null
    private rangeBounds: [number, number] | null = null
    private isCountExact = false
    private isHeadOnly = false
    private selectCols = '*'

    constructor(table: string) {
      this.table = table
    }

    select(columns = '*', options?: { count?: 'exact'; head?: boolean }) {
      this.selectCols = columns
      if (options?.count === 'exact') this.isCountExact = true
      if (options?.head) this.isHeadOnly = true
      return this
    }

    eq(col: string, val: unknown) {
      this.filters.push(row => row[col] === val)
      return this
    }

    neq(col: string, val: unknown) {
      this.filters.push(row => row[col] !== val)
      return this
    }

    is(col: string, val: unknown) {
      this.filters.push(row => row[col] === val)
      return this
    }

    not(col: string, op: string, val: unknown) {
      if (op === 'is') {
        this.filters.push(row => row[col] !== val)
      } else if (op === 'eq') {
        this.filters.push(row => row[col] !== val)
      }
      return this
    }

    in(col: string, values: unknown[]) {
      this.filters.push(row => values.includes(row[col]))
      return this
    }

    gte(col: string, val: unknown) {
      this.filters.push(row => {
        const rowVal = row[col]
        if (typeof rowVal === 'string' && typeof val === 'string') {
          return rowVal >= val
        }
        if (typeof rowVal === 'number' && typeof val === 'number') {
          return rowVal >= val
        }
        return false
      })
      return this
    }

    lte(col: string, val: unknown) {
      this.filters.push(row => {
        const rowVal = row[col]
        if (typeof rowVal === 'string' && typeof val === 'string') {
          return rowVal <= val
        }
        if (typeof rowVal === 'number' && typeof val === 'number') {
          return rowVal <= val
        }
        return false
      })
      return this
    }

    order(col: string, options?: { ascending?: boolean }) {
      this.sorts.push({ col, asc: options?.ascending !== false })
      return this
    }

    limit(n: number) {
      this.limitCount = n
      return this
    }

    range(from: number, to: number) {
      this.rangeBounds = [from, to]
      return this
    }

    private executeSelect() {
      let rows: Record<string, unknown>[] = getStorage(this.table, [])

      // Apply filters
      for (const filter of this.filters) {
        rows = rows.filter(filter)
      }

      const totalCount = rows.length

      // Apply sorting (multi-key aware: stable sort from last to first)
      for (let i = this.sorts.length - 1; i >= 0; i--) {
        const sort = this.sorts[i]
        rows.sort((a, b) => {
          const av = a[sort.col]
          const bv = b[sort.col]
          if (typeof av === 'number' && typeof bv === 'number') {
            return sort.asc ? av - bv : bv - av
          }
          const as = String(av ?? '')
          const bs = String(bv ?? '')
          if (as < bs) return sort.asc ? -1 : 1
          if (as > bs) return sort.asc ? 1 : -1
          return 0
        })
      }

      // Apply range or limit
      if (this.rangeBounds !== null) {
        rows = rows.slice(this.rangeBounds[0], this.rangeBounds[1] + 1)
      } else if (this.limitCount !== null) {
        rows = rows.slice(0, this.limitCount)
      }

      // Handle relationships / joins
      if (this.table === 'daily_todos' && this.selectCols.includes('tasks(')) {
        const allTasks: Record<string, unknown>[] = getStorage('tasks', [])
        const taskMap = new Map(allTasks.map(t => [String(t.id), t]))
        rows = rows.map(r => {
          const taskId = r.task_id ? String(r.task_id) : null
          const matchedTask = taskId && taskMap.has(taskId) ? taskMap.get(taskId) : null
          return {
            ...r,
            tasks: matchedTask
              ? {
                  id: matchedTask.id,
                  description: matchedTask.description ?? null,
                  resources_url: matchedTask.resources_url ?? null,
                  due_time: matchedTask.due_time ?? null,
                  estimate_min: matchedTask.estimate_min ?? null,
                  course_id: matchedTask.course_id ?? null,
                  status: matchedTask.status ?? null,
                  due_date: matchedTask.due_date ?? null,
                  recurrence_rule: matchedTask.recurrence_rule ?? null,
                  recurrence_until: matchedTask.recurrence_until ?? null,
                }
              : null,
          }
        })
      }

      if (this.table === 'focus_sessions' && this.selectCols.includes('tasks(')) {
        const allTasks: Record<string, unknown>[] = getStorage('tasks', [])
        const taskMap = new Map(allTasks.map(t => [String(t.id), t]))
        rows = rows.map(r => {
          const taskId = r.task_id ? String(r.task_id) : null
          const matchedTask = taskId && taskMap.has(taskId) ? taskMap.get(taskId) : null
          return {
            ...r,
            tasks: matchedTask
              ? {
                  id: matchedTask.id,
                  title: matchedTask.title ?? '',
                }
              : null,
          }
        })
      }

      if (this.isHeadOnly) {
        return { data: null, count: totalCount, error: null }
      }

      return {
        data: rows,
        count: this.isCountExact ? totalCount : null,
        error: null,
      }
    }

    async single() {
      const res = this.executeSelect()
      const item = (res.data as Record<string, unknown>[])?.[0]
      if (!item) {
        return { data: null, error: { message: 'Row not found', code: 'PGRST116' } }
      }
      return { data: item, error: null }
    }

    async maybeSingle() {
      const res = this.executeSelect()
      const item = (res.data as Record<string, unknown>[])?.[0] ?? null
      return { data: item, error: null }
    }

    // Then-able for await q
    then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
      try {
        const res = this.executeSelect()
        return Promise.resolve(res).then(resolve, reject)
      } catch (err) {
        return Promise.reject(err).catch(reject)
      }
    }

    insert(data: Record<string, unknown> | Record<string, unknown>[]) {
      const items = Array.isArray(data) ? data : [data]
      const current: Record<string, unknown>[] = getStorage(this.table, [])
      const inserted: Record<string, unknown>[] = []

      for (const item of items) {
        const newItem: Record<string, unknown> = {
          id: item.id || `gen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          created_at: item.created_at || new Date().toISOString(),
          ...item,
        }

        // DB Unique Index: active course code unique per user (case-insensitive)
        if (this.table === 'courses') {
          const archived = Boolean(newItem.archived)
          const code = typeof newItem.code === 'string' ? newItem.code.trim().toLowerCase() : null
          if (!archived && code) {
            const hasConflict = current.some(
              c =>
                c.user_id === newItem.user_id &&
                !c.archived &&
                typeof c.code === 'string' &&
                c.code.trim().toLowerCase() === code
            )
            if (hasConflict) {
              const err = {
                code: '23505',
                message: 'duplicate key value violates unique constraint "courses_user_code_active_uidx"',
              }
              return {
                select: () => ({
                  single: async () => ({ data: null, error: err }),
                  maybeSingle: async () => ({ data: null, error: err }),
                  then: (res: (val: unknown) => unknown) => Promise.resolve({ data: null, error: err }).then(res),
                }),
                then: (res: (val: unknown) => unknown) => Promise.resolve({ data: null, error: err }).then(res),
              }
            }
          }
        }

        // DB Unique Index: at most ONE running/paused session per user
        if (this.table === 'focus_sessions') {
          const status = newItem.status ?? 'running'
          if (status === 'running' || status === 'paused') {
            const hasExisting = current.some(
              s => s.user_id === newItem.user_id && (s.status === 'running' || s.status === 'paused')
            )
            if (hasExisting) {
              const err = { code: '23505', message: 'duplicate key value violates unique constraint "focus_sessions_one_active_per_user"' }
              return {
                select: () => ({
                  single: async () => ({ data: null, error: err }),
                  maybeSingle: async () => ({ data: null, error: err }),
                  then: (res: (val: unknown) => unknown) => Promise.resolve({ data: null, error: err }).then(res),
                }),
                then: (res: (val: unknown) => unknown) => Promise.resolve({ data: null, error: err }).then(res),
              }
            }
          }
        }

        current.push(newItem)
        inserted.push(newItem)

        // Trigger simulation: If pinning a task, also sync daily_todos
        if (this.table === 'tasks' && Boolean(newItem.pin_to_today)) {
          const daily: Record<string, unknown>[] = getStorage('daily_todos', [])
          if (!daily.some(d => d.task_id === newItem.id && d.date === todayStr)) {
            daily.push({
              id: `dt-${String(newItem.id)}`,
              user_id: newItem.user_id,
              task_id: newItem.id,
              habit_id: null,
              title: newItem.title,
              type: 'pinned',
              category: newItem.category,
              priority: newItem.priority,
              done: false,
              date: todayStr,
              carry_over: false,
              created_at: new Date().toISOString(),
            })
            setStorage('daily_todos', daily)
            notifyChannels('daily_todos')
          }
        }
      }

      setStorage(this.table, current)
      notifyChannels(this.table)

      return {
        select: () => ({
          single: async () => ({ data: inserted[0], error: null }),
          maybeSingle: async () => ({ data: inserted[0] ?? null, error: null }),
          then: (res: (val: unknown) => unknown) => Promise.resolve({ data: inserted, error: null }).then(res),
        }),
        then: (res: (val: unknown) => unknown) => Promise.resolve({ data: inserted, error: null }).then(res),
      }
    }

    update(updates: Record<string, unknown>) {
      const table = this.table
      const filters = [...this.filters]

      const executeUpdate = () => {
        const current: Record<string, unknown>[] = getStorage(table, [])
        const updatedList: Record<string, unknown>[] = []

        if (table === 'courses') {
          for (const row of current) {
            const matches = filters.length === 0 || filters.every(f => f(row))
            if (!matches) continue
            const candidate = { ...row, ...updates }
            const archived = Boolean(candidate.archived)
            const code = typeof candidate.code === 'string' ? candidate.code.trim().toLowerCase() : null
            if (!archived && code) {
              const hasConflict = current.some(
                c =>
                  c.id !== row.id &&
                  c.user_id === candidate.user_id &&
                  !c.archived &&
                  typeof c.code === 'string' &&
                  c.code.trim().toLowerCase() === code
              )
              if (hasConflict) {
                return {
                  data: null,
                  error: {
                    code: '23505',
                    message: 'duplicate key value violates unique constraint "courses_user_code_active_uidx"',
                  },
                }
              }
            }
          }
        }

        const modified = current.map(row => {
          const matches = filters.length === 0 || filters.every(f => f(row))
          if (!matches) return row

          const updated = { ...row, ...updates, updated_at: new Date().toISOString() }
          updatedList.push(updated)

          // Trigger simulation: daily todo toggle syncs with tasks
          if (table === 'daily_todos' && 'done' in updates && row.task_id) {
            const allTasks: Record<string, unknown>[] = getStorage('tasks', [])
            const taskIdx = allTasks.findIndex(t => t.id === row.task_id)
            if (taskIdx >= 0) {
              allTasks[taskIdx].status = updates.done ? 'done' : 'in_progress'
              setStorage('tasks', allTasks)
              notifyChannels('tasks')
            }
          }

          // Trigger simulation: task pin syncs with daily_todos
          if (table === 'tasks' && 'pin_to_today' in updates) {
            const daily: Record<string, unknown>[] = getStorage('daily_todos', [])
            if (updates.pin_to_today) {
              if (!daily.some(d => d.task_id === row.id && d.date === todayStr)) {
                daily.push({
                  id: `dt-${row.id}`,
                  user_id: row.user_id,
                  task_id: row.id,
                  habit_id: null,
                  title: row.title,
                  type: 'pinned',
                  category: row.category,
                  priority: row.priority,
                  done: false,
                  date: todayStr,
                  carry_over: false,
                  created_at: new Date().toISOString(),
                })
                setStorage('daily_todos', daily)
              }
            } else {
              const filtered = daily.filter(d => !(d.task_id === row.id && d.date === todayStr))
              setStorage('daily_todos', filtered)
            }
            notifyChannels('daily_todos')
          }

          return updated
        })

        // If weekly review did not exist when updated, upsert it
        if (table === 'weekly_reviews' && updatedList.length === 0 && updates) {
          const newReview = {
            id: `wr-${Date.now()}`,
            tasks_completed: 0,
            tasks_missed: 0,
            completion_rate: 0,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...updates,
          }
          modified.push(newReview)
          updatedList.push(newReview)
        }

        setStorage(table, modified)
        notifyChannels(table)
        return { data: updatedList, error: null }
      }

      const builder = {
        eq(col: string, val: unknown) {
          filters.push(row => row[col] === val)
          return builder
        },
        in(col: string, values: unknown[]) {
          filters.push(row => values.includes(row[col]))
          return builder
        },
        select() {
          return {
            single: async () => {
              const res = executeUpdate()
              if (res.error) return { data: null, error: res.error }
              return { data: res.data?.[0] || null, error: null }
            },
            maybeSingle: async () => {
              const res = executeUpdate()
              if (res.error) return { data: null, error: res.error }
              return { data: res.data?.[0] || null, error: null }
            },
            then: (resFn: (val: unknown) => unknown) => Promise.resolve(executeUpdate()).then(resFn),
          }
        },
        then: (resFn: (val: unknown) => unknown) => Promise.resolve(executeUpdate()).then(resFn),
      }
      return builder
    }

    delete() {
      const table = this.table
      const filters: Array<(row: Record<string, unknown>) => boolean> = [...this.filters]

      const executeDelete = () => {
        const current: Record<string, unknown>[] = getStorage(table, [])
        const removed: Record<string, unknown>[] = []
        const kept = current.filter(row => {
          const matches = filters.length > 0 && filters.every(f => f(row))
          if (matches) {
            removed.push(row)
            return false
          }
          return true
        })

        setStorage(table, kept)
        notifyChannels(table)

        // Simulate FK cascades when deleting courses:
        // timetable_slots ON DELETE CASCADE; exams.course_id & tasks.course_id ON DELETE SET NULL
        if (table === 'courses' && removed.length > 0) {
          const removedIds = new Set(removed.map(r => r.id))

          const slots: Record<string, unknown>[] = getStorage('timetable_slots', [])
          setStorage('timetable_slots', slots.filter(s => !removedIds.has(s.course_id)))
          notifyChannels('timetable_slots')

          const exams: Record<string, unknown>[] = getStorage('exams', [])
          setStorage(
            'exams',
            exams.map(e => (removedIds.has(e.course_id) ? { ...e, course_id: null } : e))
          )
          notifyChannels('exams')

          const tasks: Record<string, unknown>[] = getStorage('tasks', [])
          setStorage(
            'tasks',
            tasks.map(t => (removedIds.has(t.course_id) ? { ...t, course_id: null } : t))
          )
          notifyChannels('tasks')
        }

        // Simulate FK cascade when deleting tasks: subtasks ON DELETE CASCADE
        if (table === 'tasks' && removed.length > 0) {
          const removedIds = new Set(removed.map(r => r.id))
          const subtasks: Record<string, unknown>[] = getStorage('subtasks', [])
          setStorage('subtasks', subtasks.filter(s => !removedIds.has(s.task_id)))
          notifyChannels('subtasks')
        }

        return { error: null }
      }

      const builder = {
        eq(col: string, val: unknown) {
          filters.push(row => row[col] === val)
          return builder
        },
        neq(col: string, val: unknown) {
          filters.push(row => row[col] !== val)
          return builder
        },
        is(col: string, val: unknown) {
          filters.push(row => row[col] === val)
          return builder
        },
        in(col: string, values: unknown[]) {
          filters.push(row => values.includes(row[col]))
          return builder
        },
        lte(col: string, val: unknown) {
          filters.push(row => {
            const rv = row[col]
            if (typeof rv === 'string' && typeof val === 'string') return rv <= val
            if (typeof rv === 'number' && typeof val === 'number') return rv <= val
            return false
          })
          return builder
        },
        then(resFn: (val: unknown) => unknown) {
          return Promise.resolve(executeDelete()).then(resFn)
        },
      }
      return builder
    }

    upsert(record: Record<string, unknown>, options?: { onConflict?: string }) {
      const current: Record<string, unknown>[] = getStorage(this.table, [])
      const conflictCols = options?.onConflict ? options.onConflict.split(',').map(s => s.trim()) : ['id']

      if (this.table === 'focus_sessions') {
        const status = record.status ?? 'running'
        if (status === 'running' || status === 'paused') {
          const hasExisting = current.some(
            s => s.user_id === record.user_id && s.id !== record.id && (s.status === 'running' || s.status === 'paused')
          )
          if (hasExisting) {
            const err = { code: '23505', message: 'duplicate key value violates unique constraint "focus_sessions_one_active_per_user"' }
            return {
              select: () => ({
                single: async () => ({ data: null, error: err }),
                maybeSingle: async () => ({ data: null, error: err }),
                then: (res: (val: unknown) => unknown) => Promise.resolve({ data: null, error: err }).then(res),
              }),
              then: (res: (val: unknown) => unknown) => Promise.resolve({ data: null, error: err }).then(res),
            }
          }
        }
      }

      const idx = current.findIndex(row =>
        conflictCols.every(col => row[col] === record[col])
      )

      let resultRow: Record<string, unknown>
      if (idx >= 0) {
        current[idx] = { ...current[idx], ...record }
        resultRow = current[idx]
      } else {
        resultRow = {
          id: record.id || `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          created_at: new Date().toISOString(),
          ...record,
        }
        current.push(resultRow)
      }

      setStorage(this.table, current)
      notifyChannels(this.table)
      return {
        select: () => ({
          single: async () => ({ data: resultRow, error: null }),
          maybeSingle: async () => ({ data: resultRow, error: null }),
          then: (res: (val: unknown) => unknown) => Promise.resolve({ data: [resultRow], error: null }).then(res),
        }),
        then: (res: (val: unknown) => unknown) => Promise.resolve({ data: [resultRow], error: null }).then(res),
      }
    }
  }

  const from = (table: string) => new MockQueryBuilder(table)

  const channel = (name: string) => {
    return {
      on(_event: string, _filter: unknown, callback: () => void) {
        if (!channelListeners.has(name)) {
          channelListeners.set(name, new Set())
        }
        channelListeners.get(name)!.add(callback)
        return this
      },
      subscribe() {
        return this
      },
    }
  }

  const removeChannel = (ch: unknown) => {
    // Clean up channel callbacks
    channelListeners.forEach(set => {
      set.clear()
    })
    return ch
  }

  const rpc = async (fnName: string, args: Record<string, unknown> = {}) => {
    if (fnName === 'next_occurrence') {
      const rule = typeof args.p_rule === 'string' ? args.p_rule : null
      const after = typeof args.p_after === 'string' ? args.p_after : null
      return { data: nextOccurrenceLocal(rule, after), error: null }
    }

    if (fnName === 'complete_task') {
      const taskId = typeof args.p_task_id === 'string' ? args.p_task_id : ''
      const tasks: Record<string, unknown>[] = getStorage('tasks', [])
      const idx = tasks.findIndex(t => t.id === taskId)
      if (idx < 0) {
        return { data: null, error: { code: 'P0002', message: 'task not found' } }
      }
      const task = tasks[idx]
      if (task.status === 'done') {
        return { data: null, error: null }
      }

      const nowIso = new Date().toISOString()
      const localToday = todayLocal()
      tasks[idx] = {
        ...task,
        status: 'done',
        pin_to_today: false,
        completed_at: nowIso,
        updated_at: nowIso,
      }

      const dailyTodos: Record<string, unknown>[] = getStorage('daily_todos', [])
      let todosChanged = false
      const updatedTodos = dailyTodos.map(d => {
        if (d.task_id === taskId && d.done === false && d.date === localToday) {
          todosChanged = true
          return { ...d, done: true }
        }
        return d
      })
      if (todosChanged) {
        setStorage('daily_todos', updatedTodos)
        notifyChannels('daily_todos')
      }

      const rule = typeof task.recurrence_rule === 'string' ? task.recurrence_rule : null
      if (!rule) {
        setStorage('tasks', tasks)
        notifyChannels('tasks')
        return { data: null, error: null }
      }

      const dueDate = typeof task.due_date === 'string' ? task.due_date : localToday
      const base = dueDate > localToday ? dueDate : localToday
      const nxt = nextOccurrenceLocal(rule, base)
      const until = typeof task.recurrence_until === 'string' ? task.recurrence_until : null

      if (!nxt || (until && nxt > until)) {
        setStorage('tasks', tasks)
        notifyChannels('tasks')
        return { data: null, error: null }
      }

      // Idempotency: at most one spawned child per source task
      const existingChild = tasks.find(t => t.recurrence_source_id === taskId)
      if (existingChild) {
        setStorage('tasks', tasks)
        notifyChannels('tasks')
        return { data: null, error: null }
      }

      const newId = randomUUID()
      const nextTask: Record<string, unknown> = {
        id: newId,
        user_id: task.user_id,
        title: task.title,
        description: task.description ?? null,
        category: task.category,
        priority: task.priority,
        status: 'not_started',
        due_date: nxt,
        due_time: task.due_time ?? null,
        estimate_min: task.estimate_min ?? null,
        energy_level: task.energy_level ?? null,
        resources_url: task.resources_url ?? null,
        course_id: task.course_id ?? null,
        auto_escalate: Boolean(task.auto_escalate),
        pin_to_today: false,
        is_overdue: false,
        completed_at: null,
        recurrence_rule: rule,
        recurrence_until: until,
        recurrence_source_id: taskId,
        created_at: nowIso,
        updated_at: nowIso,
      }
      tasks.push(nextTask)
      setStorage('tasks', tasks)
      notifyChannels('tasks')

      const subtasks: Record<string, unknown>[] = getStorage('subtasks', [])
      const copied = subtasks
        .filter(s => s.task_id === taskId)
        .map(s => ({
          id: randomUUID(),
          user_id: s.user_id,
          task_id: newId,
          title: s.title,
          done: false,
          sort_order: s.sort_order,
          created_at: nowIso,
        }))
      if (copied.length > 0) {
        setStorage('subtasks', [...subtasks, ...copied])
        notifyChannels('subtasks')
      }

      return { data: newId, error: null }
    }

    return { data: null, error: { message: `Unknown RPC: ${fnName}` } }
  }

  return {
    auth,
    from,
    rpc,
    channel,
    removeChannel,
  }
}
export default createMockSupabaseClient;
