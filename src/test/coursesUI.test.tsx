import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import QuickCaptureSheet from '../components/tasks/QuickCaptureSheet'
import CourseFormModal from '../components/courses/CourseFormModal'
import SlotFormModal from '../components/courses/SlotFormModal'
import DeleteCourseModal from '../components/courses/DeleteCourseModal'
import TodaysClassesStrip from '../components/courses/TodaysClassesStrip'
import type { Course, TimetableSlot } from '../types'

const mockCreateTaskMutate = vi.fn()
const mockCreateAdhocMutate = vi.fn()

const mockCourses: Course[] = [
  {
    id: 'course-cs101',
    user_id: 'u1',
    name: 'Data Structures & Algorithms',
    code: 'CS101',
    color: '#6366f1',
    instructor: 'Prof. Lin',
    archived: false,
    created_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'course-old',
    user_id: 'u1',
    name: 'Legacy Course',
    code: 'OLD101',
    color: '#10b981',
    instructor: null,
    archived: true,
    created_at: '2025-01-01T00:00:00Z',
  },
]

vi.mock('../hooks/useTasks', () => ({
  useCreateTask: () => ({ mutate: mockCreateTaskMutate, isPending: false }),
}))

vi.mock('../hooks/useDailyTodos', () => ({
  useCreateAdhocTodo: () => ({ mutate: mockCreateAdhocMutate, isPending: false }),
}))

vi.mock('../hooks/useCourses', () => ({
  useCourses: () => ({ data: mockCourses, isLoading: false }),
}))

describe('P4-4 UI & integration tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('QuickCaptureSheet resolves #cs101 into tasks.course_id and stops writing "Course: #X" to description', () => {
    render(
      <MemoryRouter>
        <QuickCaptureSheet isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>
    )

    const input = screen.getByLabelText('Task title and smart tokens')
    fireEvent.change(input, { target: { value: 'Read chapter 4 #cs101' } })

    const addToTasksBtn = screen.getByRole('button', { name: /Add to Tasks/i })
    fireEvent.click(addToTasksBtn)

    expect(mockCreateTaskMutate).toHaveBeenCalledTimes(1)
    const payload = mockCreateTaskMutate.mock.calls[0][0]
    expect(payload.title).toBe('Read chapter 4')
    expect(payload.course_id).toBe('course-cs101')
    expect(payload.description).toBeNull()
  })

  it('QuickCaptureSheet keeps unmatched or archived #CODE in title and leaves course_id null', () => {
    render(
      <MemoryRouter>
        <QuickCaptureSheet isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>
    )

    const input = screen.getByLabelText('Task title and smart tokens')
    fireEvent.change(input, { target: { value: 'Review #OLD101 notes #123' } })

    const addToTasksBtn = screen.getByRole('button', { name: /Add to Tasks/i })
    fireEvent.click(addToTasksBtn)

    expect(mockCreateTaskMutate).toHaveBeenCalledTimes(1)
    const payload = mockCreateTaskMutate.mock.calls[0][0]
    expect(payload.title).toBe('Review #OLD101 notes #123')
    expect(payload.course_id).toBeNull()
    expect(payload.description).toBeNull()
  })

  it('CourseFormModal rejects invalid hex colour and submits valid #rrggbb', () => {
    const onSubmit = vi.fn()
    render(
      <CourseFormModal open={true} onClose={vi.fn()} onSubmit={onSubmit} />
    )

    fireEvent.change(screen.getByLabelText(/Course name/i), {
      target: { value: 'Operating Systems' },
    })
    fireEvent.change(screen.getByLabelText(/Course code/i), {
      target: { value: 'cs301' },
    })
    fireEvent.change(screen.getByLabelText(/Course colour/i), {
      target: { value: '#123' },
    })

    fireEvent.click(screen.getByRole('button', { name: /Create course/i }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/6-digit hex/i)

    fireEvent.change(screen.getByLabelText(/Course colour/i), {
      target: { value: '#10b981' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Create course/i }))

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Operating Systems',
      code: 'CS301',
      color: '#10b981',
      instructor: null,
    })
  })

  it('SlotFormModal rejects end_time <= start_time and submits valid range', () => {
    const onSubmit = vi.fn()
    render(
      <SlotFormModal open={true} onClose={vi.fn()} onSubmit={onSubmit} />
    )

    fireEvent.change(screen.getByLabelText(/Start time/i), {
      target: { value: '14:00' },
    })
    fireEvent.change(screen.getByLabelText(/End time/i), {
      target: { value: '13:00' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Add slot/i }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/after start time/i)

    fireEvent.change(screen.getByLabelText(/End time/i), {
      target: { value: '15:30' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Add slot/i }))

    expect(onSubmit).toHaveBeenCalledWith({
      weekday: 1,
      start_time: '14:00',
      end_time: '15:30',
      location: null,
    })
  })

  it('DeleteCourseModal states tasks and exams are kept but unlinked without window.confirm', () => {
    const confirmSpy = vi.spyOn(window, 'confirm')
    const onConfirmDelete = vi.fn()

    render(
      <DeleteCourseModal
        course={mockCourses[0]}
        open={true}
        onClose={vi.fn()}
        onArchiveInstead={vi.fn()}
        onConfirmDelete={onConfirmDelete}
      />
    )

    expect(screen.getByText(/tasks and exams are kept, but unlinked/i)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: /Delete course/i }))
    expect(onConfirmDelete).toHaveBeenCalledTimes(1)
    expect(confirmSpy).not.toHaveBeenCalled()
    confirmSpy.mockRestore()
  })

  it('TodaysClassesStrip renders active classes for the current local weekday and hides when empty', () => {
    const slots: TimetableSlot[] = [
      {
        id: 'slot-sun',
        user_id: 'u1',
        course_id: 'course-cs101',
        weekday: 0,
        start_time: '10:00:00',
        end_time: '11:30:00',
        location: 'Room 204',
      },
    ]

    // 2026-05-10 is Sunday (weekday 0)
    const { rerender } = render(
      <MemoryRouter>
        <TodaysClassesStrip
          slots={slots}
          courses={mockCourses}
          now={new Date(2026, 4, 10, 9, 0, 0)}
        />
      </MemoryRouter>
    )

    expect(screen.getByText(/Today's Classes \(1\)/i)).toBeDefined()
    expect(screen.getByText('CS101')).toBeDefined()
    expect(screen.getByText('Room 204')).toBeDefined()

    // 2026-05-11 is Monday (weekday 1) -> no classes
    rerender(
      <MemoryRouter>
        <TodaysClassesStrip
          slots={slots}
          courses={mockCourses}
          now={new Date(2026, 4, 11, 9, 0, 0)}
        />
      </MemoryRouter>
    )

    expect(screen.queryByText(/Today's Classes/i)).toBeNull()
  })
})
