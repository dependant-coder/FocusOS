import { useEffect, useState } from 'react'
import BottomSheet from '../ui/BottomSheet'
import { Button } from '../ui/Button'
import type { TimetableSlot } from '../../types'
import { WEEKDAY_LABELS, isValidSlotTimeRange, toTimeInputValue } from '../../lib/courses'

export interface SlotFormValues {
  weekday: number
  start_time: string
  end_time: string
  location: string | null
}

interface SlotFormModalProps {
  open: boolean
  onClose: () => void
  onSubmit: (values: SlotFormValues) => void | Promise<void>
  initialSlot?: TimetableSlot | null
  loading?: boolean
}

export default function SlotFormModal({
  open,
  onClose,
  onSubmit,
  initialSlot = null,
  loading = false,
}: SlotFormModalProps) {
  const [weekday, setWeekday] = useState<number>(1)
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('10:00')
  const [location, setLocation] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setWeekday(initialSlot?.weekday ?? 1)
      setStartTime(toTimeInputValue(initialSlot?.start_time) || '09:00')
      setEndTime(toTimeInputValue(initialSlot?.end_time) || '10:00')
      setLocation(initialSlot?.location ?? '')
      setError(null)
    }
  }, [open, initialSlot])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isValidSlotTimeRange(startTime, endTime)) {
      setError('End time must be after start time.')
      return
    }
    setError(null)
    await onSubmit({
      weekday,
      start_time: startTime,
      end_time: endTime,
      location: location.trim() || null,
    })
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={initialSlot ? 'Edit class time' : 'Add class time'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="slot-weekday"
            className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
          >
            Day of week *
          </label>
          <select
            id="slot-weekday"
            value={weekday}
            onChange={(e) => setWeekday(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            {WEEKDAY_LABELS.map((label, idx) => (
              <option key={label} value={idx}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="slot-start-time"
              className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
            >
              Start time *
            </label>
            <input
              id="slot-start-time"
              type="time"
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value)
                if (error) setError(null)
              }}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              required
            />
          </div>

          <div>
            <label
              htmlFor="slot-end-time"
              className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
            >
              End time *
            </label>
            <input
              id="slot-end-time"
              type="time"
              value={endTime}
              onChange={(e) => {
                setEndTime(e.target.value)
                if (error) setError(null)
              }}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              required
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="slot-location"
            className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1"
          >
            Room / location
          </label>
          <input
            id="slot-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Gates Hall 204"
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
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
            {initialSlot ? 'Save slot' : 'Add slot'}
          </Button>
        </div>
      </form>
    </BottomSheet>
  )
}
