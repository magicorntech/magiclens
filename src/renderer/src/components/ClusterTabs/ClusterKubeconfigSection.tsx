import { useState } from 'react'
import { Button, Modal, message } from 'antd'
import Editor from '@monaco-editor/react'
import { Clipboard, Eye, Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { KubeconfigSource } from '@shared/types/kubeconfig'
import type { ClusterEntry } from '../../stores/clusterStore'
import { useClusterStore } from '../../stores/clusterStore'
import { useResolvedDarkMode } from '../../stores/useResolvedDarkMode'
import { setupMonaco } from '../Editor/setupMonaco'
import { SettingsRow, SettingsSection } from '../Layout/SettingsPrimitives'
import { Icon } from '../ui/Icon'

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/**
 * View, copy or replace the cluster's kubeconfig. A new kubeconfig is saved from the editor at
 * once, apart from the drawer's own Save, so `cluster` must be the live store entry: its source
 * is what the next view, copy or edit starts from.
 */
export function ClusterKubeconfigSection({ cluster }: { cluster: ClusterEntry }): React.JSX.Element {
  const { t } = useTranslation()
  const isDark = useResolvedDarkMode()
  const updateClusterSource = useClusterStore((s) => s.updateClusterSource)
  const [busy, setBusy] = useState(false)
  const [editor, setEditor] = useState<{ yaml: string; draft: string; editable: boolean } | null>(null)

  setupMonaco()

  async function loadYaml(): Promise<string> {
    const res = await window.api.kubeconfig.exportContext({ source: cluster.source, contextName: cluster.contextName })
    if (!res.ok) throw new Error(res.error)
    return res.yaml
  }

  async function openEditor(editable: boolean): Promise<void> {
    setBusy(true)
    try {
      const yaml = await loadYaml()
      setEditor({ yaml, draft: yaml, editable })
    } catch (err) {
      message.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  async function copyYaml(yaml?: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(yaml ?? (await loadYaml()))
      message.success(t('clusterEdit.kubeconfigCopied'))
    } catch (err) {
      message.error(errorText(err))
    }
  }

  const edited = !!editor && editor.editable && editor.draft.trim() !== editor.yaml.trim()

  function closeEditor(): void {
    if (busy) return
    if (!edited) {
      setEditor(null)
      return
    }
    Modal.confirm({
      title: t('clusterEdit.discardKubeconfigTitle'),
      content: t('clusterEdit.discardKubeconfigBody'),
      okText: t('clusterEdit.discard'),
      okButtonProps: { danger: true },
      cancelText: t('clusterEdit.keepEditing'),
      onOk: () => setEditor(null)
    })
  }

  async function saveKubeconfig(): Promise<void> {
    if (!editor || !edited) return
    // Read at save time: the identity fields the update type wants must not come from a stale copy.
    const current = useClusterStore.getState().clusters.find((c) => c.id === cluster.id) ?? cluster
    const source: KubeconfigSource = { type: 'raw', yaml: editor.draft }
    setBusy(true)
    try {
      await window.api.clusterStore.update({
        id: current.id,
        customName: current.customName,
        contextName: current.contextName,
        isFavorite: current.isFavorite,
        selectedNamespace: current.selectedNamespace,
        selectedResourceKind: current.selectedResourceKind,
        source,
        // Derived from the old kubeconfig; cleared so it is worked out again from the new one.
        authFingerprint: undefined
      })
      updateClusterSource(current.id, source)
      message.success(t('clusterEdit.kubeconfigSaved'))
      if (current.status === 'connected') message.info(t('clusterEdit.reconnectHint'))
      setEditor(null)
    } catch (err) {
      message.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SettingsSection title={t('clusterEdit.kubeconfig')} description={t('clusterEdit.kubeconfigHint')}>
        <SettingsRow
          title={t('clusterEdit.kubeconfigSource')}
          control={
            cluster.source.type === 'file' ? (
              <span className="ml-cluster-settings-mono">{cluster.source.filePath}</span>
            ) : (
              <span>{t('clusterEdit.kubeconfigStored')}</span>
            )
          }
        />
        <SettingsRow
          title={t('clusterEdit.kubeconfigYaml')}
          description={t('clusterEdit.kubeconfigYamlHint')}
          control={
            <div className="ml-cluster-settings-inline">
              <Button icon={<Icon icon={Eye} variant="detail" />} disabled={busy} onClick={() => void openEditor(false)}>
                {t('clusterEdit.view')}
              </Button>
              <Button icon={<Icon icon={Clipboard} variant="detail" />} disabled={busy} onClick={() => void copyYaml()}>
                {t('clusterEdit.copy')}
              </Button>
              <Button icon={<Icon icon={Pencil} variant="detail" />} disabled={busy} onClick={() => void openEditor(true)}>
                {t('clusterEdit.editYaml')}
              </Button>
            </div>
          }
        />
      </SettingsSection>

      <Modal
        title={t('clusterEdit.kubeconfig')}
        open={!!editor}
        onCancel={closeEditor}
        width={980}
        destroyOnHidden
        footer={
          editor?.editable ? (
            <>
              <Button onClick={closeEditor} disabled={busy}>
                {t('clusterEdit.cancel')}
              </Button>
              <Button type="primary" loading={busy} disabled={!edited} onClick={() => void saveKubeconfig()}>
                {t('clusterEdit.saveKubeconfig')}
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => void copyYaml(editor?.yaml)}>{t('clusterEdit.copy')}</Button>
              <Button type="primary" onClick={closeEditor}>
                {t('clusterEdit.close')}
              </Button>
            </>
          )
        }
      >
        <div className="ml-cluster-kubeconfig-editor">
          <Editor
            language="yaml"
            theme={isDark ? 'vs-dark' : 'vs'}
            value={editor?.draft ?? ''}
            onChange={(value) => setEditor((current) => (current ? { ...current, draft: value ?? '' } : current))}
            options={{
              readOnly: !editor?.editable,
              minimap: { enabled: false },
              fontSize: 13,
              fontFamily: 'var(--ml-font-mono)',
              scrollBeyondLastLine: false,
              wordWrap: 'on',
              automaticLayout: true,
              padding: { top: 12, bottom: 12 },
              tabSize: 2
            }}
          />
        </div>
      </Modal>
    </>
  )
}
