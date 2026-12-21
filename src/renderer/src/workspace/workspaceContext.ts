import { createContext } from 'react'
import type { ResourceKind } from '@shared/resourceKinds'

/**
 * Opens one resource in its own workspace tab (or focuses the tab it already has). Null outside
 * the tab workspace, where tables and detail panels hide their "open in tab" affordances.
 */
export type OpenResourceInTab = (target: { kind: ResourceKind; namespace: string; name: string }) => void

export const OpenResourceInTabContext = createContext<OpenResourceInTab | null>(null)
