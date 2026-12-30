import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button, Drawer, Input, Modal, Tooltip, message } from 'antd'
import { Search, Trash2, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import type { PrometheusStatus } from '@shared/types/prometheus'
import type { ClusterSettings } from '@shared/types/clusterSettings'
import type { ClusterEntry } from '../../stores/clusterStore'
import { useClusterStore } from '../../stores/clusterStore'
import { useLayoutMode } from '../../hooks/useLayoutMode'
import { SettingsRow, SettingsSection } from '../Layout/SettingsPrimitives'
import { Icon } from '../ui/Icon'
import { ClusterAvatar } from './ClusterAvatar'
import { ClusterBackgroundPicker } from './ClusterBackgroundPicker'
import { ClusterKubeconfigSection } from './ClusterKubeconfigSection'
import { ClusterSettingsSectionBody } from './ClusterSettingsSections'
import { LogoCropModal } from './LogoCropModal'
import { changedFields, deepEqual, draftFromCluster, savedFields, type ClusterDraft } from './clusterDraft'
import {
  CLUSTER_SETTINGS_NAV_GROUPS,
  CLUSTER_SETTINGS_NAV_ICONS,
  clusterSettingsNavLabel,
  clusterSettingsRowLabels,
  foldSearchText,
  searchClusterSettings,
  type ClusterSettingsNavId
} from './clusterSettingsNav'
import './editCluster.css'

interface EditClusterModalProps {
  cluster: ClusterEntry | null
  initialSection?: ClusterSettingsNavId
  onClose: () => void
}

const LOGO_ACCEPT = 'image/png,image/jpeg,image/x-icon,image/vnd.microsoft.icon,.png,.jpg,.jpeg,.ico'
const NAV_KEYS = ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End']

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** The cluster as the store has it now; the prop is a copy taken when the drawer was asked for. */
function currentCluster(opened: ClusterEntry): ClusterEntry {
  return useClusterStore.getState().clusters.find((c) => c.id === opened.id) ?? opened
}

export function EditClusterModal({ cluster, initialSection, onClose }: EditClusterModalProps): React.JSX.Element | null {
  // Each opening mounts a fresh form, so its state starts from the cluster as it is then; the
  // last one stays mounted while the drawer slides out.
  const [opening, setOpening] = useState<{ cluster: ClusterEntry; key: number } | null>(null)
  const [seen, setSeen] = useState<ClusterEntry | null>(null)
  if (cluster !== seen) {
    setSeen(cluster)
    if (cluster) setOpening((previous) => ({ cluster, key: (previous?.key ?? 0) + 1 }))
  }
  if (!opening) return null
  return (
    <EditClusterDrawer
      key={opening.key}
      opened={opening.cluster}
      open={cluster !== null}
      initialSection={initialSection}
      onClose={onClose}
    />
  )
}

interface AppearanceSectionProps {
  cluster: ClusterEntry
  draft: ClusterDraft
  change: (patch: Partial<ClusterDraft>) => void
  nameError: string | null
  onNameBlur: () => void
}

function AppearanceSection({ cluster, draft, change, nameError, onNameBlur }: AppearanceSectionProps): React.JSX.Element {
  const { t } = useTranslation()
  const fileRef = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const [cropSource, setCropSource] = useState<string | null>(null)

  async function handleLogoSelected(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) setCropSource(await readFileAsDataUrl(file))
  }

  return (
    <>
      <SettingsSection title={t('clusterEdit.identityTitle')}>
        <SettingsRow
          title={t('clusterEdit.displayName')}
          control={
            <div className="ml-cluster-settings-field">
              <Input
                value={draft.customName}
                onChange={(e) => change({ customName: e.target.value })}
                onBlur={onNameBlur}
                placeholder={t('clusterEdit.displayNamePlaceholder')}
                aria-label={t('clusterEdit.displayName')}
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? errorId : undefined}
                status={nameError ? 'error' : undefined}
                maxLength={80}
              />
              {nameError ? (
                <span id={errorId} role="alert" className="ml-cluster-settings-field__error">
                  {nameError}
                </span>
              ) : null}
            </div>
          }
        />
        <SettingsRow
          title={t('clusterEdit.logo')}
          description={t('clusterEdit.logoHint')}
          control={
            <div className="ml-cluster-settings-inline">
              <ClusterAvatar
                logoUrl={draft.logoUrl}
                name={draft.customName}
                contextName={cluster.contextName}
                endpoint={cluster.endpoint}
                size={32}
              />
              <Button icon={<Icon icon={Upload} variant="detail" />} onClick={() => fileRef.current?.click()}>
                {draft.logoUrl ? t('clusterEdit.changeLogo') : t('clusterEdit.uploadLogo')}
              </Button>
              {draft.logoUrl ? (
                <Button icon={<Icon icon={Trash2} variant="detail" />} onClick={() => change({ logoUrl: undefined })}>
                  {t('clusterEdit.removeLogo')}
                </Button>
              ) : null}
              <input ref={fileRef} type="file" accept={LOGO_ACCEPT} hidden onChange={(e) => void handleLogoSelected(e)} />
            </div>
          }
        />
      </SettingsSection>
      <ClusterBackgroundPicker
        backgroundId={draft.backgroundId}
        backgroundCustomUrl={draft.backgroundCustomUrl}
        backgroundPanelOpacity={draft.backgroundPanelOpacity}
        onChange={change}
      />
      <LogoCropModal
        imageSrc={cropSource}
        title={t('clusterEdit.cropLogo')}
        okText={t('clusterEdit.applyLogo')}
        onCancel={() => setCropSource(null)}
        onSave={(logoUrl) => {
          change({ logoUrl })
          setCropSource(null)
        }}
      />
    </>
  )
}

interface EditClusterDrawerProps {
  opened: ClusterEntry
  open: boolean
  initialSection?: ClusterSettingsNavId
  onClose: () => void
}

function EditClusterDrawer({ opened, open, initialSection, onClose }: EditClusterDrawerProps): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const layoutMode = useLayoutMode()
  const isMobile = layoutMode === 'mobile'
  const drawerWidth = isMobile ? '100%' : layoutMode === 'compact' ? 'min(860px, 98vw)' : 'min(1040px, 94vw)'
  const queryClient = useQueryClient()
  const updateClusterMeta = useClusterStore((s) => s.updateClusterMeta)
  // Status, namespaces and the kubeconfig source change while the drawer is open.
  const cluster = useClusterStore((s) => s.clusters.find((c) => c.id === opened.id)) ?? opened
  const tabId = useId()

  const [baseline] = useState(() => savedFields(draftFromCluster(currentCluster(opened))))
  const [draft, setDraft] = useState(() => draftFromCluster(currentCluster(opened)))
  const [section, setSection] = useState<ClusterSettingsNavId>(initialSection ?? 'appearance')
  const [query, setQuery] = useState('')
  const [candidate, setCandidate] = useState(0)
  const [nameTouched, setNameTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [prometheusStatus, setPrometheusStatus] = useState<PrometheusStatus | null>(null)
  const [testing, setTesting] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLDivElement>(null)
  const jumpRef = useRef(false)
  const confirmOpenRef = useRef(false)

  useEffect(() => {
    if (opened.status !== 'connected') return
    let cancelled = false
    void window.api.prometheus.getStatus({ clusterId: opened.id }).then((status) => {
      if (!cancelled) setPrometheusStatus(status)
    })
    return () => {
      cancelled = true
    }
  }, [opened.id, opened.status])

  const saved = useMemo(() => savedFields(draft), [draft])
  const changed = useMemo(() => changedFields(baseline, saved), [baseline, saved])
  const dirty = Object.keys(changed).length > 0
  const nameMissing = saved.customName === ''
  const canSave = dirty && !nameMissing && !saving

  const sections = useMemo(() => {
    const rows = clusterSettingsRowLabels(t)
    return CLUSTER_SETTINGS_NAV_GROUPS.flatMap((group) =>
      group.items.map((id) => ({ id, label: clusterSettingsNavLabel(t, id), rows: rows[id] }))
    )
  }, [t])
  const labels = useMemo(() => new Map(sections.map((s) => [s.id, s.label])), [sections])
  const hits = useMemo(() => searchClusterSettings(sections, query, i18n.language), [sections, query, i18n.language])
  const visibleIds = hits ? hits.map((hit) => hit.id) : sections.map((s) => s.id)
  const candidateId = hits ? visibleIds[Math.min(candidate, visibleIds.length - 1)] : undefined
  // One tab stop for the whole list; the arrow keys move inside it.
  const tabStopId = visibleIds.includes(section) ? section : visibleIds[0]
  const needle = foldSearchText(query, i18n.language)

  function change(patch: Partial<ClusterDraft>): void {
    setDraft((previous) => ({ ...previous, ...patch }))
  }

  function patchSettings<K extends keyof ClusterSettings>(key: K, patch: Partial<ClusterSettings[K]>): void {
    setDraft((previous) => ({
      ...previous,
      settings: { ...previous.settings, [key]: { ...previous.settings[key], ...patch } }
    }))
  }

  function openSection(id: ClusterSettingsNavId): void {
    setSection(id)
    // Opened from a search: bring the first matching row into view once the page has rendered.
    jumpRef.current = needle !== ''
  }

  // Marks the rows the search matches on the open page. The rows come from the shared Settings
  // primitives, which take no class, so they are marked in the DOM after each render.
  useEffect(() => {
    const root = bodyRef.current
    if (!root) return
    let first: HTMLElement | null = null
    for (const title of root.querySelectorAll<HTMLElement>('.ml-settings-row__title, .ml-settings-section__title')) {
      const target = title.closest<HTMLElement>('.ml-settings-row, .ml-settings-section__head')
      if (!target) continue
      const hit = needle !== '' && foldSearchText(title.textContent ?? '', i18n.language).includes(needle)
      target.toggleAttribute('data-search-hit', hit)
      if (hit && !first) first = target
    }
    if (jumpRef.current) {
      jumpRef.current = false
      if (first && typeof first.scrollIntoView === 'function') first.scrollIntoView({ block: 'center' })
    }
  })

  // Keeps the open page's entry in view, which matters in the horizontal list of a narrow window.
  useEffect(() => {
    const tab = navRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (tab && typeof tab.scrollIntoView === 'function') tab.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [section])

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'Escape') {
      if (query === '') return
      // Esc empties the search first; only an empty search lets it reach the drawer.
      e.stopPropagation()
      setQuery('')
      return
    }
    if (!hits || visibleIds.length === 0) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setCandidate((index) => (Math.min(index, visibleIds.length - 1) + step + visibleIds.length) % visibleIds.length)
    } else if (e.key === 'Enter' && candidateId) {
      e.preventDefault()
      openSection(candidateId)
    }
  }

  function handleNavKeyDown(e: React.KeyboardEvent<HTMLDivElement>): void {
    if (!NAV_KEYS.includes(e.key)) return
    const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'))
    const index = tabs.indexOf(document.activeElement as HTMLElement)
    if (index === -1) return
    e.preventDefault()
    const forward = e.key === 'ArrowDown' || e.key === 'ArrowRight'
    const next =
      e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (index + (forward ? 1 : -1) + tabs.length) % tabs.length
    tabs[next]?.focus()
  }

  async function handleTest(): Promise<void> {
    if (cluster.status !== 'connected') return
    setTesting(true)
    try {
      const status = await window.api.prometheus.discover({ clusterId: cluster.id, manualUrl: saved.prometheusUrl })
      setPrometheusStatus(status)
      queryClient.setQueryData(['prometheus-status', cluster.id], status)
    } finally {
      setTesting(false)
    }
  }

  async function handleSave(): Promise<void> {
    if (!canSave) return
    // The identity fields the update type wants are read now, from the store: the kubeconfig may
    // have been replaced since the drawer opened, and a copy from then would write the old one back.
    const current = currentCluster(opened)
    setSaving(true)
    try {
      await window.api.clusterStore.update({
        id: current.id,
        customName: current.customName,
        contextName: current.contextName,
        source: current.source,
        isFavorite: current.isFavorite,
        selectedNamespace: current.selectedNamespace,
        selectedResourceKind: current.selectedResourceKind,
        ...changed
      })
      updateClusterMeta(current.id, changed)
      const metricsChanged = 'prometheusUrl' in changed || !deepEqual(baseline.settings.metrics, saved.settings.metrics)
      if (current.status === 'connected' && metricsChanged) {
        void window.api.prometheus
          .discover({ clusterId: current.id, manualUrl: saved.prometheusUrl })
          .then((status) => queryClient.setQueryData(['prometheus-status', current.id], status))
          .catch(() => {})
      }
      message.success(t('clusterEdit.saved'))
      onClose()
    } catch (err) {
      message.error(t('clusterEdit.saveFailed', { error: err instanceof Error ? err.message : String(err) }))
    } finally {
      setSaving(false)
    }
  }

  /** Every way out (Close, the X, the mask, Esc) comes through here. */
  function requestClose(): void {
    if (saving || confirmOpenRef.current) return
    if (!dirty) {
      onClose()
      return
    }
    confirmOpenRef.current = true
    Modal.confirm({
      title: t('clusterEdit.discardTitle', { name: cluster.customName || cluster.contextName }),
      content: t('clusterEdit.discardBody'),
      okText: t('clusterEdit.discard'),
      okButtonProps: { danger: true },
      cancelText: t('clusterEdit.keepEditing'),
      onOk: () => {
        confirmOpenRef.current = false
        onClose()
      },
      onCancel: () => {
        confirmOpenRef.current = false
      }
    })
  }

  function renderNavItem(id: ClusterSettingsNavId): React.JSX.Element {
    const active = section === id
    const hit = hits?.find((h) => h.id === id)
    const className = ['ml-cluster-settings-nav__item', active ? 'is-active' : '', candidateId === id ? 'is-candidate' : '']
      .filter(Boolean)
      .join(' ')
    return (
      <button
        key={id}
        id={`${tabId}-tab-${id}`}
        type="button"
        role="tab"
        aria-selected={active}
        aria-controls={`${tabId}-panel`}
        tabIndex={tabStopId === id ? 0 : -1}
        className={className}
        onClick={() => openSection(id)}
      >
        <Icon icon={CLUSTER_SETTINGS_NAV_ICONS[id]} variant="action" />
        <span className="ml-cluster-settings-nav__text">
          <span>{labels.get(id)}</span>
          {hit && hit.rows.length > 0 ? (
            <span className="ml-cluster-settings-nav__match">
              {hit.rows[0]}
              {hit.rows.length > 1 ? ` ${t('clusterEdit.searchMore', { count: hit.rows.length - 1 })}` : ''}
            </span>
          ) : null}
        </span>
      </button>
    )
  }

  function renderBody(): React.JSX.Element {
    if (section === 'appearance') {
      return (
        <AppearanceSection
          cluster={cluster}
          draft={draft}
          change={change}
          nameError={nameMissing && nameTouched ? t('clusterEdit.nameRequired') : null}
          onNameBlur={() => setNameTouched(true)}
        />
      )
    }
    if (section === 'kubeconfig') return <ClusterKubeconfigSection cluster={cluster} />
    return (
      <ClusterSettingsSectionBody
        section={section}
        settings={draft.settings}
        patch={patchSettings}
        cluster={cluster}
        probe={{ status: prometheusStatus, testing, onTest: () => void handleTest() }}
      />
    )
  }

  const saveButton = (
    <Button type="primary" loading={saving} disabled={!canSave} onClick={() => void handleSave()}>
      {t('clusterEdit.save')}
    </Button>
  )

  return (
    <Drawer
      title={
        <span className="ml-cluster-edit-title">
          <span>{t('clusterEdit.title')}</span>
          <span className="ml-cluster-edit-title__name">{cluster.customName || cluster.contextName}</span>
        </span>
      }
      open={open}
      onClose={requestClose}
      placement="right"
      size={drawerWidth}
      destroyOnHidden
      className="ml-cluster-edit-drawer"
      mask={{ blur: true }}
      footer={
        <div className="ml-cluster-edit-footer">
          <span className="ml-cluster-edit-footer__status" role="status">
            {dirty ? t('clusterEdit.unsavedChanges') : ''}
          </span>
          <Button onClick={requestClose} disabled={saving}>
            {t('clusterEdit.close')}
          </Button>
          {/* A disabled Save says why only when the reason is off screen: a missing name. */}
          {dirty && nameMissing ? <Tooltip title={t('clusterEdit.nameRequired')}>{saveButton}</Tooltip> : saveButton}
        </div>
      }
    >
      <div className={`ml-cluster-settings${isMobile ? ' ml-cluster-settings--mobile' : ''}`}>
        <aside className="ml-cluster-settings-nav" aria-label={t('clusterEdit.title')}>
          <div className="ml-cluster-settings-nav__search">
            <Input
              allowClear
              prefix={<Icon icon={Search} variant="micro" />}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setCandidate(0)
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder={t('clusterEdit.searchSections')}
              aria-label={t('clusterEdit.searchSections')}
              aria-controls={`${tabId}-nav`}
              aria-activedescendant={candidateId ? `${tabId}-tab-${candidateId}` : undefined}
            />
          </div>
          <div id={`${tabId}-nav`} ref={navRef} className="ml-cluster-settings-nav__list" onKeyDown={handleNavKeyDown}>
            {visibleIds.length === 0 ? (
              <div className="ml-cluster-settings-nav__empty">{t('clusterEdit.noSectionMatch')}</div>
            ) : (
              CLUSTER_SETTINGS_NAV_GROUPS.map((group) => {
                const items = group.items.filter((id) => visibleIds.includes(id))
                if (items.length === 0) return null
                const groupLabel = t(`clusterEdit.navGroups.${group.id}`)
                return (
                  <div key={group.id} className="ml-cluster-settings-nav__group">
                    <div className="ml-cluster-settings-nav__group-label" aria-hidden>
                      {groupLabel}
                    </div>
                    <div
                      className="ml-cluster-settings-nav__items"
                      role="tablist"
                      aria-label={groupLabel}
                      aria-orientation={isMobile ? 'horizontal' : 'vertical'}
                    >
                      {items.map(renderNavItem)}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </aside>
        <div className="ml-cluster-settings-main">
          <header className="ml-cluster-settings-main__header">
            <h3 className="ml-cluster-settings-main__title">{labels.get(section)}</h3>
          </header>
          <div
            ref={bodyRef}
            id={`${tabId}-panel`}
            role="tabpanel"
            aria-labelledby={`${tabId}-tab-${section}`}
            className="ml-cluster-settings-main__body"
          >
            {renderBody()}
          </div>
        </div>
      </div>
    </Drawer>
  )
}
