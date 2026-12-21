import { beforeEach, describe, expect, it } from 'vitest'
import { useSettingsUiStore } from './settingsUiStore'

describe('settingsUiStore', () => {
  beforeEach(() => {
    useSettingsUiStore.setState({ open: false, section: 'general', pane: null })
  })

  it('opens the update status when asked for the old Updates page', () => {
    useSettingsUiStore.getState().openSettings('updates')
    expect(useSettingsUiStore.getState()).toMatchObject({ open: true, section: 'about', pane: 'overview' })
  })

  it('leaves the remembered pane alone for other sections', () => {
    useSettingsUiStore.getState().openSettings('appearance')
    expect(useSettingsUiStore.getState()).toMatchObject({ section: 'appearance', pane: null })
  })

  it('clears a handled pane request', () => {
    useSettingsUiStore.getState().setSection('updates')
    expect(useSettingsUiStore.getState().pane).toBe('overview')
    useSettingsUiStore.getState().clearPane()
    expect(useSettingsUiStore.getState().pane).toBeNull()
  })
})
