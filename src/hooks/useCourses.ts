import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { randomUUID } from '../lib/uuid'
import { isValidHexColor, isValidSlotTimeRange, normalizeTimeForDb } from '../lib/courses'
import type {
  Course,
  CourseInsert,
  CourseUpdate,
  TimetableSlot,
  TimetableSlotInsert,
  TimetableSlotUpdate,
  Exam,
  ExamInsert,
  ExamUpdate,
} from '../types'
import toast from 'react-hot-toast'

const PAGE_SIZE = 1000

/** Fetch all courses for the current user (active only by default, or all with includeArchived). */
export function useCourses(options?: { includeArchived?: boolean }) {
  const { user } = useAuth()
  const includeArchived = options?.includeArchived ?? true

  return useQuery({
    queryKey: ['courses', user?.id, { includeArchived }],
    enabled: !!user,
    queryFn: async () => {
      const rows: Course[] = []
      let from = 0

      while (true) {
        let q = supabase
          .from('courses')
          .select('*')
          .eq('user_id', user!.id)

        if (!includeArchived) {
          q = q.eq('archived', false)
        }

        const { data, error } = await q
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1)

        if (error) throw error
        if (!data || data.length === 0) break

        rows.push(...(data as Course[]))
        if (data.length < PAGE_SIZE) break
        from += PAGE_SIZE
      }

      return rows.sort((a, b) => {
        if (a.archived !== b.archived) return a.archived ? 1 : -1
        return a.name.localeCompare(b.name)
      })
    },
    staleTime: 30_000,
  })
}

/** Fetch a single course by id. */
export function useCourse(courseId: string | undefined) {
  const { user } = useAuth()

  return useQuery({
    queryKey: ['courses', user?.id, 'detail', courseId],
    enabled: !!user && !!courseId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('courses')
        .select('*')
        .eq('user_id', user!.id)
        .eq('id', courseId!)
        .maybeSingle()

      if (error) throw error
      return (data as Course | null) ?? null
    },
    staleTime: 30_000,
  })
}

/** Create a new course. */
export function useCreateCourse() {
  const qc = useQueryClient()
  const { user } = useAuth()

  return useMutation({
    mutationFn: async (input: Omit<CourseInsert, 'user_id'> & { id?: string }) => {
      if (!user) throw new Error('Not authenticated')
      const color = (input.color ?? '#6366f1').trim()
      if (!isValidHexColor(color)) {
        throw new Error('Color must be a valid hex code like #6366f1')
      }

      const trimmedCode = input.code?.trim() ? input.code.trim().toUpperCase() : null
      const payload: CourseInsert = {
        id: input.id ?? randomUUID(),
        user_id: user.id,
        name: input.name.trim(),
        code: trimmedCode,
        color,
        instructor: input.instructor?.trim() || null,
        archived: input.archived ?? false,
      }

      const { data, error } = await supabase
        .from('courses')
        .insert(payload)
        .select()
        .single()

      if (error) {
        if (error.code === '23505') {
          throw new Error('An active course with that code already exists')
        }
        throw error
      }
      return data as Course
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['courses'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to create course')
    },
  })
}

/** Update an existing course. */
export function useUpdateCourse() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, ...updates }: CourseUpdate & { id: string }) => {
      const cleanUpdates: CourseUpdate = { ...updates }
      if (cleanUpdates.color !== undefined) {
        const trimmed = cleanUpdates.color.trim()
        if (!isValidHexColor(trimmed)) {
          throw new Error('Color must be a valid hex code like #6366f1')
        }
        cleanUpdates.color = trimmed
      }
      if (cleanUpdates.name !== undefined) {
        cleanUpdates.name = cleanUpdates.name.trim()
      }
      if (cleanUpdates.code !== undefined) {
        cleanUpdates.code = cleanUpdates.code?.trim() ? cleanUpdates.code.trim().toUpperCase() : null
      }
      if (cleanUpdates.instructor !== undefined) {
        cleanUpdates.instructor = cleanUpdates.instructor?.trim() || null
      }

      const { data, error } = await supabase
        .from('courses')
        .update(cleanUpdates)
        .eq('id', id)
        .select()
        .maybeSingle()

      if (error) {
        if (error.code === '23505') {
          throw new Error('An active course with that code already exists')
        }
        throw error
      }
      return data as Course | null
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['courses'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to update course')
    },
  })
}

/** Archive or unarchive a course (default safe action). */
export function useArchiveCourse() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      const { data, error } = await supabase
        .from('courses')
        .update({ archived })
        .eq('id', id)
        .select()
        .maybeSingle()

      if (error) {
        if (error.code === '23505') {
          throw new Error('Cannot restore: another active course already uses this code')
        }
        throw error
      }
      return data as Course | null
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['courses'] })
      qc.invalidateQueries({ queryKey: ['timetable_slots'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to update course archive state')
    },
  })
}

/** Permanently delete a course (slots cascade delete; tasks & exams are kept unlinked). */
export function useDeleteCourse() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('courses').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['courses'] })
      qc.invalidateQueries({ queryKey: ['timetable_slots'] })
      qc.invalidateQueries({ queryKey: ['exams'] })
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to delete course')
    },
  })
}

/** Fetch timetable slots (all for user, or filtered by courseId). */
export function useTimetableSlots(courseId?: string) {
  const { user } = useAuth()

  return useQuery({
    queryKey: ['timetable_slots', user?.id, courseId ?? 'all'],
    enabled: !!user,
    queryFn: async () => {
      const rows: TimetableSlot[] = []
      let from = 0

      while (true) {
        let q = supabase
          .from('timetable_slots')
          .select('*')
          .eq('user_id', user!.id)

        if (courseId) {
          q = q.eq('course_id', courseId)
        }

        const { data, error } = await q
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1)

        if (error) throw error
        if (!data || data.length === 0) break

        rows.push(...(data as TimetableSlot[]))
        if (data.length < PAGE_SIZE) break
        from += PAGE_SIZE
      }

      return rows.sort((a, b) => {
        if (a.weekday !== b.weekday) return a.weekday - b.weekday
        const timeCmp = a.start_time.localeCompare(b.start_time)
        if (timeCmp !== 0) return timeCmp
        return a.id.localeCompare(b.id)
      })
    },
    staleTime: 30_000,
  })
}

/** Create a timetable slot (validates start_time < end_time). */
export function useCreateTimetableSlot() {
  const qc = useQueryClient()
  const { user } = useAuth()

  return useMutation({
    mutationFn: async (input: Omit<TimetableSlotInsert, 'user_id'> & { id?: string }) => {
      if (!user) throw new Error('Not authenticated')
      if (input.weekday < 0 || input.weekday > 6 || !Number.isInteger(input.weekday)) {
        throw new Error('Weekday must be between Sunday (0) and Saturday (6)')
      }
      if (!isValidSlotTimeRange(input.start_time, input.end_time)) {
        throw new Error('End time must be after start time')
      }

      const startTime = normalizeTimeForDb(input.start_time)
      const endTime = normalizeTimeForDb(input.end_time)
      if (!startTime || !endTime) {
        throw new Error('Please enter valid start and end times')
      }

      const payload: TimetableSlotInsert = {
        id: input.id ?? randomUUID(),
        user_id: user.id,
        course_id: input.course_id,
        weekday: input.weekday,
        start_time: startTime,
        end_time: endTime,
        location: input.location?.trim() || null,
      }

      const { data, error } = await supabase
        .from('timetable_slots')
        .insert(payload)
        .select()
        .single()

      if (error) throw error
      return data as TimetableSlot
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['timetable_slots'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to add class slot')
    },
  })
}

/** Update a timetable slot. */
export function useUpdateTimetableSlot() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, ...updates }: TimetableSlotUpdate & { id: string }) => {
      if (updates.start_time !== undefined && updates.end_time !== undefined) {
        if (!isValidSlotTimeRange(updates.start_time, updates.end_time)) {
          throw new Error('End time must be after start time')
        }
      }

      const cleanUpdates: TimetableSlotUpdate = { ...updates }
      if (cleanUpdates.start_time !== undefined) {
        const normalized = normalizeTimeForDb(cleanUpdates.start_time)
        if (!normalized) throw new Error('Invalid start time')
        cleanUpdates.start_time = normalized
      }
      if (cleanUpdates.end_time !== undefined) {
        const normalized = normalizeTimeForDb(cleanUpdates.end_time)
        if (!normalized) throw new Error('Invalid end time')
        cleanUpdates.end_time = normalized
      }
      if (cleanUpdates.location !== undefined) {
        cleanUpdates.location = cleanUpdates.location?.trim() || null
      }

      const { data, error } = await supabase
        .from('timetable_slots')
        .update(cleanUpdates)
        .eq('id', id)
        .select()
        .maybeSingle()

      if (error) throw error
      return data as TimetableSlot | null
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['timetable_slots'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to update class slot')
    },
  })
}

/** Delete a timetable slot. */
export function useDeleteTimetableSlot() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('timetable_slots').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['timetable_slots'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to delete class slot')
    },
  })
}

/** Fetch exams (all for user, or filtered by courseId). */
export function useExams(courseId?: string) {
  const { user } = useAuth()

  return useQuery({
    queryKey: ['exams', user?.id, courseId ?? 'all'],
    enabled: !!user,
    queryFn: async () => {
      const rows: Exam[] = []
      let from = 0

      while (true) {
        let q = supabase
          .from('exams')
          .select('*')
          .eq('user_id', user!.id)

        if (courseId) {
          q = q.eq('course_id', courseId)
        }

        const { data, error } = await q
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1)

        if (error) throw error
        if (!data || data.length === 0) break

        rows.push(...(data as Exam[]))
        if (data.length < PAGE_SIZE) break
        from += PAGE_SIZE
      }

      return rows.sort((a, b) => {
        const dateCmp = a.exam_date.localeCompare(b.exam_date)
        if (dateCmp !== 0) return dateCmp
        const ta = a.exam_time ?? '99:99:99'
        const tb = b.exam_time ?? '99:99:99'
        if (ta !== tb) return ta.localeCompare(tb)
        return a.id.localeCompare(b.id)
      })
    },
    staleTime: 30_000,
  })
}

/** Create an exam. */
export function useCreateExam() {
  const qc = useQueryClient()
  const { user } = useAuth()

  return useMutation({
    mutationFn: async (input: Omit<ExamInsert, 'user_id'> & { id?: string }) => {
      if (!user) throw new Error('Not authenticated')
      if (
        input.weight_pct !== undefined &&
        input.weight_pct !== null &&
        (input.weight_pct < 0 || input.weight_pct > 100)
      ) {
        throw new Error('Weight must be between 0 and 100')
      }

      const payload: ExamInsert = {
        id: input.id ?? randomUUID(),
        user_id: user.id,
        course_id: input.course_id || null,
        title: input.title.trim(),
        exam_date: input.exam_date,
        exam_time: normalizeTimeForDb(input.exam_time),
        location: input.location?.trim() || null,
        weight_pct: input.weight_pct ?? null,
      }

      const { data, error } = await supabase
        .from('exams')
        .insert(payload)
        .select()
        .single()

      if (error) throw error
      return data as Exam
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exams'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to create exam')
    },
  })
}

/** Update an exam. */
export function useUpdateExam() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, ...updates }: ExamUpdate & { id: string }) => {
      if (
        updates.weight_pct !== undefined &&
        updates.weight_pct !== null &&
        (updates.weight_pct < 0 || updates.weight_pct > 100)
      ) {
        throw new Error('Weight must be between 0 and 100')
      }

      const cleanUpdates: ExamUpdate = { ...updates }
      if (cleanUpdates.title !== undefined) {
        cleanUpdates.title = cleanUpdates.title.trim()
      }
      if (cleanUpdates.exam_time !== undefined) {
        cleanUpdates.exam_time = normalizeTimeForDb(cleanUpdates.exam_time)
      }
      if (cleanUpdates.location !== undefined) {
        cleanUpdates.location = cleanUpdates.location?.trim() || null
      }
      if (cleanUpdates.course_id === '') {
        cleanUpdates.course_id = null
      }

      const { data, error } = await supabase
        .from('exams')
        .update(cleanUpdates)
        .eq('id', id)
        .select()
        .maybeSingle()

      if (error) throw error
      return data as Exam | null
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exams'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to update exam')
    },
  })
}

/** Delete an exam. */
export function useDeleteExam() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('exams').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exams'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to delete exam')
    },
  })
}
