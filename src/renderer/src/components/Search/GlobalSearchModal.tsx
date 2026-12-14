import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Empty, Input, Modal, Spin, Typography } from 'antd'
import type { InputRef } from 'antd'
import { Bell, Box, CornerDownLeft, Cloud, FileText, HardDrive, Layers, Lock, Rocket, Search, Share2, ShieldAlert, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import { StatusBadge, statusTextToVariant, type StatusBadgeVariant } from '../ui/StatusBadge'
import type { ResourceKind } from '@shared/resourceKinds'
import {
  GLOBAL_SEARCH_TYPE_KEYWORDS,
  GLOBAL_SEARCH_TYPE_LABELS,
  matchesSearchText,
  parseGlobalSearchQuery
} from '@shared/globalSearchKeywords'
import { searchSecurityRuleBook } from '@shared/securityCatalog'
import {
  GLOBAL_SEARCH_TYPES,
  type GlobalSearchGroup,
  type GlobalSearchResponse,
  type GlobalSearchResult,
  type GlobalSearchType
} from '@shared/types/search'
import { HighlightText } from '../ClusterTabs/ClusterSearchInput'
import { matchesSearch } from '../../clusterFilter'
import { useClusterStore } from '../../stores/clusterStore'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { useGlobalSearchStore } from '../../stores/globalSearchStore'
import { useSearchSettingsStore } from '../../stores/searchSettingsStore'
import { useNotesStore } from '../../stores/notesStore'
import { useSecurityStore } from '../../stores/securityStore'
import { shortcutParts } from '@shared/types/keyboardShortcuts'
import { kindIcons } from '../../resourceConfig/kinds.renderer'
import { keepSearchResult, SEARCH_REQUEST_TIMEOUT_MS } from '@shared/searchLimits'

const FLAT_ITEM_ATTR = 'data-global-search-index'
const LOCAL_SEARCH_TYPES = new Set<GlobalSearchType>(['clusters', 'sparks', 'security'])
const FAST_SEARCH_TYPES = new Set<GlobalSearchType>([
  'namespaces',
  'pods',
  'deployments',
  'statefulsets',
  'daemonsets',
  'services',
  'ingresses',
  'configmaps',
  'nodes'
])
const SEARCH_TIMEOUT_ERROR = 'search-timeout'

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        window.clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    )
  })
}

/** Prefer the leaf name for long ARNs / paths so result rows stay scannable. */
function shortDisplayName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return name
  const slash = trimmed.lastIndexOf('/')
  if (slash >= 0 && slash < trimmed.length - 1) {
    const leaf = trimmed.slice(slash + 1)
    if (leaf.length >= 3) return leaf
  }
  return trimmed
}

const CLUSTER_STATUS: Record<string, { key: string; variant: StatusBadgeVariant }> = {
  connected: { key: 'common.connected', variant: 'running' },
  connecting: { key: 'common.connecting', variant: 'pending' },
  error: { key: 'common.connectionError', variant: 'failed' },
  disconnected: { key: 'common.disconnected', variant: 'default' },
  idle: { key: 'common.idle', variant: 'default' }
}

function severityVariant(severity: string): StatusBadgeVariant {
  const s = severity.toLowerCase()
  if (s === 'critical' || s === 'high') return 'failed'
  if (s === 'medium') return 'warning'
  return 'info'
}

function sparkSnippet(body: string, query: string): string | undefined {
  const plain = body.replace(/\s+/g, ' ').trim()
  if (!plain) return undefined
  const needle = query.trim().toLowerCase()
  if (!needle) return plain.slice(0, 120)
  const idx = plain.toLowerCase().indexOf(needle)
  if (idx < 0) return plain.slice(0, 120)
  const start = Math.max(0, idx - 28)
  const end = Math.min(plain.length, idx + needle.length + 72)
  return `${start > 0 ? '…' : ''}${plain.slice(start, end)}${end < plain.length ? '…' : ''}`
}

function mergeSearchGroups(groups: GlobalSearchGroup[], limit: number): GlobalSearchGroup[] {
  const byType = new Map<GlobalSearchType, GlobalSearchResult[]>()
  const labels = new Map<GlobalSearchType, string>()
  for (const group of groups) {
    labels.set(group.type, group.label)
    const current = byType.get(group.type) ?? []
    for (const result of group.results) {
      if (current.length >= limit) break
      const key = resultKey(result)
      if (current.some((item) => resultKey(item) === key)) continue
      current.push(result)
    }
    byType.set(group.type, current)
  }
  return [...byType.entries()]
    .filter(([, results]) => results.length > 0)
    .map(([type, results]) => ({ type, label: labels.get(type) || type, results }))
}

function resultKey(result: GlobalSearchResult): string {
  switch (result.type) {
    case 'cluster':
      return `cluster:${result.clusterId}`
    case 'spark':
      return `spark:${result.noteId}`
    case 'security':
      return `security:${result.kind}:${result.findingId ?? result.ruleId}:${result.clusterId}`
    case 'builtin':
      return `builtin:${result.clusterId}:${result.kind}:${result.namespace}:${result.name}`
    case 'helm-release':
      return `helm:${result.clusterId}:${result.namespace}:${result.name}`
    case 'crd':
      return `crd:${result.clusterId}:${result.name}`
    case 'custom-resource':
      return `cr:${result.clusterId}:${result.apiVersion}:${result.kind}:${result.namespace}:${result.name}`
    case 'event':
      return `event:${result.clusterId}:${result.namespace}:${result.name}`
  }
}

function groupIcon(type: GlobalSearchType): React.ReactNode {
  switch (type) {
    case 'clusters':
      return <Icon icon={Cloud} variant="detail" />
    case 'sparks':
      return <Icon icon={Sparkles} variant="detail" />
    case 'security':
      return <Icon icon={ShieldAlert} variant="detail" />
    case 'namespaces':
      return <Icon icon={Layers} variant="detail" />
    case 'pods':
      return <Icon icon={Box} variant="detail" />
    case 'deployments':
      return <Icon icon={Layers} variant="detail" />
    case 'services':
      return <Icon icon={Share2} variant="detail" />
    case 'configmaps':
      return <Icon icon={FileText} variant="detail" />
    case 'secrets':
      return <Icon icon={Lock} variant="detail" />
    case 'pvc':
    case 'pv':
      return <Icon icon={HardDrive} variant="detail" />
    case 'events':
      return <Icon icon={Bell} variant="detail" />
    case 'helm-releases':
      return <Icon icon={Rocket} variant="detail" />
    case 'crds':
    case 'custom-resources':
      return <Icon icon={Layers} variant="detail" />
    default:
      return <Icon icon={Search} variant="detail" />
  }
}

function builtinIcon(kind: ResourceKind): React.ReactNode {
  const KindIcon = kindIcons[kind]
  return KindIcon ? <KindIcon /> : <Icon icon={Search} variant="detail" />
}

export function GlobalSearchModal(): React.JSX.Element {
  const { t } = useTranslation()
  const open = useGlobalSearchStore((s) => s.open)
  const closeSearch = useGlobalSearchStore((s) => s.closeSearch)
  const query = useGlobalSearchStore((s) => s.query)
  const setQuery = useGlobalSearchStore((s) => s.setQuery)
  const typeFilter = useGlobalSearchStore((s) => s.typeFilter)
  const toggleTypeFilter = useGlobalSearchStore((s) => s.toggleTypeFilter)
  const enabledTypes = useSearchSettingsStore((s) => s.enabledTypes)
  const limitPerType = useSearchSettingsStore((s) => s.limitPerType)
  const searchAllConnected = useSearchSettingsStore((s) => s.searchAllConnected)
  const recent = useSearchSettingsStore((s) => s.recent)
  const pushRecent = useSearchSettingsStore((s) => s.pushRecent)
  const enabledSet = useMemo(() => new Set(enabledTypes), [enabledTypes])
  const searchShortcut = useDisplaySettingsStore((s) => s.keyboardShortcuts.globalSearch)
  const isMac = navigator.platform.includes('Mac')
  const searchShortcutParts = shortcutParts(searchShortcut, isMac)

  const clusters = useClusterStore((s) => s.clusters)
  const activeClusterId = useClusterStore((s) => s.activeClusterId)
  const openClusterTab = useClusterStore((s) => s.openClusterTab)
  const setActiveView = useClusterStore((s) => s.setActiveView)
  const navigateToResource = useClusterStore((s) => s.navigateToResource)
  const navigateToHelmRelease = useClusterStore((s) => s.navigateToHelmRelease)
  const navigateToDynamicResource = useClusterStore((s) => s.navigateToDynamicResource)
  const setSelectedNamespace = useClusterStore((s) => s.setSelectedNamespace)
  const openResourceKind = useClusterStore((s) => s.openResourceKind)
  const openVirtualPage = useClusterStore((s) => s.openVirtualPage)
  const notes = useNotesStore((s) => s.notes)
  const selectNote = useNotesStore((s) => s.selectNote)
  const setWorkspacePanel = useNotesStore((s) => s.setWorkspacePanel)
  const reportsByCluster = useSecurityStore((s) => s.reportsByCluster)
  const focusFinding = useSecurityStore((s) => s.focusFinding)
  const focusRule = useSecurityStore((s) => s.focusRule)

  const [apiGroups, setApiGroups] = useState<GlobalSearchGroup[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<InputRef>(null)
  const searchGeneration = useRef(0)
  const listRef = useRef<HTMLDivElement>(null)

  const parsed = useMemo(() => parseGlobalSearchQuery(query, typeFilter), [query, typeFilter])

  const searchTypes = useMemo(() => {
    const source = parsed.types ?? (typeFilter ? [typeFilter] : GLOBAL_SEARCH_TYPES)
    return source.filter((type) => enabledSet.has(type) && !LOCAL_SEARCH_TYPES.has(type))
  }, [enabledSet, parsed.types, typeFilter])

  const includeClusters =
    enabledSet.has('clusters') &&
    (!typeFilter || typeFilter === 'clusters' || parsed.types?.includes('clusters') || !parsed.types)

  const includeSparks =
    enabledSet.has('sparks') &&
    (!typeFilter || typeFilter === 'sparks' || parsed.types?.includes('sparks') || !parsed.types)

  const includeSecurity =
    enabledSet.has('security') &&
    (!typeFilter || typeFilter === 'security' || parsed.types?.includes('security') || !parsed.types)

  const clusterGroups = useMemo((): GlobalSearchGroup[] => {
    if (!includeClusters || (parsed.types && !parsed.types.includes('clusters'))) return []
    const text = parsed.text
    const results: GlobalSearchResult[] = clusters
      .filter((c) => matchesSearch(c, text))
      .slice(0, limitPerType)
      .map((c) => ({
        type: 'cluster' as const,
        clusterId: c.id,
        clusterName: c.customName,
        contextName: c.contextName,
        status: c.status
      }))
    return results.length > 0
      ? [{ type: 'clusters' as const, label: GLOBAL_SEARCH_TYPE_LABELS.clusters, results }]
      : []
  }, [clusters, includeClusters, limitPerType, parsed.text, parsed.types])

  const sparkGroups = useMemo((): GlobalSearchGroup[] => {
    if (!includeSparks || (parsed.types && !parsed.types.includes('sparks'))) return []
    const text = parsed.text.trim()
    if (!text && typeFilter !== 'sparks' && !parsed.types?.includes('sparks')) return []
    const results: GlobalSearchResult[] = []
    for (const note of notes) {
      const hay = `${note.title}\n${note.body}\n${note.folder}\n${note.path}\n${note.tags.join(' ')}`
      if (!matchesSearchText(hay, text)) continue
      results.push({
        type: 'spark',
        noteId: note.id,
        title: note.title,
        folder: note.folder,
        path: note.path,
        snippet: sparkSnippet(note.body, text)
      })
      if (results.length >= limitPerType) break
    }
    return results.length > 0
      ? [{ type: 'sparks' as const, label: GLOBAL_SEARCH_TYPE_LABELS.sparks, results }]
      : []
  }, [includeSparks, limitPerType, notes, parsed.text, parsed.types, typeFilter])

  const securityGroups = useMemo((): GlobalSearchGroup[] => {
    if (!includeSecurity || (parsed.types && !parsed.types.includes('security'))) return []
    const text = parsed.text.trim()
    if (!text && typeFilter !== 'security' && !parsed.types?.includes('security')) return []

    const results: GlobalSearchResult[] = []
    const cluster =
      (activeClusterId && clusters.find((c) => c.id === activeClusterId)) ||
      clusters.find((c) => c.status === 'connected') ||
      clusters[0]
    const clusterId = cluster?.id ?? ''
    const clusterName = cluster?.customName || cluster?.contextName || clusterId || '—'

    const report = clusterId ? reportsByCluster[clusterId] : undefined
    if (report) {
      for (const v of report.vulnerabilities) {
        const hay = [
          v.id,
          v.rule,
          v.title,
          v.workload,
          v.namespace,
          v.description,
          v.recommendation,
          v.severity,
          v.source
        ].join(' ')
        if (!matchesSearchText(hay, text)) continue
        results.push({
          type: 'security',
          clusterId,
          clusterName,
          findingId: v.id,
          ruleId: v.rule,
          title: v.title,
          severity: v.severity,
          namespace: v.namespace,
          workload: v.workload,
          kind: 'finding',
          snippet: `${v.severity} · ${v.rule} · ${v.namespace}/${v.workload}`
        })
        if (results.length >= limitPerType) break
      }
    }

    if (results.length < limitPerType) {
      for (const rule of searchSecurityRuleBook(text)) {
        if (results.some((r) => r.type === 'security' && r.kind === 'rule' && r.ruleId === rule.id)) {
          continue
        }
        results.push({
          type: 'security',
          clusterId,
          clusterName,
          ruleId: rule.id,
          title: rule.title,
          severity: rule.severity,
          kind: 'rule',
          snippet: `${rule.id} · ${rule.summary}`
        })
        if (results.length >= limitPerType) break
      }
    }

    return results.length > 0
      ? [{ type: 'security' as const, label: GLOBAL_SEARCH_TYPE_LABELS.security, results }]
      : []
  }, [
    activeClusterId,
    clusters,
    includeSecurity,
    parsed.text,
    parsed.types,
    limitPerType,
    reportsByCluster,
    typeFilter
  ])

  const searchTargetKey = useMemo(() => {
    const connected = clusters.filter((cluster) => cluster.status === 'connected')
    const active = activeClusterId ? connected.find((cluster) => cluster.id === activeClusterId) : undefined
    const picked = searchAllConnected ? connected : active ? [active] : connected.slice(0, 1)
    return picked
      .map((cluster) => `${cluster.id}\t${cluster.customName || cluster.contextName || ''}`)
      .join('\n')
  }, [activeClusterId, clusters, searchAllConnected])

  const searchClusterLabel = useMemo(() => {
    const names = searchTargetKey
      .split('\n')
      .filter(Boolean)
      .map((line) => shortDisplayName(line.split('\t')[1] || line.split('\t')[0] || ''))
      .filter(Boolean)
    if (names.length <= 3) return names.join(', ')
    return `${names.slice(0, 3).join(', ')} +${names.length - 3}`
  }, [searchTargetKey])

  useEffect(() => {
    if (!open) return
    setActiveIndex(0)
    const t = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) {
      setApiGroups([])
      setError(null)
      setLoading(false)
      return
    }

    const targets = searchTargetKey
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [id, name] = line.split('\t')
        return { id, name: name || id }
      })

    if (targets.length === 0 || searchTypes.length === 0) {
      setApiGroups([])
      setLoading(false)
      return
    }

    if (!parsed.text.trim() && !typeFilter) {
      setApiGroups([])
      setLoading(false)
      return
    }

    const generation = ++searchGeneration.current
    const timer = window.setTimeout(() => {
      const runSearch = async (
        types: GlobalSearchType[]
      ): Promise<{ groups: GlobalSearchGroup[]; errors: string[]; timedOut: boolean }> => {
        if (types.length === 0) return { groups: [], errors: [], timedOut: false }
        const settled = await Promise.allSettled(
          targets.map((cluster) =>
            withTimeout(
              window.api.search.resources({
                clusterId: cluster.id,
                clusterName: cluster.name,
                query: parsed.text,
                types,
                limitPerType
              }),
              SEARCH_REQUEST_TIMEOUT_MS
            )
          )
        )
        const groups: GlobalSearchGroup[] = []
        const errors: string[] = []
        let timedOut = false
        for (const item of settled) {
          if (item.status === 'rejected') {
            timedOut = true
            continue
          }
          const res: GlobalSearchResponse = item.value
          if ('error' in res) errors.push(res.error)
          else groups.push(...res.groups)
        }
        return { groups: mergeSearchGroups(groups, limitPerType), errors, timedOut }
      }

      const fastTypes = searchTypes.filter((type) => FAST_SEARCH_TYPES.has(type))
      const slowTypes = searchTypes.filter((type) => !FAST_SEARCH_TYPES.has(type))
      const primary = fastTypes.length > 0 ? fastTypes : slowTypes
      const secondary = fastTypes.length > 0 ? slowTypes : []

      setLoading(true)
      setError(null)
      void runSearch(primary).then(async (first) => {
        if (!keepSearchResult(generation, searchGeneration.current)) return
        setError(
          first.groups.length === 0 && first.errors[0]
            ? first.errors[0]
            : first.timedOut && first.groups.length === 0
              ? SEARCH_TIMEOUT_ERROR
              : null
        )
        setApiGroups(first.groups)
        if (secondary.length === 0) {
          setLoading(false)
          return
        }
        const second = await runSearch(secondary)
        if (!keepSearchResult(generation, searchGeneration.current)) return
        setApiGroups(mergeSearchGroups([...first.groups, ...second.groups], limitPerType))
        if (first.groups.length === 0 && second.groups.length === 0) {
          setError(second.errors[0] ?? (second.timedOut ? SEARCH_TIMEOUT_ERROR : null))
        }
        setLoading(false)
      }).catch(() => {
        if (!keepSearchResult(generation, searchGeneration.current)) return
        setLoading(false)
      })
    }, 160)

    return () => {
      searchGeneration.current += 1
      window.clearTimeout(timer)
    }
  }, [limitPerType, open, parsed.text, searchTargetKey, searchTypes, typeFilter])

  const allGroups = useMemo(
    () => [...clusterGroups, ...sparkGroups, ...securityGroups, ...apiGroups],
    [clusterGroups, sparkGroups, securityGroups, apiGroups]
  )

  const flatResults = useMemo(() => allGroups.flatMap((g) => g.results), [allGroups])
  const groupCounts = useMemo(() => new Map(allGroups.map((g) => [g.type, g.results.length])), [allGroups])

  useEffect(() => {
    setActiveIndex(0)
  }, [query, typeFilter, flatResults.length])

  const executeResult = useCallback(
    (result: GlobalSearchResult): void => {
      pushRecent(parsed.text)
      closeSearch()
      switch (result.type) {
        case 'cluster':
          openClusterTab(result.clusterId)
          break
        case 'spark':
          setActiveView('notes')
          setWorkspacePanel('editor')
          selectNote(result.noteId)
          break
        case 'builtin':
          if (result.kind === 'Namespaces') {
            openClusterTab(result.clusterId)
            setSelectedNamespace(result.clusterId, result.name)
            openResourceKind(result.clusterId, 'Namespaces')
          } else {
            navigateToResource(result.clusterId, {
              kind: result.kind,
              namespace: result.namespace,
              name: result.name
            })
          }
          break
        case 'helm-release':
          navigateToHelmRelease(result.clusterId, result.namespace, result.name)
          break
        case 'crd':
          openClusterTab(result.clusterId)
          openResourceKind(result.clusterId, 'CustomResourceDefinitions')
          break
        case 'custom-resource':
          navigateToDynamicResource(result.clusterId, {
            apiVersion: result.apiVersion,
            kind: result.kind,
            plural: result.plural,
            namespace: result.namespace,
            name: result.name,
            namespaced: result.namespaced
          })
          break
        case 'event':
          navigateToResource(result.clusterId, {
            kind: 'Events',
            namespace: result.namespace,
            name: result.name
          })
          break
        case 'security':
          if (result.clusterId) openClusterTab(result.clusterId)
          if (result.kind === 'finding' && result.findingId) focusFinding(result.findingId)
          else focusRule(result.ruleId)
          if (result.clusterId) openVirtualPage(result.clusterId, 'security')
          break
      }
    },
    [
      closeSearch,
      focusFinding,
      focusRule,
      navigateToDynamicResource,
      navigateToHelmRelease,
      navigateToResource,
      openClusterTab,
      openResourceKind,
      openVirtualPage,
      parsed.text,
      pushRecent,
      selectNote,
      setActiveView,
      setSelectedNamespace,
      setWorkspacePanel
    ]
  )

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, Math.max(flatResults.length - 1, 0)))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (event.key === 'Enter' && flatResults[activeIndex]) {
      event.preventDefault()
      executeResult(flatResults[activeIndex])
    }
  }

  useEffect(() => {
    const el = listRef.current?.querySelector(`[${FLAT_ITEM_ATTR}="${activeIndex}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const showEmpty = !loading && flatResults.length === 0 && query.trim().length > 0
  const showHint = !loading && flatResults.length === 0 && query.trim().length === 0
  const showSearching = loading && flatResults.length === 0

  return (
    <Modal
      title={null}
      open={open}
      onCancel={closeSearch}
      footer={null}
      width={820}
      centered
      destroyOnHidden
      className="global-search-modal"
      styles={{ body: { padding: 0 } }}
      closable={false}
    >
      <div className="global-search-header">
        <Input
          ref={inputRef}
          prefix={<Icon icon={Search} size={15} />}
          placeholder={t('search.placeholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleInputKeyDown}
          variant="borderless"
          allowClear
          aria-controls="global-search-results"
        />
        <button type="button" className="global-search-esc" onClick={closeSearch} aria-label={t('search.close')}>
          Esc
        </button>
      </div>

      <div
        className="global-search-filters"
        role="listbox"
        aria-label={t('search.filterAria')}
        onWheel={(e) => {
          // Let a plain mouse wheel scroll the chip row sideways.
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
        }}
      >
        <button
          type="button"
          role="option"
          aria-selected={typeFilter === null}
          className={`global-search-filter-chip${typeFilter === null ? ' is-active' : ''}`}
          onClick={() => typeFilter && toggleTypeFilter(typeFilter)}
        >
          {t('search.all')}
          {flatResults.length > 0 ? <span className="global-search-filter-chip__count">{flatResults.length}</span> : null}
        </button>
        <span className="global-search-filters__sep" aria-hidden />
        {GLOBAL_SEARCH_TYPES.filter((type) => enabledSet.has(type)).map((type) => {
          const active = typeFilter === type
          const primaryKw = GLOBAL_SEARCH_TYPE_KEYWORDS[type][0]
          const count = groupCounts.get(type) ?? 0
          return (
            <button
              key={type}
              type="button"
              role="option"
              aria-selected={active}
              className={`global-search-filter-chip${active ? ' is-active' : ''}${count > 0 ? ' has-results' : ''}`}
              onClick={() => toggleTypeFilter(type)}
              title={`${GLOBAL_SEARCH_TYPE_LABELS[type]} — ${primaryKw}:`}
            >
              {GLOBAL_SEARCH_TYPE_LABELS[type]}
              {count > 0 ? <span className="global-search-filter-chip__count">{count}</span> : null}
            </button>
          )
        })}
      </div>

      {loading && flatResults.length > 0 ? <div className="global-search-loading-bar" /> : null}

      <div className="global-search-body" ref={listRef} id="global-search-results">
        {showSearching && (
          <div className="global-search-loading">
            <Spin />
            <span>{t('search.searching')}</span>
          </div>
        )}

        {error && (
          <Typography.Text type="danger" className="global-search-error">
            {error === SEARCH_TIMEOUT_ERROR ? t('search.timedOut') : error}
          </Typography.Text>
        )}

        {showHint && (
          <div className="global-search-hint">
            <p className="global-search-hint__lead">{t('search.typeHint')}</p>
            <p className="global-search-hint__examples">
              {['pod:nginx', '@deploy api', 'spark:todo'].map((example) => (
                <button key={example} type="button" className="global-search-example" onClick={() => setQuery(example)}>
                  {example}
                </button>
              ))}
            </p>
            {recent.length > 0 ? (
              <div className="global-search-recent">
                <span className="global-search-recent__label">{t('search.recentHint')}</span>
                {recent.map((item) => (
                  <button key={item} type="button" className="global-search-filter-chip" onClick={() => setQuery(item)}>
                    {item}
                  </button>
                ))}
              </div>
            ) : null}
            {searchClusterLabel ? (
              <p className="global-search-hint__meta">
                {t('search.searchingIn', { cluster: searchClusterLabel })}
              </p>
            ) : (
              <p className="global-search-hint__meta global-search-hint__meta--warn">
                {t('search.connectHint')}
              </p>
            )}
          </div>
        )}

        {showEmpty && (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('search.noResults')} className="global-search-empty" />
        )}

        {allGroups.map((group) => {
          let offset = 0
          for (const g of allGroups) {
            if (g === group) break
            offset += g.results.length
          }

          return (
            <div key={group.type} className="global-search-group">
              <div className="global-search-group-title">
                <span className="global-search-group-title__icon">{groupIcon(group.type)}</span>
                <span>{group.label}</span>
                <span className="global-search-group-title__count">{group.results.length}</span>
              </div>
              {group.results.map((result, i) => {
                const index = offset + i
                const active = index === activeIndex
                return (
                  <button
                    key={resultKey(result)}
                    type="button"
                    className={`global-search-item${active ? ' is-active' : ''}`}
                    {...{ [FLAT_ITEM_ATTR]: index }}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => executeResult(result)}
                  >
                    <ResultRow
                      result={result}
                      query={parsed.text}
                      icon={result.type === 'builtin' ? builtinIcon(result.kind) : groupIcon(group.type)}
                    />
                    <span className="global-search-item-enter" aria-hidden>
                      <Icon icon={CornerDownLeft} variant="micro" />
                    </span>
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>

      <div className="global-search-footer">
        <span className="global-search-footer__keys">
          <span className="global-search-footer__key-wrap">
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            {t('search.navigate')}
          </span>
          <span className="global-search-footer__key-wrap">
            <kbd>↵</kbd>
            {t('search.open')}
          </span>
          <span className="global-search-footer__key-wrap">
            <kbd>Esc</kbd>
            {t('search.close')}
          </span>
        </span>
        <span className="global-search-footer__shortcut">
          {searchShortcutParts.map((part, i) => (
            <span key={`${part}-${i}`} className="global-search-footer__key-wrap">
              {i > 0 && !isMac ? <span className="global-search-footer__plus">+</span> : null}
              <kbd>{part}</kbd>
            </span>
          ))}
        </span>
      </div>
    </Modal>
  )
}

function ClusterMark({ name }: { name: string }): React.JSX.Element | null {
  const label = shortDisplayName(name)
  if (!label) return null
  return (
    <span className="global-search-item-meta" title={name}>
      {label}
    </span>
  )
}

function RowLayout({
  icon,
  title,
  sub,
  badge,
  cluster,
  titleHint
}: {
  icon: React.ReactNode
  title: React.ReactNode
  sub?: React.ReactNode
  badge?: React.ReactNode
  cluster?: string
  titleHint?: string
}): React.JSX.Element {
  return (
    <>
      <span className="global-search-item-icon">{icon}</span>
      <span className="global-search-item-main">
        <span className="global-search-item-title" title={titleHint}>
          {title}
        </span>
        {sub ? <span className="global-search-item-sub">{sub}</span> : null}
      </span>
      {badge ? <span className="global-search-item-badge">{badge}</span> : null}
      {cluster ? <ClusterMark name={cluster} /> : null}
    </>
  )
}

const join = (parts: Array<string | undefined | null | false>): string => parts.filter(Boolean).join(' · ')

function ResultRow({
  result,
  query,
  icon
}: {
  result: GlobalSearchResult
  query: string
  icon: React.ReactNode
}): React.JSX.Element {
  const { t } = useTranslation()
  switch (result.type) {
    case 'cluster': {
      const title = shortDisplayName(result.clusterName)
      const status = CLUSTER_STATUS[result.status] ?? { key: '', variant: 'default' as const }
      return (
        <RowLayout
          icon={icon}
          titleHint={result.clusterName}
          title={<HighlightText text={title} query={query} />}
          sub={result.contextName !== title ? result.contextName : undefined}
          badge={<StatusBadge label={status.key ? t(status.key) : result.status} variant={status.variant} />}
        />
      )
    }
    case 'spark':
      return (
        <RowLayout
          icon={icon}
          title={<HighlightText text={result.title} query={query} />}
          sub={join([result.folder, result.snippet ?? result.path])}
        />
      )
    case 'builtin':
      return (
        <RowLayout
          icon={icon}
          title={<HighlightText text={result.name} query={query} />}
          sub={join([result.namespace, result.kind, result.subtitle])}
          cluster={result.clusterName}
        />
      )
    case 'helm-release':
      return (
        <RowLayout
          icon={icon}
          title={<HighlightText text={result.name} query={query} />}
          sub={join([result.namespace, result.chartName])}
          badge={<StatusBadge label={result.status} variant={statusTextToVariant(result.status)} />}
          cluster={result.clusterName}
        />
      )
    case 'crd':
      return (
        <RowLayout
          icon={icon}
          title={<HighlightText text={result.name} query={query} />}
          sub={join([result.kind, result.group])}
          cluster={result.clusterName}
        />
      )
    case 'custom-resource':
      return (
        <RowLayout
          icon={icon}
          title={<HighlightText text={result.name} query={query} />}
          sub={join([result.namespace, result.kind, result.apiVersion])}
          cluster={result.clusterName}
        />
      )
    case 'event':
      return (
        <RowLayout
          icon={icon}
          title={<HighlightText text={result.reason} query={query} />}
          sub={join([
            result.involvedObjectKind,
            result.namespace,
            result.involvedObjectName ?? result.name,
            result.message.slice(0, 100)
          ])}
          cluster={result.clusterName}
        />
      )
    case 'security':
      return (
        <RowLayout
          icon={icon}
          title={<HighlightText text={result.title} query={query} />}
          sub={
            result.kind === 'finding'
              ? join([result.ruleId, result.namespace, result.workload])
              : join([result.ruleId, result.snippet])
          }
          badge={
            result.kind === 'finding' ? (
              <StatusBadge label={result.severity} variant={severityVariant(result.severity)} />
            ) : undefined
          }
          cluster={result.kind === 'finding' ? result.clusterName : undefined}
        />
      )
  }
}
