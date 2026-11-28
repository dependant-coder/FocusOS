import { useProfile } from './useSettings'
import { MIN_DAILY_CAPACITY_MIN, MAX_DAILY_CAPACITY_MIN } from '../lib/taskDepth'

/**
 * Reads profiles.daily_capacity_min (30..960 or null for no limit).
 */
export function useDailyCapacity(): number | null {
  const { data: profile } = useProfile()
  const val = profile?.daily_capacity_min
  if (
    typeof val === 'number' &&
    Number.isInteger(val) &&
    val >= MIN_DAILY_CAPACITY_MIN &&
    val <= MAX_DAILY_CAPACITY_MIN
  ) {
    return val
  }
  return null
}
