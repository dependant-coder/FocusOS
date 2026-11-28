import { useState, useEffect, useRef, useMemo } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import PageShell from '../components/layout/PageShell'
import DailyTodoCard from '../components/daily/DailyTodoCard'
import { DailyProgressHeader } from '../components/daily/DailyProgressHeader'
import { PlanDaySheet } from '../components/daily/PlanDaySheet'
import { TodoSheet } from '../components/daily/TodoSheet'
import { EmptyState } from '../components/ui/EmptyState'
import { QuickAddBar, type QuickAddBarHandle } from '../components/daily/QuickAddBar'
import TodaysClassesStrip from '../components/courses/TodaysClassesStrip'
import { DailySkeleton } from '../components/ui/Skeleton'
import {
  useDailyTodos,
  useToggleDailyTodo,
  useDeleteDailyTodo,
  useToggleMustDo,
  useMoveTodoDate,
} from '../hooks/useDailyTodos'
import { useCourses, useTimetableSlots } from '../hooks/useCourses'
import { useUpdateTask } from '../hooks/useTasks'
import { useSubtaskCounts } from '../hooks/useSubtasks'
import { useDailyCapacity } from '../hooks/useDailyCapacity'
import { useFocusStore } from '../store/focusStore'
import { useSafeNavigate } from '../lib/safeNavigate'
import { isCourseRecord } from '../lib/courses'
import { calculatePlannedMinutes, isOverDailyCapacity } from '../lib/taskDepth'
import { showUndo } from '../lib/undo'
import { todayLocal, addDaysLocal } from '../lib/dates'
import { PRIORITY_ORDER } from '../lib/constants'
import { safeStorage } from '../lib/safeStorage'
import {
  Star,
  Crosshair,
  Leaf,
  ListChecks,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  PartyPopper,
  AlertTriangle,
  Play,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../hooks/useAuth'
import type { Course, DailyTodoWithTask, TimetableSlot } from '../types'
import toast from 'react-hot-toast'

export default function Daily() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const navigate = useSafeNavigate()
  const { data: rawTodos, isLoading } = useDailyTodos()
  const { data: rawCourses } = useCourses({ includeArchived: true })
  const { data: rawSlots } = useTimetableSlots()
  const { data: rawSubtaskCounts } = useSubtaskCounts()
  const dailyCapacityMin = useDailyCapacity()
  const toggleTodo = useToggleDailyTodo()
  const deleteTodo = useDeleteDailyTodo()
  const toggleMustDo = useToggleMustDo()
  const moveTodoDate = useMoveTodoDate()
  const updateTask = useUpdateTask()

  const courses = useMemo<Course[]>(() => {
    const arr = Array.isArray(rawCourses) ? rawCourses : []
    return arr.filter(isCourseRecord)
  }, [rawCourses])
  const slots = useMemo<TimetableSlot[]>(() => {
    return Array.isArray(rawSlots) ? rawSlots : []
  }, [rawSlots])
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses])
  const subtaskCounts = useMemo(() => {
    if (rawSubtaskCounts && typeof rawSubtaskCounts === 'object' && !Array.isArray(rawSubtaskCounts)) {
      return rawSubtaskCounts
    }
    return {} as Record<string, { done: number; total: number }>
  }, [rawSubtaskCounts])

  const quickAddRef = useRef<QuickAddBarHandle>(null)
  const [isPlanOpen, setIsPlanOpen] = useState(false)
  const [selectedTodo, setSelectedTodo] = useState<DailyTodoWithTask | null>(null)
  const [showCompleted, setShowCompleted] = useState(false)
  const [celebrationDismissed, setCelebrationDismissed] = useState(false)
  const [capacityWarningDismissed, setCapacityWarningDismissed] = useState(false)

  const prefersReducedMotion = useReducedMotion()
  const todayKey = todayLocal()

  const todos = useMemo<DailyTodoWithTask[]>(
    () => (Array.isArray(rawTodos) ? (rawTodos as DailyTodoWithTask[]) : []),
    [rawTodos]
  )

  const plannedMinutes = useMemo(() => calculatePlannedMinutes(todos), [todos])
  const showCapacityWarning =
    isOverDailyCapacity(plannedMinutes, dailyCapacityMin) && !capacityWarningDismissed

  // Separate todos into sections
  const mustDos = todos.filter((t) => t.must_do && !t.done)
  const priorities = todos
    .filter((t) => (t.type === 'pinned' || t.type === 'due_today') && !t.must_do && !t.done)
    .sort((a, b) => {
      const pa = PRIORITY_ORDER[a.priority as keyof typeof PRIORITY_ORDER] ?? 99
      const pb = PRIORITY_ORDER[b.priority as keyof typeof PRIORITY_ORDER] ?? 99
      return pa - pb
    })
  const habits = todos.filter((t) => t.type === 'habit' && !t.done)
  const adhocs = todos.filter((t) => t.type === 'adhoc' && !t.must_do && !t.done)
  const completed = todos.filter((t) => t.done)

  const totalCount = todos.length
  const doneCount = completed.length
  const allCompleted = totalCount > 0 && doneCount === totalCount

  // Check once-per-day 100% completion celebration
  const celebrationStorageKey = `focusos-celebrated-${todayKey}`
  const alreadyCelebrated = Boolean(safeStorage.getItem(celebrationStorageKey))
  const showCelebrationBanner = allCompleted && !alreadyCelebrated && !celebrationDismissed

  useEffect(() => {
    if (showCelebrationBanner) {
      safeStorage.setItem(celebrationStorageKey, '1')
    }
  }, [showCelebrationBanner, celebrationStorageKey])

  // Auto-open Plan my day once per day if carried-over items exist
  useEffect(() => {
    if (isLoading) return
    const planStorageKey = `focusos-plan-${todayKey}`
    const alreadyPlanned = Boolean(safeStorage.getItem(planStorageKey))
    const hasCarriedOver = todos.some((t) => (t.carry_over || t.carry_count > 0) && !t.done)

    if (hasCarriedOver && !alreadyPlanned) {
      setIsPlanOpen(true)
    }
  }, [isLoading, todos, todayKey])

  const handleClosePlan = () => {
    setIsPlanOpen(false)
    safeStorage.setItem(`focusos-plan-${todayKey}`, '1')
  }

  const handleDelete = (todo: DailyTodoWithTask) => {
    const queryKey = ['daily_todos', user?.id, todayKey]
    qc.setQueryData<DailyTodoWithTask[]>(queryKey, (old) =>
      old ? old.filter((t) => t.id !== todo.id) : []
    )

    showUndo({
      message: `Deleted "${todo.title}"`,
      onUndo: () => {
        // Restore to cache on undo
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

  const handleMoveTomorrow = (todo: DailyTodoWithTask) => {
    moveTodoDate.mutate(
      {
        todoId: todo.id,
        taskId: todo.task_id,
        title: todo.title,
        habitId: todo.habit_id,
        newDate: addDaysLocal(todayLocal(), 1),
      },
      {
        onSuccess: () => {
          toast.success(`Moved "${todo.title}" to tomorrow`)
        },
      }
    )
  }

  const handleToggleMustDo = (todo: DailyTodoWithTask) => {
    const currentMustDos = todos.filter((t) => t.must_do && !t.done).length
    if (!todo.must_do && currentMustDos >= 3) {
      toast.error('You can only select up to 3 Must-Do tasks for today')
      return
    }
    toggleMustDo.mutate({ id: todo.id, must_do: !todo.must_do })
  }

  const handleToggleTodo = (todo: DailyTodoWithTask, done: boolean) => {
    toggleTodo.mutate({
      id: todo.id,
      done,
      habitId: todo.habit_id,
      taskId: todo.task_id,
      recurrenceRule: todo.tasks?.recurrence_rule ?? null,
    })
  }

  const handleStartTask = (todo: DailyTodoWithTask) => {
    if (!todo.task_id) return
    updateTask.mutate({ id: todo.task_id, status: 'in_progress' })
    const plannedSeconds =
      todo.tasks?.estimate_min && todo.tasks.estimate_min > 0
        ? Math.min(todo.tasks.estimate_min * 60, 7200)
        : 25 * 60

    toast(
      (t) => (
        <div className="flex items-center justify-between gap-3 text-xs font-medium">
          <span className="text-gray-200 truncate">Started &ldquo;{todo.title}&rdquo;</span>
          <button
            type="button"
            onClick={async () => {
              toast.dismiss(t.id)
              await useFocusStore.getState().startSession({
                taskId: todo.task_id,
                taskTitle: todo.title,
                kind: 'focus',
                plannedSeconds,
                userId: user?.id,
              })
              navigate('/focus/run')
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shrink-0"
          >
            <Play size={11} className="fill-current" />
            <span>Start Focus</span>
          </button>
        </div>
      ),
      {
        duration: 5000,
        style: {
          background: '#111827',
          color: '#f9fafb',
          border: '1px solid #374151',
          borderRadius: '14px',
          padding: '10px 14px',
        },
      }
    )
  }

  return (
    <PageShell title="Daily" size="narrow">
      <DailyProgressHeader
        completed={doneCount}
        total={totalCount}
        date={new Date()}
        plannedMinutes={plannedMinutes}
        onOpenPlanDay={() => setIsPlanOpen(true)}
      />

      {/* Gentle, dismissible daily capacity warning */}
      {showCapacityWarning && (
        <div
          role="status"
          data-testid="daily-capacity-warning"
          className="mx-4 mt-3 px-3.5 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200">
            <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Today looks full. Consider moving something.</span>
          </div>
          <button
            type="button"
            onClick={() => setCapacityWarningDismissed(true)}
            aria-label="Dismiss capacity warning"
            className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100 px-2 py-0.5 rounded-lg shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 100% Completion once-per-day celebration banner (respects reduced motion) */}
      {showCelebrationBanner && (
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.98, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="mx-4 mt-3 mb-2 p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-indigo-500/10 border border-emerald-500/20 dark:border-emerald-500/30 flex items-center justify-between gap-3 shadow-xs"
        >
          <div className="flex items-center gap-2.5">
            <PartyPopper className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <p className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                All caught up for today! Outstanding work.
              </p>
              <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                Enjoy your evening or capture anything on your mind.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCelebrationDismissed(true)}
            className="text-xs text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 font-semibold px-2 py-1"
          >
            Dismiss
          </button>
        </motion.div>
      )}

      {/* Quick Add Bar: Always at top */}
      <div className="px-4 mt-3 mb-4">
        <QuickAddBar ref={quickAddRef} />
      </div>

      {/* Read-only strip of today's classes */}
      <div className="px-4 mb-4">
        <TodaysClassesStrip slots={slots} courses={courses} />
      </div>

      {/* Content */}
      {isLoading ? (
        <DailySkeleton />
      ) : totalCount === 0 ? (
        <EmptyState
          variant="daily"
          onAction={() => quickAddRef.current?.focus()}
          secondaryAction={{
            label: 'Plan My Day',
            onClick: () => setIsPlanOpen(true),
          }}
        />
      ) : (
        <div className="px-4 pb-32 space-y-6">
          {/* Section 1: Must-do (Max 3, Starred) */}
          {mustDos.length > 0 && (
            <section aria-labelledby="section-must-do">
              <div className="flex items-center gap-2 mb-2.5">
                <Star size={15} className="text-amber-500 fill-amber-500" />
                <h2 id="section-must-do" className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  Must-Do Focus
                </h2>
                <span className="text-[10px] text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 rounded-full font-semibold">
                  {mustDos.length}/3
                </span>
              </div>
              <div className="space-y-2">
                <AnimatePresence>
                  {mustDos.map((todo) => (
                    <DailyTodoCard
                      key={todo.id}
                      todo={todo}
                      course={todo.tasks?.course_id ? courseMap.get(todo.tasks.course_id) ?? null : null}
                      subtaskProgress={todo.task_id ? subtaskCounts[todo.task_id] ?? null : null}
                      onToggle={(_id, done) => handleToggleTodo(todo, done)}
                      onDelete={() => handleDelete(todo)}
                      onTap={() => setSelectedTodo(todo)}
                      onMoveTomorrow={handleMoveTomorrow}
                      onToggleMustDo={handleToggleMustDo}
                      onStart={handleStartTask}
                    />
                  ))}
                </AnimatePresence>
              </div>
            </section>
          )}

          {/* Section 2: Priorities (Pinned + Due Today) */}
          {priorities.length > 0 && (
            <section aria-labelledby="section-priorities">
              <div className="flex items-center gap-2 mb-2.5">
                <Crosshair size={15} className="text-indigo-600 dark:text-indigo-400" />
                <h2 id="section-priorities" className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">
                  Priorities
                </h2>
                <span className="text-[10px] text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-full font-semibold">
                  {priorities.length}
                </span>
              </div>
              <div className="space-y-2">
                <AnimatePresence>
                  {priorities.map((todo) => (
                    <DailyTodoCard
                      key={todo.id}
                      todo={todo}
                      course={todo.tasks?.course_id ? courseMap.get(todo.tasks.course_id) ?? null : null}
                      subtaskProgress={todo.task_id ? subtaskCounts[todo.task_id] ?? null : null}
                      onToggle={(_id, done) => handleToggleTodo(todo, done)}
                      onDelete={() => handleDelete(todo)}
                      onTap={() => setSelectedTodo(todo)}
                      onMoveTomorrow={handleMoveTomorrow}
                      onToggleMustDo={handleToggleMustDo}
                      onStart={handleStartTask}
                    />
                  ))}
                </AnimatePresence>
              </div>
            </section>
          )}

          {/* Section 3: Habits */}
          {habits.length > 0 && (
            <section aria-labelledby="section-habits">
              <div className="flex items-center gap-2 mb-2.5">
                <Leaf size={15} className="text-emerald-600 dark:text-emerald-400" />
                <h2 id="section-habits" className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">
                  Habits
                </h2>
                <span className="text-[10px] text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-full font-semibold">
                  {habits.length}
                </span>
              </div>
              <div className="space-y-2">
                <AnimatePresence>
                  {habits.map((todo) => (
                    <DailyTodoCard
                      key={todo.id}
                      todo={todo}
                      onToggle={(_id, done) => handleToggleTodo(todo, done)}
                      onDelete={() => handleDelete(todo)}
                      onTap={() => setSelectedTodo(todo)}
                      onMoveTomorrow={handleMoveTomorrow}
                      onToggleMustDo={handleToggleMustDo}
                    />
                  ))}
                </AnimatePresence>
              </div>
            </section>
          )}

          {/* Section 4: Quick tasks (Adhoc) */}
          {adhocs.length > 0 && (
            <section aria-labelledby="section-quick-tasks">
              <div className="flex items-center gap-2 mb-2.5">
                <ListChecks size={15} className="text-gray-500" />
                <h2 id="section-quick-tasks" className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">
                  Quick Tasks
                </h2>
                <span className="text-[10px] text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-full font-semibold">
                  {adhocs.length}
                </span>
              </div>
              <div className="space-y-2">
                <AnimatePresence>
                  {adhocs.map((todo) => (
                    <DailyTodoCard
                      key={todo.id}
                      todo={todo}
                      course={todo.tasks?.course_id ? courseMap.get(todo.tasks.course_id) ?? null : null}
                      subtaskProgress={todo.task_id ? subtaskCounts[todo.task_id] ?? null : null}
                      onToggle={(_id, done) => handleToggleTodo(todo, done)}
                      onDelete={() => handleDelete(todo)}
                      onTap={() => setSelectedTodo(todo)}
                      onMoveTomorrow={handleMoveTomorrow}
                      onToggleMustDo={handleToggleMustDo}
                      onStart={handleStartTask}
                    />
                  ))}
                </AnimatePresence>
              </div>
            </section>
          )}

          {/* Section 5: Completed (Collapsed by default, count shown) */}
          {completed.length > 0 && (
            <section className="pt-2 border-t border-gray-100 dark:border-gray-800" aria-labelledby="section-completed">
              <button
                type="button"
                onClick={() => setShowCompleted(!showCompleted)}
                className="flex items-center justify-between w-full py-2 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
                aria-expanded={showCompleted}
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-500" />
                  <h2 id="section-completed" className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 group-hover:text-gray-800 dark:group-hover:text-gray-200 transition-colors">
                    Completed ({completed.length})
                  </h2>
                </div>
                <div className="text-gray-400 group-hover:text-gray-600 dark:group-hover:text-gray-300 transition-colors">
                  {showCompleted ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </div>
              </button>

              <AnimatePresence>
                {showCompleted && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-2 mt-2"
                  >
                    {completed.map((todo) => (
                      <DailyTodoCard
                        key={todo.id}
                        todo={todo}
                        course={todo.tasks?.course_id ? courseMap.get(todo.tasks.course_id) ?? null : null}
                        subtaskProgress={todo.task_id ? subtaskCounts[todo.task_id] ?? null : null}
                        onToggle={(_id, done) => handleToggleTodo(todo, done)}
                        onDelete={() => handleDelete(todo)}
                        onTap={() => setSelectedTodo(todo)}
                        onMoveTomorrow={handleMoveTomorrow}
                        onToggleMustDo={handleToggleMustDo}
                      />
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          )}
        </div>
      )}

      {/* Plan My Day Sheet */}
      <PlanDaySheet
        isOpen={isPlanOpen}
        onClose={handleClosePlan}
        todos={todos}
      />

      {/* Task Edit Sheet */}
      <TodoSheet
        isOpen={Boolean(selectedTodo)}
        onClose={() => setSelectedTodo(null)}
        todo={selectedTodo}
      />
    </PageShell>
  )
}
