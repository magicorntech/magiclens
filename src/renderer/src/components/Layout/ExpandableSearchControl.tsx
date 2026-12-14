import { Tooltip } from 'antd'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatShortcutBinding } from '@shared/types/keyboardShortcuts'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { useGlobalSearchStore } from '../../stores/globalSearchStore'
import { Icon } from '../ui/Icon'

interface ExpandableSearchControlProps {
  /** Extra class for placement (tab strip vs top bar). */
  className?: string
}

/**
 * Always-open search control; click opens the global search palette. Laid out like every other
 * search field in the app (styles/search-fields.css): icon, placeholder, then the shortcut.
 */
export function ExpandableSearchControl({
  className
}: ExpandableSearchControlProps): React.JSX.Element {
  const { t } = useTranslation()
  const openSearch = useGlobalSearchStore((s) => s.openSearch)
  const searchShortcut = useDisplaySettingsStore((s) => s.keyboardShortcuts.globalSearch)
  const isMac = navigator.platform.includes('Mac')
  const label = t('chrome.searchPlaceholder')

  return (
    <span className="ml-expandable-search-host">
      <Tooltip title={label} placement="bottom">
        <button
          type="button"
          className={`app-top-bar-search ml-search-field is-expanded${className ? ` ${className}` : ''}`}
          aria-label={label}
          onClick={() => openSearch()}
        >
          <span className="app-top-bar-search-icon ml-search-field__icon">
            <Icon icon={Search} variant="micro" />
          </span>
          <span className="app-top-bar-search-text">{label}</span>
          <kbd className="app-top-bar-kbd">{formatShortcutBinding(searchShortcut, isMac)}</kbd>
        </button>
      </Tooltip>
    </span>
  )
}
