import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import Settings from '../pages/Settings'
import HabitDetail from '../components/habits/HabitDetail'
import HabitRow from '../components/habits/HabitRow'
import QuickCaptureSheet from '../components/tasks/QuickCaptureSheet'
import { QuickAddBar } from '../components/daily/QuickAddBar'
import { todayLocal, addDaysLocal } from '../lib/dates'
import type { Habit, HabitLog } from '../hooks/useHabits'

// Mock framer-motion to render synchronously without animation delays
vi.mock('framer-motion', async () => {
  const actual = await vi.importActual<typeof import('framer-motion')>('framer-motion')
  const React = await import('react')
  const stripMotionProps = (props: Record<string, unknown>) => {
    const {
      initial,
      animate,
      exit,
      transition,
      whileTap,
      whileHover,
      layout,
      ...rest
    } = props
    void initial
    void animate
    void exit
    void transition
    void whileTap
    void whileHover
    void layout
    return rest
  }
  const cache = new Map<string, React.ForwardRefExoticComponent<Record<string, unknown> & React.RefAttributes<unknown>>>()
  return {
    ...actual,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    motion: new Proxy(
      {},
      {
        get: (_target, prop: string) => {
          if (!cache.has(prop)) {
            cache.set(
              prop,
              React.forwardRef((props: Record<string, unknown>, ref) =>
                React.createElement(prop, { ...stripMotionProps(props), ref })
              )
            )
          }
          return cache.get(prop)
        },
      }
    ),
  }
})

// Mock auth
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'student@example.com' },
    signOut: vi.fn(),
  }),
}))

// Mock settings hooks
const mockUpdateProfileMutate = vi.fn()
let mockProfileData: Record<string, unknown> = {
  id: 'user-1',
  name: 'Alex',
  timezone: 'UTC',
  notif_on: false,
  notif_time: '08:00:00',
  weekly_reminder_on: true,
  weekly_reminder_time: '18:00:00',
  weekly_reminder_day: 0,
  habit_grace_days: 1,
}

vi.mock('../hooks/useSettings', () => ({
  useProfile: () => ({
    data: mockProfileData,
    isLoading: false,
  }),
  useUpdateProfile: () => ({
    mutate: mockUpdateProfileMutate,
    isPending: false,
  }),
  useExportData: () => ({ mutate: vi.fn(), isPending: false }),
  useExportCsv: () => ({ mutate: vi.fn(), isPending: false }),
}))

// Mock task / todo creation hooks
const mockCreateTaskMutate = vi.fn()
const mockCreateAdhocMutate = vi.fn()

vi.mock('../hooks/useTasks', () => ({
  useCreateTask: () => ({
    mutate: mockCreateTaskMutate,
    isPending: false,
  }),
}))

vi.mock('../hooks/useDailyTodos', () => ({
  useCreateAdhocTodo: () => ({
    mutate: mockCreateAdhocMutate,
    isPending: false,
  }),
}))

// Mock dnd-kit sortable for HabitRow
vi.mock('@dnd-kit/sortable', () => ({
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: undefined,
    isDragging: false,
  }),
}))

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  )
}

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'h-1',
    user_id: 'user-1',
    name: 'Read 20 pages',
    icon: '📚',
    frequency: 'daily',
    custom_days: null,
    active: true,
    sort_order: 0,
    created_at: '2025-01-01T00:00:00Z',
    ...overrides,
  }
}

function makeLogs(habitId: string, dates: string[]): HabitLog[] {
  return dates.map((d, idx) => ({
    id: `log-${idx}`,
    habit_id: habitId,
    user_id: 'user-1',
    date: d,
    completed: true,
    created_at: `${d}T10:00:00Z`,
  }))
}

describe('P4-2: Settings Habits grace days control', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mockUpdateProfileMutate.mockReset()
    mockProfileData = { ...mockProfileData, habit_grace_days: 1 }
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders Forgive missed days 0/1/2/3 and debounces save to profiles.habit_grace_days', () => {
    mockUpdateProfileMutate.mockImplementation((_updates, opts) => {
      opts?.onSuccess?.()
    })

    renderWithProviders(<Settings />)

    expect(screen.getByText('Forgive missed days')).toBeDefined()
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(4)
    expect(radios[1].getAttribute('aria-checked')).toBe('true')

    // Click "2 per week"
    fireEvent.click(radios[2])
    expect(radios[2].getAttribute('aria-checked')).toBe('true')
    expect(mockUpdateProfileMutate).not.toHaveBeenCalled()

    // Advance past 400ms debounce
    act(() => {
      vi.advanceTimersByTime(450)
    })

    expect(mockUpdateProfileMutate).toHaveBeenCalledTimes(1)
    expect(mockUpdateProfileMutate).toHaveBeenCalledWith(
      { habit_grace_days: 2 },
      expect.objectContaining({ onSuccess: expect.any(Function) })
    )
    expect(screen.getByText('Saved')).toBeDefined()
  })
})

describe('P4-2: HabitDetail & HabitRow forgiving streak UI and nudges', () => {
  beforeEach(() => {
    mockProfileData = { ...mockProfileData, habit_grace_days: 1 }
  })

  it('HabitDetail renders exactly 3 headline numbers, secondary Best Streak, grace marker, and single-miss nudge', () => {
    const today = todayLocal()
    const habit = makeHabit()
    // Completed 2 days ago and 3 days ago; missed yesterday; today pending
    const logs = makeLogs(habit.id, [
      addDaysLocal(today, -2),
      addDaysLocal(today, -3),
    ])

    renderWithProviders(
      <HabitDetail
        habit={habit}
        isOpen={true}
        onClose={vi.fn()}
        logs={logs}
        onEdit={vi.fn()}
        onArchive={vi.fn()}
      />
    )

    // Exactly 3 headline stat cards
    const headlines = screen.getByTestId('habit-detail-headlines')
    expect(headlines.children).toHaveLength(3)
    expect(screen.getByText('Current Streak')).toBeDefined()
    expect(screen.getByText('Total Done')).toBeDefined()
    expect(screen.getByText('30d Consistency')).toBeDefined()

    // Best Streak is present outside the 3 headline cards as a secondary line
    const bestStreakLabel = screen.getByText('Best Streak')
    expect(bestStreakLabel).toBeDefined()
    expect(headlines.contains(bestStreakLabel)).toBe(false)

    // Grace day used marker with title & aria-label
    const graceMarker = screen.getByText('grace day used')
    expect(graceMarker.getAttribute('title')).toBeTruthy()
    expect(graceMarker.getAttribute('aria-label')).toBeTruthy()

    // Non-shaming single-miss nudge
    expect(
      screen.getByText('Never miss twice. Today keeps your streak going.')
    ).toBeDefined()
  })

  it('HabitDetail shows multi-miss nudge after 2+ consecutive recent misses', () => {
    const today = todayLocal()
    const habit = makeHabit()
    // Completed 4 days ago only; missed -1, -2, -3; today pending
    const logs = makeLogs(habit.id, [addDaysLocal(today, -4)])

    renderWithProviders(
      <HabitDetail
        habit={habit}
        isOpen={true}
        onClose={vi.fn()}
        logs={logs}
        onEdit={vi.fn()}
        onArchive={vi.fn()}
      />
    )

    expect(screen.getByText('Back on track today?')).toBeDefined()
  })

  it('HabitRow displays grace day used marker (with title/aria-label) and nudge text', () => {
    const today = todayLocal()
    const habit = makeHabit()
    // Completed today and 2 days ago (missed yesterday -> grace used)
    const logs = makeLogs(habit.id, [today, addDaysLocal(today, -2)])

    renderWithProviders(
      <HabitRow
        habit={habit}
        todayLog={logs[0]}
        recentLogs={logs}
        onToggle={vi.fn()}
        onArchive={vi.fn()}
        onTap={vi.fn()}
      />
    )

    const graceMarker = screen.getByText(/grace day used/i)
    expect(graceMarker.getAttribute('title')).toBeTruthy()
    expect(graceMarker.getAttribute('aria-label')).toBeTruthy()
  })
})

describe('P4-3: QuickCaptureSheet chip dismissal, ignore reset, and empty title disable', () => {
  beforeEach(() => {
    mockCreateTaskMutate.mockReset()
    mockCreateAdhocMutate.mockReset()
  })

  it('dismissing a chip returns its token text to the title on submit and resets ignore on clear', () => {
    renderWithProviders(
      <QuickCaptureSheet isOpen={true} onClose={vi.fn()} />
    )

    const input = screen.getByLabelText('Task title and smart tokens')
    fireEvent.change(input, { target: { value: 'Study physics !high #college' } })

    // Priority and category chips appear
    expect(screen.getByLabelText('Remove priority')).toBeDefined()
    expect(screen.getByLabelText('Remove category')).toBeDefined()

    // Dismiss priority chip -> !high goes back into title
    fireEvent.click(screen.getByLabelText('Remove priority'))
    expect(screen.queryByLabelText('Remove priority')).toBeNull()

    // Submit to Tasks
    fireEvent.click(screen.getByRole('button', { name: 'Add to Tasks' }))
    expect(mockCreateTaskMutate).toHaveBeenCalledTimes(1)
    expect(mockCreateTaskMutate.mock.calls[0][0]).toMatchObject({
      title: 'Study physics !high',
      priority: 'medium',
      category: 'college',
    })

    // Clear input -> ignore set resets so !high parses again
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.change(input, { target: { value: 'Read notes !high' } })
    expect(screen.getByLabelText('Remove priority')).toBeDefined()
  })

  it('disables save buttons when input contains only tokens (empty resulting title)', () => {
    renderWithProviders(
      <QuickCaptureSheet isOpen={true} onClose={vi.fn()} />
    )

    const input = screen.getByLabelText('Task title and smart tokens')
    fireEvent.change(input, { target: { value: '!high tomorrow 30m' } })

    expect((screen.getByRole('button', { name: 'Add to Tasks' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Add to Today' }) as HTMLButtonElement).disabled).toBe(true)

    // Dismissing !high puts "!high" into title so save becomes enabled
    fireEvent.click(screen.getByLabelText('Remove priority'))
    expect((screen.getByRole('button', { name: 'Add to Tasks' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('P4-3: QuickAddBar chip dismissal, ignore reset, and empty title disable', () => {
  beforeEach(() => {
    mockCreateTaskMutate.mockReset()
    mockCreateAdhocMutate.mockReset()
  })

  it('dismisses chip to keep token text in title, disables save on empty title, and resets ignore on clear', () => {
    renderWithProviders(<QuickAddBar />)

    // Activate bar
    fireEvent.click(screen.getByLabelText('Add a task quickly to today'))
    const input = screen.getByLabelText('New task input')

    // Only tokens -> save button disabled
    fireEvent.change(input, { target: { value: '!high #college' } })
    expect((screen.getByLabelText('Save task') as HTMLButtonElement).disabled).toBe(true)

    // Enter text with priority token, dismiss priority, submit -> saved as adhoc with !high in title
    fireEvent.change(input, { target: { value: 'Review slides !high' } })
    expect((screen.getByLabelText('Save task') as HTMLButtonElement).disabled).toBe(false)

    fireEvent.click(screen.getByLabelText('Remove priority'))
    expect(screen.queryByLabelText('Remove priority')).toBeNull()

    fireEvent.click(screen.getByLabelText('Save task'))
    expect(mockCreateAdhocMutate).toHaveBeenCalledTimes(1)
    expect(mockCreateAdhocMutate.mock.calls[0][0]).toBe('Review slides !high')

    // Clear input -> ignore resets
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.change(input, { target: { value: 'New task !high' } })
    expect(screen.getByLabelText('Remove priority')).toBeDefined()
  })
})
