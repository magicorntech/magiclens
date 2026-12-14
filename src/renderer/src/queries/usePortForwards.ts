import { useQuery } from '@tanstack/react-query'
import { useIsWindowFocused } from '../stores/useIsWindowFocused'

/** Forward state changes only through user actions or a dropped tunnel: poll gently, and only while focused. */
const PORT_FORWARD_POLL_MS = 5_000

export function usePortForwards(clusterId: string) {
  const focused = useIsWindowFocused()
  return useQuery({
    queryKey: ['port-forwards', clusterId],
    queryFn: () => window.api.portForward.list({ clusterId }),
    enabled: !!clusterId,
    refetchInterval: focused ? PORT_FORWARD_POLL_MS : false
  })
}

export function usePortForwardsAll() {
  const focused = useIsWindowFocused()
  return useQuery({
    queryKey: ['port-forwards', 'all'],
    queryFn: () => window.api.portForward.listAll(),
    refetchInterval: focused ? PORT_FORWARD_POLL_MS : false
  })
}
