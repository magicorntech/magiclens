import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC } from '@shared/ipc-contract'
import type { UpdateSettings, UpdateState } from '@shared/types/update'

interface FakeWindow {
  destroyed: boolean
  isDestroyed: () => boolean
  webContents: { isDestroyed: () => boolean; send: ReturnType<typeof vi.fn> }
}

function fakeWindow(): FakeWindow {
  const window: FakeWindow = {
    destroyed: false,
    isDestroyed: () => window.destroyed,
    webContents: { isDestroyed: () => window.destroyed, send: vi.fn() }
  }
  return window
}

function lastState(window: FakeWindow): UpdateState | undefined {
  const call = window.webContents.send.mock.calls.at(-1)
  expect(call?.[0]).toBe(IPC.UPDATE_STATE_CHANGED)
  return call?.[1] as UpdateState | undefined
}

async function loadService(overrides: Partial<UpdateSettings> = {}) {
  vi.resetModules()
  const settings: UpdateSettings = {
    checkAutomatically: false,
    checkOnStartup: false,
    includePrerelease: false,
    autoDownload: false,
    askBeforeInstall: true,
    ...overrides
  }
  const windows: FakeWindow[] = []
  const updater = Object.assign(new EventEmitter(), {
    checkForUpdates: vi.fn(async (): Promise<unknown> => null),
    downloadUpdate: vi.fn(async (): Promise<unknown> => []),
    quitAndInstall: vi.fn(),
    allowPrerelease: false,
    autoDownload: true,
    autoInstallOnAppQuit: false,
    forceDevUpdateConfig: true,
    disableWebInstaller: false
  })
  const prepareForInstallerQuit = vi.fn(async () => undefined)

  vi.doMock('electron', () => ({
    app: { isPackaged: true, getVersion: () => '1.0.0', isInApplicationsFolder: () => true },
    autoUpdater: new EventEmitter(),
    BrowserWindow: { getAllWindows: () => windows },
    dialog: {},
    net: { isOnline: () => true },
    shell: { openExternal: vi.fn() }
  }))
  vi.doMock('electron-updater', () => ({
    autoUpdater: updater,
    CancellationToken: class {
      cancelled = false
      cancel(): void {
        this.cancelled = true
      }
    }
  }))
  vi.doMock('../persistence/appSettings', () => ({
    getSkippedVersion: () => null,
    getUpdateSettings: () => settings,
    setSkippedVersion: vi.fn(),
    setUpdateSettings: vi.fn()
  }))
  vi.doMock('../appShutdown', () => ({ prepareForInstallerQuit }))

  const service = await import('./autoUpdateService')
  return { service, updater, windows, prepareForInstallerQuit }
}

/** electron-updater emits `error` and then rejects `checkForUpdates()` with the same object. */
function failCheckWith(updater: EventEmitter & { checkForUpdates: ReturnType<typeof vi.fn> }, error: Error): void {
  updater.checkForUpdates.mockImplementation(async () => {
    updater.emit('checking-for-update')
    updater.emit('error', error)
    throw error
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const id of ['electron', 'electron-updater', '../persistence/appSettings', '../appShutdown']) vi.doUnmock(id)
})

describe('status broadcast', () => {
  it('reaches a window created after the updater started', async () => {
    const { service, updater, windows } = await loadService()
    const first = fakeWindow()
    windows.push(first)
    service.initAutoUpdater()
    expect(lastState(first)?.currentVersion).toBe('1.0.0')

    // macOS: the main window is closed, the app keeps running, a new window is opened later.
    first.destroyed = true
    first.webContents.send.mockClear()
    const second = fakeWindow()
    windows.splice(0, 1, second)

    updater.emit('update-available', { version: '1.1.0', releaseNotes: 'Fixes', releaseDate: '2026-12-01' })
    expect(lastState(second)?.phase).toBe('available')
    expect(lastState(second)?.latestVersion).toBe('1.1.0')
    expect(first.webContents.send).not.toHaveBeenCalled()
  })

  it('reaches every open window and skips destroyed ones', async () => {
    const { service, updater, windows } = await loadService()
    const main = fakeWindow()
    const topology = fakeWindow()
    const closed = fakeWindow()
    closed.destroyed = true
    windows.push(main, closed, topology)
    service.initAutoUpdater()

    updater.emit('update-not-available')
    expect(lastState(main)?.phase).toBe('not-available')
    expect(lastState(topology)?.phase).toBe('not-available')
    expect(closed.webContents.send).not.toHaveBeenCalled()
  })
})

describe('checking for updates', () => {
  const notPublished = new Error('Cannot find latest-mac.yml in the latest release artifacts: HttpError: 404')

  it('tells a manual check that the release is still being published', async () => {
    const { service, updater } = await loadService()
    service.initAutoUpdater()
    failCheckWith(updater, notPublished)

    await service.checkForUpdates({ manual: true })

    const state = service.getUpdateState()
    expect(state.phase).toBe('error')
    expect(state.errorKind).toBe('check')
    expect(state.error).toMatch(/still being published/)
  })

  it('stays quiet when a background check finds the release unpublished', async () => {
    const { service, updater } = await loadService()
    service.initAutoUpdater()
    failCheckWith(updater, notPublished)

    await service.checkForUpdates({ manual: false })

    const state = service.getUpdateState()
    expect(state.phase).toBe('idle')
    expect(state.error).toBeNull()
  })

  it('keeps the error of a failed manual check on screen', async () => {
    const { service, updater } = await loadService()
    service.initAutoUpdater()
    failCheckWith(updater, new Error('net::ERR_CONNECTION_RESET'))

    await service.checkForUpdates({ manual: true })

    const state = service.getUpdateState()
    expect(state.phase).toBe('error')
    expect(state.errorKind).toBe('check')
    expect(state.error).toBe('net::ERR_CONNECTION_RESET')
  })

  it('reports a rejection that no error event announced', async () => {
    const { service, updater } = await loadService()
    service.initAutoUpdater()
    updater.checkForUpdates.mockRejectedValue(new Error('boom'))

    await service.checkForUpdates({ manual: true })

    expect(service.getUpdateState()).toMatchObject({ phase: 'error', errorKind: 'check', error: 'boom' })
  })

  it('never shows a failed background check', async () => {
    const { service, updater } = await loadService()
    service.initAutoUpdater()
    failCheckWith(updater, new Error('net::ERR_CONNECTION_RESET'))

    await service.checkForUpdates({ manual: false })

    expect(service.getUpdateState()).toMatchObject({ phase: 'idle', error: null, errorKind: null })
  })
})

describe('automatic install after download', () => {
  it('restarts into the update when nothing objects', async () => {
    const { service, updater, prepareForInstallerQuit } = await loadService({ askBeforeInstall: false })
    service.initAutoUpdater()

    updater.emit('update-downloaded')
    expect(service.getUpdateState().phase).toBe('downloaded')
    await vi.advanceTimersByTimeAsync(1000)

    expect(service.getUpdateState().phase).toBe('installing')
    expect(prepareForInstallerQuit).toHaveBeenCalledTimes(1)
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1)
    expect(service.isAutoInstallDeferred()).toBe(false)
  })

  it('skips the restart while the guard reports work in progress', async () => {
    const { service, updater, windows, prepareForInstallerQuit } = await loadService({ askBeforeInstall: false })
    const window = fakeWindow()
    windows.push(window)
    service.initAutoUpdater()
    const guard = vi.fn(() => true)
    service.setAutoInstallGuard(guard)

    updater.emit('update-downloaded')
    // Asked when the restart is due, so a session opened in the meantime still counts.
    expect(guard).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)

    expect(guard).toHaveBeenCalledTimes(1)
    expect(service.getUpdateState().phase).toBe('downloaded')
    expect(lastState(window)?.phase).toBe('downloaded')
    expect(service.isAutoInstallDeferred()).toBe(true)
    expect(prepareForInstallerQuit).not.toHaveBeenCalled()
    expect(updater.quitAndInstall).not.toHaveBeenCalled()

    // It does not come back on its own later in the session either.
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)
    expect(updater.quitAndInstall).not.toHaveBeenCalled()
  })

  it('installs once the guard clears', async () => {
    const { service, updater } = await loadService({ askBeforeInstall: false })
    service.initAutoUpdater()
    service.setAutoInstallGuard(() => false)

    updater.emit('update-downloaded')
    await vi.advanceTimersByTimeAsync(1000)

    expect(service.getUpdateState().phase).toBe('installing')
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1)
  })

  it('does not restart when the guard itself fails', async () => {
    const { service, updater } = await loadService({ askBeforeInstall: false })
    service.initAutoUpdater()
    service.setAutoInstallGuard(() => {
      throw new Error('registry gone')
    })

    updater.emit('update-downloaded')
    await vi.advanceTimersByTimeAsync(1000)

    expect(service.getUpdateState().phase).toBe('downloaded')
    expect(service.isAutoInstallDeferred()).toBe(true)
    expect(updater.quitAndInstall).not.toHaveBeenCalled()
  })

  it('still installs a deferred update when the user asks', async () => {
    const { service, updater } = await loadService({ askBeforeInstall: false })
    service.initAutoUpdater()
    const guard = vi.fn(() => true)
    service.setAutoInstallGuard(guard)
    updater.emit('update-downloaded')
    await vi.advanceTimersByTimeAsync(1000)
    expect(service.isAutoInstallDeferred()).toBe(true)

    service.installUpdate()
    await vi.advanceTimersByTimeAsync(0)

    expect(guard).toHaveBeenCalledTimes(1)
    expect(service.getUpdateState().phase).toBe('installing')
    expect(service.isAutoInstallDeferred()).toBe(false)
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1)
  })

  it('leaves the choice to the user when "ask before install" is on', async () => {
    const { service, updater } = await loadService({ askBeforeInstall: true })
    service.initAutoUpdater()
    const guard = vi.fn(() => true)
    service.setAutoInstallGuard(guard)

    updater.emit('update-downloaded')
    await vi.advanceTimersByTimeAsync(5000)

    expect(guard).not.toHaveBeenCalled()
    expect(service.getUpdateState().phase).toBe('downloaded')
    expect(service.isAutoInstallDeferred()).toBe(false)
    expect(updater.quitAndInstall).not.toHaveBeenCalled()
  })
})
