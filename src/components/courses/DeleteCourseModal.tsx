import { AlertTriangle, Archive, Trash2 } from 'lucide-react'
import BottomSheet from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import type { Course } from '../../types'

interface DeleteCourseModalProps {
  course: Course | null
  open: boolean
  onClose: () => void
  onArchiveInstead?: () => void
  onConfirmDelete: () => void | Promise<void>
  loading?: boolean
}

export default function DeleteCourseModal({
  course,
  open,
  onClose,
  onArchiveInstead,
  onConfirmDelete,
  loading = false,
}: DeleteCourseModalProps) {
  if (!course) return null

  return (
    <BottomSheet open={open} onClose={onClose} title="Delete course permanently?">
      <div className="space-y-4">
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50">
          <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-gray-900 dark:text-white">
              Delete {course.code ? `${course.code} — ${course.name}` : course.name}?
            </p>
            <p className="text-gray-600 dark:text-gray-300 leading-relaxed">
              Your tasks and exams are kept, but unlinked from this course. Timetable class slots for this course will be removed.
            </p>
          </div>
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400">
          Tip: Archiving hides the course from active views while keeping its history intact.
        </p>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          {onArchiveInstead && !course.archived && (
            <Button
              variant="secondary"
              icon={<Archive size={15} />}
              onClick={onArchiveInstead}
              disabled={loading}
            >
              Archive instead
            </Button>
          )}
          <Button
            variant="danger"
            icon={<Trash2 size={15} />}
            onClick={onConfirmDelete}
            loading={loading}
          >
            Delete course
          </Button>
        </div>
      </div>
    </BottomSheet>
  )
}
