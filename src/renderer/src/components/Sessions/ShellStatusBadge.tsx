import { useTranslation } from 'react-i18next'
import { StatusBadge } from '../ui/StatusBadge'
import type { ShellViewStatus } from '../Terminal/shellTerminals'

/** A shell's state as its view sees it. */
export function ShellStatusBadge({ status }: { status: ShellViewStatus }): React.JSX.Element {
  const { t } = useTranslation()
  const variant = status === 'connecting' ? 'pending' : status === 'connected' ? 'running' : 'default'
  return <StatusBadge label={t(`sessions.status.${status}`)} variant={variant} />
}
