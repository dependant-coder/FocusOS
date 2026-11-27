import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock, MapPin, BookOpen } from 'lucide-react'
import type { Course, TimetableSlot } from '../../types'
import { formatTimeShort, getTodaysClasses, isValidHexColor } from '../../lib/courses'
import { cn } from '../../lib/cn'

interface TodaysClassesStripProps {
  slots: TimetableSlot[]
  courses: Course[]
  now?: Date
}

export default function TodaysClassesStrip({
  slots,
  courses,
  now,
}: TodaysClassesStripProps) {
  const navigate = useNavigate()

  const classes = useMemo(
    () => getTodaysClasses(slots, courses, now ?? new Date()),
    [slots, courses, now]
  )

  if (classes.length === 0) return null

  return (
    <section
      aria-label="Today's classes"
      className="space-y-2"
    >
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
          <BookOpen size={13} />
          Today&apos;s Classes ({classes.length})
        </h2>
        <button
          type="button"
          onClick={() => navigate('/courses')}
          className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline"
        >
          Timetable
        </button>
      </div>

      <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-0.5 px-0.5 snap-x">
        {classes.map(({ slot, course, status }) => {
          const safeColor = isValidHexColor(course.color) ? course.color : '#6366f1'
          return (
            <button
              key={slot.id}
              type="button"
              onClick={() => navigate(`/courses/${course.id}`)}
              className={cn(
                'snap-start shrink-0 min-w-[180px] max-w-[230px] text-left rounded-xl p-2.5 border transition-colors',
                status === 'in_progress'
                  ? 'bg-brand-50/70 dark:bg-brand-950/30 border-brand-300 dark:border-brand-700'
                  : status === 'completed'
                  ? 'bg-gray-50/70 dark:bg-gray-900/50 border-gray-100 dark:border-gray-800/80 opacity-65'
                  : 'bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700'
              )}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: safeColor }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-gray-900 dark:text-white truncate">
                    {course.code || course.name}
                  </span>
                </span>
                {status === 'in_progress' && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-400 shrink-0">
                    Now
                  </span>
                )}
              </div>

              {course.code && (
                <p className="text-[11px] text-gray-600 dark:text-gray-300 truncate mb-1">
                  {course.name}
                </p>
              )}

              <div className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                <span className="inline-flex items-center gap-1 shrink-0">
                  <Clock size={11} />
                  {formatTimeShort(slot.start_time)}–{formatTimeShort(slot.end_time)}
                </span>
              </div>

              {slot.location && (
                <p className="mt-0.5 text-[11px] text-gray-400 dark:text-gray-500 truncate flex items-center gap-1">
                  <MapPin size={10} className="shrink-0" />
                  <span className="truncate">{slot.location}</span>
                </p>
              )}
            </button>
          )
        })}
      </div>
    </section>
  )
}
