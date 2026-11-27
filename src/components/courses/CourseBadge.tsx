import type { Course } from '../../types'
import { isValidHexColor } from '../../lib/courses'
import { cn } from '../../lib/cn'

export interface CourseBadgeProps {
  course: Pick<Course, 'name' | 'code' | 'color'>
  size?: 'xs' | 'sm'
  className?: string
  showFullName?: boolean
}

export default function CourseBadge({
  course,
  size = 'xs',
  className,
  showFullName = false,
}: CourseBadgeProps) {
  const safeColor = isValidHexColor(course.color) ? course.color : '#6366f1'
  const label = showFullName
    ? course.code
      ? `${course.code} · ${course.name}`
      : course.name
    : course.code || course.name

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md font-medium border max-w-[180px]',
        size === 'xs' ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs',
        className
      )}
      style={{
        backgroundColor: `${safeColor}18`,
        borderColor: `${safeColor}44`,
        color: safeColor,
      }}
      title={course.code ? `${course.code} — ${course.name}` : course.name}
    >
      <span
        className={cn('rounded-full shrink-0', size === 'xs' ? 'w-1.5 h-1.5' : 'w-2 h-2')}
        style={{ backgroundColor: safeColor }}
        aria-hidden="true"
      />
      <span className="truncate">{label}</span>
    </span>
  )
}
