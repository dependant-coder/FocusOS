import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { randomUUID } from '../lib/uuid'
import {
  MAX_SUBTASKS_PER_TASK,
  MAX_SUBTASK_TITLE_LENGTH,
  isSubtaskRecord,
} from '../lib/taskDepth'
import type { Subtask } from '../types'

const PAGE_SIZE = 1000

function sortSubtasks(rows: Subtask[]): Subtask[] {
  return [...rows].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order
    if (a.created_at !== b.created_at) return a.created_at.localeCompare(b.created_at)
    return a.id.localeCompare(b.id)
  })
}

/**
 * Fetch all subtasks for a specific task (paginated with .order('id')).
 */
export function useSubtasks(taskId?: string | null) {
  const { user } = useAuth()

  return useQuery({
    queryKey: ['subtasks', user?.id, taskId],
    enabled: !!user && !!taskId,
    queryFn: async () => {
      const rows: Subtask[] = []
      let from = 0

      while (true) {
        const { data, error } = await supabase
          .from('subtasks')
          .select('*')
          .eq('user_id', user!.id)
          .eq('task_id', taskId!)
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1)

        if (error) throw error
        if (!data || data.length === 0) break

        rows.push(...(data as Subtask[]))
        if (data.length < PAGE_SIZE) break
        from += PAGE_SIZE
      }

      return sortSubtasks(rows)
    },
    staleTime: 30_000,
  })
}

export type SubtaskProgressMap = Record<string, { done: number; total: number }>

/**
 * Fetch subtask progress counts ("n/m") for all tasks of the signed-in user.
 * Paginated with .order('id') to avoid 1,000-row PostgREST truncation and drift.
 */
export function useSubtaskCounts() {
  const { user } = useAuth()

  return useQuery({
    queryKey: ['subtasks', 'counts', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const counts: SubtaskProgressMap = {}
      let from = 0

      while (true) {
        const { data, error } = await supabase
          .from('subtasks')
          .select('id, task_id, done')
          .eq('user_id', user!.id)
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1)

        if (error) throw error
        if (!data || data.length === 0) break

        for (const row of data) {
          const tid = row.task_id
          if (!counts[tid]) {
            counts[tid] = { done: 0, total: 0 }
          }
          counts[tid].total += 1
          if (row.done) {
            counts[tid].done += 1
          }
        }

        if (data.length < PAGE_SIZE) break
        from += PAGE_SIZE
      }

      return counts
    },
    staleTime: 30_000,
  })
}

/**
 * Create a subtask for a task (enforces 1..200 chars & max 50 subtasks).
 */
export function useCreateSubtask() {
  const qc = useQueryClient()
  const { user } = useAuth()

  return useMutation({
    mutationFn: async ({
      taskId,
      title,
      sortOrder,
    }: {
      taskId: string
      title: string
      sortOrder?: number
    }) => {
      if (!user) throw new Error('Not authenticated')
      const trimmed = title.trim()
      if (!trimmed || trimmed.length > MAX_SUBTASK_TITLE_LENGTH) {
        throw new Error(`Subtask title must be 1–${MAX_SUBTASK_TITLE_LENGTH} characters`)
      }

      const cached = qc.getQueryData<Subtask[]>(['subtasks', user.id, taskId])
      const existingList = Array.isArray(cached) ? cached.filter(isSubtaskRecord) : []
      if (existingList.length >= MAX_SUBTASKS_PER_TASK) {
        throw new Error(`Maximum ${MAX_SUBTASKS_PER_TASK} subtasks per task`)
      }

      const nextSortOrder =
        sortOrder ??
        (existingList.length > 0
          ? Math.max(...existingList.map((s) => s.sort_order)) + 1
          : 0)

      const id = randomUUID()
      const { data, error } = await supabase
        .from('subtasks')
        .insert({
          id,
          user_id: user.id,
          task_id: taskId,
          title: trimmed,
          done: false,
          sort_order: nextSortOrder,
        })
        .select()
        .single()

      if (error) throw error
      return data as Subtask
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['subtasks', user?.id, vars.taskId] })
      qc.invalidateQueries({ queryKey: ['subtasks', 'counts'] })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to add subtask')
    },
  })
}

/**
 * Update a subtask (title, done, or sort_order) with optimistic update.
 */
export function useUpdateSubtask() {
  const qc = useQueryClient()
  const { user } = useAuth()

  return useMutation({
    mutationFn: async ({
      id,
      updates,
    }: {
      id: string
      taskId: string
      updates: { title?: string; done?: boolean; sort_order?: number }
    }) => {
      const payload = { ...updates }
      if (payload.title !== undefined) {
        const trimmed = payload.title.trim()
        if (!trimmed || trimmed.length > MAX_SUBTASK_TITLE_LENGTH) {
          throw new Error(`Subtask title must be 1–${MAX_SUBTASK_TITLE_LENGTH} characters`)
        }
        payload.title = trimmed
      }

      const { data, error } = await supabase
        .from('subtasks')
        .update(payload)
        .eq('id', id)
        .select()
        .single()

      if (error) throw error
      return data as Subtask
    },
    onMutate: async ({ id, taskId, updates }) => {
      const key = ['subtasks', user?.id, taskId]
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<Subtask[]>(key)

      qc.setQueryData<Subtask[]>(key, (old) => {
        if (!Array.isArray(old)) return old
        return old.map((s) => (s.id === id ? { ...s, ...updates } : s))
      })

      return { prev, key }
    },
    onError: (err: Error, _vars, ctx) => {
      if (ctx?.prev && ctx?.key) {
        qc.setQueryData(ctx.key, ctx.prev)
      }
      toast.error(err.message || 'Failed to update subtask')
    },
    onSettled: (_data, _err, vars) => {
      qc.invalidateQueries({ queryKey: ['subtasks', user?.id, vars.taskId] })
      qc.invalidateQueries({ queryKey: ['subtasks', 'counts'] })
    },
  })
}

/**
 * Delete a subtask.
 */
export function useDeleteSubtask() {
  const qc = useQueryClient()
  const { user } = useAuth()

  return useMutation({
    mutationFn: async ({ id }: { id: string; taskId: string }) => {
      const { error } = await supabase.from('subtasks').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['subtasks', user?.id, vars.taskId] })
      qc.invalidateQueries({ queryKey: ['subtasks', 'counts'] })
    },
    onError: () => {
      toast.error('Failed to delete subtask')
    },
  })
}

/**
 * Reorder subtasks by persisting their updated `sort_order`.
 */
export function useReorderSubtasks() {
  const qc = useQueryClient()
  const { user } = useAuth()

  return useMutation({
    mutationFn: async ({
      ordered,
    }: {
      taskId: string
      ordered: Array<{ id: string; sort_order: number }>
    }) => {
      for (const item of ordered) {
        const { error } = await supabase
          .from('subtasks')
          .update({ sort_order: item.sort_order })
          .eq('id', item.id)
        if (error) throw error
      }
    },
    onMutate: async ({ taskId, ordered }) => {
      const key = ['subtasks', user?.id, taskId]
      await qc.cancelQueries({ queryKey: key })
      const prev = qc.getQueryData<Subtask[]>(key)
      const orderMap = new Map(ordered.map((o) => [o.id, o.sort_order]))

      qc.setQueryData<Subtask[]>(key, (old) => {
        if (!Array.isArray(old)) return old
        return sortSubtasks(
          old.map((s) =>
            orderMap.has(s.id) ? { ...s, sort_order: orderMap.get(s.id)! } : s
          )
        )
      })

      return { prev, key }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev && ctx?.key) {
        qc.setQueryData(ctx.key, ctx.prev)
      }
      toast.error('Failed to reorder subtasks')
    },
    onSettled: (_data, _err, vars) => {
      qc.invalidateQueries({ queryKey: ['subtasks', user?.id, vars.taskId] })
    },
  })
}
