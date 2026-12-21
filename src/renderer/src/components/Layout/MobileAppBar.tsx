import { Menu, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useGlobalSearchStore } from '../../stores/globalSearchStore'
import { Icon } from '../ui/Icon'
import { ClusterSwitcher } from '../ClusterTabs/ClusterSwitcher'
import { NotesNotificationBell } from '../Notes/NotesNotificationBell'
import { AiAssistantToggleButton } from './AiAssistantPanel'

const IS_MAC = navigator.platform.includes('Mac')

interface MobileAppBarProps {
  onMenuClick: () => void
}

export function MobileAppBar({ onMenuClick }: MobileAppBarProps): React.JSX.Element {
  const { t } = useTranslation()
  const openSearch = useGlobalSearchStore((s) => s.openSearch)
  const searchLabel = t('chrome.searchPlaceholder')
  return (
    <header
      className={`mobile-app-bar titlebar-drag-region${IS_MAC ? ' mobile-app-bar--traffic' : ''}`}
    >
      <button
        type="button"
        className="ml-icon-btn ml-action-btn titlebar-no-drag"
        aria-label="Open navigation"
        onClick={onMenuClick}
      >
        <Icon icon={Menu} variant="toolbar" />
      </button>
      {/* No room for a tab strip: one button switches between the open cluster tabs. */}
      <ClusterSwitcher />
      <div className="mobile-app-bar-actions titlebar-no-drag ml-chrome-actions__fixed">
        <span className="ml-chrome-actions__hit">
          <button
            type="button"
            className="ml-icon-btn ml-action-btn"
            aria-label={searchLabel}
            title={searchLabel}
            onClick={() => openSearch()}
          >
            <Icon icon={Search} variant="toolbar" />
          </button>
        </span>
        <span className="ml-chrome-actions__hit">
          <AiAssistantToggleButton />
        </span>
        <span className="ml-chrome-actions__hit">
          <NotesNotificationBell />
        </span>
      </div>
    </header>
  )
}
