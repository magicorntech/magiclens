import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { sameSortSpecs, toSortSpecs, type SortSpec } from '../utils/tableSort'

/** Tables remembered at most; the ones touched longest ago go first. */
const MAX_TABLES = 300

interface TableSortState {
  /** Sort levels per table, keyed by {@link tableSortKey}. Absent = never touched (defaults apply). */
  byTable: Record<string, SortSpec[]>
  /** The search typed above a table. Kept for the session only. */
  searchByTable: Record<string, string>
  setSpecs: (key: string, specs: SortSpec[]) => void
  setSearch: (key: string, search: string) => void
  /** Drop everything remembered for one scope (a cluster that was removed). */
  forgetScope: (scope: string) => void
}

const SEPARATOR = '::'

/** A table's key: the scope it belongs to (a cluster id) and its own table key. */
export function tableSortKey(scope: string, tableKey: string): string {
  return `${scope}${SEPARATOR}${tableKey}`
}

type PersistedTableSort = { byTable: Record<string, SortSpec[]> }

export function sanitizeTableSort(persisted: unknown): PersistedTableSort {
  const raw = (persisted ?? {}) as { byTable?: unknown }
  const byTable: Record<string, SortSpec[]> = {}
  if (raw.byTable !== null && typeof raw.byTable === 'object') {
    for (const [key, value] of Object.entries(raw.byTable as Record<string, unknown>).slice(-MAX_TABLES)) {
      byTable[key] = toSortSpecs(value)
    }
  }
  return { byTable }
}

function withoutScope<T>(map: Record<string, T>, scope: string): Record<string, T> {
  const prefix = `${scope}${SEPARATOR}`
  return Object.fromEntries(Object.entries(map).filter(([key]) => !key.startsWith(prefix)))
}

export const useTableSortStore = create<TableSortState>()(
  persist(
    (set) => ({
      byTable: {},
      searchByTable: {},
      setSpecs: (key, specs) =>
        set((state) => {
          const current = state.byTable[key]
          if (current && sameSortSpecs(current, specs)) return state
          // Re-inserted at the end, so the oldest entries are the first to fall off the cap.
          const { [key]: _previous, ...rest } = state.byTable
          const entries = Object.entries({ ...rest, [key]: toSortSpecs(specs) })
          return { byTable: Object.fromEntries(entries.slice(-MAX_TABLES)) }
        }),
      setSearch: (key, search) =>
        set((state) => {
          if ((state.searchByTable[key] ?? '') === search) return state
          const { [key]: _previous, ...rest } = state.searchByTable
          return { searchByTable: search ? { ...rest, [key]: search } : rest }
        }),
      forgetScope: (scope) =>
        set((state) => ({
          byTable: withoutScope(state.byTable, scope),
          searchByTable: withoutScope(state.searchByTable, scope)
        }))
    }),
    {
      name: 'magiclens-table-sort',
      version: 1,
      partialize: (state) => ({ byTable: state.byTable }),
      merge: (persisted, current) => ({ ...current, ...sanitizeTableSort(persisted) })
    }
  )
)
