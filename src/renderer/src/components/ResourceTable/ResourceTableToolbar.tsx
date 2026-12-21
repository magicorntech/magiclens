import { useCallback, useContext, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ResourceToolbarSlotContext } from './resourceToolbarSlot'

interface ResourceTableToolbarProps {
  /** Optional control before search (e.g. namespace selector). */
  leading?: React.ReactNode
  search: React.ReactNode
  actions?: React.ReactNode
}

/** Widest the action block may grow to line its search up; past this the rows just differ. */
const MAX_ALIGN_ACTIONS_PX = 640

/**
 * Lines the toolbar's search field up under the window top bar's search: same width, same right
 * edge. The action block takes up the difference, so namespace and search read as one column
 * with the search above. Measured, not hard-coded: the top bar moves with the window size,
 * Molly and the split button.
 */
function useAlignUnderTopSearch(toolbar: HTMLDivElement | null, hasLeading: boolean): void {
  useEffect(() => {
    if (!toolbar) return
    // A split pane has its own edges: lining up with the window's search there only pushed the
    // controls into the middle of the pane. Panes keep the plain right-aligned toolbar.
    const clear = (): void => {
      toolbar.querySelector<HTMLElement>('.ml-resource-toolbar-actions')?.style.removeProperty('min-width')
      toolbar.style.removeProperty('--ml-chrome-search-w')
    }
    // Only pages with a namespace picker line up: namespace and search then read as one column
    // under the top search. Without it the search sits right next to the actions instead of
    // leaving a gap (Nodes and other cluster-wide pages).
    // The tab workspace lays its toolbar out on its own (compact, right-aligned), in every group.
    if (!hasLeading || toolbar.closest('.ml-split-cluster-pane') || toolbar.closest('.ml-workspace')) {
      clear()
      return
    }
    const topBar = document.querySelector<HTMLElement>('.ml-cluster-tab-strip--browser .ml-browser-tabs__actions')
    const align = (): void => {
      // Looked up each time: a narrow window swaps the tab strip (and its search) for a small bar.
      const top = document.querySelector<HTMLElement>('.ml-cluster-tab-strip--browser .app-top-bar-search')
      const search = toolbar.querySelector<HTMLElement>('.ml-resource-toolbar-search')
      const actions = toolbar.querySelector<HTMLElement>('.ml-resource-toolbar-actions')
      if (toolbar.offsetWidth === 0) return
      // Nothing to line up with: drop any width kept from a wider layout.
      if (!top || !search || !actions) {
        clear()
        return
      }
      const topBox = top.getBoundingClientRect()
      toolbar.style.setProperty('--ml-chrome-search-w', `${Math.round(topBox.width)}px`)
      const actionsBox = actions.getBoundingClientRect()
      const searchBox = search.getBoundingClientRect()
      // Both depend only on the right-aligned layout, not on the action block's own width.
      const rightOfActions = window.innerWidth - actionsBox.right
      const searchToActions = actionsBox.left - searchBox.right
      const wanted = Math.round(window.innerWidth - topBox.right - rightOfActions - searchToActions)
      const next = wanted > 0 && wanted <= MAX_ALIGN_ACTIONS_PX ? `${wanted}px` : ''
      if (actions.style.minWidth !== next) actions.style.minWidth = next
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(toolbar)
    if (topBar) observer.observe(topBar)
    window.addEventListener('resize', align)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', align)
      clear()
    }
  }, [toolbar, hasLeading])
}

/** Leading + search left, actions right — same layout on every resource page. */
export function ResourceTableToolbar({
  leading,
  search,
  actions
}: ResourceTableToolbarProps): React.JSX.Element | null {
  // Inside the cluster's resource tabs the toolbar joins the tab row (tabs left, controls right).
  const slot = useContext(ResourceToolbarSlotContext)
  const [toolbarEl, setToolbarEl] = useState<HTMLDivElement | null>(null)
  const toolbarRef = useCallback((el: HTMLDivElement | null) => setToolbarEl(el), [])
  useAlignUnderTopSearch(slot ? toolbarEl : null, leading != null && leading !== false)
  const toolbar = (
    <div
      ref={toolbarRef}
      className={`ml-resource-toolbar ml-action-bar-row${slot ? ' ml-resource-toolbar--in-tabs' : ''}`}
    >
      <div className="ml-resource-toolbar-start">
        {leading ? <div className="ml-resource-toolbar-leading">{leading}</div> : null}
        <div className="ml-resource-toolbar-search">{search}</div>
      </div>
      {actions ? (
        <>
          <div className="ml-resource-toolbar-divider" aria-hidden />
          <div className="ml-resource-toolbar-actions ml-action-bar ml-action-bar--end">{actions}</div>
        </>
      ) : null}
    </div>
  )
  return slot ? createPortal(toolbar, slot) : toolbar
}
