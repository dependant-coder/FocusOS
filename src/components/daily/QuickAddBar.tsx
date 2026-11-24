import { useState, useRef, useImperativeHandle, forwardRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useCreateAdhocTodo } from '../../hooks/useDailyTodos'
import { useCreateTask } from '../../hooks/useTasks'
import { parseQuickAdd, type QuickAddField } from '../../lib/quickAdd'
import { PRIORITY_CONFIG } from '../../lib/constants'
import { getDateLabel } from '../../lib/dates'
import type { Priority } from '../../types'
import { Plus, ArrowRight, Sparkles, Calendar, Clock, Timer, X } from 'lucide-react'

export interface QuickAddBarHandle {
  focus: () => void
}

export const QuickAddBar = forwardRef<QuickAddBarHandle>(function QuickAddBar(_props, ref) {
  const [text, setText] = useState('')
  const [active, setActive] = useState(false)
  const [ignoredFields, setIgnoredFields] = useState<QuickAddField[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const createAdhoc = useCreateAdhocTodo()
  const createTask = useCreateTask()

  useImperativeHandle(ref, () => ({
    focus: () => {
      setActive(true)
      setTimeout(() => {
        inputRef.current?.focus()
      }, 50)
    },
  }))

  const dismissField = (field: QuickAddField) => {
    setIgnoredFields((prev) => (prev.includes(field) ? prev : [...prev, field]))
  }

  const handleTextChange = (next: string) => {
    setText(next)
    if (!next.trim()) {
      setIgnoredFields([])
    }
  }

  const parsed = parseQuickAdd(text, new Date(), { ignore: ignoredFields })
  const titleToSave = parsed.title.trim()
  const isPending = createAdhoc.isPending || createTask.isPending

  const hasTokens =
    Boolean(parsed.priority) ||
    Boolean(parsed.category) ||
    Boolean(parsed.courseId) ||
    Boolean(parsed.dueDate) ||
    Boolean(parsed.dueTime) ||
    Boolean(parsed.estimateMin)

  function handleSubmit() {
    if (!titleToSave || isPending) return

    if (hasTokens) {
      createTask.mutate(
        {
          title: titleToSave,
          priority: parsed.priority || 'medium',
          category: parsed.category || 'personal',
          due_date: parsed.dueDate || null,
          due_time: parsed.dueTime || null,
          estimate_min: parsed.estimateMin || null,
          description: parsed.courseId ? `Course: #${parsed.courseId}` : null,
          resources_url: null,
          energy_level: null,
          pin_to_today: parsed.toToday,
        },
        {
          onSuccess: () => {
            setText('')
            setIgnoredFields([])
            inputRef.current?.focus()
          },
        }
      )
    } else {
      createAdhoc.mutate(titleToSave, {
        onSuccess: () => {
          setText('')
          setIgnoredFields([])
          inputRef.current?.focus()
        },
      })
    }
  }

  return (
    <div className="w-full">
      <AnimatePresence initial={false}>
        {!active ? (
          <motion.button
            key="placeholder"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            type="button"
            onClick={() => {
              setActive(true)
              setTimeout(() => inputRef.current?.focus(), 50)
            }}
            className="w-full flex items-center gap-3 px-4 py-3 bg-gray-50 dark:bg-gray-800/60 rounded-2xl text-gray-500 dark:text-gray-400 text-base sm:text-sm border border-dashed border-gray-200 dark:border-gray-700 hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            aria-label="Add a task quickly to today"
          >
            <Plus className="w-5 h-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span>Add a task quickly...</span>
          </motion.button>
        ) : (
          <motion.div
            key="input"
            initial={{ scale: 0.98, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.98, opacity: 0 }}
            className="flex flex-col gap-2 px-4 py-2.5 bg-white dark:bg-gray-900 rounded-2xl border border-indigo-400 dark:border-indigo-500 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                autoFocus
                value={text}
                onChange={(e) => handleTextChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleSubmit()
                  }
                  if (e.key === 'Escape') {
                    setActive(false)
                    setText('')
                    setIgnoredFields([])
                  }
                }}
                onBlur={() => {
                  if (!text.trim()) {
                    setActive(false)
                    setIgnoredFields([])
                  }
                }}
                placeholder="What needs to be done? (supports !high, #college, 45m)"
                className="flex-1 text-base sm:text-sm bg-transparent outline-none placeholder-gray-400 dark:placeholder-gray-500 text-gray-900 dark:text-white"
                aria-label="New task input"
              />
              <AnimatePresence>
                {text.trim() && (
                  <motion.button
                    type="button"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    onClick={handleSubmit}
                    disabled={!titleToSave || isPending}
                    aria-label="Save task"
                    className="w-8 h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white flex items-center justify-center shrink-0 transition-colors shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </motion.button>
                )}
              </AnimatePresence>
            </div>

            {/* Dismissible parsed token chips */}
            {hasTokens && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <Sparkles size={11} className="text-indigo-500 shrink-0" />

                {parsed.priority && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 border border-gray-200/80 dark:border-gray-700">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: PRIORITY_CONFIG[parsed.priority as Priority].color }}
                    />
                    <span className="capitalize">{parsed.priority}</span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => dismissField('priority')}
                      className="p-0.5 hover:text-red-500 transition-colors"
                      aria-label="Remove priority"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}

                {parsed.category && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/50">
                    <span>#{parsed.category}</span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => dismissField('category')}
                      className="p-0.5 hover:text-red-500 transition-colors"
                      aria-label="Remove category"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}

                {parsed.courseId && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/50">
                    <span>#{parsed.courseId}</span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => dismissField('course')}
                      className="p-0.5 hover:text-red-500 transition-colors"
                      aria-label="Remove course"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}

                {parsed.dueDate && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/50">
                    <Calendar size={10} className="text-amber-600 dark:text-amber-400" />
                    <span>{getDateLabel(parsed.dueDate) || parsed.dueDate}</span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => dismissField('dueDate')}
                      className="p-0.5 hover:text-red-500 transition-colors"
                      aria-label="Remove due date"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}

                {parsed.dueTime && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
                    <Clock size={10} className="text-gray-500" />
                    <span>{parsed.dueTime.slice(0, 5)}</span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => dismissField('dueTime')}
                      className="p-0.5 hover:text-red-500 transition-colors"
                      aria-label="Remove time"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}

                {parsed.estimateMin && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200/60 dark:border-purple-800/50">
                    <Timer size={10} className="text-purple-500" />
                    <span>
                      {parsed.estimateMin >= 60
                        ? `${Math.floor(parsed.estimateMin / 60)}h ${parsed.estimateMin % 60 ? `${parsed.estimateMin % 60}m` : ''}`
                        : `${parsed.estimateMin}m`}
                    </span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => dismissField('estimate')}
                      className="p-0.5 hover:text-red-500 transition-colors"
                      aria-label="Remove estimate"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
})
