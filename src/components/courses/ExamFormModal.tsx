import { useEffect, useState } from 'react'
import BottomSheet from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import type { Course, Exam } from '../../types'
import { todayLocal } from '../../lib/dates'
import { toTimeInputValue } from '../../lib/courses'

export interface ExamFormValues {
  title: string
  course_id: string | null
  exam_date: string
  exam_time: string | null
  location: string | null
  weight_pct: number | null
}

interface ExamFormModalProps {
  open: boolean
  onClose: () => void
  onSubmit: (values: ExamFormValues) => void | Promise<void>
  courses: Course[]
  defaultCourseId?: string | null
  initialExam?: Exam | null
  loading?: boolean
}

export default function ExamFormModal({
  open,
  onClose,
  onSubmit,
  courses,
  defaultCourseId = null,
  initialExam = null,
  loading = false,
}: ExamFormModalProps) {
  const [title, setTitle] = useState('')
  const [courseId, setCourseId] = useState<string>('')
  const [examDate, setExamDate] = useState(todayLocal())
  const [examTime, setExamTime] = useState('')
  const [location, setLocation] = useState('')
  const [weightPct, setWeightPct] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setTitle(initialExam?.title ?? '')
      setCourseId(initialExam?.course_id ?? defaultCourseId ?? '')
      setExamDate(initialExam?.exam_date ?? todayLocal())
      setExamTime(toTimeInputValue(initialExam?.exam_time))
      setLocation(initialExam?.location ?? '')
      setWeightPct(
        initialExam?.weight_pct !== null && initialExam?.weight_pct !== undefined
          ? String(initialExam.weight_pct)
          : ''
      )
      setError(null)
    }
  }, [open, initialExam, defaultCourseId])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      setError('Exam title is required.')
      return
    }
    if (!examDate) {
      setError('Exam date is required.')
      return
    }

    let parsedWeight: number | null = null
    if (weightPct.trim() !== '') {
      const n = Number(weightPct)
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        setError('Weight must be between 0 and 100.')
        return
      }
      parsedWeight = Math.round(n * 100) / 100
    }

    setError(null)
    await onSubmit({
      title: title.trim(),
      course_id: courseId || null,
      exam_date: examDate,
      exam_time: examTime.trim() ? examTime.trim() : null,
      location: location.trim() || null,
      weight_pct: parsedWeight,
    })
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={initialExam ? 'Edit exam' : 'Add exam'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="exam-title"
            className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
          >
            Exam title *
          </label>
          <input
            id="exam-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Midterm Exam"
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            required
          />
        </div>

        <div>
          <label
            htmlFor="exam-course"
            className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
          >
            Course
          </label>
          <select
            id="exam-course"
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="">No course</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code ? `${c.code} — ${c.name}` : c.name}
                {c.archived ? ' (Archived)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="exam-date"
              className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
            >
              Date *
            </label>
            <input
              id="exam-date"
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              required
            />
          </div>

          <div>
            <label
              htmlFor="exam-time"
              className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
            >
              Time (optional)
            </label>
            <input
              id="exam-time"
              type="time"
              value={examTime}
              onChange={(e) => setExamTime(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="exam-location"
              className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
            >
              Location
            </label>
            <input
              id="exam-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Main Auditorium"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div>
            <label
              htmlFor="exam-weight"
              className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
            >
              Weight (%)
            </label>
            <input
              id="exam-weight"
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={weightPct}
              onChange={(e) => setWeightPct(e.target.value)}
              placeholder="0–100"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400 font-medium">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            {initialExam ? 'Save exam' : 'Add exam'}
          </Button>
        </div>
      </form>
    </BottomSheet>
  )
}
