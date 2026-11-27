import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  GraduationCap,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  useCourses,
  useCreateCourse,
  useUpdateCourse,
  useArchiveCourse,
  useDeleteCourse,
  useTimetableSlots,
  useExams,
  useCreateExam,
  useUpdateExam,
  useDeleteExam,
} from '../hooks/useCourses'
import { useTasks } from '../hooks/useTasks'
import type { Course, Exam } from '../types'
import {
  formatExamCountdown,
  formatTimeShort,
  getExamCountdownDays,
  isValidHexColor,
  WEEKDAY_SHORT_LABELS,
} from '../lib/courses'
import { formatShortDate } from '../lib/dates'
import { downloadIcsFile, generateCoursesIcs } from '../lib/ics'
import { showUndo } from '../lib/undo'
import { Button } from '../components/ui/Button'
import { TaskCardSkeleton } from '../components/ui/Skeleton'
import CourseBadge from '../components/courses/CourseBadge'
import CourseFormModal, { type CourseFormValues } from '../components/courses/CourseFormModal'
import DeleteCourseModal from '../components/courses/DeleteCourseModal'
import ExamFormModal, { type ExamFormValues } from '../components/courses/ExamFormModal'
import toast from 'react-hot-toast'

export default function Courses() {
  const navigate = useNavigate()

  const { data: coursesData, isLoading: coursesLoading } = useCourses({ includeArchived: true })
  const { data: slotsData } = useTimetableSlots()
  const { data: examsData } = useExams()
  const { data: tasksData } = useTasks({ includeDone: false })

  const createCourse = useCreateCourse()
  const updateCourse = useUpdateCourse()
  const archiveCourse = useArchiveCourse()
  const deleteCourse = useDeleteCourse()
  const createExam = useCreateExam()
  const updateExam = useUpdateExam()
  const deleteExam = useDeleteExam()

  const courses = useMemo(() => coursesData ?? [], [coursesData])
  const slots = useMemo(() => slotsData ?? [], [slotsData])
  const exams = useMemo(() => examsData ?? [], [examsData])
  const tasks = useMemo(() => tasksData ?? [], [tasksData])

  const activeCourses = useMemo(() => courses.filter((c) => !c.archived), [courses])
  const archivedCourses = useMemo(() => courses.filter((c) => c.archived), [courses])
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses])

  const [showArchived, setShowArchived] = useState(false)
  const [courseModalOpen, setCourseModalOpen] = useState(false)
  const [editingCourse, setEditingCourse] = useState<Course | null>(null)
  const [deletingCourse, setDeletingCourse] = useState<Course | null>(null)

  const [examModalOpen, setExamModalOpen] = useState(false)
  const [editingExam, setEditingExam] = useState<Exam | null>(null)

  const upcomingExams = useMemo(() => {
    const now = new Date()
    return exams
      .map((exam) => ({
        exam,
        daysUntil: getExamCountdownDays(exam.exam_date, now),
        course: exam.course_id ? courseMap.get(exam.course_id) ?? null : null,
      }))
      .filter((item) => item.daysUntil >= 0)
      .sort((a, b) => a.daysUntil - b.daysUntil)
  }, [exams, courseMap])

  const handleSaveCourse = async (values: CourseFormValues) => {
    if (editingCourse) {
      await updateCourse.mutateAsync({ id: editingCourse.id, ...values })
      toast.success('Course updated')
    } else {
      await createCourse.mutateAsync(values)
      toast.success('Course created')
    }
    setCourseModalOpen(false)
    setEditingCourse(null)
  }

  const handleArchiveCourse = (course: Course) => {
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
            onCommit: () => {
              // Already persisted on server
            },
          })
        },
      }
    )
  }

  const handleConfirmDelete = async () => {
    if (!deletingCourse) return
    await deleteCourse.mutateAsync(deletingCourse.id)
    toast.success('Course deleted; tasks and exams kept unlinked')
    setDeletingCourse(null)
  }

  const handleSaveExam = async (values: ExamFormValues) => {
    if (editingExam) {
      await updateExam.mutateAsync({ id: editingExam.id, ...values })
      toast.success('Exam updated')
    } else {
      await createExam.mutateAsync(values)
      toast.success('Exam added')
    }
    setExamModalOpen(false)
    setEditingExam(null)
  }

  const handleExportIcs = () => {
    const tasksWithDue = tasks.filter((t) => !!t.due_date && t.status !== 'done')
    if (exams.length === 0 && tasksWithDue.length === 0) {
      toast('No upcoming deadlines or exams to export')
      return
    }
    const content = generateCoursesIcs({
      exams,
      tasks: tasksWithDue,
      courses,
      calendarName: 'FocusOS Deadlines & Exams',
    })
    downloadIcsFile('focusos-deadlines-exams.ics', content)
    toast.success('Exported .ics calendar file')
  }

  return (
    <div className="space-y-6 pb-20 sm:pb-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
            Courses
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Manage classes, weekly timetable, and exam countdowns
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Download size={15} />}
            onClick={handleExportIcs}
          >
            Export .ics
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={16} />}
            onClick={() => {
              setEditingCourse(null)
              setCourseModalOpen(true)
            }}
          >
            New course
          </Button>
        </div>
      </header>

      {/* Active Courses */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Active Courses ({activeCourses.length})
          </h2>
        </div>

        {coursesLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TaskCardSkeleton />
            <TaskCardSkeleton />
          </div>
        ) : activeCourses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 bg-white/60 dark:bg-gray-900/40 p-8 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-950/40 flex items-center justify-center">
              <BookOpen className="w-6 h-6 text-brand-500" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                No active courses yet
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
                Add your courses to track classes on Today, tag tasks with #CODE, and watch exam countdowns.
              </p>
            </div>
            <div className="pt-1">
              <Button
                variant="primary"
                size="sm"
                icon={<Plus size={15} />}
                onClick={() => {
                  setEditingCourse(null)
                  setCourseModalOpen(true)
                }}
              >
                Add first course
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {activeCourses.map((course) => {
              const courseSlots = slots.filter((s) => s.course_id === course.id)
              const courseTasks = tasks.filter((t) => t.course_id === course.id && t.status !== 'done')
              const courseExams = upcomingExams.filter((e) => e.exam.course_id === course.id)
              const safeColor = isValidHexColor(course.color) ? course.color : '#6366f1'
              const dayLabels = Array.from(
                new Set(courseSlots.map((s) => WEEKDAY_SHORT_LABELS[s.weekday]))
              ).join(', ')

              return (
                <div
                  key={course.id}
                  className="group relative bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700 transition-all overflow-hidden shadow-xs"
                >
                  <div
                    className="h-1.5 w-full"
                    style={{ backgroundColor: safeColor }}
                    aria-hidden="true"
                  />

                  <div className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/courses/${course.id}`)}
                        className="text-left flex-1 min-w-0 focus:outline-none"
                      >
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <CourseBadge course={course} size="sm" />
                          {dayLabels && (
                            <span className="text-[11px] text-gray-400 dark:text-gray-500">
                              {dayLabels}
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-semibold text-gray-900 dark:text-white group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors truncate">
                          {course.name}
                        </h3>
                        {course.instructor && (
                          <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">
                            {course.instructor}
                          </p>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate(`/courses/${course.id}`)}
                        aria-label={`Open ${course.name}`}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-gray-800/80 text-xs text-gray-500 dark:text-gray-400">
                      <div className="flex items-center gap-3">
                        <span>{courseTasks.length} tasks</span>
                        <span>{courseExams.length} exams</span>
                        <span>{courseSlots.length} slots</span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCourse(course)
                            setCourseModalOpen(true)
                          }}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                          aria-label={`Edit ${course.name}`}
                          title="Edit course"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleArchiveCourse(course)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-950/50 transition-colors"
                          aria-label={`Archive ${course.name}`}
                          title="Archive course"
                        >
                          <Archive size={13} />
                          Archive
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingCourse(course)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          aria-label={`Delete ${course.name}`}
                          title="Delete course"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Upcoming Exams across all courses (including unlinked exams) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
            <GraduationCap size={14} />
            Upcoming Exams ({upcomingExams.length})
          </h2>
          <Button
            variant="ghost"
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

        {upcomingExams.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 p-5 text-center text-sm text-gray-500 dark:text-gray-400">
            No upcoming exams scheduled.
          </div>
        ) : (
          <div className="space-y-2">
            {upcomingExams.map(({ exam, daysUntil, course }) => (
              <div
                key={exam.id}
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                      {exam.title}
                    </span>
                    {course && <CourseBadge course={course} size="xs" />}
                    {exam.weight_pct !== null && (
                      <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                        {exam.weight_pct}%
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
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin size={12} />
                        {exam.location}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      daysUntil <= 2
                        ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400'
                        : daysUntil <= 7
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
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
            ))}
          </div>
        )}
      </section>

      {/* Archived Courses */}
      {archivedCourses.length > 0 && (
        <section className="space-y-2.5 pt-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            {showArchived ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            Archived Courses ({archivedCourses.length})
          </button>

          {showArchived && (
            <div className="space-y-2">
              {archivedCourses.map((course) => (
                <div
                  key={course.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900/60 border border-gray-200/70 dark:border-gray-800"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/courses/${course.id}`)}
                    className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                  >
                    <CourseBadge course={course} size="xs" />
                    <span className="text-sm font-medium text-gray-600 dark:text-gray-300 truncate">
                      {course.name}
                    </span>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleArchiveCourse(course)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-950/60"
                    >
                      <ArchiveRestore size={13} />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingCourse(course)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      aria-label={`Delete ${course.name}`}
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
        open={courseModalOpen}
        onClose={() => {
          setCourseModalOpen(false)
          setEditingCourse(null)
        }}
        onSubmit={handleSaveCourse}
        initialCourse={editingCourse}
        loading={createCourse.isPending || updateCourse.isPending}
      />

      <DeleteCourseModal
        course={deletingCourse}
        open={!!deletingCourse}
        onClose={() => setDeletingCourse(null)}
        onArchiveInstead={() => {
          if (deletingCourse) {
            handleArchiveCourse(deletingCourse)
            setDeletingCourse(null)
          }
        }}
        onConfirmDelete={handleConfirmDelete}
        loading={deleteCourse.isPending}
      />

      <ExamFormModal
        open={examModalOpen}
        onClose={() => {
          setExamModalOpen(false)
          setEditingExam(null)
        }}
        onSubmit={handleSaveExam}
        courses={courses}
        initialExam={editingExam}
        loading={createExam.isPending || updateExam.isPending}
      />
    </div>
  )
}
