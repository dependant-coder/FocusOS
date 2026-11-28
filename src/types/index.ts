import type { Database } from './database.types'

export type Profile = Database['public']['Tables']['profiles']['Row']
export type ProfileUpdate = Database['public']['Tables']['profiles']['Update']
export type Task = Database['public']['Tables']['tasks']['Row']
export type TaskInsert = Database['public']['Tables']['tasks']['Insert']
export type TaskUpdate = Database['public']['Tables']['tasks']['Update']
export type DailyTodo = Database['public']['Tables']['daily_todos']['Row']
export type DailyTodoInsert = Database['public']['Tables']['daily_todos']['Insert']
export type Habit = Database['public']['Tables']['habits']['Row']
export type HabitInsert = Database['public']['Tables']['habits']['Insert']
export type HabitLog = Database['public']['Tables']['habit_logs']['Row']
export type WeeklyReview = Database['public']['Tables']['weekly_reviews']['Row']
export type WeeklyReviewUpdate = Database['public']['Tables']['weekly_reviews']['Update']
export type FocusSession = Database['public']['Tables']['focus_sessions']['Row']
export type FocusSessionInsert = Database['public']['Tables']['focus_sessions']['Insert']
export type FocusSessionUpdate = Database['public']['Tables']['focus_sessions']['Update']
export type FocusKind = 'focus' | 'break'
export type FocusStatus = 'running' | 'paused' | 'completed' | 'stopped'
export type Course = Database['public']['Tables']['courses']['Row']
export type CourseInsert = Database['public']['Tables']['courses']['Insert']
export type CourseUpdate = Database['public']['Tables']['courses']['Update']
export type TimetableSlot = Database['public']['Tables']['timetable_slots']['Row']
export type TimetableSlotInsert = Database['public']['Tables']['timetable_slots']['Insert']
export type TimetableSlotUpdate = Database['public']['Tables']['timetable_slots']['Update']
export type Exam = Database['public']['Tables']['exams']['Row']
export type ExamInsert = Database['public']['Tables']['exams']['Insert']
export type ExamUpdate = Database['public']['Tables']['exams']['Update']
export type Subtask = Database['public']['Tables']['subtasks']['Row']
export type SubtaskInsert = Database['public']['Tables']['subtasks']['Insert']
export type SubtaskUpdate = Database['public']['Tables']['subtasks']['Update']

// Enum types
export type Priority = 'critical' | 'high' | 'medium' | 'low'
export type Category = 'college' | 'personal' | 'skill'
export type TaskStatus = 'not_started' | 'in_progress' | 'done'
export type TodoType = 'pinned' | 'due_today' | 'habit' | 'adhoc'
export type HabitFrequency = 'daily' | 'weekdays' | 'weekends' | 'custom'
export type Theme = 'light' | 'dark' | 'system'

// Daily todo with joined task fields
export type DailyTodoWithTask = DailyTodo & {
  tasks: {
    id?: string
    description: string | null
    resources_url: string | null
    due_time?: string | null
    estimate_min?: number | null
    course_id?: string | null
    status?: string | null
    due_date?: string | null
    recurrence_rule?: string | null
    recurrence_until?: string | null
  } | null
}

// Filter types for the vault
export interface TaskFilters {
  category?: Category
  overdue?: boolean
  status?: TaskStatus
  courseId?: string
}

export type SortField = 'priority' | 'due_date' | 'created_at'

declare global {
  const __APP_VERSION__: string
}
