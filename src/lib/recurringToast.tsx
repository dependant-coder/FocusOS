import type { QueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { RotateCcw } from 'lucide-react'
import { supabase } from './supabase'
import { formatShortDate, todayLocal } from './dates'

export interface CompleteTaskResult {
  newTaskId: string | null
  nextDueDate: string | null
}

/**
 * Calls the Postgres RPC `public.complete_task(p_task_id)` which atomically:
 * - marks the task done & today's linked daily_todo done
 * - if recurring, creates the next instance (copying subtasks reset to not done)
 * - is idempotent: calling it on an already-done task returns null cleanly
 */
export async function executeCompleteTaskRpc(taskId: string): Promise<CompleteTaskResult> {
  const { data, error } = await supabase.rpc('complete_task', { p_task_id: taskId })
  if (error) throw error

  const newTaskId = typeof data === 'string' && data.length > 0 ? data : null
  if (!newTaskId) {
    return { newTaskId: null, nextDueDate: null }
  }

  const { data: nextTask } = await supabase
    .from('tasks')
    .select('due_date')
    .eq('id', newTaskId)
    .maybeSingle()

  return {
    newTaskId,
    nextDueDate: nextTask?.due_date ?? null,
  }
}

export interface RecurringNextToastOptions {
  originalTaskId: string
  newTaskId: string
  nextDueDate: string | null
  userId?: string | null
  date?: string
}

/**
 * Shows `"Next: <formatted due date>"` with an Undo button that deletes the newly spawned
 * recurring instance and reopens the original task (and unchecks today's linked daily_todo).
 */
export function showRecurringNextToast(
  qc: QueryClient,
  { originalTaskId, newTaskId, nextDueDate, userId, date }: RecurringNextToastOptions
): string {
  const formatted = nextDueDate ? formatShortDate(nextDueDate) : 'scheduled'
  const message = `Next: ${formatted}`
  let undone = false

  const handleUndo = async (toastId: string) => {
    if (undone) return
    undone = true
    toast.dismiss(toastId)

    try {
      const { error: delErr } = await supabase
        .from('tasks')
        .delete()
        .eq('id', newTaskId)
      if (delErr) throw delErr

      const { error: reopenErr } = await supabase
        .from('tasks')
        .update({ status: 'not_started', completed_at: null })
        .eq('id', originalTaskId)
      if (reopenErr) throw reopenErr

      const todoDate = date || todayLocal()
      let todoQuery = supabase
        .from('daily_todos')
        .update({ done: false })
        .eq('task_id', originalTaskId)
        .eq('date', todoDate)

      if (userId) {
        todoQuery = todoQuery.eq('user_id', userId)
      }
      await todoQuery

      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['daily_todos'] })
      qc.invalidateQueries({ queryKey: ['subtasks'] })
    } catch (err) {
      console.error('[FocusOS] Failed to undo recurring completion:', err)
      toast.error('Failed to undo')
    }
  }

  return toast(
    (t) => (
      <div
        role="alert"
        aria-live="polite"
        className="flex items-center justify-between gap-4 w-full text-sm font-medium"
      >
        <span className="text-gray-200 truncate">{message}</span>
        <button
          type="button"
          onClick={() => void handleUndo(t.id)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-900"
          aria-label={`Undo: ${message}`}
        >
          <RotateCcw size={13} strokeWidth={2.5} />
          <span>Undo</span>
        </button>
      </div>
    ),
    {
      duration: 7000,
      style: {
        background: '#111827',
        color: '#f9fafb',
        border: '1px solid #374151',
        borderRadius: '14px',
        padding: '10px 16px',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.4)',
      },
    }
  )
}
