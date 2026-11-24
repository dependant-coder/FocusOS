import { useProfile } from './useSettings'

/**
 * Reads profiles.habit_grace_days (0..3) with a safe default of 1.
 */
export function useHabitGraceDays(): number {
  const { data: profile } = useProfile()
  const val = profile?.habit_grace_days
  if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 3) {
    return val
  }
  return 1
}
