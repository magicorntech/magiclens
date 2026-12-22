import { Button } from 'antd'
import { Palette, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { BUILTIN_PLUGINS } from '../Notes/sparksCatalog'
import { useNotesStore } from '../../stores/notesStore'
import { useSettingsUiStore } from '../../stores/settingsUiStore'
import { Icon } from '../ui/Icon'
import { SettingsSection, SettingsToggleRow } from './SettingsPrimitives'

export function SparksSettings(): React.JSX.Element {
  const { t } = useTranslation()
  const pluginsEnabled = useNotesStore((s) => s.pluginsEnabled)
  const setPluginEnabled = useNotesStore((s) => s.setPluginEnabled)
  const openSettings = useSettingsUiStore((s) => s.openSettings)

  return (
    <>
      {/* Sparks has no look of its own: it follows the theme preset chosen in Appearance. */}
      <SettingsSection
        title={t('settings.sparks.lookTitle')}
        description={t('settings.sparks.lookHint')}
        actions={
          <Button size="small" icon={<Icon icon={Palette} variant="action" />} onClick={() => openSettings('appearance')}>
            {t('settings.sparks.openAppearance')}
          </Button>
        }
      >
        {null}
      </SettingsSection>

      <SettingsSection
        title={t('settings.sparks.pluginsTitle')}
        description={t('settings.sparks.pluginsHint')}
      >
        <div className="ml-settings-sparks-plugins">
          {BUILTIN_PLUGINS.map((plugin) => (
            <SettingsToggleRow
              key={plugin.id}
              title={plugin.name}
              description={plugin.description}
              checked={pluginsEnabled[plugin.id] !== false}
              onChange={(checked) => setPluginEnabled(plugin.id, checked)}
            />
          ))}
        </div>
      </SettingsSection>

      <p className="ml-settings-sparks-foot">
        <Sparkles size={14} aria-hidden />
        {t('settings.sparks.localHint')}
      </p>
    </>
  )
}
