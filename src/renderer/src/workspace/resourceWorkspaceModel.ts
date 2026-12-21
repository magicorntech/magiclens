import type { ResourceKind } from '@shared/resourceKinds'
import type { VirtualPageKey } from '@shared/types/navigation'

/*
 * The cluster workspace (dockview) shows one panel per open tab. A panel's id is its identity,
 * so opening something that is already open focuses it instead of adding a second copy:
 *   kind:<Kind>                         a resource list (Pods, Deployments…)
 *   page:<VirtualPageKey>               a built-in page (Topology, Nodes…)
 *   res:<Kind>/<namespace>/<name>       one resource; namespace is "" for cluster-scoped kinds
 * The cluster is the workspace itself (one workspace per cluster), so it is not repeated here.
 * Nothing but these ids, titles and layout geometry is saved: no resource content, no secrets.
 */

export type WorkspaceTarget =
  | { type: 'kind'; kind: ResourceKind }
  | { type: 'page'; page: VirtualPageKey }
  | { type: 'res'; kind: ResourceKind; namespace: string; name: string }

export function panelIdFor(target: WorkspaceTarget): string {
  switch (target.type) {
    case 'kind':
      return `kind:${target.kind}`
    case 'page':
      return `page:${target.page}`
    case 'res':
      return `res:${target.kind}/${encodeURIComponent(target.namespace)}/${encodeURIComponent(target.name)}`
  }
}

export function parsePanelId(id: string): WorkspaceTarget | null {
  const colon = id.indexOf(':')
  if (colon < 0) return null
  const type = id.slice(0, colon)
  const rest = id.slice(colon + 1)
  if (!rest) return null
  if (type === 'kind') return { type: 'kind', kind: rest as ResourceKind }
  if (type === 'page') return { type: 'page', page: rest as VirtualPageKey }
  if (type === 'res') {
    const parts = rest.split('/')
    if (parts.length !== 3 || !parts[0] || !parts[2]) return null
    try {
      return {
        type: 'res',
        kind: parts[0] as ResourceKind,
        namespace: decodeURIComponent(parts[1]),
        name: decodeURIComponent(parts[2])
      }
    } catch {
      return null
    }
  }
  return null
}

/** The tabs the cluster store says are open, as panel ids, in store order. */
export function storePanelIds(
  openResourceKinds: readonly ResourceKind[],
  openVirtualPages: readonly VirtualPageKey[],
  openResources: readonly string[] = []
): string[] {
  return [
    ...openResourceKinds.map((kind) => panelIdFor({ type: 'kind', kind })),
    ...openVirtualPages.map((page) => panelIdFor({ type: 'page', page })),
    ...openResources
  ]
}

/** The tab the cluster store says is in front. */
export function storeActivePanelId(
  selectedResourceKind: ResourceKind | null,
  selectedVirtualPage: VirtualPageKey | null
): string | null {
  if (selectedVirtualPage) return panelIdFor({ type: 'page', page: selectedVirtualPage })
  if (selectedResourceKind) return panelIdFor({ type: 'kind', kind: selectedResourceKind })
  return null
}

/** What to add to and remove from the workspace so it shows exactly the store's tabs. */
export function reconcilePanels(
  workspaceIds: readonly string[],
  wantedIds: readonly string[]
): { add: string[]; remove: string[] } {
  const have = new Set(workspaceIds)
  const want = new Set(wantedIds)
  return {
    add: wantedIds.filter((id) => !have.has(id)),
    remove: workspaceIds.filter((id) => !want.has(id))
  }
}

const RECENT_LIMIT = 20

/** Push a closed tab on the "reopen closed tab" stack: newest last, no duplicates, bounded. */
export function pushRecentlyClosed(stack: readonly string[], id: string): string[] {
  return [...stack.filter((x) => x !== id), id].slice(-RECENT_LIMIT)
}

/** Pop the newest closed tab that isn't open again already. */
export function popRecentlyClosed(
  stack: readonly string[],
  openIds: readonly string[]
): { id: string | null; stack: string[] } {
  const open = new Set(openIds)
  const next = [...stack]
  while (next.length > 0) {
    const id = next.pop()!
    if (!open.has(id)) return { id, stack: next }
  }
  return { id: null, stack: next }
}
