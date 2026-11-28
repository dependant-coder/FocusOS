import { useState, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Check,
  Plus,
  Trash2,
  GripVertical,
  ArrowUp,
  ArrowDown,
  ListChecks,
  CheckCircle2,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import {
  useSubtasks,
  useCreateSubtask,
  useUpdateSubtask,
  useDeleteSubtask,
  useReorderSubtasks,
} from '../../hooks/useSubtasks'
import { showUndo } from '../../lib/undo'
import {
  MAX_SUBTASKS_PER_TASK,
  MAX_SUBTASK_TITLE_LENGTH,
  isSubtaskRecord,
} from '../../lib/taskDepth'
import type { Subtask } from '../../types'

interface SubtaskChecklistProps {
  /** Persisted task ID. When omitted, runs in draft mode using draftTitles/onDraftChange. */
  taskId?: string | null
  /** Whether the parent task is already done (suppresses "Complete the task?" prompt). */
  parentDone?: boolean
  /** Callback invoked ONLY when user explicitly accepts the "Complete the task?" offer. */
  onCompleteParentTask?: () => void
  /** Draft mode state when creating a brand-new task before it has an ID */
  draftTitles?: string[]
  onDraftChange?: (titles: string[]) => void
}

export default function SubtaskChecklist({
  taskId,
  parentDone = false,
  onCompleteParentTask,
  draftTitles = [],
  onDraftChange,
}: SubtaskChecklistProps) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const isPersisted = Boolean(taskId)

  const { data: rawSubtasks } = useSubtasks(isPersisted ? taskId : null)
  const createSubtask = useCreateSubtask()
  const updateSubtask = useUpdateSubtask()
  const deleteSubtask = useDeleteSubtask()
  const reorderSubtasks = useReorderSubtasks()

  const subtasks = useMemo<Subtask[]>(() => {
    if (!Array.isArray(rawSubtasks)) return []
    return rawSubtasks.filter(isSubtaskRecord)
  }, [rawSubtasks])

  const [newTitle, setNewTitle] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null)
  const [showCompleteOffer, setShowCompleteOffer] = useState(false)

  const totalCount = isPersisted ? subtasks.length : draftTitles.length
  const doneCount = isPersisted ? subtasks.filter((s) => s.done).length : 0
  const atLimit = totalCount >= MAX_SUBTASKS_PER_TASK

  // ---------- Persisted Handlers ----------
  const handleAddPersisted = () => {
    const trimmed = newTitle.trim()
    if (!trimmed || !taskId || atLimit) return
    createSubtask.mutate(
      { taskId, title: trimmed },
      {
        onSuccess: () => {
          setNewTitle('')
          setShowCompleteOffer(false)
        },
      }
    )
  }

  const handleTogglePersisted = (subtask: Subtask) => {
    if (!taskId) return
    const nextDone = !subtask.done
    updateSubtask.mutate({
      id: subtask.id,
      taskId,
      updates: { done: nextDone },
    })

    if (nextDone && !parentDone && onCompleteParentTask) {
      const allOthersDone = subtasks.every((s) => (s.id === subtask.id ? true : s.done))
      if (allOthersDone && subtasks.length > 0) {
        setShowCompleteOffer(true)
      }
    } else if (!nextDone) {
      setShowCompleteOffer(false)
    }
  }

  const startInlineEdit = (id: string, currentTitle: string) => {
    setEditingId(id)
    setEditingText(currentTitle)
  }

  const commitInlineEdit = (id: string, originalTitle: string) => {
    const trimmed = editingText.trim()
    setEditingId(null)
    if (!trimmed || trimmed === originalTitle) return

    if (isPersisted && taskId) {
      updateSubtask.mutate({
        id,
        taskId,
        updates: { title: trimmed },
      })
    } else if (onDraftChange) {
      const idx = Number(id.replace('draft-', ''))
      if (Number.isInteger(idx) && idx >= 0 && idx < draftTitles.length) {
        const next = [...draftTitles]
        next[idx] = trimmed
        onDraftChange(next)
      }
    }
  }

  const handleDeletePersisted = (subtask: Subtask) => {
    if (!taskId) return
    const key = ['subtasks', user?.id, taskId]
    qc.setQueryData<Subtask[]>(key, (old) =>
      Array.isArray(old) ? old.filter((s) => s.id !== subtask.id) : []
    )
    setShowCompleteOffer(false)

    showUndo({
      message: `Deleted "${subtask.title}"`,
      onUndo: () => {
        qc.setQueryData<Subtask[]>(key, (old) => {
          const list = Array.isArray(old) ? old : []
          if (list.some((s) => s.id === subtask.id)) return list
          return [...list, subtask].sort((a, b) => a.sort_order - b.sort_order)
        })
      },
      onCommit: () => {
        deleteSubtask.mutate({ id: subtask.id, taskId })
      },
      ms: 5000,
    })
  }

  const movePersistedItem = (fromIdx: number, toIdx: number) => {
    if (!taskId) return
    if (toIdx < 0 || toIdx >= subtasks.length || fromIdx === toIdx) return
    const next = [...subtasks]
    const [moved] = next.splice(fromIdx, 1)
    next.splice(toIdx, 0, moved)
    reorderSubtasks.mutate({
      taskId,
      ordered: next.map((s, idx) => ({ id: s.id, sort_order: idx })),
    })
  }

  // ---------- Draft Handlers ----------
  const handleAddDraft = () => {
    const trimmed = newTitle.trim()
    if (!trimmed || atLimit || !onDraftChange) return
    onDraftChange([...draftTitles, trimmed])
    setNewTitle('')
  }

  const handleDeleteDraft = (idx: number) => {
    if (!onDraftChange) return
    const removedTitle = draftTitles[idx]
    const next = draftTitles.filter((_, i) => i !== idx)
    onDraftChange(next)
    showUndo({
      message: `Deleted "${removedTitle}"`,
      onUndo: () => {
        const restored = [...next]
        restored.splice(idx, 0, removedTitle)
        onDraftChange(restored)
      },
      onCommit: () => {},
      ms: 4000,
    })
  }

  const moveDraftItem = (fromIdx: number, toIdx: number) => {
    if (!onDraftChange) return
    if (toIdx < 0 || toIdx >= draftTitles.length || fromIdx === toIdx) return
    const next = [...draftTitles]
    const [moved] = next.splice(fromIdx, 1)
    next.splice(toIdx, 0, moved)
    onDraftChange(next)
  }

  const handleAdd = () => {
    if (isPersisted) {
      handleAddPersisted()
    } else {
      handleAddDraft()
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
          <ListChecks size={13} />
          <span>Subtasks</span>
        </label>
        {totalCount > 0 && (
          <span
            data-testid="subtask-progress"
            className="text-xs font-semibold text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-full"
          >
            {isPersisted ? `${doneCount}/${totalCount}` : `${totalCount}`}
          </span>
        )}
      </div>

      {/* Checklist items */}
      {isPersisted && subtasks.length > 0 && (
        <ul className="space-y-1.5" aria-label="Subtasks list">
          {subtasks.map((subtask, idx) => {
            const isEditing = editingId === subtask.id
            return (
              <li
                key={subtask.id}
                draggable={!isEditing}
                onDragStart={() => setDraggedIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedIdx !== null) {
                    movePersistedItem(draggedIdx, idx)
                  }
                  setDraggedIdx(null)
                }}
                onDragEnd={() => setDraggedIdx(null)}
                onKeyDown={(e) => {
                  if (isEditing) return
                  if (e.altKey && e.key === 'ArrowUp') {
                    e.preventDefault()
                    movePersistedItem(idx, idx - 1)
                  } else if (e.altKey && e.key === 'ArrowDown') {
                    e.preventDefault()
                    movePersistedItem(idx, idx + 1)
                  }
                }}
                className={`flex items-center gap-2 p-2 rounded-xl border transition-colors ${
                  draggedIdx === idx
                    ? 'border-indigo-400 bg-indigo-50/40 dark:bg-indigo-950/30 opacity-70'
                    : 'border-gray-200/70 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/60'
                }`}
              >
                <span
                  className="text-gray-300 dark:text-gray-600 cursor-grab active:cursor-grabbing shrink-0"
                  aria-hidden="true"
                >
                  <GripVertical size={14} />
                </span>

                <button
                  type="button"
                  role="checkbox"
                  aria-checked={subtask.done}
                  aria-label={`Mark subtask "${subtask.title}" ${subtask.done ? 'incomplete' : 'complete'}`}
                  onClick={() => handleTogglePersisted(subtask)}
                  className={`w-4.5 h-4.5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    subtask.done
                      ? 'bg-emerald-500 border-emerald-500 text-white'
                      : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 hover:border-emerald-500'
                  }`}
                >
                  {subtask.done && <Check size={11} strokeWidth={3} />}
                </button>

                {isEditing ? (
                  <input
                    type="text"
                    value={editingText}
                    maxLength={MAX_SUBTASK_TITLE_LENGTH}
                    autoFocus
                    aria-label="Edit subtask title"
                    onChange={(e) => setEditingText(e.target.value)}
                    onBlur={() => commitInlineEdit(subtask.id, subtask.title)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        e.stopPropagation()
                        commitInlineEdit(subtask.id, subtask.title)
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        setEditingId(null)
                      }
                    }}
                    className="flex-1 min-w-0 text-xs bg-white dark:bg-gray-900 border border-indigo-400 rounded-lg px-2 py-1 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => startInlineEdit(subtask.id, subtask.title)}
                    className={`flex-1 min-w-0 text-left text-xs truncate py-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      subtask.done
                        ? 'line-through text-gray-400 dark:text-gray-500'
                        : 'text-gray-800 dark:text-gray-200 hover:text-indigo-600 dark:hover:text-indigo-400'
                    }`}
                    title="Click to edit"
                  >
                    {subtask.title}
                  </button>
                )}

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => movePersistedItem(idx, idx - 1)}
                    aria-label={`Move "${subtask.title}" up`}
                    className="p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 disabled:opacity-30 transition-colors"
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === subtasks.length - 1}
                    onClick={() => movePersistedItem(idx, idx + 1)}
                    aria-label={`Move "${subtask.title}" down`}
                    className="p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 disabled:opacity-30 transition-colors"
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePersisted(subtask)}
                    aria-label={`Delete subtask "${subtask.title}"`}
                    className="p-1 rounded-md text-gray-400 hover:text-red-500 transition-colors"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {/* Draft mode items (for creating new tasks) */}
      {!isPersisted && draftTitles.length > 0 && (
        <ul className="space-y-1.5" aria-label="Draft subtasks list">
          {draftTitles.map((draftTitle, idx) => {
            const draftKey = `draft-${idx}`
            const isEditing = editingId === draftKey
            return (
              <li
                key={draftKey}
                draggable={!isEditing}
                onDragStart={() => setDraggedIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedIdx !== null) {
                    moveDraftItem(draggedIdx, idx)
                  }
                  setDraggedIdx(null)
                }}
                onDragEnd={() => setDraggedIdx(null)}
                className="flex items-center gap-2 p-2 rounded-xl border border-gray-200/70 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/60"
              >
                <span className="text-gray-300 dark:text-gray-600 cursor-grab shrink-0" aria-hidden="true">
                  <GripVertical size={14} />
                </span>

                {isEditing ? (
                  <input
                    type="text"
                    value={editingText}
                    maxLength={MAX_SUBTASK_TITLE_LENGTH}
                    autoFocus
                    aria-label="Edit draft subtask title"
                    onChange={(e) => setEditingText(e.target.value)}
                    onBlur={() => commitInlineEdit(draftKey, draftTitle)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        e.stopPropagation()
                        commitInlineEdit(draftKey, draftTitle)
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        setEditingId(null)
                      }
                    }}
                    className="flex-1 min-w-0 text-xs bg-white dark:bg-gray-900 border border-indigo-400 rounded-lg px-2 py-1 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => startInlineEdit(draftKey, draftTitle)}
                    className="flex-1 min-w-0 text-left text-xs text-gray-800 dark:text-gray-200 truncate py-0.5"
                  >
                    {draftTitle}
                  </button>
                )}

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveDraftItem(idx, idx - 1)}
                    aria-label={`Move "${draftTitle}" up`}
                    className="p-1 rounded-md text-gray-400 hover:text-gray-600 disabled:opacity-30"
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === draftTitles.length - 1}
                    onClick={() => moveDraftItem(idx, idx + 1)}
                    aria-label={`Move "${draftTitle}" down`}
                    className="p-1 rounded-md text-gray-400 hover:text-gray-600 disabled:opacity-30"
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteDraft(idx)}
                    aria-label={`Delete subtask "${draftTitle}"`}
                    className="p-1 rounded-md text-gray-400 hover:text-red-500"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {/* Offer to complete parent task when the last subtask is checked (never auto-complete) */}
      {showCompleteOffer && !parentDone && onCompleteParentTask && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/50 text-xs"
        >
          <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-200 font-medium">
            <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Complete the task?</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowCompleteOffer(false)
                onCompleteParentTask()
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors"
            >
              Complete task
            </button>
            <button
              type="button"
              onClick={() => setShowCompleteOffer(false)}
              className="px-2 py-1 rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 font-medium transition-colors"
            >
              Not now
            </button>
          </div>
        </div>
      )}

      {/* Add subtask row */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={newTitle}
          maxLength={MAX_SUBTASK_TITLE_LENGTH}
          disabled={atLimit}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              e.stopPropagation()
              handleAdd()
            }
          }}
          placeholder={
            atLimit
              ? `Limit reached (${MAX_SUBTASKS_PER_TASK} subtasks max)`
              : 'Add a subtask...'
          }
          aria-label="Add a subtask"
          className="flex-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-1.5 text-xs text-gray-900 dark:text-white placeholder:text-gray-400 focus:ring-2 focus:ring-indigo-500 focus:border-transparent disabled:opacity-60"
        />
        <button
          type="button"
          disabled={!newTitle.trim() || atLimit || createSubtask.isPending}
          onClick={handleAdd}
          aria-label="Add subtask"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-gray-700 dark:text-gray-200 hover:text-indigo-600 dark:hover:text-indigo-400 text-xs font-semibold border border-gray-200 dark:border-gray-700 disabled:opacity-40 transition-colors"
        >
          <Plus size={13} />
          <span>Add</span>
        </button>
      </div>
    </div>
  )
}
