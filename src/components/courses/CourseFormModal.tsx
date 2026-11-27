import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import BottomSheet from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import type { Course } from '../../types'
import { COURSE_COLORS, isValidHexColor } from '../../lib/courses'

export interface CourseFormValues {
  name: string
  code: string | null
  color: string
  instructor: string | null
}

interface CourseFormModalProps {
  open: boolean
  onClose: () => void
  onSubmit: (values: CourseFormValues) => void | Promise<void>
  initialCourse?: Course | null
  loading?: boolean
}

export default function CourseFormModal({
  open,
  onClose,
  onSubmit,
  initialCourse,
  loading = false,
}: CourseFormModalProps) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [color, setColor] = useState<string>(COURSE_COLORS[0])
  const [instructor, setInstructor] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setName(initialCourse?.name ?? '')
      setCode(initialCourse?.code ?? '')
      setColor(initialCourse?.color ?? COURSE_COLORS[0])
      setInstructor(initialCourse?.instructor ?? '')
      setError(null)
    }
  }, [open, initialCourse])

  const trimmedColor = color.trim()
  const colorValid = isValidHexColor(trimmedColor)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Course name is required.')
      return
    }
    if (!colorValid) {
      setError('Color must be a 6-digit hex code (e.g. #6366f1).')
      return
    }
    setError(null)
    await onSubmit({
      name: name.trim(),
      code: code.trim() ? code.trim().toUpperCase() : null,
      color: trimmedColor,
      instructor: instructor.trim() || null,
    })
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={initialCourse ? 'Edit course' : 'New course'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="course-name"
            className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
          >
            Course name *
          </label>
          <input
            id="course-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Data Structures & Algorithms"
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            maxLength={120}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="course-code"
              className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
            >
              Course code
            </label>
            <input
              id="course-code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. CS101"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white uppercase focus:outline-none focus:ring-2 focus:ring-brand-500"
              maxLength={32}
            />
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
              Use #{code.trim() ? code.trim().toUpperCase() : 'CS101'} in Quick Add to link tasks.
            </p>
          </div>

          <div>
            <label
              htmlFor="course-instructor"
              className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
            >
              Instructor
            </label>
            <input
              id="course-instructor"
              type="text"
              value={instructor}
              onChange={(e) => setInstructor(e.target.value)}
              placeholder="e.g. Prof. Hannah Lin"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              maxLength={120}
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="course-color-hex"
            className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5"
          >
            Course colour
          </label>
          <div className="flex flex-wrap gap-2 mb-2.5">
            {COURSE_COLORS.map((swatch) => {
              const selected = trimmedColor.toLowerCase() === swatch.toLowerCase()
              return (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Select colour ${swatch}`}
                  aria-pressed={selected}
                  className="w-8 h-8 rounded-full flex items-center justify-center transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-500"
                  style={{ backgroundColor: swatch }}
                >
                  {selected && <Check size={14} className="text-white" strokeWidth={3} />}
                </button>
              )
            })}
          </div>
          <div className="flex items-center gap-2">
            <span
              className="w-8 h-8 rounded-lg border border-gray-200 dark:border-gray-700 shrink-0"
              style={{ backgroundColor: colorValid ? trimmedColor : '#d1d5db' }}
              aria-hidden="true"
            />
            <input
              id="course-color-hex"
              type="text"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              placeholder="#6366f1"
              className="w-36 px-3 py-2 text-sm font-mono rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            {!colorValid && (
              <span className="text-xs text-red-600 dark:text-red-400">
                Use #rrggbb format
              </span>
            )}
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
            {initialCourse ? 'Save changes' : 'Create course'}
          </Button>
        </div>
      </form>
    </BottomSheet>
  )
}
