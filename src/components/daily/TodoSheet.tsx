import { useState, useEffect, useMemo } from 'react'
import { Star, ArrowRight, Trash2 } from 'lucide-react'
import BottomSheet from '../ui/BottomSheet'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../hooks/useAuth'
import { useUpdateTask, useCompleteTask } from '../../hooks/useTasks'
import { useCourses } from '../../hooks/useCourses'
import { isCourseRecord } from '../../lib/courses'
import { formatRecurrenceLabel } from '../../lib/taskDepth'
import { useToggleMustDo, useMoveTodoDate, useDeleteDailyTodo, useToggleDailyTodo } from '../../hooks/useDailyTodos'
import { todayLocal, addDaysLocal } from '../../lib/dates'
import { showUndo } from '../../lib/undo'
import { PRIORITY_CONFIG, CATEGORY_CONFIG } from '../../lib/constants'
import SubtaskChecklist from '../tasks/SubtaskChecklist'
import type { Course, DailyTodoWithTask, Priority, Category, TaskStatus } from '../../types'

interface TodoSheetProps {
  isOpen: boolean
  onClose: () => void
  todo: DailyTodoWithTask | null
}

export function TodoSheet({ isOpen, onClose, todo }: TodoSheetProps) {
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<Priority>('medium')
  const [category, setCategory] = useState<Category>('personal')
  const [status, setStatus] = useState<TaskStatus>('not_started')
  const [courseId, setCourseId] = useState<string>('')
  const [description, setDescription] = useState('')

  const qc = useQueryClient()
  const { user } = useAuth()
  const updateTask = useUpdateTask()
  const completeTask = useCompleteTask()
  const toggleTodo = useToggleDailyTodo()
  const toggleMustDo = useToggleMustDo()
  const moveTodoDate = useMoveTodoDate()
  const deleteTodo = useDeleteDailyTodo()
  const { data: rawCourses } = useCourses({ includeArchived: true })

  const availableCourses = useMemo<Course[]>(() => {
    const arr = Array.isArray(rawCourses) ? rawCourses : []
    return arr.filter(
      (c): c is Course => isCourseRecord(c) && (!c.archived || c.id === todo?.tasks?.course_id)
    )
  }, [rawCourses, todo?.tasks?.course_id])

  useEffect(() => {
    if (todo) {
      setTitle(todo.title)
      setPriority((todo.priority as Priority) || 'medium')
      setCategory((todo.category as Category) || 'personal')
      const initialStatus =
        (todo.tasks?.status as TaskStatus | undefined) ||
        (todo.done ? 'done' : 'not_started')
      setStatus(initialStatus)
      setCourseId(todo.tasks?.course_id || '')
      setDescription(todo.tasks?.description || '')
    }
  }, [todo])

  if (!todo) return null

  const handleCompleteFromChecklist = () => {
    if (todo.task_id && todo.tasks?.recurrence_rule) {
      completeTask.mutate({ taskId: todo.task_id })
    } else {
      toggleTodo.mutate({
        id: todo.id,
        done: true,
        taskId: todo.task_id,
        recurrenceRule: todo.tasks?.recurrence_rule ?? null,
      })
    }
    setStatus('done')
    onClose()
  }

  const handleSave = () => {
    if (todo.task_id) {
      const transitioningToDone = status === 'done' && !todo.done
      const isRecurring = Boolean(todo.tasks?.recurrence_rule)

      if (transitioningToDone && isRecurring) {
        updateTask.mutate(
          {
            id: todo.task_id,
            title,
            priority,
            category,
            course_id: courseId || null,
            description: description || null,
          },
          {
            onSuccess: () => {
              completeTask.mutate({ taskId: todo.task_id! })
            },
          }
        )
      } else {
        updateTask.mutate({
          id: todo.task_id,
          title,
          priority,
          category,
          status,
          completed_at: status === 'done' ? new Date().toISOString() : null,
          course_id: courseId || null,
          description: description || null,
        })
        const nextDone = status === 'done'
        if (nextDone !== todo.done) {
          toggleTodo.mutate({
            id: todo.id,
            done: nextDone,
            taskId: todo.task_id,
            recurrenceRule: null,
          })
        }
      }
    }
    onClose()
  }

  const handleMoveTomorrow = () => {
    const tomorrow = addDaysLocal(todayLocal(), 1)
    moveTodoDate.mutate({
      todoId: todo.id,
      taskId: todo.task_id,
      title: todo.title,
      habitId: todo.habit_id,
      newDate: tomorrow,
    })
    onClose()
  }

  const handleDelete = () => {
    onClose()
    const queryKey = ['daily_todos', user?.id, todayLocal()]
    qc.setQueryData<DailyTodoWithTask[]>(queryKey, (old) =>
      old ? old.filter((t) => t.id !== todo.id) : []
    )

    showUndo({
      message: `Deleted "${todo.title}"`,
      onUndo: () => {
        qc.setQueryData<DailyTodoWithTask[]>(queryKey, (old) => {
          if (!old) return [todo]
          if (old.some((t) => t.id === todo.id)) return old
          return [...old, todo]
        })
      },
      onCommit: () => {
        deleteTodo.mutate({
          id: todo.id,
          taskId: todo.task_id,
          title: todo.title,
          habitId: todo.habit_id,
        })
      },
      ms: 5000,
    })
  }

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Task Details"
      footer={
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleDelete}
            className="p-2 rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            aria-label="Delete task"
          >
            <Trash2 size={16} />
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              Save Changes
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 text-left">
        {/* Title */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
            Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Priority & Category Pickers */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
              Priority
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="w-full text-xs font-medium px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 capitalize"
            >
              {Object.keys(PRIORITY_CONFIG).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
              className="w-full text-xs font-medium px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 capitalize"
            >
              {Object.keys(CATEGORY_CONFIG).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status control (when linked to a task) */}
        {todo.task_id && (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
              Status
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-gray-100 dark:bg-gray-800 rounded-xl">
              {[
                { value: 'not_started' as TaskStatus, label: 'Not started' },
                { value: 'in_progress' as TaskStatus, label: 'In progress' },
                { value: 'done' as TaskStatus, label: 'Done' },
              ].map((st) => (
                <button
                  key={st.value}
                  type="button"
                  onClick={() => setStatus(st.value)}
                  className={`py-1.5 text-xs font-medium rounded-lg transition-all ${
                    status === st.value
                      ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-xs'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Course Picker (when linked to a task) */}
        {todo.task_id && availableCourses.length > 0 && (
          <div>
            <label
              htmlFor="todo-sheet-course"
              className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1"
            >
              Course
            </label>
            <select
              id="todo-sheet-course"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full text-xs font-medium px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">No course</option>
              {availableCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code ? `${c.code} — ${c.name}` : c.name}
                  {c.archived ? ' (Archived)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Description / Notes */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
            Notes
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add any extra context or instructions..."
            className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
          />
        </div>

        {/* Subtasks checklist (when linked to a task) */}
        {todo.task_id && (
          <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
            <SubtaskChecklist
              taskId={todo.task_id}
              parentDone={status === 'done' || todo.done}
              onCompleteParentTask={handleCompleteFromChecklist}
            />
          </div>
        )}

        {/* Quick action buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
          <button
            type="button"
            onClick={() => toggleMustDo.mutate({ id: todo.id, must_do: !todo.must_do })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
              todo.must_do
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 text-amber-700 dark:text-amber-300'
                : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50'
            }`}
          >
            <Star size={13} fill={todo.must_do ? 'currentColor' : 'none'} />
            <span>{todo.must_do ? 'Must-Do (Starred)' : 'Mark Must-Do'}</span>
          </button>

          <button
            type="button"
            onClick={handleMoveTomorrow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
          >
            <ArrowRight size={13} />
            <span>Move to Tomorrow</span>
          </button>
        </div>

        {/* Metadata info */}
        <div className="pt-2 text-[11px] text-gray-400 space-y-1">
          {todo.carry_over && (
            <p className="text-amber-600 dark:text-amber-400 font-medium">
              Carried over from yesterday {todo.carry_count > 1 ? `(${todo.carry_count}×)` : ''}
            </p>
          )}
          {todo.tasks?.due_time && (
            <p>Due time: {todo.tasks.due_time.slice(0, 5)}</p>
          )}
          {todo.tasks?.estimate_min && (
            <p>Estimate: {todo.tasks.estimate_min} minutes</p>
          )}
          {todo.tasks?.recurrence_rule && (
            <p>Repeats: {formatRecurrenceLabel(todo.tasks.recurrence_rule)}</p>
          )}
        </div>
      </div>
    </BottomSheet>
  )
}
