import { EventEmitter } from 'node:events'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const electron = vi.hoisted(() => ({
  appListeners: new Map<string, (...args: unknown[]) => void>(),
  app: { isPackaged: false, on: vi.fn() },
  shell: { openExternal: vi.fn(async (_url: string) => undefined) }
}))

vi.mock('electron', () => ({ app: electron.app, shell: electron.shell }))

type OpenHandler = (details: { url: string }) => { action: string }

function fakeContents(type: string) {
  let openHandler: OpenHandler | null = null
  return Object.assign(new EventEmitter(), {
    getType: () => type,
    setWindowOpenHandler: vi.fn((handler: OpenHandler) => {
      openHandler = handler
    }),
    open: (url: string) => openHandler?.({ url })
  })
}

function navigation(url: string, isMainFrame = true) {
  return { url, isMainFrame, preventDefault: vi.fn() }
}

// electron-vite types this variable as read-only.
const env = process.env as Record<string, string | undefined>

async function loadGuard(options: { packaged: boolean; devUrl?: string }) {
  vi.resetModules()
  electron.app.isPackaged = options.packaged
  if (options.devUrl) env['ELECTRON_RENDERER_URL'] = options.devUrl
  else delete env['ELECTRON_RENDERER_URL']
  return import('./navigationGuard')
}

const savedDevUrl = env['ELECTRON_RENDERER_URL']

beforeEach(() => {
  electron.appListeners.clear()
  electron.app.on.mockReset()
  electron.app.on.mockImplementation((event: string, listener: (...args: unknown[]) => void) => {
    electron.appListeners.set(event, listener)
  })
  electron.shell.openExternal.mockClear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  if (savedDevUrl === undefined) delete env['ELECTRON_RENDERER_URL']
  else env['ELECTRON_RENDERER_URL'] = savedDevUrl
})

describe('installNavigationGuard', () => {
  it('guards every web contents created after it, and installs once', async () => {
    const guard = await loadGuard({ packaged: false, devUrl: 'http://localhost:5188' })
    guard.installNavigationGuard()
    guard.installNavigationGuard()
    expect(electron.app.on).toHaveBeenCalledTimes(1)

    const contents = fakeContents('window')
    electron.appListeners.get('web-contents-created')?.({}, contents)
    expect(contents.setWindowOpenHandler).toHaveBeenCalledTimes(1)
    expect(contents.listenerCount('will-navigate')).toBe(1)
  })
})

describe('app windows in development', () => {
  async function guarded(type = 'window') {
    const guard = await loadGuard({ packaged: false, devUrl: 'http://localhost:5188' })
    const contents = fakeContents(type)
    guard.guardWebContents(contents as never)
    return contents
  }

  it('lets the window reload its own page', async () => {
    const contents = await guarded()
    const event = navigation('http://localhost:5188/?mlTopology=1')
    contents.emit('will-navigate', event)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(electron.shell.openExternal).not.toHaveBeenCalled()
  })

  it('opens a web link in the system browser instead of loading it', async () => {
    const contents = await guarded()
    const event = navigation('https://attacker.example/steal')
    contents.emit('will-navigate', event)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(electron.shell.openExternal).toHaveBeenCalledWith('https://attacker.example/steal')
  })

  it.each(['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hi', 'ms-msdt:/id x', '\\\\server\\share\\x.html'])(
    'blocks %s without opening anything',
    async (url) => {
      const contents = await guarded()
      const event = navigation(url)
      contents.emit('will-navigate', event)
      expect(event.preventDefault).toHaveBeenCalledTimes(1)
      expect(electron.shell.openExternal).not.toHaveBeenCalled()
    }
  )

  it('blocks a main-frame redirect away from the app and ignores sub-frame redirects', async () => {
    const contents = await guarded()
    const mainFrame = navigation('https://attacker.example/')
    contents.emit('will-redirect', mainFrame)
    expect(mainFrame.preventDefault).toHaveBeenCalledTimes(1)

    const subFrame = navigation('https://www.youtube.com/embed/x', false)
    contents.emit('will-redirect', subFrame)
    expect(subFrame.preventDefault).not.toHaveBeenCalled()
  })

  it('never opens a new app window: web links go to the browser, the rest is dropped', async () => {
    const contents = await guarded()
    expect(contents.open('http://localhost:8080/')).toEqual({ action: 'deny' })
    expect(electron.shell.openExternal).toHaveBeenCalledWith('http://localhost:8080/')

    electron.shell.openExternal.mockClear()
    expect(contents.open('file:///etc/passwd')).toEqual({ action: 'deny' })
    expect(contents.open('javascript:alert(1)')).toEqual({ action: 'deny' })
    expect(contents.open('ms-msdt:/id x')).toEqual({ action: 'deny' })
    expect(electron.shell.openExternal).not.toHaveBeenCalled()
  })

  it('strips preload and Node access from a webview and accepts a web page', async () => {
    const contents = await guarded()
    const event = { preventDefault: vi.fn() }
    const webPreferences: Record<string, unknown> = {
      preload: '/tmp/evil.js',
      preloadURL: 'file:///tmp/evil.js',
      nodeIntegration: true,
      nodeIntegrationInSubFrames: true,
      nodeIntegrationInWorker: true,
      contextIsolation: false,
      sandbox: false,
      webSecurity: false
    }
    contents.emit('will-attach-webview', event, webPreferences, { src: 'https://grafana.example.com/' })
    expect(webPreferences).toEqual({
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true
    })
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it.each(['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hi', 'about:blank', ''])(
    'refuses to attach a webview pointed at %s',
    async (src) => {
      const contents = await guarded()
      const event = { preventDefault: vi.fn() }
      contents.emit('will-attach-webview', event, {}, { src })
      expect(event.preventDefault).toHaveBeenCalledTimes(1)
    }
  )
})

describe('the packaged app', () => {
  const indexHtml = join(dirname(fileURLToPath(import.meta.url)), '../renderer/index.html')
  const appUrl = pathToFileURL(indexHtml).href

  it('keeps app windows on the packaged page and ignores a stray dev-server variable', async () => {
    const guard = await loadGuard({ packaged: true, devUrl: 'http://localhost:5188' })
    const contents = fakeContents('window')
    guard.guardWebContents(contents as never)

    const own = navigation(`${appUrl}?mlMollyHud=1`)
    contents.emit('will-navigate', own)
    expect(own.preventDefault).not.toHaveBeenCalled()

    const otherFile = navigation(pathToFileURL(join(dirname(indexHtml), 'other.html')).href)
    contents.emit('will-navigate', otherFile)
    expect(otherFile.preventDefault).toHaveBeenCalledTimes(1)

    const devServer = navigation('http://localhost:5188/')
    contents.emit('will-navigate', devServer)
    expect(devServer.preventDefault).toHaveBeenCalledTimes(1)
  })
})

describe('embedded apps and DevTools', () => {
  it('lets a webview guest navigate, but sends its popups to the system browser', async () => {
    const guard = await loadGuard({ packaged: false, devUrl: 'http://localhost:5188' })
    const guest = fakeContents('webview')
    guard.guardWebContents(guest as never)

    expect(guest.listenerCount('will-navigate')).toBe(0)
    expect(guest.listenerCount('will-redirect')).toBe(0)
    expect(guest.open('https://docs.example.com/')).toEqual({ action: 'deny' })
    expect(electron.shell.openExternal).toHaveBeenCalledWith('https://docs.example.com/')

    electron.shell.openExternal.mockClear()
    expect(guest.open('file:///etc/passwd')).toEqual({ action: 'deny' })
    expect(electron.shell.openExternal).not.toHaveBeenCalled()
  })

  it('leaves the DevTools front-end alone', async () => {
    const guard = await loadGuard({ packaged: false, devUrl: 'http://localhost:5188' })
    const devtools = fakeContents('remote')
    guard.guardWebContents(devtools as never)
    expect(devtools.setWindowOpenHandler).not.toHaveBeenCalled()
    expect(devtools.listenerCount('will-navigate')).toBe(0)
  })
})
