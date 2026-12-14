import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Dropdown, Input, Modal, Select, Skeleton, Tooltip, message } from 'antd'
import {
  ClipboardPaste,
  FileText,
  FolderSearch,
  MoreHorizontal,
  RefreshCw,
  Search,
  Upload
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { findExistingCluster } from '@shared/clusterIdentity'
import type { ContextInfo, KubeconfigSource } from '@shared/types/kubeconfig'
import { Icon } from '../ui/Icon'
import { StatusBadge } from '../ui/StatusBadge'
import { useClusterStore } from '../../stores/clusterStore'
import { useClusterGroupsStore } from '../../stores/clusterGroupsStore'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { applyDedupeResult } from '../../clusterDedupe'
import { connectCluster } from '../../clusterConnect'
import { ClusterAvatar } from './ClusterAvatar'
import './addCluster.css'

interface AddClusterModalProps {
  open: boolean
  onClose: () => void
}

type DuplicateAction = 'skip' | 'rename'

interface DiscoveredEntry {
  dedupeKey: string
  context: ContextInfo
  source: KubeconfigSource
  originLabels: string[]
  existingCluster?: { id: string; customName: string }
  duplicateAction: DuplicateAction
  customName: string
}

/** Connecting is one kubectl round-trip per cluster; past this many it is left to the user. */
const CONNECT_AFTER_ADD_MAX = 5
const SEARCH_FROM = 6

function basename(filePath: string): string {
  return filePath.split(/[\\/]/).pop() ?? filePath
}

function dedupeKeyForContext(context: ContextInfo): string {
  const server = context.server?.trim().toLowerCase() ?? ''
  const cluster = context.clusterName?.trim().toLowerCase() ?? ''
  const auth = context.authFingerprint?.trim() ?? ''
  return `${context.name.trim().toLowerCase()}::${server || cluster}::${auth}`
}

function serverHost(server: string | undefined): string | null {
  if (!server) return null
  try {
    return new URL(server).host
  } catch {
    return server
  }
}

/** Short auth label: the exec plugin's binary (aws, kubelogin, gke-gcloud-auth-plugin) or provider. */
function authLabel(context: ContextInfo): string | null {
  if (context.execCommand) return basename(context.execCommand).replace(/\.(exe|cmd|bat)$/i, '')
  return context.authProvider || null
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function canAdd(entry: DiscoveredEntry): boolean {
  return !entry.existingCluster || entry.duplicateAction === 'rename'
}

export function AddClusterModal({ open, onClose }: AddClusterModalProps): React.JSX.Element {
  const { t } = useTranslation()
  const [pasteOpen, setPasteOpen] = useState(false)
  const [yamlText, setYamlText] = useState('')
  const [discovered, setDiscoveredState] = useState<DiscoveredEntry[]>([])
  // Several reads can land in one tick (a folder scan adds file after file), so every update is
  // computed from this ref rather than from a state updater that may not have run yet.
  const discoveredRef = useRef<DiscoveredEntry[]>([])
  const setDiscovered = (next: DiscoveredEntry[] | ((prev: DiscoveredEntry[]) => DiscoveredEntry[])): void => {
    discoveredRef.current = typeof next === 'function' ? next(discoveredRef.current) : next
    setDiscoveredState(discoveredRef.current)
  }
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [error, setError] = useState<{ title: string; detail?: string } | null>(null)
  const [reading, setReading] = useState(false)
  const [adding, setAdding] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanInfo, setScanInfo] = useState<{ path: string; exists: boolean } | null>(null)
  const [query, setQuery] = useState('')
  const [workspaceId, setWorkspaceId] = useState<string | undefined>(undefined)
  const [connectAfter, setConnectAfter] = useState(false)
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)

  const clusters = useClusterStore((s) => s.clusters)
  const addCluster = useClusterStore((s) => s.addCluster)
  const workspaces = useClusterGroupsStore((s) => s.groups)
  const setGroupClusters = useClusterGroupsStore((s) => s.setGroupClusters)
  const kubeconfigScanPath = useDisplaySettingsStore((s) => s.kubeconfigScanPath)

  function lookupExisting(context: ContextInfo, source: KubeconfigSource): DiscoveredEntry['existingCluster'] {
    const match = findExistingCluster(
      clusters,
      {
        contextName: context.name,
        source,
        endpoint: context.server,
        customName: context.name,
        authFingerprint: context.authFingerprint
      },
      context.server
    )
    return match ? { id: match.id, customName: match.customName } : undefined
  }

  function addDiscovered(contexts: ContextInfo[], source: KubeconfigSource, originLabel: string): number {
    let fresh = 0
    const newKeys: string[] = []
    {
      const next = [...discoveredRef.current]
      for (const context of contexts) {
        const dedupeKey = dedupeKeyForContext(context)
        const idx = next.findIndex((e) => e.dedupeKey === dedupeKey)
        if (idx >= 0) {
          const entry = next[idx]
          if (!entry.originLabels.includes(originLabel)) {
            next[idx] = { ...entry, originLabels: [...entry.originLabels, originLabel] }
          }
          continue
        }
        const existingCluster = lookupExisting(context, source)
        next.push({
          dedupeKey,
          context,
          source,
          originLabels: [originLabel],
          existingCluster,
          duplicateAction: 'skip',
          customName: context.name
        })
        fresh += 1
        if (!existingCluster) newKeys.push(dedupeKey)
      }
      setDiscovered(next)
    }
    if (newKeys.length > 0) setSelectedKeys((prev) => new Set([...prev, ...newKeys]))
    return fresh
  }

  async function runDefaultScan(): Promise<void> {
    setScanning(true)
    try {
      const result = await window.api.kubeconfig.scanDefault()
      setScanInfo({ path: result.directoryPath, exists: result.exists })
      for (const file of result.files) {
        addDiscovered(file.contexts, { type: 'file', filePath: file.filePath }, basename(file.filePath))
      }
    } catch (err) {
      setError({ title: t('addCluster.errorScan'), detail: errorText(err) })
    } finally {
      setScanning(false)
    }
  }

  useEffect(() => {
    if (!open) return
    setPasteOpen(false)
    setYamlText('')
    setDiscovered([])
    setSelectedKeys(new Set())
    setError(null)
    setReading(false)
    setAdding(false)
    setQuery('')
    setWorkspaceId(undefined)
    setConnectAfter(false)
    setDragging(false)
    dragDepth.current = 0
    setScanInfo({ path: kubeconfigScanPath.trim() || '~/.kube', exists: true })
    void runDefaultScan()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function readSource(work: () => Promise<number>, failTitle: string): Promise<void> {
    setError(null)
    setReading(true)
    try {
      const fresh = await work()
      if (fresh === 0) message.info(t('addCluster.nothingNew'))
    } catch (err) {
      setError({ title: failTitle, detail: errorText(err) })
    } finally {
      setReading(false)
    }
  }

  async function handlePickFile(): Promise<void> {
    const picked = await window.api.kubeconfig.pickFile()
    if (picked.canceled || !picked.filePath) return
    const filePath = picked.filePath
    await readSource(async () => {
      const parsed = await window.api.kubeconfig.parseFile({ filePath })
      return addDiscovered(parsed.contexts, parsed.source, basename(filePath))
    }, t('addCluster.errorFile', { name: basename(filePath) }))
  }

  async function handlePickFolder(): Promise<void> {
    const picked = await window.api.kubeconfig.pickDirectory()
    if (picked.canceled || !picked.directoryPath) return
    const directoryPath = picked.directoryPath
    await readSource(async () => {
      const result = await window.api.kubeconfig.scanDirectory({ directoryPath })
      if (result.files.length === 0) throw new Error(t('addCluster.folderEmpty', { path: directoryPath }))
      let fresh = 0
      for (const file of result.files) {
        fresh += addDiscovered(file.contexts, { type: 'file', filePath: file.filePath }, basename(file.filePath))
      }
      return fresh
    }, t('addCluster.errorFolder'))
  }

  async function parseYaml(yaml: string): Promise<void> {
    if (!yaml.trim()) return
    await readSource(async () => {
      const parsed = await window.api.kubeconfig.parseString({ yaml })
      const fresh = addDiscovered(parsed.contexts, parsed.source, t('addCluster.originPasted'))
      setYamlText('')
      setPasteOpen(false)
      return fresh
    }, t('addCluster.errorYaml'))
  }

  async function handlePasteFromClipboard(): Promise<void> {
    try {
      const text = await navigator.clipboard.readText()
      if (!text.trim()) {
        setError({ title: t('addCluster.clipboardEmpty') })
        return
      }
      setYamlText(text)
      await parseYaml(text)
    } catch (err) {
      setError({ title: t('addCluster.errorYaml'), detail: errorText(err) })
    }
  }

  async function handleDrop(files: FileList): Promise<void> {
    for (const file of Array.from(files)) {
      // Optional call: a window opened before this preload shipped has no pathForFile.
      const filePath = window.api.kubeconfig.pathForFile?.(file) ?? ''
      await readSource(async () => {
        if (filePath) {
          const parsed = await window.api.kubeconfig.parseFile({ filePath })
          return addDiscovered(parsed.contexts, parsed.source, basename(filePath))
        }
        const parsed = await window.api.kubeconfig.parseString({ yaml: await file.text() })
        return addDiscovered(parsed.contexts, parsed.source, file.name)
      }, t('addCluster.errorFile', { name: file.name }))
    }
  }

  function toggleKey(key: string, checked: boolean): void {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }

  function updateEntry(key: string, patch: Partial<DiscoveredEntry>): void {
    setDiscovered((prev) => prev.map((e) => (e.dedupeKey === key ? { ...e, ...patch } : e)))
  }

  function setDuplicateAction(entry: DiscoveredEntry, action: DuplicateAction): void {
    updateEntry(entry.dedupeKey, {
      duplicateAction: action,
      // A second copy needs its own name; suggest one instead of repeating the existing one.
      customName: action === 'rename' ? `${entry.context.name} (2)` : entry.context.name
    })
    toggleKey(entry.dedupeKey, action === 'rename')
  }

  const needle = query.trim().toLowerCase()
  const rows = useMemo(() => {
    const list = needle
      ? discovered.filter((e) =>
          [e.context.name, e.customName, e.context.clusterName, e.context.server, ...e.originLabels].some((v) =>
            v?.toLowerCase().includes(needle)
          )
        )
      : discovered
    // New contexts first, then the ones already in the list.
    return [...list].sort((a, b) => Number(!!a.existingCluster) - Number(!!b.existingCluster))
  }, [discovered, needle])

  const toAdd = discovered.filter((e) => canAdd(e) && selectedKeys.has(e.dedupeKey))
  const missingName = toAdd.some((e) => !e.customName.trim())
  const existingCount = discovered.filter((e) => e.existingCluster).length
  const visibleSelectable = rows.filter(canAdd)
  const allVisibleSelected = visibleSelectable.length > 0 && visibleSelectable.every((e) => selectedKeys.has(e.dedupeKey))
  const someVisibleSelected = visibleSelectable.some((e) => selectedKeys.has(e.dedupeKey))

  const takenNames = useMemo(() => new Set(clusters.map((c) => c.customName.trim().toLowerCase())), [clusters])
  function nameTaken(entry: DiscoveredEntry): boolean {
    const name = entry.customName.trim().toLowerCase()
    if (!name) return false
    if (takenNames.has(name)) return true
    return toAdd.some((other) => other !== entry && other.customName.trim().toLowerCase() === name)
  }

  function toggleAllVisible(checked: boolean): void {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      for (const e of visibleSelectable) {
        if (checked) next.add(e.dedupeKey)
        else next.delete(e.dedupeKey)
      }
      return next
    })
  }

  async function handleAdd(): Promise<void> {
    if (toAdd.length === 0 || missingName) return
    setError(null)
    setAdding(true)
    const addedIds: string[] = []
    const addedKeys = new Set<string>()
    const failures: string[] = []
    let skipped = 0

    for (const entry of toAdd) {
      const force = !!entry.existingCluster && entry.duplicateAction === 'rename'
      const persisted = {
        id: crypto.randomUUID(),
        customName: entry.customName.trim() || entry.context.name,
        contextName: entry.context.name,
        source: entry.source,
        endpoint: entry.context.server,
        authFingerprint: entry.context.authFingerprint,
        isFavorite: false,
        selectedNamespace: 'ALL',
        selectedResourceKind: 'Pods' as const
      }
      try {
        const res = await window.api.clusterStore.add(persisted, force ? { force: true } : undefined)
        if (!res.ok && res.reason === 'duplicate') {
          skipped += 1
          addedKeys.add(entry.dedupeKey)
          continue
        }
        addCluster({
          ...persisted,
          status: 'idle',
          openResourceKinds: ['Pods'],
          openVirtualPages: [],
          selectedVirtualPage: null,
          resourceFocus: null,
          pendingNavigation: null
        })
        addedIds.push(persisted.id)
        addedKeys.add(entry.dedupeKey)
        if (connectAfter && addedIds.length <= CONNECT_AFTER_ADD_MAX) {
          void connectCluster(persisted.id, persisted.source, persisted.contextName).catch(() => undefined)
        }
      } catch (err) {
        failures.push(`${persisted.customName}: ${errorText(err)}`)
      }
    }

    if (workspaceId && addedIds.length > 0) {
      const group = workspaces.find((g) => g.id === workspaceId)
      if (group) {
        try {
          await setGroupClusters(workspaceId, [...group.clusterIds, ...addedIds])
        } catch (err) {
          failures.push(`${group.name}: ${errorText(err)}`)
        }
      }
    }

    setAdding(false)
    if (addedIds.length > 0) message.success(t('addCluster.added', { count: addedIds.length }))
    if (skipped > 0) message.info(t('addCluster.skipped', { count: skipped }))
    if (failures.length === 0) {
      onClose()
      return
    }
    // Keep the dialog open with only what failed still selected, so a retry adds nothing twice.
    setDiscovered((prev) => prev.filter((e) => !addedKeys.has(e.dedupeKey)))
    setSelectedKeys((prev) => new Set([...prev].filter((k) => !addedKeys.has(k))))
    setError({ title: t('addCluster.errorAdd', { count: failures.length }), detail: failures.join('\n') })
  }

  async function handleMergeDuplicates(): Promise<void> {
    try {
      const result = await window.api.clusterStore.dedupe()
      applyDedupeResult(result)
      if (result.groupsMerged === 0) message.info(t('addCluster.mergeNone'))
      else message.success(t('addCluster.mergeDone', { groups: result.groupsMerged, removed: result.removedIds.length }))
      setDiscovered((prev) =>
        prev.map((entry) => {
          const match = lookupExisting(entry.context, entry.source)
          return { ...entry, existingCluster: match, duplicateAction: match ? entry.duplicateAction : 'skip' }
        })
      )
    } catch (err) {
      setError({ title: t('addCluster.errorMerge'), detail: errorText(err) })
    }
  }

  const sources = [
    { key: 'file', icon: FileText, label: t('addCluster.sourceFile'), hint: t('addCluster.sourceFileHint'), run: handlePickFile },
    {
      key: 'paste',
      icon: ClipboardPaste,
      label: t('addCluster.sourcePaste'),
      hint: t('addCluster.sourcePasteHint'),
      run: async () => setPasteOpen((v) => !v)
    },
    { key: 'folder', icon: FolderSearch, label: t('addCluster.sourceFolder'), hint: t('addCluster.sourceFolderHint'), run: handlePickFolder }
  ]

  const footer = (
    <div className="ml-add-cluster__footer">
      <div className="ml-add-cluster__footer-options">
        {workspaces.length > 0 ? (
          <Select
            size="middle"
            allowClear
            className="ml-add-cluster__workspace"
            placeholder={t('addCluster.workspaceNone')}
            value={workspaceId}
            onChange={(v) => setWorkspaceId(v)}
            options={workspaces.map((g) => ({ value: g.id, label: g.name }))}
            aria-label={t('addCluster.workspace')}
            prefix={<span className="ml-add-cluster__workspace-label">{t('addCluster.workspace')}</span>}
          />
        ) : null}
        <Tooltip title={toAdd.length > CONNECT_AFTER_ADD_MAX ? t('addCluster.connectLimit', { count: CONNECT_AFTER_ADD_MAX }) : undefined}>
          <Checkbox checked={connectAfter} onChange={(e) => setConnectAfter(e.target.checked)}>
            {t('addCluster.connectAfter')}
          </Checkbox>
        </Tooltip>
      </div>
      <div className="ml-add-cluster__footer-actions">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button
          type="primary"
          loading={adding}
          disabled={toAdd.length === 0 || missingName}
          onClick={() => void handleAdd()}
        >
          {toAdd.length === 0 ? t('addCluster.addNone') : t('addCluster.addN', { count: toAdd.length })}
        </Button>
      </div>
    </div>
  )

  return (
    <Modal
      open={open}
      onCancel={onClose}
      destroyOnHidden
      width={760}
      className="ml-add-cluster"
      title={
        <div className="ml-add-cluster__title">
          <span>{t('addCluster.title')}</span>
          <small>{t('addCluster.subtitle')}</small>
        </div>
      }
      footer={footer}
    >
      <div
        className={`ml-add-cluster__body${dragging ? ' is-dragging' : ''}`}
        onDragEnter={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          dragDepth.current += 1
          setDragging(true)
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) e.preventDefault()
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1)
          if (dragDepth.current === 0) setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          dragDepth.current = 0
          setDragging(false)
          if (e.dataTransfer.files.length > 0) void handleDrop(e.dataTransfer.files)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !pasteOpen) {
            e.preventDefault()
            void handleAdd()
          }
        }}
      >
        <div className="ml-add-cluster__sources" role="group" aria-label={t('addCluster.sourcesLabel')}>
          {sources.map((s) => (
            <button
              key={s.key}
              type="button"
              className={`ml-add-cluster__source${s.key === 'paste' && pasteOpen ? ' is-active' : ''}`}
              aria-pressed={s.key === 'paste' ? pasteOpen : undefined}
              disabled={reading}
              onClick={() => void s.run()}
            >
              <Icon icon={s.icon} variant="toolbar" />
              <span className="ml-add-cluster__source-text">
                <strong>{s.label}</strong>
                <small>{s.hint}</small>
              </span>
            </button>
          ))}
        </div>

        {pasteOpen ? (
          <div className="ml-add-cluster__paste">
            <Input.TextArea
              autoFocus
              rows={7}
              spellCheck={false}
              className="ml-add-cluster__yaml"
              value={yamlText}
              onChange={(e) => setYamlText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault()
                  void parseYaml(yamlText)
                }
              }}
              placeholder={t('addCluster.pastePlaceholder')}
            />
            <div className="ml-add-cluster__paste-actions">
              <span>{t('addCluster.pasteHint')}</span>
              <Button size="small" onClick={() => void handlePasteFromClipboard()}>
                {t('addCluster.fromClipboard')}
              </Button>
              <Button size="small" type="primary" loading={reading} disabled={!yamlText.trim()} onClick={() => void parseYaml(yamlText)}>
                {t('addCluster.readContexts')}
              </Button>
            </div>
          </div>
        ) : null}

        {error ? (
          <Alert
            type="error"
            showIcon
            closable={{ onClose: () => setError(null) }}
            title={error.title}
            description={error.detail ? <pre className="ml-add-cluster__error">{error.detail}</pre> : undefined}
          />
        ) : null}

        <section className="ml-add-cluster__list" aria-busy={scanning || reading}>
          <header className="ml-add-cluster__list-head">
            {visibleSelectable.length > 0 ? (
              <Checkbox
                checked={allVisibleSelected}
                indeterminate={!allVisibleSelected && someVisibleSelected}
                onChange={(e) => toggleAllVisible(e.target.checked)}
                aria-label={t('addCluster.selectAll')}
              />
            ) : null}
            <div className="ml-add-cluster__summary">
              <strong>{t('addCluster.contexts', { count: discovered.length })}</strong>
              <span>
                {existingCount > 0 ? t('addCluster.alreadyAdded', { count: existingCount }) : null}
                {scanInfo ? (
                  <span className="ml-add-cluster__path" title={scanInfo.path}>
                    {t('addCluster.scanned', { path: scanInfo.path })}
                  </span>
                ) : null}
              </span>
            </div>
            {discovered.length >= SEARCH_FROM ? (
              <Input
                size="small"
                allowClear
                className="ml-add-cluster__search"
                prefix={<Icon icon={Search} variant="micro" />}
                placeholder={t('addCluster.search')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            ) : null}
            <Tooltip title={t('addCluster.rescan')}>
              <Button
                size="small"
                type="text"
                aria-label={t('addCluster.rescan')}
                icon={<Icon icon={RefreshCw} variant="micro" />}
                loading={scanning}
                onClick={() => void runDefaultScan()}
              />
            </Tooltip>
            <Dropdown
              trigger={['click']}
              menu={{
                items: [{ key: 'merge', label: t('addCluster.mergeExisting') }],
                onClick: () => void handleMergeDuplicates()
              }}
            >
              <Button size="small" type="text" aria-label={t('addCluster.more')} icon={<Icon icon={MoreHorizontal} variant="micro" />} />
            </Dropdown>
          </header>

          {scanning && discovered.length === 0 ? (
            <div className="ml-add-cluster__loading">
              <Skeleton active avatar={{ size: 28, shape: 'square' }} paragraph={{ rows: 1 }} title={false} />
              <Skeleton active avatar={{ size: 28, shape: 'square' }} paragraph={{ rows: 1 }} title={false} />
            </div>
          ) : discovered.length === 0 ? (
            <div className="ml-add-cluster__empty">
              <Icon icon={Upload} variant="toolbar" />
              <strong>{scanInfo?.exists === false ? t('addCluster.emptyNoFolder', { path: scanInfo.path }) : t('addCluster.emptyTitle')}</strong>
              <span>{t('addCluster.emptyBody')}</span>
            </div>
          ) : rows.length === 0 ? (
            <div className="ml-add-cluster__empty">
              <strong>{t('addCluster.noMatch', { query })}</strong>
            </div>
          ) : (
            <ul className="ml-add-cluster__rows">
              {rows.map((entry) => {
                const existing = entry.existingCluster
                const selectable = canAdd(entry)
                const checked = selectable && selectedKeys.has(entry.dedupeKey)
                const host = serverHost(entry.context.server)
                const auth = authLabel(entry.context)
                const taken = checked && nameTaken(entry)
                const empty = checked && !entry.customName.trim()
                return (
                  <li key={entry.dedupeKey} className={`ml-add-cluster__row${existing ? ' is-existing' : ''}${checked ? ' is-checked' : ''}`}>
                    <Checkbox
                      checked={checked}
                      disabled={!selectable}
                      onChange={(e) => toggleKey(entry.dedupeKey, e.target.checked)}
                      aria-label={entry.context.name}
                    />
                    <ClusterAvatar
                      name={entry.customName || entry.context.name}
                      contextName={entry.context.name}
                      endpoint={entry.context.server}
                      hints={[entry.context.execCommand, entry.context.authProvider].filter(Boolean).join(' ')}
                      size={28}
                    />
                    <div className="ml-add-cluster__row-main">
                      {selectable ? (
                        <Input
                          size="small"
                          variant="borderless"
                          className="ml-add-cluster__name"
                          value={entry.customName}
                          status={empty ? 'error' : undefined}
                          aria-label={t('addCluster.displayName')}
                          placeholder={t('addCluster.displayName')}
                          onChange={(e) => updateEntry(entry.dedupeKey, { customName: e.target.value })}
                        />
                      ) : (
                        <span className="ml-add-cluster__name is-static">{entry.context.name}</span>
                      )}
                      <span className="ml-add-cluster__meta">
                        {entry.customName.trim() !== entry.context.name ? (
                          <span title={t('addCluster.context')}>{entry.context.name}</span>
                        ) : null}
                        {host ? <span title={entry.context.server}>{host}</span> : null}
                        {auth ? <span className="ml-add-cluster__chip">{auth}</span> : null}
                        <span className="ml-add-cluster__origin" title={entry.originLabels.join(', ')}>
                          {entry.originLabels.length > 1
                            ? t('addCluster.inFiles', { count: entry.originLabels.length })
                            : entry.originLabels[0]}
                        </span>
                      </span>
                      {empty ? <span className="ml-add-cluster__hint is-error">{t('addCluster.nameRequired')}</span> : null}
                      {taken && !empty ? <span className="ml-add-cluster__hint">{t('addCluster.nameTaken')}</span> : null}
                    </div>
                    <div className="ml-add-cluster__row-aside">
                      {existing ? (
                        <>
                          <StatusBadge
                            label={t('addCluster.tagAlready')}
                            variant="default"
                            detail={t('addCluster.matches', { name: existing.customName })}
                          />
                          <Button
                            size="small"
                            type="link"
                            onClick={() => setDuplicateAction(entry, entry.duplicateAction === 'rename' ? 'skip' : 'rename')}
                          >
                            {entry.duplicateAction === 'rename' ? t('addCluster.dupSkip') : t('addCluster.dupRename')}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {dragging ? (
          <div className="ml-add-cluster__drop" aria-hidden>
            <Icon icon={Upload} variant="toolbar" />
            <span>{t('addCluster.dropHint')}</span>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
