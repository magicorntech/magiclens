import { describe, expect, it } from 'vitest'
import { isPermissionAllowed, permissionScope } from './permissionPolicy'
import { appPageFromDevUrl, appPageFromFile, type AppPage } from './urlPolicy'

const dev = appPageFromDevUrl('http://localhost:5188') as AppPage
const packaged = appPageFromFile('/Applications/MagicLens.app/Contents/Resources/app.asar/out/renderer/index.html', 'darwin')
const packagedUrl = 'file:///Applications/MagicLens.app/Contents/Resources/app.asar/out/renderer/index.html'

describe('permissionScope', () => {
  it('treats every non-default session as an embedded app, whatever it claims to be', () => {
    expect(
      permissionScope({ isDefaultSession: false, requestingUrl: 'http://localhost:5188/', appPage: dev })
    ).toBe('embedded')
    expect(permissionScope({ isDefaultSession: false, requestingUrl: packagedUrl, appPage: packaged })).toBe('embedded')
  })

  it('recognises the app page in the default session', () => {
    expect(
      permissionScope({ isDefaultSession: true, requestingUrl: 'http://localhost:5188/?mlMollyHud=1', appPage: dev })
    ).toBe('app')
    expect(
      permissionScope({ isDefaultSession: true, requestingUrl: `${packagedUrl}?mlMollyHud=1`, appPage: packaged })
    ).toBe('app')
  })

  it('does not trust another page that landed in the default session', () => {
    expect(
      permissionScope({ isDefaultSession: true, requestingUrl: 'https://attacker.example/', appPage: dev })
    ).toBe('embedded')
    expect(
      permissionScope({ isDefaultSession: true, requestingUrl: 'file:///Users/me/Downloads/page.html', appPage: packaged })
    ).toBe('embedded')
    expect(permissionScope({ isDefaultSession: true, requestingUrl: 'about:srcdoc', appPage: packaged })).toBe('embedded')
  })

  it('prefers the frame URL over the origin', () => {
    expect(
      permissionScope({
        isDefaultSession: true,
        requestingUrl: 'https://attacker.example/frame',
        requestingOrigin: 'http://localhost:5188',
        appPage: dev
      })
    ).toBe('embedded')
  })

  it('falls back to the origin when a check carries no frame URL', () => {
    expect(permissionScope({ isDefaultSession: true, requestingOrigin: 'http://localhost:5188', appPage: dev })).toBe('app')
    expect(permissionScope({ isDefaultSession: true, requestingOrigin: 'file:///', appPage: packaged })).toBe('app')
    expect(
      permissionScope({ isDefaultSession: true, requestingOrigin: 'https://grafana.example.com', appPage: packaged })
    ).toBe('embedded')
  })

  it('is embedded when nothing identifies the requester', () => {
    expect(permissionScope({ isDefaultSession: true, appPage: dev })).toBe('embedded')
    expect(permissionScope({ isDefaultSession: true, requestingUrl: '', requestingOrigin: '', appPage: dev })).toBe('embedded')
  })
})

describe('isPermissionAllowed', () => {
  it('gives embedded apps only clipboard write and fullscreen', () => {
    expect(isPermissionAllowed('clipboard-sanitized-write', 'embedded')).toBe(true)
    expect(isPermissionAllowed('fullscreen', 'embedded')).toBe(true)
  })

  it.each([
    'media',
    'mediaKeySystem',
    'geolocation',
    'notifications',
    'midi',
    'midiSysex',
    'hid',
    'serial',
    'usb',
    'clipboard-read',
    'deprecated-sync-clipboard-read',
    'display-capture',
    'pointerLock',
    'keyboardLock',
    'openExternal',
    'idle-detection',
    'speaker-selection',
    'storage-access',
    'top-level-storage-access',
    'window-management',
    'fileSystem',
    'unknown',
    'something-new'
  ])('denies %s to an embedded app', (permission) => {
    expect(isPermissionAllowed(permission, 'embedded')).toBe(false)
  })

  it('lets the app page use the microphone, the clipboard and notifications', () => {
    expect(isPermissionAllowed('media', 'app')).toBe(true)
    expect(isPermissionAllowed('media', 'app', { video: false })).toBe(true)
    expect(isPermissionAllowed('clipboard-read', 'app')).toBe(true)
    expect(isPermissionAllowed('clipboard-sanitized-write', 'app')).toBe(true)
    expect(isPermissionAllowed('notifications', 'app')).toBe(true)
    expect(isPermissionAllowed('fullscreen', 'app')).toBe(true)
  })

  it('refuses the camera even to the app page', () => {
    expect(isPermissionAllowed('media', 'app', { video: true })).toBe(false)
  })

  it.each(['geolocation', 'midi', 'midiSysex', 'hid', 'serial', 'usb', 'display-capture', 'openExternal', 'unknown', 'something-new'])(
    'denies %s to the app page too',
    (permission) => {
      expect(isPermissionAllowed(permission, 'app')).toBe(false)
    }
  )
})
