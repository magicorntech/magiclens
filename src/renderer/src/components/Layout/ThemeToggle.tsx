import { Dropdown, Segmented, Tooltip, type MenuProps } from 'antd'
import { Check, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useThemeStore } from '../../stores/themeStore'
import type { ThemeMode } from '../../stores/themeStore'
import { Icon } from '../ui/Icon'
import { MorphIcon } from '../ui/motion/primitives'

interface ThemeToggleProps {
  compact?: boolean
  labeled?: boolean
}

const MODE_ICONS: Record<ThemeMode, LucideIcon> = {
  light: Sun,
  dark: Moon,
  system: Monitor
}

const MODE_LABEL_KEYS: Record<ThemeMode, string> = {
  light: 'settings.appearance.modeLight',
  dark: 'settings.appearance.modeDark',
  system: 'settings.appearance.modeSystem'
}

const MODES: ThemeMode[] = ['light', 'dark', 'system']

export function ThemeToggle({ compact = false, labeled = false }: ThemeToggleProps): React.JSX.Element {
  const { t } = useTranslation()
  const mode = useThemeStore((s) => s.mode)
  const setMode = useThemeStore((s) => s.setMode)

  if (compact) {
    // Toolbar: one icon button showing the current mode, with the choices in a menu — three
    // always-visible toggles took the space of the search field and read as clutter.
    const items: MenuProps['items'] = MODES.map((value) => ({
      key: value,
      icon: <Icon icon={MODE_ICONS[value]} variant="action" />,
      label: (
        <span className="ml-theme-menu__item">
          <span>{t(MODE_LABEL_KEYS[value])}</span>
          <span className="ml-theme-menu__check" aria-hidden>
            {value === mode ? <Icon icon={Check} variant="micro" strokeWidth={2.25} /> : null}
          </span>
        </span>
      )
    }))
    const label = `${t('settings.appearance.modeTitle')}: ${t(MODE_LABEL_KEYS[mode])}`
    return (
      <Dropdown
        trigger={['click']}
        placement="bottomRight"
        menu={{
          items,
          selectable: true,
          selectedKeys: [mode],
          onClick: ({ key }) => setMode(key as ThemeMode),
          className: 'ml-theme-menu'
        }}
      >
        <Tooltip title={label} placement="bottom">
          <button type="button" className="ml-icon-btn ml-action-btn" aria-label={label} aria-haspopup="menu">
            <MorphIcon iconKey={mode}>
              <Icon icon={MODE_ICONS[mode]} variant="toolbar" />
            </MorphIcon>
          </button>
        </Tooltip>
      </Dropdown>
    )
  }

  const control = (
    <Segmented
      className="ml-theme-toggle"
      value={mode}
      onChange={(v) => setMode(v as ThemeMode)}
      options={MODES.map((value) => ({
        value,
        icon: <Icon icon={MODE_ICONS[value]} variant="toolbar" />,
        ...(labeled ? { label: t(MODE_LABEL_KEYS[value]) } : {})
      }))}
      size="middle"
      block
    />
  )

  if (labeled) return control
  return <Tooltip title={t('settings.appearance.modeTitle')}>{control}</Tooltip>
}
