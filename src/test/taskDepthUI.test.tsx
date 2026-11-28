import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import toast, { Toaster } from 'react-hot-toast'
import TaskForm from '../components/tasks/TaskForm'
import SubtaskChecklist from '../components/tasks/SubtaskChecklist'
import Daily from '../pages/Daily'
import Settings from '../pages/Settings'
import { executeCompleteTaskRpc, showRecurringNextToast } from '../lib/recurringToast'
import { supabase } from '../lib/supabase'
import { formatShortDate } from '../lib/dates'
import type { DailyTodoWithTask, Subtask } from '../types'

// Polyfill matchMedia in jsdom for react-hot-toast <Toaster />
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

// Synchronous framer-motion mock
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
      drag,
      dragConstraints,
      dragSnapToOrigin,
      dragElastic,
      dragListener,
      ...rest
    } = props
    void initial
    void animate
    void exit
    void transition
    void whileTap
    void whileHover
    void layout
    void drag
    void dragConstraints
    void dragSnapToOrigin
    void dragElastic
    void dragListener
    return rest
  }
  const cache = new Map<
    string,
    React.ForwardRefExoticComponent<Record<string, unknown> & React.RefAttributes<unknown>>
  >()
  return {
    ...actual,
    AnimatePresence: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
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
    user: { id: 'user-p45', email: 'student@example.com' },
    signOut: vi.fn(),
  }),
}))

// Mock undo
const mockShowUndo = vi.fn()
vi.mock('../lib/undo', () => ({
  showUndo: (opts: unknown) => mockShowUndo(opts),
}))

// Controllable mock data for subtasks, daily todos, and profile
let mockSubtasksData: Subtask[] = []
const mockUpdateSubtaskMutate = vi.fn()
const mockCreateSubtaskMutate = vi.fn()
const mockDeleteSubtaskMutate = vi.fn()
const mockReorderSubtasksMutate = vi.fn()

vi.mock('../hooks/useSubtasks', () => ({
  useSubtasks: () => ({ data: mockSubtasksData, isLoading: false }),
  useSubtaskCounts: () => ({ data: {}, isLoading: false }),
  useCreateSubtask: () => ({ mutate: mockCreateSubtaskMutate, isPending: false }),
  useUpdateSubtask: () => ({ mutate: mockUpdateSubtaskMutate, isPending: false }),
  useDeleteSubtask: () => ({ mutate: mockDeleteSubtaskMutate, isPending: false }),
  useReorderSubtasks: () => ({ mutate: mockReorderSubtasksMutate, isPending: false }),
}))

let mockDailyTodosData: DailyTodoWithTask[] = []
vi.mock('../hooks/useDailyTodos', () => ({
  useDailyTodos: () => ({ data: mockDailyTodosData, isLoading: false }),
  useToggleDailyTodo: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteDailyTodo: () => ({ mutate: vi.fn(), isPending: false }),
  useToggleMustDo: () => ({ mutate: vi.fn(), isPending: false }),
  useMoveTodoDate: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateAdhocTodo: () => ({ mutate: vi.fn(), isPending: false }),
}))

let mockDailyCapacity: number | null = null
vi.mock('../hooks/useDailyCapacity', () => ({
  useDailyCapacity: () => mockDailyCapacity,
}))

vi.mock('../hooks/useCourses', () => ({
  useCourses: () => ({ data: [], isLoading: false }),
  useTimetableSlots: () => ({ data: [], isLoading: false }),
}))

vi.mock('../hooks/useTasks', () => ({
  useTasks: () => ({ data: [], isLoading: false }),
  useCreateTask: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateTask: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteTask: () => ({ mutate: vi.fn(), isPending: false }),
  useToggleTaskComplete: () => ({ mutate: vi.fn(), isPending: false }),
  useCompleteTask: () => ({ mutate: vi.fn(), isPending: false }),
}))

const mockUpdateProfileMutate = vi.fn()
let mockProfileData: Record<string, unknown> = {
  id: 'user-p45',
  name: 'Alex',
  timezone: 'UTC',
  notif_on: false,
  notif_time: '08:00:00',
  weekly_reminder_on: true,
  weekly_reminder_time: '18:00:00',
  weekly_reminder_day: 0,
  habit_grace_days: 1,
  daily_capacity_min: null,
}

vi.mock('../hooks/useSettings', () => ({
  useProfile: () => ({ data: mockProfileData, isLoading: false }),
  useUpdateProfile: () => ({ mutate: mockUpdateProfileMutate, isPending: false }),
  useExportData: () => ({ mutate: vi.fn(), isPending: false }),
  useExportCsv: () => ({ mutate: vi.fn(), isPending: false }),
}))

function renderWithProviders(ui: React.ReactElement, qc?: QueryClient) {
  const client =
    qc ??
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        {ui}
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

function makeDailyTodo(overrides: Partial<DailyTodoWithTask> = {}): DailyTodoWithTask {
  return {
    id: 'todo-1',
    user_id: 'user-p45',
    task_id: 'task-1',
    habit_id: null,
    title: 'Write lab report',
    type: 'due_today',
    category: 'college',
    priority: 'high',
    done: false,
    must_do: false,
    carry_over: false,
    carry_count: 0,
    date: '2026-05-15',
    created_at: '2026-05-15T08:00:00Z',
    tasks: {
      description: null,
      resources_url: null,
      estimate_min: 90,
      due_time: null,
      course_id: null,
      status: 'not_started',
      due_date: '2026-05-15',
      recurrence_rule: null,
      recurrence_until: null,
    },
    ...overrides,
  }
}

describe('P4-5 UI & integration tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    toast.remove()
    mockSubtasksData = []
    mockDailyTodosData = []
    mockDailyCapacity = null
    mockProfileData = { ...mockProfileData, daily_capacity_min: null }
  })

  describe('TaskForm Repeat control & validation', () => {
    it('disables Repeat until due_date is set, validates invalid inputs, and submits exact DB grammar', () => {
      const onSubmit = vi.fn()
      renderWithProviders(<TaskForm onSubmit={onSubmit} onCancel={vi.fn()} />)

      const titleInput = screen.getByPlaceholderText('What needs to be done?')
      fireEvent.change(titleInput, { target: { value: 'Weekly review' } })

      const repeatSelect = screen.getByLabelText('Repeat') as HTMLSelectElement
      expect(repeatSelect.disabled).toBe(true)
      expect(screen.getByText(/Set a due date first to enable repeat/i)).toBeDefined()

      // Set due date -> unlocks Repeat
      const dueDateInput = screen.getByLabelText('Due date')
      fireEvent.change(dueDateInput, { target: { value: '2026-05-18' } })
      expect(repeatSelect.disabled).toBe(false)

      // Choose Weekly, deselect default Mon -> submit should fail validation
      fireEvent.change(repeatSelect, { target: { value: 'weekly' } })
      fireEvent.click(screen.getByRole('button', { name: 'Mon' }))
      fireEvent.click(screen.getByRole('button', { name: 'Create Task' }))
      expect(onSubmit).not.toHaveBeenCalled()
      expect(screen.getByRole('alert').textContent).toMatch(/Pick at least one day/i)

      // Select Mon + Wed and an invalid until date (< due_date) -> blocked
      fireEvent.click(screen.getByRole('button', { name: 'Mon' }))
      fireEvent.click(screen.getByRole('button', { name: 'Wed' }))
      const untilInput = screen.getByLabelText(/Until/i)
      fireEvent.change(untilInput, { target: { value: '2026-05-10' } })
      const form = titleInput.closest('form')!
      fireEvent.submit(form)
      expect(onSubmit).not.toHaveBeenCalled()
      expect(screen.getByRole('alert').textContent).toMatch(/on or after the due date/i)

      // Fix until date -> submits exact DB grammar `weekly:mon,wed`
      fireEvent.change(untilInput, { target: { value: '2026-06-30' } })
      fireEvent.submit(form)
      expect(onSubmit).toHaveBeenCalledTimes(1)
      expect(onSubmit.mock.calls[0][0]).toMatchObject({
        title: 'Weekly review',
        due_date: '2026-05-18',
        recurrence_rule: 'weekly:mon,wed',
        recurrence_until: '2026-06-30',
      })
    })

    it('rejects out-of-range monthly day and accepts valid monthly:15', () => {
      const onSubmit = vi.fn()
      renderWithProviders(<TaskForm onSubmit={onSubmit} onCancel={vi.fn()} />)

      const titleInput = screen.getByPlaceholderText('What needs to be done?')
      fireEvent.change(titleInput, { target: { value: 'Pay rent' } })
      fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-05-15' } })
      fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'monthly' } })

      const monthDayInput = screen.getByLabelText('On day')
      fireEvent.change(monthDayInput, { target: { value: '35' } })
      const form = titleInput.closest('form')!
      fireEvent.submit(form)
      expect(onSubmit).not.toHaveBeenCalled()
      expect(screen.getByRole('alert').textContent).toMatch(/between 1 and 31/i)

      fireEvent.change(monthDayInput, { target: { value: '15' } })
      fireEvent.submit(form)
      expect(onSubmit).toHaveBeenCalledTimes(1)
      expect(onSubmit.mock.calls[0][0].recurrence_rule).toBe('monthly:15')
    })
  })

  describe('SubtaskChecklist progress, completion offer (never auto-completes), and Undo delete', () => {
    it('shows n/m progress, offers "Complete the task?" on last subtask without auto-completing, and uses showUndo on delete', () => {
      mockSubtasksData = [
        {
          id: 'sub-1',
          user_id: 'user-p45',
          task_id: 'task-parent',
          title: 'Outline sections',
          done: true,
          sort_order: 0,
          created_at: '2026-05-10T09:00:00Z',
        },
        {
          id: 'sub-2',
          user_id: 'user-p45',
          task_id: 'task-parent',
          title: 'Proofread final draft',
          done: false,
          sort_order: 1,
          created_at: '2026-05-10T09:05:00Z',
        },
      ]

      const onCompleteParentTask = vi.fn()
      const confirmSpy = vi.spyOn(window, 'confirm')

      renderWithProviders(
        <SubtaskChecklist
          taskId="task-parent"
          parentDone={false}
          onCompleteParentTask={onCompleteParentTask}
        />
      )

      // Progress badge shows 1/2
      expect(screen.getByTestId('subtask-progress').textContent).toBe('1/2')

      // Checking the last unchecked subtask does NOT auto-complete parent task
      const checkbox = screen.getByRole('checkbox', {
        name: /Mark subtask "Proofread final draft" complete/i,
      })
      fireEvent.click(checkbox)

      expect(mockUpdateSubtaskMutate).toHaveBeenCalledWith({
        id: 'sub-2',
        taskId: 'task-parent',
        updates: { done: true },
      })
      expect(onCompleteParentTask).not.toHaveBeenCalled()
      expect(screen.getByText('Complete the task?')).toBeDefined()

      // Explicitly clicking "Complete task" invokes onCompleteParentTask
      fireEvent.click(screen.getByRole('button', { name: 'Complete task' }))
      expect(onCompleteParentTask).toHaveBeenCalledTimes(1)

      // Deleting a subtask calls showUndo and never calls window.confirm
      fireEvent.click(screen.getByLabelText('Delete subtask "Outline sections"'))
      expect(confirmSpy).not.toHaveBeenCalled()
      expect(mockShowUndo).toHaveBeenCalledTimes(1)
      confirmSpy.mockRestore()
    })
  })

  describe('Recurring task completion via complete_task RPC & Undo toast', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('calls complete_task RPC, shows "Next: <date>" toast, and Undo deletes spawned task & reopens original', async () => {
      const nextDueDate = '2026-05-22'
      const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValue({
        data: 'task-spawned-2',
        error: null,
      } as never)

      const deleteEqSpy = vi.fn().mockResolvedValue({ error: null })
      const updateTaskEqSpy = vi.fn().mockResolvedValue({ error: null })
      const todoUpdateUserEqSpy = vi.fn().mockResolvedValue({ error: null })
      const todoUpdateDateEqSpy = vi.fn().mockReturnValue({ eq: todoUpdateUserEqSpy })
      const todoUpdateTaskEqSpy = vi.fn().mockReturnValue({ eq: todoUpdateDateEqSpy })

      const fromSpy = vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
        if (table === 'tasks') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { due_date: nextDueDate },
                  error: null,
                }),
              }),
            }),
            delete: () => ({
              eq: deleteEqSpy,
            }),
            update: (payload: unknown) => {
              return {
                eq: (col: string, val: string) => updateTaskEqSpy(payload, col, val),
              }
            },
          } as never
        }
        if (table === 'daily_todos') {
          return {
            update: (payload: unknown) => ({
              eq: (col: string, val: string) => todoUpdateTaskEqSpy(payload, col, val),
            }),
          } as never
        }
        return {} as never
      })

      const qc = new QueryClient()
      const invalidateSpy = vi.spyOn(qc, 'invalidateQueries')

      renderWithProviders(<div />, qc)

      const res = await executeCompleteTaskRpc('task-orig-1')
      expect(rpcSpy).toHaveBeenCalledWith('complete_task', { p_task_id: 'task-orig-1' })
      expect(res).toEqual({ newTaskId: 'task-spawned-2', nextDueDate })

      act(() => {
        showRecurringNextToast(qc, {
          originalTaskId: 'task-orig-1',
          newTaskId: res.newTaskId!,
          nextDueDate: res.nextDueDate,
          userId: 'user-p45',
          date: '2026-05-15',
        })
      })

      const expectedLabel = `Next: ${formatShortDate(nextDueDate)}`
      await waitFor(() => {
        expect(screen.getByText(expectedLabel)).toBeDefined()
      })

      // Click Undo
      const undoBtn = screen.getByRole('button', { name: `Undo: ${expectedLabel}` })
      fireEvent.click(undoBtn)

      await waitFor(() => {
        expect(deleteEqSpy).toHaveBeenCalledWith('id', 'task-spawned-2')
        expect(updateTaskEqSpy).toHaveBeenCalledWith(
          { status: 'not_started', completed_at: null },
          'id',
          'task-orig-1'
        )
        expect(todoUpdateTaskEqSpy).toHaveBeenCalledWith({ done: false }, 'task_id', 'task-orig-1')
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['tasks'] })
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['daily_todos'] })
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['subtasks'] })
      })

      fromSpy.mockRestore()
    })
  })

  describe('Daily planned estimate & gentle dismissible capacity warning', () => {
    it('shows "≈ 3h 20m planned" in header and hides warning when planned <= capacity', () => {
      mockDailyTodosData = [
        makeDailyTodo({ id: 't1', title: 'Task A', done: false, tasks: { ...makeDailyTodo().tasks!, estimate_min: 120 } }),
        makeDailyTodo({ id: 't2', title: 'Task B', done: false, tasks: { ...makeDailyTodo().tasks!, estimate_min: 80 } }),
        makeDailyTodo({ id: 't3', title: 'Task Done', done: true, tasks: { ...makeDailyTodo().tasks!, estimate_min: 60 } }),
      ]
      mockDailyCapacity = 240 // 4h > 3h 20m

      renderWithProviders(<Daily />)

      expect(screen.getByTestId('daily-planned-time').textContent).toContain('≈ 3h 20m planned')
      expect(screen.queryByTestId('daily-capacity-warning')).toBeNull()
    })

    it('shows gentle warning when planned > capacity and dismisses it on click', () => {
      mockDailyTodosData = [
        makeDailyTodo({ id: 't1', title: 'Task A', done: false, tasks: { ...makeDailyTodo().tasks!, estimate_min: 120 } }),
        makeDailyTodo({ id: 't2', title: 'Task B', done: false, tasks: { ...makeDailyTodo().tasks!, estimate_min: 80 } }),
      ]
      mockDailyCapacity = 180 // 3h < 3h 20m

      renderWithProviders(<Daily />)

      expect(screen.getByTestId('daily-capacity-warning')).toBeDefined()
      expect(screen.getByText('Today looks full. Consider moving something.')).toBeDefined()

      fireEvent.click(screen.getByLabelText('Dismiss capacity warning'))
      expect(screen.queryByTestId('daily-capacity-warning')).toBeNull()
    })
  })

  describe('Settings Daily capacity control', () => {
    beforeEach(() => {
      vi.useFakeTimers()
      mockUpdateProfileMutate.mockReset()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('rejects values below 30m and debounces valid capacity to profiles.daily_capacity_min', () => {
      mockUpdateProfileMutate.mockImplementation((_updates, opts) => {
        opts?.onSuccess?.()
      })

      renderWithProviders(<Settings />)

      const hoursInput = screen.getByLabelText('Daily capacity hours')
      const minsInput = screen.getByLabelText('Daily capacity minutes')

      // Invalid: 15 minutes (< 30 min)
      fireEvent.change(hoursInput, { target: { value: '0' } })
      fireEvent.change(minsInput, { target: { value: '15' } })

      act(() => {
        vi.advanceTimersByTime(500)
      })
      expect(mockUpdateProfileMutate).not.toHaveBeenCalled()
      expect(screen.getByRole('alert').textContent).toMatch(/between 30 minutes and 16 hours/i)

      // Valid: 4h 30m = 270 min
      fireEvent.change(hoursInput, { target: { value: '4' } })
      fireEvent.change(minsInput, { target: { value: '30' } })

      expect(mockUpdateProfileMutate).not.toHaveBeenCalled()
      act(() => {
        vi.advanceTimersByTime(450)
      })

      expect(mockUpdateProfileMutate).toHaveBeenCalledTimes(1)
      expect(mockUpdateProfileMutate).toHaveBeenCalledWith(
        { daily_capacity_min: 270 },
        expect.objectContaining({ onSuccess: expect.any(Function) })
      )
      expect(screen.getByText('Saved')).toBeDefined()
    })
  })
})
