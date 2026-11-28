import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Task, TaskInsert, TaskUpdate, TaskFilters, Priority } from '../types'
import { PRIORITY_ORDER } from '../lib/constants'
import { todayLocal } from '../lib/dates'
import toast from 'react-hot-toast'
import { useAuth } from './useAuth'
import { randomUUID } from '../lib/uuid'
import { MUTATION_KEYS, MUTATION_SCOPE } from '../lib/mutationDefaults'
import {
  executeCompleteTaskRpc,
  showRecurringNextToast,
  type CompleteTaskResult,
} from '../lib/recurringToast'

// Fetch tasks with server-side pagination (.range())
// Paginates active tasks (status != 'done') by default.
// Fetches done tasks lazily/paginated only when Done filter is selected.
export function useTasks(filters?: TaskFilters & { includeDone?: boolean }) {
  const { user } = useAuth()

  return useQuery({
    queryKey: ['tasks', user?.id, filters],
    enabled: !!user,
    queryFn: async () => {
      const PAGE_SIZE = 1000

      const fetchPages = async (statusMode: 'active' | 'done' | 'all'): Promise<Task[]> => {
        const rows: Task[] = []
        let from = 0

        while (true) {
          let q = supabase
            .from('tasks')
            .select('*')
            .eq('user_id', user!.id)

          if (statusMode === 'active') {
            q = q.neq('status', 'done')
          } else if (statusMode === 'done') {
            q = q.eq('status', 'done')
          }

          if (filters?.category) q = q.eq('category', filters.category)
          if (filters?.overdue) q = q.eq('is_overdue', true)
          if (filters?.courseId) q = q.eq('course_id', filters.courseId)

          const { data, error } = await q
            .order('id', { ascending: true })
            .range(from, from + PAGE_SIZE - 1)

          if (error) throw error
          if (!data || data.length === 0) break

          rows.push(...(data as Task[]))
          if (data.length < PAGE_SIZE) break
          from += PAGE_SIZE
        }

        return rows
      }

      let allTasks: Task[]
      if (filters?.status === 'done') {
        allTasks = await fetchPages('done')
      } else if (filters?.includeDone || (filters?.status as string) === 'all') {
        allTasks = await fetchPages('all')
      } else {
        // Default: active tasks only
        allTasks = await fetchPages('active')
      }

      // Client-side priority sort
      return allTasks.sort((a, b) => {
        const pa = PRIORITY_ORDER[a.priority as keyof typeof PRIORITY_ORDER] ?? 99
        const pb = PRIORITY_ORDER[b.priority as keyof typeof PRIORITY_ORDER] ?? 99
        if (pa !== pb) return pa - pb
        if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date)
        if (a.due_date) return -1
        if (b.due_date) return 1
        return new Date(b.created_at || '').getTime() - new Date(a.created_at || '').getTime()
      })
    },
    staleTime: 30_000,
  })
}

// Create a new task (idempotent with client-generated UUID)
export function useCreateTask() {
  const qc = useQueryClient()
  const { user } = useAuth()

  const mutation = useMutation({
    mutationKey: MUTATION_KEYS.createTask,
    scope: MUTATION_SCOPE,
    mutationFn: async (task: Omit<TaskInsert, 'user_id'> & { id?: string; userId?: string }) => {
      const userId = task.userId || user?.id || (await supabase.auth.getUser()).data.user?.id
      if (!userId) throw new Error('Not authenticated')

      const id = task.id || randomUUID()
      const { userId: _u, ...taskFields } = task
      const { data, error } = await supabase
        .from('tasks')
        .upsert({ ...taskFields, id, user_id: userId }, { ignoreDuplicates: true })
        .select()

      if (error) throw error
      if (data && data.length > 0) return data[0]

      const { data: existing, error: fetchErr } = await supabase
        .from('tasks')
        .select()
        .eq('id', id)
        .maybeSingle()

      if (fetchErr) return { ...taskFields, id, user_id: userId }
      return existing ?? { ...taskFields, id, user_id: userId }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
    },
    onError: (err) => {
      toast.error(`Failed: ${err.message}`)
    },
  })

  const wrappedMutate = (
    task: Omit<TaskInsert, 'user_id'> & { id?: string; userId?: string },
    options?: Parameters<typeof mutation.mutate>[1]
  ) => {
    const norm = {
      ...task,
      id: task.id ?? randomUUID(),
      userId: task.userId ?? user?.id,
    }
    return mutation.mutate(norm, options)
  }

  const wrappedMutateAsync = (
    task: Omit<TaskInsert, 'user_id'> & { id?: string; userId?: string },
    options?: Parameters<typeof mutation.mutateAsync>[1]
  ) => {
    const norm = {
      ...task,
      id: task.id ?? randomUUID(),
      userId: task.userId ?? user?.id,
    }
    return mutation.mutateAsync(norm, options)
  }

  return {
    ...mutation,
    mutate: wrappedMutate,
    mutateAsync: wrappedMutateAsync,
  }
}

// Update a task
export function useUpdateTask() {
  const qc = useQueryClient()
  const { user } = useAuth()

  const mutation = useMutation({
    mutationKey: MUTATION_KEYS.updateTask,
    scope: MUTATION_SCOPE,
    mutationFn: async ({ id, userId: _u, ...updates }: TaskUpdate & { id: string; userId?: string }) => {
      const { data, error } = await supabase
        .from('tasks')
        .update(updates)
        .eq('id', id)
        .select()
        .maybeSingle()
      if (error) throw error
      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
    },
    onError: (err) => {
      toast.error(`Failed: ${err.message}`)
    },
  })

  const wrappedMutate = (
    task: TaskUpdate & { id: string; userId?: string },
    options?: Parameters<typeof mutation.mutate>[1]
  ) => {
    const norm = {
      ...task,
      userId: task.userId ?? user?.id,
    }
    return mutation.mutate(norm, options)
  }

  const wrappedMutateAsync = (
    task: TaskUpdate & { id: string; userId?: string },
    options?: Parameters<typeof mutation.mutateAsync>[1]
  ) => {
    const norm = {
      ...task,
      userId: task.userId ?? user?.id,
    }
    return mutation.mutateAsync(norm, options)
  }

  return {
    ...mutation,
    mutate: wrappedMutate,
    mutateAsync: wrappedMutateAsync,
  }
}

// Complete a task via the atomic complete_task RPC (offline-queueable & idempotent)
export function useCompleteTask() {
  const qc = useQueryClient()
  const { user } = useAuth()

  const mutation = useMutation({
    mutationKey: MUTATION_KEYS.completeTask,
    scope: MUTATION_SCOPE,
    mutationFn: async (
      vars: string | { taskId: string; date?: string; userId?: string }
    ): Promise<CompleteTaskResult> => {
      const taskId = typeof vars === 'string' ? vars : vars.taskId
      return executeCompleteTaskRpc(taskId)
    },
    onMutate: async (vars) => {
      const taskId = typeof vars === 'string' ? vars : vars.taskId
      const date = (typeof vars === 'object' && vars.date) ? vars.date : todayLocal()
      const userId = (typeof vars === 'object' && vars.userId) ? vars.userId : user?.id

      await qc.cancelQueries({ queryKey: ['tasks'] })
      const previousTasks = qc.getQueriesData<Task[]>({ queryKey: ['tasks'] })

      qc.setQueriesData<Task[]>({ queryKey: ['tasks'] }, (old) => {
        if (!old || !Array.isArray(old)) return old
        return old.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: 'done',
                pin_to_today: false,
                completed_at: new Date().toISOString(),
                is_overdue: false,
              }
            : t
        )
      })

      if (userId) {
        const dailyKey = ['daily_todos', userId, date]
        qc.setQueriesData({ queryKey: dailyKey }, (old: unknown) => {
          if (!old || !Array.isArray(old)) return old
          return (old as { task_id?: string | null; done: boolean }[]).map((d) =>
            d.task_id === taskId ? { ...d, done: true } : d
          )
        })
      }

      return { previousTasks }
    },
    onSuccess: (result, vars) => {
      const taskId = typeof vars === 'string' ? vars : vars.taskId
      const date = (typeof vars === 'object' && vars.date) ? vars.date : todayLocal()
      const userId = (typeof vars === 'object' && vars.userId) ? vars.userId : user?.id

      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
      qc.invalidateQueries({ queryKey: ['subtasks'] })

      if (result.newTaskId) {
        showRecurringNextToast(qc, {
          originalTaskId: taskId,
          newTaskId: result.newTaskId,
          nextDueDate: result.nextDueDate,
          userId,
          date,
        })
      }
    },
    onError: (_err, _vars, context) => {
      if (context?.previousTasks) {
        context.previousTasks.forEach(([queryKey, data]) => {
          qc.setQueryData(queryKey, data)
        })
      }
      toast.error('Failed to complete task')
    },
  })

  const wrappedMutate = (
    vars: string | { taskId: string; date?: string; userId?: string },
    options?: Parameters<typeof mutation.mutate>[1]
  ) => {
    const norm =
      typeof vars === 'string'
        ? { taskId: vars, date: todayLocal(), userId: user?.id }
        : {
            taskId: vars.taskId,
            date: vars.date ?? todayLocal(),
            userId: vars.userId ?? user?.id,
          }
    return mutation.mutate(norm, options)
  }

  const wrappedMutateAsync = (
    vars: string | { taskId: string; date?: string; userId?: string },
    options?: Parameters<typeof mutation.mutateAsync>[1]
  ) => {
    const norm =
      typeof vars === 'string'
        ? { taskId: vars, date: todayLocal(), userId: user?.id }
        : {
            taskId: vars.taskId,
            date: vars.date ?? todayLocal(),
            userId: vars.userId ?? user?.id,
          }
    return mutation.mutateAsync(norm, options)
  }

  return {
    ...mutation,
    mutate: wrappedMutate,
    mutateAsync: wrappedMutateAsync,
  }
}

function findCachedTask(qc: ReturnType<typeof useQueryClient>, id: string): Task | undefined {
  const entries = qc.getQueriesData<Task[]>({ queryKey: ['tasks'] })
  for (const [, list] of entries) {
    if (!Array.isArray(list)) continue
    const match = list.find((t) => t.id === id)
    if (match) return match
  }
  return undefined
}

// Toggle task completion with optimistic updates, recurring RPC support, & daily_todos sync
export function useToggleTaskComplete() {
  const qc = useQueryClient()
  const { user } = useAuth()

  return useMutation({
    mutationFn: async ({
      id,
      done,
      recurrenceRule,
      date,
    }: {
      id: string
      done: boolean
      recurrenceRule?: string | null
      date?: string
    }) => {
      const today = date || todayLocal()

      if (done) {
        let effectiveRule = recurrenceRule
        if (effectiveRule === undefined) {
          const cached = findCachedTask(qc, id)
          if (cached) {
            effectiveRule = cached.recurrence_rule
          } else {
            const { data: row } = await supabase
              .from('tasks')
              .select('recurrence_rule')
              .eq('id', id)
              .maybeSingle()
            effectiveRule = row?.recurrence_rule ?? null
          }
        }

        if (effectiveRule) {
          const rpcRes = await executeCompleteTaskRpc(id)
          return { __recurring: true as const, originalTaskId: id, today, ...rpcRes }
        }
      }

      const updates = {
        status: done ? 'done' : 'not_started',
        completed_at: done ? new Date().toISOString() : null,
      }
      const { data, error } = await supabase
        .from('tasks')
        .update(updates)
        .eq('id', id)
        .select()
        .single()
      if (error) throw error

      if (user?.id) {
        await supabase
          .from('daily_todos')
          .update({ done })
          .eq('user_id', user.id)
          .eq('task_id', id)
          .eq('date', today)
      }

      return data
    },
    onMutate: async ({ id, done }) => {
      await qc.cancelQueries({ queryKey: ['tasks'] })
      const previousTasks = qc.getQueriesData<Task[]>({ queryKey: ['tasks'] })

      qc.setQueriesData<Task[]>({ queryKey: ['tasks'] }, (old) => {
        if (!old || !Array.isArray(old)) return old
        return old.map((t) =>
          t.id === id
            ? {
                ...t,
                status: done ? 'done' : 'not_started',
                completed_at: done ? new Date().toISOString() : null,
                is_overdue: done ? false : t.is_overdue,
              }
            : t
        )
      })

      // Optimistic update for daily todos query
      if (user?.id) {
        const today = todayLocal()
        const dailyKey = ['daily_todos', user.id, today]
        qc.setQueriesData({ queryKey: dailyKey }, (old: unknown) => {
          if (!old || !Array.isArray(old)) return old
          return (old as { task_id?: string | null; done: boolean }[]).map((d) =>
            d.task_id === id ? { ...d, done } : d
          )
        })
      }

      return { previousTasks }
    },
    onSuccess: (data) => {
      if (
        data &&
        typeof data === 'object' &&
        '__recurring' in data &&
        data.__recurring &&
        data.newTaskId
      ) {
        showRecurringNextToast(qc, {
          originalTaskId: data.originalTaskId,
          newTaskId: data.newTaskId,
          nextDueDate: data.nextDueDate,
          userId: user?.id,
          date: data.today,
        })
      }
    },
    onError: (_err, _vars, context) => {
      if (context?.previousTasks) {
        context.previousTasks.forEach(([queryKey, data]) => {
          qc.setQueryData(queryKey, data)
        })
      }
      toast.error('Failed to update task')
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
      qc.invalidateQueries({ queryKey: ['subtasks'] })
    },
  })
}

// Delete a task (with orphan daily_todos cleanup)
export function useDeleteTask() {
  const qc = useQueryClient()
  const { user } = useAuth()

  const mutation = useMutation({
    mutationKey: MUTATION_KEYS.deleteTask,
    scope: MUTATION_SCOPE,
    mutationFn: async (vars: string | { id: string; date?: string; userId?: string }) => {
      const id = typeof vars === 'string' ? vars : vars.id
      const date = (typeof vars === 'object' && vars.date) ? vars.date : todayLocal()
      const userId = (typeof vars === 'object' && vars.userId) ? vars.userId : user?.id

      if (userId) {
        const { error: dailyErr } = await supabase
          .from('daily_todos')
          .delete()
          .eq('user_id', userId)
          .eq('task_id', id)
          .eq('done', false)
          .lte('date', date)
        if (dailyErr) {
          console.error('[useDeleteTask] Error cleaning orphan daily_todos:', dailyErr)
        }
      }

      const { error } = await supabase.from('tasks').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
    },
    onError: (err) => {
      toast.error(`Failed to delete task: ${err.message}`)
    },
  })

  const wrappedMutate = (
    vars: string | { id: string; date?: string; userId?: string },
    options?: Parameters<typeof mutation.mutate>[1]
  ) => {
    const norm = typeof vars === 'string'
      ? { id: vars, date: todayLocal(), userId: user?.id }
      : { id: vars.id, date: vars.date ?? todayLocal(), userId: vars.userId ?? user?.id }
    return mutation.mutate(norm, options)
  }

  const wrappedMutateAsync = (
    vars: string | { id: string; date?: string; userId?: string },
    options?: Parameters<typeof mutation.mutateAsync>[1]
  ) => {
    const norm = typeof vars === 'string'
      ? { id: vars, date: todayLocal(), userId: user?.id }
      : { id: vars.id, date: vars.date ?? todayLocal(), userId: vars.userId ?? user?.id }
    return mutation.mutateAsync(norm, options)
  }

  return {
    ...mutation,
    mutate: wrappedMutate,
    mutateAsync: wrappedMutateAsync,
  }
}

// Pin toggle — optimistic update, DB trigger handles daily_todos sync
export function usePinTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, pinned }: { id: string; pinned: boolean }) => {
      const { error } = await supabase
        .from('tasks')
        .update({ pin_to_today: pinned })
        .eq('id', id)
      if (error) throw error
    },
    onMutate: async ({ id, pinned }) => {
      await qc.cancelQueries({ queryKey: ['tasks'] })

      const previousQueries = qc.getQueriesData<Task[]>({ queryKey: ['tasks'] })

      qc.setQueriesData<Task[]>({ queryKey: ['tasks'] }, (old) => {
        if (!old) return old
        return old.map((t) => (t.id === id ? { ...t, pin_to_today: pinned } : t))
      })

      return { previousQueries }
    },
    onError: (_err, _vars, context) => {
      if (context?.previousQueries) {
        context.previousQueries.forEach(([queryKey, data]) => {
          qc.setQueryData(queryKey, data)
        })
      }
      toast.error('Failed to update pin')
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
    },
  })
}

// Bulk complete tasks (routes recurring tasks through complete_task RPC)
export function useBulkCompleteTasks() {
  const qc = useQueryClient()
  const { user } = useAuth()

  return useMutation({
    mutationFn: async (ids: string[]) => {
      const today = todayLocal()
      const recurringIds: string[] = []
      const nonRecurringIds: string[] = []
      const unknownIds: string[] = []

      for (const id of ids) {
        const cached = findCachedTask(qc, id)
        if (!cached) {
          unknownIds.push(id)
        } else if (cached.recurrence_rule) {
          recurringIds.push(id)
        } else {
          nonRecurringIds.push(id)
        }
      }

      if (unknownIds.length > 0) {
        const { data: rows, error: lookupErr } = await supabase
          .from('tasks')
          .select('id, recurrence_rule')
          .in('id', unknownIds)
        if (lookupErr) throw lookupErr
        const foundMap = new Map((rows ?? []).map((r) => [r.id, r.recurrence_rule]))
        for (const id of unknownIds) {
          if (foundMap.get(id)) {
            recurringIds.push(id)
          } else {
            nonRecurringIds.push(id)
          }
        }
      }

      const spawned: Array<{ originalTaskId: string; newTaskId: string; nextDueDate: string | null }> = []
      for (const id of recurringIds) {
        const res = await executeCompleteTaskRpc(id)
        if (res.newTaskId) {
          spawned.push({
            originalTaskId: id,
            newTaskId: res.newTaskId,
            nextDueDate: res.nextDueDate,
          })
        }
      }

      if (nonRecurringIds.length > 0) {
        const now = new Date().toISOString()
        const { error } = await supabase
          .from('tasks')
          .update({ status: 'done', completed_at: now })
          .in('id', nonRecurringIds)
        if (error) throw error

        if (user?.id) {
          await supabase
            .from('daily_todos')
            .update({ done: true })
            .eq('user_id', user.id)
            .in('task_id', nonRecurringIds)
            .eq('date', today)
        }
      }

      return { spawned, nonRecurringCount: nonRecurringIds.length, today }
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
      qc.invalidateQueries({ queryKey: ['subtasks'] })

      if (res.spawned.length > 0) {
        for (const item of res.spawned) {
          showRecurringNextToast(qc, {
            originalTaskId: item.originalTaskId,
            newTaskId: item.newTaskId,
            nextDueDate: item.nextDueDate,
            userId: user?.id,
            date: res.today,
          })
        }
      } else {
        toast.success('Tasks completed')
      }
    },
    onError: (err) => {
      toast.error(`Bulk complete failed: ${err.message}`)
    },
  })
}

// Bulk pin tasks to today
export function useBulkPinTasks() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase
        .from('tasks')
        .update({ pin_to_today: true })
        .in('id', ids)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
      toast.success('Tasks added to Today')
    },
    onError: (err) => {
      toast.error(`Bulk add failed: ${err.message}`)
    },
  })
}

// Bulk set priority
export function useBulkSetPriority() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: async ({ ids, priority }: { ids: string[]; priority: Priority }) => {
      const { error } = await supabase
        .from('tasks')
        .update({ priority })
        .in('id', ids)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      toast.success('Priority updated')
    },
    onError: (err) => {
      toast.error(`Update failed: ${err.message}`)
    },
  })
}

// Bulk delete tasks
export function useBulkDeleteTasks() {
  const qc = useQueryClient()
  const { user } = useAuth()

  return useMutation({
    mutationFn: async (ids: string[]) => {
      const today = todayLocal()
      if (user?.id) {
        await supabase
          .from('daily_todos')
          .delete()
          .eq('user_id', user.id)
          .in('task_id', ids)
          .eq('done', false)
          .lte('date', today)
      }
      const { error } = await supabase.from('tasks').delete().in('id', ids)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
    },
    onError: (err) => {
      toast.error(`Delete failed: ${err.message}`)
    },
  })
}
