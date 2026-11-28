import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calendar,
  CheckSquare,
  Clock,
  Download,
  GraduationCap,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  useCourse,
  useCourses,
  useUpdateCourse,
  useArchiveCourse,
  useDeleteCourse,
  useTimetableSlots,
  useCreateTimetableSlot,
  useUpdateTimetableSlot,
  useDeleteTimetableSlot,
  useExams,
  useCreateExam,
  useUpdateExam,
  useDeleteExam,
} from '../hooks/useCourses'
import {
  useTasks,
  useCreateTask,
  useUpdateTask,
  useToggleTaskComplete,
  usePinTask,
  useDeleteTask,
} from '../hooks/useTasks'
import { useSubtaskCounts } from '../hooks/useSubtasks'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { useQueryClient } from '@tanstack/react-query'
import type { Exam, Task, TimetableSlot } from '../types'
import {
  formatExamCountdown,
  formatTimeShort,
  getExamCountdownDays,
  isValidHexColor,
  WEEKDAY_LABELS,
} from '../lib/courses'
import { formatShortDate } from '../lib/dates'
import { downloadIcsFile, generateCoursesIcs } from '../lib/ics'
import { showUndo } from '../lib/undo'
import { Button } from '../components/ui/Button'
import BottomSheet from '../components/ui/BottomSheet'
import { TaskCardSkeleton } from '../components/ui/Skeleton'
import TaskCard from '../components/tasks/TaskCard'
import TaskForm, { type TaskFormData } from '../components/tasks/TaskForm'
import CourseBadge from '../components/courses/CourseBadge'
import CourseFormModal, { type CourseFormValues } from '../components/courses/CourseFormModal'
import DeleteCourseModal from '../components/courses/DeleteCourseModal'
import ExamFormModal, { type ExamFormValues } from '../components/courses/ExamFormModal'
import SlotFormModal, { type SlotFormValues } from '../components/courses/SlotFormModal'
import toast from 'react-hot-toast'

type CourseTab = 'tasks' | 'exams' | 'schedule'

export default function CourseDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const qc = useQueryClient()

  const { data: course, isLoading: courseLoading } = useCourse(id)
  const { data: allCoursesData } = useCourses({ includeArchived: true })
  const { data: tasksData, isLoading: tasksLoading } = useTasks({ courseId: id, includeDone: true })
  const { data: examsData, isLoading: examsLoading } = useExams(id)
  const { data: slotsData, isLoading: slotsLoading } = useTimetableSlots(id)
  const { data: rawSubtaskCounts } = useSubtaskCounts()

  const subtaskCounts = useMemo(() => {
    if (rawSubtaskCounts && typeof rawSubtaskCounts === 'object' && !Array.isArray(rawSubtaskCounts)) {
      return rawSubtaskCounts
    }
    return {} as Record<string, { done: number; total: number }>
  }, [rawSubtaskCounts])

  const updateCourse = useUpdateCourse()
  const archiveCourse = useArchiveCourse()
  const deleteCourse = useDeleteCourse()
  const createTask = useCreateTask()
  const updateTask = useUpdateTask()
  const toggleTask = useToggleTaskComplete()
  const pinTask = usePinTask()
  const deleteTask = useDeleteTask()
  const createExam = useCreateExam()
  const updateExam = useUpdateExam()
  const deleteExam = useDeleteExam()
  const createSlot = useCreateTimetableSlot()
  const updateSlot = useUpdateTimetableSlot()
  const deleteSlot = useDeleteTimetableSlot()

  const allCourses = useMemo(() => allCoursesData ?? [], [allCoursesData])
  const tasks = useMemo(() => tasksData ?? [], [tasksData])
  const exams = useMemo(() => examsData ?? [], [examsData])
  const slots = useMemo(() => slotsData ?? [], [slotsData])

  const [activeTab, setActiveTab] = useState<CourseTab>('tasks')
  const [editCourseOpen, setEditCourseOpen] = useState(false)
  const [deleteCourseOpen, setDeleteCourseOpen] = useState(false)

  const [taskSheetOpen, setTaskSheetOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)

  const [examModalOpen, setExamModalOpen] = useState(false)
  const [editingExam, setEditingExam] = useState<Exam | null>(null)

  const [slotModalOpen, setSlotModalOpen] = useState(false)
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null)

  const activeTasks = useMemo(() => tasks.filter((t) => t.status !== 'done'), [tasks])
  const completedTasks = useMemo(() => tasks.filter((t) => t.status === 'done'), [tasks])

  if (courseLoading) {
    return (
      <div className="space-y-4">
        <TaskCardSkeleton />
        <TaskCardSkeleton />
      </div>
    )
  }

  if (!course) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate('/courses')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
        >
          <ArrowLeft size={16} /> Back to Courses
        </button>
        <div className="rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 p-8 text-center space-y-3">
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">Course not found</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">This course may have been deleted.</p>
          <Button variant="primary" size="sm" onClick={() => navigate('/courses')}>
            View all courses
          </Button>
        </div>
      </div>
    )
  }

  const safeColor = isValidHexColor(course.color) ? course.color : '#6366f1'

  const handleUpdateCourse = async (values: CourseFormValues) => {
    await updateCourse.mutateAsync({ id: course.id, ...values })
    toast.success('Course updated')
    setEditCourseOpen(false)
  }

  const handleToggleArchive = () => {
    const nextArchived = !course.archived
    archiveCourse.mutate(
      { id: course.id, archived: nextArchived },
      {
        onSuccess: () => {
          showUndo({
            message: nextArchived ? `Archived ${course.code || course.name}` : `Restored ${course.code || course.name}`,
            onUndo: () => {
              archiveCourse.mutate({ id: course.id, archived: !nextArchived })
            },
            onCommit: () => {},
          })
        },
      }
    )
  }

  const handleConfirmDelete = async () => {
    await deleteCourse.mutateAsync(course.id)
    toast.success('Course deleted; tasks and exams kept unlinked')
    setDeleteCourseOpen(false)
    navigate('/courses')
  }

  const handleSaveTask = async (data: TaskFormData) => {
    const { draft_subtasks, ...taskFields } = data
    if (editingTask) {
      const transitioningToDone = editingTask.status !== 'done' && taskFields.status === 'done'
      const effectiveRule = taskFields.recurrence_rule ?? editingTask.recurrence_rule
      if (transitioningToDone && effectiveRule) {
        const { status: _s, ...nonStatusFields } = taskFields
        await updateTask.mutateAsync({
          id: editingTask.id,
          ...nonStatusFields,
          energy_level: taskFields.energy_level || null,
        })
        await toggleTask.mutateAsync({
          id: editingTask.id,
          done: true,
          recurrenceRule: effectiveRule,
        })
      } else {
        await updateTask.mutateAsync({
          id: editingTask.id,
          ...taskFields,
          energy_level: taskFields.energy_level || null,
        })
        toast.success('Task updated')
      }
    } else {
      const created = await createTask.mutateAsync({
        ...taskFields,
        course_id: taskFields.course_id ?? course.id,
        energy_level: taskFields.energy_level || null,
      })
      const createdId = created && typeof created === 'object' && 'id' in created ? String(created.id) : null
      if (createdId && draft_subtasks && draft_subtasks.length > 0 && user?.id) {
        await supabase.from('subtasks').insert(
          draft_subtasks.map((stTitle, idx) => ({
            user_id: user.id,
            task_id: createdId,
            title: stTitle,
            done: false,
            sort_order: idx,
          }))
        )
        qc.invalidateQueries({ queryKey: ['subtasks'] })
      }
      toast.success('Task created')
    }
    setTaskSheetOpen(false)
    setEditingTask(null)
  }

  const handleSaveExam = async (values: ExamFormValues) => {
    if (editingExam) {
      await updateExam.mutateAsync({ id: editingExam.id, ...values })
      toast.success('Exam updated')
    } else {
      await createExam.mutateAsync({ ...values, course_id: values.course_id ?? course.id })
      toast.success('Exam added')
    }
    setExamModalOpen(false)
    setEditingExam(null)
  }

  const handleSaveSlot = async (values: SlotFormValues) => {
    if (editingSlot) {
      await updateSlot.mutateAsync({ id: editingSlot.id, ...values })
      toast.success('Class slot updated')
    } else {
      await createSlot.mutateAsync({ course_id: course.id, ...values })
      toast.success('Class slot added')
    }
    setSlotModalOpen(false)
    setEditingSlot(null)
  }

  const handleExportIcs = () => {
    const openDueTasks = activeTasks.filter((t) => !!t.due_date)
    if (exams.length === 0 && openDueTasks.length === 0) {
      toast('No deadlines or exams for this course yet')
      return
    }
    const content = generateCoursesIcs({
      exams,
      tasks: openDueTasks,
      courses: [course],
      calendarName: `${course.code || course.name} Deadlines & Exams`,
    })
    const slug = (course.code || course.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')
    downloadIcsFile(`${slug}-calendar.ics`, content)
    toast.success('Exported course .ics file')
  }

  return (
    <div className="space-y-5 pb-20 sm:pb-6">
      {/* Top nav + actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/courses')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors"
        >
          <ArrowLeft size={16} />
          Courses
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="secondary" size="sm" icon={<Download size={14} />} onClick={handleExportIcs}>
            Export .ics
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Pencil size={14} />}
            onClick={() => setEditCourseOpen(true)}
          >
            Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={course.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
            onClick={handleToggleArchive}
          >
            {course.archived ? 'Restore' : 'Archive'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Trash2 size={14} />}
            onClick={() => setDeleteCourseOpen(true)}
            className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            Delete
          </Button>
        </div>
      </div>

      {/* Course Header Banner */}
      <div className="rounded-2xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 overflow-hidden shadow-xs">
        <div className="h-2 w-full" style={{ backgroundColor: safeColor }} aria-hidden="true" />
        <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <CourseBadge course={course} size="sm" />
              {course.archived && (
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
                  Archived
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
              {course.name}
            </h1>
            {course.instructor && (
              <p className="text-sm text-gray-500 dark:text-gray-400">{course.instructor}</p>
            )}
          </div>

          <div className="flex items-center gap-4 text-xs text-gray-500 dark:text-gray-400 shrink-0">
            <div className="text-center">
              <div className="text-lg font-bold text-gray-900 dark:text-white">{activeTasks.length}</div>
              <div>Open Tasks</div>
            </div>
            <div className="text-center">
              <div className="text-lg font-bold text-gray-900 dark:text-white">{exams.length}</div>
              <div>Exams</div>
            </div>
            <div className="text-center">
              <div className="text-lg font-bold text-gray-900 dark:text-white">{slots.length}</div>
              <div>Weekly Slots</div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Course sections"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-gray-100 dark:bg-gray-900 border border-gray-200/70 dark:border-gray-800"
      >
        {(
          [
            { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: activeTasks.length },
            { id: 'exams', label: 'Exams', icon: GraduationCap, count: exams.length },
            { id: 'schedule', label: 'Schedule', icon: Clock, count: slots.length },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-sm font-medium transition-all ${
                active
                  ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-xs'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
            >
              <tab.icon size={15} />
              <span>{tab.label}</span>
              <span className="text-xs opacity-70">({tab.count})</span>
            </button>
          )
        })}
      </div>

      {/* Tab Content: Tasks */}
      {activeTab === 'tasks' && (
        <section role="tabpanel" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              Course Tasks
            </h2>
            <Button
              size="sm"
              icon={<Plus size={15} />}
              onClick={() => {
                setEditingTask(null)
                setTaskSheetOpen(true)
              }}
            >
              Add task
            </Button>
          </div>

          {tasksLoading ? (
            <TaskCardSkeleton />
          ) : tasks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 p-8 text-center space-y-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">No tasks linked yet</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Create a task here or type #{course.code || 'CODE'} in Quick Add.
              </p>
              <Button
                variant="primary"
                size="sm"
                icon={<Plus size={14} />}
                onClick={() => {
                  setEditingTask(null)
                  setTaskSheetOpen(true)
                }}
              >
                Add task
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  course={course}
                  subtaskProgress={subtaskCounts[task.id] ?? null}
                  onToggleComplete={(t) =>
                    toggleTask.mutate({
                      id: t.id,
                      done: t.status !== 'done',
                      recurrenceRule: t.recurrence_rule,
                    })
                  }
                  onStart={(t) => updateTask.mutate({ id: t.id, status: 'in_progress' })}
                  onPin={(taskId, pinned) => pinTask.mutate({ id: taskId, pinned })}
                  onTap={(t) => {
                    setEditingTask(t)
                    setTaskSheetOpen(true)
                  }}
                />
              ))}

              {completedTasks.length > 0 && (
                <div className="pt-3 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                    Completed ({completedTasks.length})
                  </h3>
                  {completedTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      course={course}
                      subtaskProgress={subtaskCounts[task.id] ?? null}
                      onToggleComplete={(t) =>
                        toggleTask.mutate({
                          id: t.id,
                          done: t.status !== 'done',
                          recurrenceRule: t.recurrence_rule,
                        })
                      }
                      onPin={(taskId, pinned) => pinTask.mutate({ id: taskId, pinned })}
                      onTap={(t) => {
                        setEditingTask(t)
                        setTaskSheetOpen(true)
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Tab Content: Exams */}
      {activeTab === 'exams' && (
        <section role="tabpanel" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              Exams & Assessments
            </h2>
            <Button
              size="sm"
              icon={<Plus size={15} />}
              onClick={() => {
                setEditingExam(null)
                setExamModalOpen(true)
              }}
            >
              Add exam
            </Button>
          </div>

          {examsLoading ? (
            <TaskCardSkeleton />
          ) : exams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 p-8 text-center space-y-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">No exams added</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Track midterms, finals, and lab practicals with live countdowns.
              </p>
              <Button
                variant="primary"
                size="sm"
                icon={<Plus size={14} />}
                onClick={() => {
                  setEditingExam(null)
                  setExamModalOpen(true)
                }}
              >
                Add exam
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {exams.map((exam) => {
                const daysUntil = getExamCountdownDays(exam.exam_date)
                return (
                  <div
                    key={exam.id}
                    className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-gray-900 dark:text-white">
                          {exam.title}
                        </span>
                        {exam.weight_pct !== null && (
                          <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                            {exam.weight_pct}% weight
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400 flex-wrap">
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={12} />
                          {formatShortDate(exam.exam_date)}
                        </span>
                        {exam.exam_time && (
                          <span className="inline-flex items-center gap-1">
                            <Clock size={12} />
                            {formatTimeShort(exam.exam_time)}
                          </span>
                        )}
                        {exam.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={12} />
                            {exam.location}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                          daysUntil < 0
                            ? 'bg-gray-100 dark:bg-gray-800 text-gray-500'
                            : daysUntil <= 2
                            ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400'
                            : 'bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300'
                        }`}
                      >
                        {formatExamCountdown(daysUntil)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExam(exam)
                          setExamModalOpen(true)
                        }}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                        aria-label={`Edit ${exam.title}`}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteExam.mutate(exam.id)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        aria-label={`Delete ${exam.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab Content: Schedule */}
      {activeTab === 'schedule' && (
        <section role="tabpanel" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              Weekly Timetable Slots
            </h2>
            <Button
              size="sm"
              icon={<Plus size={15} />}
              onClick={() => {
                setEditingSlot(null)
                setSlotModalOpen(true)
              }}
            >
              Add class time
            </Button>
          </div>

          {slotsLoading ? (
            <TaskCardSkeleton />
          ) : slots.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 p-8 text-center space-y-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">No class times scheduled</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Add recurring class slots so they appear on Today and Home Upcoming.
              </p>
              <Button
                variant="primary"
                size="sm"
                icon={<Plus size={14} />}
                onClick={() => {
                  setEditingSlot(null)
                  setSlotModalOpen(true)
                }}
              >
                Add class time
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {slots.map((slot) => (
                <div
                  key={slot.id}
                  className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: safeColor }}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-gray-900 dark:text-white">
                        {WEEKDAY_LABELS[slot.weekday] ?? `Day ${slot.weekday}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400 pl-4.5">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} />
                        {formatTimeShort(slot.start_time)} – {formatTimeShort(slot.end_time)}
                      </span>
                      {slot.location && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin size={12} />
                          {slot.location}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSlot(slot)
                        setSlotModalOpen(true)
                      }}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                      aria-label={`Edit ${WEEKDAY_LABELS[slot.weekday]} slot`}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSlot.mutate(slot.id)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      aria-label={`Delete ${WEEKDAY_LABELS[slot.weekday]} slot`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modals */}
      <CourseFormModal
        open={editCourseOpen}
        onClose={() => setEditCourseOpen(false)}
        onSubmit={handleUpdateCourse}
        initialCourse={course}
        loading={updateCourse.isPending}
      />

      <DeleteCourseModal
        course={course}
        open={deleteCourseOpen}
        onClose={() => setDeleteCourseOpen(false)}
        onArchiveInstead={() => {
          handleToggleArchive()
          setDeleteCourseOpen(false)
        }}
        onConfirmDelete={handleConfirmDelete}
        loading={deleteCourse.isPending}
      />

      <BottomSheet
        open={taskSheetOpen}
        onClose={() => {
          setTaskSheetOpen(false)
          setEditingTask(null)
        }}
        title={editingTask ? 'Edit Task' : `New Task · ${course.code || course.name}`}
      >
        <TaskForm
          initialData={editingTask ?? { category: 'college', course_id: course.id }}
          courses={allCourses}
          onSubmit={handleSaveTask}
          onCancel={() => {
            setTaskSheetOpen(false)
            setEditingTask(null)
          }}
          onCompleteTask={
            editingTask
              ? () => {
                  toggleTask.mutate({
                    id: editingTask.id,
                    done: true,
                    recurrenceRule: editingTask.recurrence_rule,
                  })
                  setTaskSheetOpen(false)
                  setEditingTask(null)
                }
              : undefined
          }
          isSubmitting={createTask.isPending || updateTask.isPending}
        />
        {editingTask && (
          <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800">
            <button
              type="button"
              onClick={() => {
                deleteTask.mutate(editingTask.id)
                setTaskSheetOpen(false)
                setEditingTask(null)
              }}
              className="w-full py-2.5 rounded-xl text-sm font-medium text-red-500 bg-red-50 dark:bg-red-950/20 hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 size={14} />
              <span>Delete Task</span>
            </button>
          </div>
        )}
      </BottomSheet>

      <ExamFormModal
        open={examModalOpen}
        onClose={() => {
          setExamModalOpen(false)
          setEditingExam(null)
        }}
        onSubmit={handleSaveExam}
        courses={allCourses}
        defaultCourseId={course.id}
        initialExam={editingExam}
        loading={createExam.isPending || updateExam.isPending}
      />

      <SlotFormModal
        open={slotModalOpen}
        onClose={() => {
          setSlotModalOpen(false)
          setEditingSlot(null)
        }}
        onSubmit={handleSaveSlot}
        initialSlot={editingSlot}
        loading={createSlot.isPending || updateSlot.isPending}
      />
    </div>
  )
}
