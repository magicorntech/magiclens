import { createContext } from 'react'

/**
 * The spot in the resource tab row where a page's toolbar (namespace, search, actions) is drawn,
 * so tabs and toolbar share one row. Null where a page should keep its toolbar in place.
 */
export const ResourceToolbarSlotContext = createContext<HTMLElement | null>(null)
