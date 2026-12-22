import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * A callback whose identity never changes but always calls the latest `fn`. Pass it to memoised
 * children (tables, widgets) so a parent re-render with new closures does not re-render them.
 * Only call the result from event handlers or effects, never during render.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn)
  useLayoutEffect(() => {
    ref.current = fn
  })
  return useCallback((...args: A) => ref.current(...args), [])
}
