// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '../../i18n'
import { useNotesStore } from '../../stores/notesStore'
import { NotesNotificationBell } from './NotesNotificationBell'

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
}

if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false
    }) as MediaQueryList
}

describe('Notifications bell', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    void i18n.changeLanguage('en')
    useNotesStore.setState({
      inboxOpen: false,
      notes: [],
      inbox: [
        {
          id: 'spark-1',
          noteId: 'note-1',
          title: 'Standup reminder',
          body: 'Check the deploy',
          firedAt: '2026-10-19T12:00:00.000Z',
          read: false,
          source: 'note'
        },
        {
          id: 'c1:pod:shop/web',
          noteId: 'alert:c1:pod:shop/web',
          title: 'web is crash looping',
          body: 'prod · back-off',
          firedAt: '2026-10-19T12:01:00.000Z',
          read: false,
          source: 'cluster',
          clusterId: 'c1',
          clusterName: 'prod-eu',
          severity: 'error',
          alertType: 'crashLoop',
          resourceKind: 'Pods',
          resourceName: 'web',
          namespace: 'shop'
        },
        {
          id: 'c2:pod:obs/exporter',
          noteId: 'alert:c2:pod:obs/exporter',
          title: 'exporter restarted 88 times',
          body: 'Running',
          firedAt: '2026-10-19T12:02:00.000Z',
          read: false,
          source: 'cluster',
          clusterId: 'c2',
          clusterName: 'staging',
          severity: 'warning',
          alertType: 'restartsHigh',
          resourceKind: 'Pods',
          resourceName: 'exporter',
          namespace: 'obs'
        }
      ]
    })
  })

  it('uses the Notifications label and lists spark and cluster items', () => {
    render(<NotesNotificationBell />)
    // The bell's name carries the unread count, so screen readers hear it too.
    fireEvent.click(screen.getByRole('button', { name: 'Notifications (3 unread)' }))
    expect(screen.getByText('Notifications')).toBeTruthy()
    expect(screen.getByText('Standup reminder')).toBeTruthy()
    expect(screen.getByTitle('web is crash looping')).toBeTruthy()
  })

  it('leads with what happened and puts the resource on its own line', () => {
    render(<NotesNotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: 'Notifications (3 unread)' }))
    expect(screen.getByText('Is crash looping')).toBeTruthy()
    expect(screen.getByText('Restarted 88 times')).toBeTruthy()
    expect(screen.getByText('exporter')).toBeTruthy()
  })

  it('groups alerts by cluster and keeps Sparks reminders in their own group', () => {
    render(<NotesNotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: 'Notifications (3 unread)' }))
    expect(screen.getByText('prod-eu')).toBeTruthy()
    expect(screen.getByText('staging')).toBeTruthy()
    expect(screen.getByText('Sparks reminders')).toBeTruthy()
    // Collapsing a group hides its rows only.
    fireEvent.click(screen.getByRole('button', { name: 'Hide staging' }))
    expect(screen.queryByTitle('exporter restarted 88 times')).toBeNull()
    expect(screen.getByTitle('web is crash looping')).toBeTruthy()
  })

  it('filters by severity and searches names, namespaces and clusters', () => {
    render(<NotesNotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: 'Notifications (3 unread)' }))
    fireEvent.click(screen.getByRole('button', { name: /Warnings/ }))
    expect(screen.getByTitle('exporter restarted 88 times')).toBeTruthy()
    expect(screen.queryByTitle('web is crash looping')).toBeNull()
    expect(screen.queryByText('Standup reminder')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /All/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Search notifications' }), { target: { value: 'shop' } })
    expect(screen.getByTitle('web is crash looping')).toBeTruthy()
    expect(screen.queryByTitle('exporter restarted 88 times')).toBeNull()
    expect(screen.getByText('1 of 3')).toBeTruthy()
  })

  it('dismisses one notification without touching the rest', () => {
    render(<NotesNotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: 'Notifications (3 unread)' }))
    const dismiss = screen.getAllByRole('button', { name: 'Dismiss' })
    fireEvent.click(dismiss[0])
    expect(useNotesStore.getState().inbox).toHaveLength(2)
  })
})
