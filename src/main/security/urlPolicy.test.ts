import { describe, expect, it } from 'vitest'
import {
  appNavigationDecision,
  appPageFromDevUrl,
  appPageFromFile,
  externalOpenAllowed,
  guardRoleFor,
  isAppOrigin,
  isAppUrl,
  normalizeExternalUrl,
  webviewSrcAllowed,
  type AppPage
} from './urlPolicy'

const dev = appPageFromDevUrl('http://localhost:5188') as AppPage
const mac = appPageFromFile('/Applications/MagicLens.app/Contents/Resources/app.asar/out/renderer/index.html', 'darwin')
const win = appPageFromFile(
  'C:\\Users\\Zoë Q\\AppData\\Local\\Programs\\MagicLens\\resources\\app.asar\\out\\renderer\\index.html',
  'win32'
)

describe('externalOpenAllowed', () => {
  it('allows http and https', () => {
    expect(externalOpenAllowed('https://grafana.example.com/d/abc?x=1#y')).toBe(true)
    expect(externalOpenAllowed('http://localhost:8080')).toBe(true)
    expect(externalOpenAllowed('HTTPS://Example.com')).toBe(true)
  })

  it.each([
    ['file URL', 'file:///etc/passwd'],
    ['file URL on a share', 'file://fileserver/share/run.bat'],
    ['javascript URL', 'javascript:alert(1)'],
    ['data URL', 'data:text/html,<script>alert(1)</script>'],
    ['blob URL', 'blob:https://example.com/0f1e'],
    ['custom scheme', 'ms-msdt:/id PCWDiagnostic'],
    ['settings scheme', 'x-apple.systempreferences:com.apple.preference.security'],
    ['mailto', 'mailto:someone@example.com'],
    ['UNC path', '\\\\fileserver\\share\\run.bat'],
    ['Windows path', 'C:\\Windows\\System32\\calc.exe'],
    ['relative path', '../../etc/passwd'],
    ['scheme-less host', 'example.com/page'],
    ['empty string', ''],
    ['bare scheme', 'http://']
  ])('refuses a %s', (_name, url) => {
    expect(externalOpenAllowed(url)).toBe(false)
    expect(normalizeExternalUrl(url)).toBeNull()
  })

  it('refuses values that are not strings', () => {
    expect(externalOpenAllowed(undefined)).toBe(false)
    expect(externalOpenAllowed(null)).toBe(false)
    expect(externalOpenAllowed({ toString: () => 'https://example.com' })).toBe(false)
  })

  it('returns the parsed form of an allowed URL', () => {
    expect(normalizeExternalUrl('https://example.com/a b')).toBe('https://example.com/a%20b')
  })
})

describe('webviewSrcAllowed', () => {
  it('accepts web pages only', () => {
    expect(webviewSrcAllowed('http://127.0.0.1:3000/login')).toBe(true)
    expect(webviewSrcAllowed('https://argocd.example.com')).toBe(true)
    expect(webviewSrcAllowed('file:///Applications/MagicLens.app/x.html')).toBe(false)
    expect(webviewSrcAllowed('javascript:alert(1)')).toBe(false)
    expect(webviewSrcAllowed('data:text/html,hi')).toBe(false)
    expect(webviewSrcAllowed('about:blank')).toBe(false)
    expect(webviewSrcAllowed(undefined)).toBe(false)
  })
})

describe('appPageFromDevUrl', () => {
  it('reads the dev server origin', () => {
    expect(appPageFromDevUrl('http://localhost:5188/')).toEqual({ kind: 'origin', protocol: 'http:', host: 'localhost:5188' })
  })

  it('ignores a missing or non-web value', () => {
    expect(appPageFromDevUrl(undefined)).toBeNull()
    expect(appPageFromDevUrl('')).toBeNull()
    expect(appPageFromDevUrl('file:///tmp/index.html')).toBeNull()
    expect(appPageFromDevUrl('not a url')).toBeNull()
  })
})

describe('isAppUrl with the dev server', () => {
  it('accepts the dev origin with any path, query or hash', () => {
    expect(isAppUrl('http://localhost:5188/', dev)).toBe(true)
    expect(isAppUrl('http://localhost:5188/?mlTopology=1&clusterId=a#x', dev)).toBe(true)
    expect(isAppUrl('http://localhost:5188/src/main.tsx', dev)).toBe(true)
  })

  it('refuses another host, port or scheme', () => {
    expect(isAppUrl('http://localhost:5189/', dev)).toBe(false)
    expect(isAppUrl('https://localhost:5188/', dev)).toBe(false)
    expect(isAppUrl('http://localhost.evil.example:5188/', dev)).toBe(false)
    expect(isAppUrl('http://localhost:5188@evil.example/', dev)).toBe(false)
    expect(isAppUrl('http://127.0.0.1:5188/', dev)).toBe(false)
  })

  it('refuses script, data, blob and file URLs', () => {
    expect(isAppUrl('javascript:alert(1)', dev)).toBe(false)
    expect(isAppUrl('data:text/html,hi', dev)).toBe(false)
    expect(isAppUrl('blob:http://localhost:5188/2a4c', dev)).toBe(false)
    expect(isAppUrl('file:///tmp/index.html', dev)).toBe(false)
    expect(isAppUrl('', dev)).toBe(false)
    expect(isAppUrl(undefined, dev)).toBe(false)
  })
})

describe('isAppUrl with the packaged page', () => {
  it('accepts the packaged index.html with any query or hash', () => {
    const base = 'file:///Applications/MagicLens.app/Contents/Resources/app.asar/out/renderer/index.html'
    expect(isAppUrl(base, mac)).toBe(true)
    expect(isAppUrl(`${base}?mlMollyHud=1`, mac)).toBe(true)
    expect(isAppUrl(`${base}#/settings`, mac)).toBe(true)
  })

  it('refuses any other local file', () => {
    expect(isAppUrl('file:///etc/passwd', mac)).toBe(false)
    expect(isAppUrl('file:///Applications/MagicLens.app/Contents/Resources/app.asar/out/renderer/other.html', mac)).toBe(false)
    expect(isAppUrl('file:///Users/me/Downloads/index.html', mac)).toBe(false)
    expect(isAppUrl('file:///applications/magiclens.app/Contents/Resources/app.asar/out/renderer/index.html', mac)).toBe(false)
  })

  it('refuses the same path on a network share', () => {
    expect(
      isAppUrl('file://fileserver/Applications/MagicLens.app/Contents/Resources/app.asar/out/renderer/index.html', mac)
    ).toBe(false)
  })

  it('refuses web, script and data URLs', () => {
    expect(isAppUrl('https://example.com/index.html', mac)).toBe(false)
    expect(isAppUrl('http://localhost:5188/', mac)).toBe(false)
    expect(isAppUrl('javascript:alert(1)', mac)).toBe(false)
    expect(isAppUrl('data:text/html,hi', mac)).toBe(false)
    expect(isAppUrl('not a url', mac)).toBe(false)
  })

  it('matches a Windows path with spaces, non-ASCII letters and either drive-letter case', () => {
    const tail = '/Users/Zo%C3%AB%20Q/AppData/Local/Programs/MagicLens/resources/app.asar/out/renderer/index.html'
    expect(isAppUrl(`file:///C:${tail}?mlTopology=1`, win)).toBe(true)
    expect(isAppUrl(`file:///c:${tail}`, win)).toBe(true)
    expect(isAppUrl('file:///C:/Windows/System32/drivers/etc/hosts', win)).toBe(false)
    expect(isAppUrl(`file://fileserver/C:${tail}`, win)).toBe(false)
  })

  it('keeps a backslash in a POSIX file name', () => {
    const page = appPageFromFile('/opt/odd\\name/index.html', 'linux')
    expect(isAppUrl('file:///opt/odd%5Cname/index.html', page)).toBe(true)
    expect(isAppUrl('file:///opt/odd/name/index.html', page)).toBe(false)
  })
})

describe('isAppOrigin', () => {
  it('compares scheme and host for the dev server', () => {
    expect(isAppOrigin('http://localhost:5188', dev)).toBe(true)
    expect(isAppOrigin('http://localhost:3000', dev)).toBe(false)
    expect(isAppOrigin('https://grafana.example.com', dev)).toBe(false)
    expect(isAppOrigin('file:///', dev)).toBe(false)
  })

  it('accepts only local file origins for the packaged page', () => {
    expect(isAppOrigin('file:///', mac)).toBe(true)
    expect(isAppOrigin('file://fileserver/', mac)).toBe(false)
    expect(isAppOrigin('https://grafana.example.com', mac)).toBe(false)
    expect(isAppOrigin('null', mac)).toBe(false)
    expect(isAppOrigin(undefined, mac)).toBe(false)
  })
})

describe('guardRoleFor', () => {
  it('separates embedded apps and DevTools from app windows', () => {
    expect(guardRoleFor('webview')).toBe('guest')
    expect(guardRoleFor('remote')).toBe('none')
    expect(guardRoleFor('window')).toBe('app')
    expect(guardRoleFor('browserView')).toBe('app')
    expect(guardRoleFor('offscreen')).toBe('app')
    expect(guardRoleFor('backgroundPage')).toBe('app')
  })
})

describe('appNavigationDecision', () => {
  it('lets the app reload its own page', () => {
    expect(appNavigationDecision('http://localhost:5188/?mlTopology=1', dev)).toBe('allow')
  })

  it('sends a web link to the system browser instead of loading it in the window', () => {
    expect(appNavigationDecision('https://attacker.example/steal', dev)).toBe('block-open-external')
    expect(appNavigationDecision('http://localhost:3000/', dev)).toBe('block-open-external')
    expect(appNavigationDecision('https://attacker.example/steal', mac)).toBe('block-open-external')
  })

  it('drops everything else', () => {
    expect(appNavigationDecision('file:///etc/passwd', dev)).toBe('block')
    expect(appNavigationDecision('file:///etc/passwd', mac)).toBe('block')
    expect(appNavigationDecision('javascript:alert(1)', mac)).toBe('block')
    expect(appNavigationDecision('data:text/html,hi', mac)).toBe('block')
    expect(appNavigationDecision('ms-msdt:/id PCWDiagnostic', mac)).toBe('block')
    expect(appNavigationDecision('\\\\fileserver\\share\\x.html', mac)).toBe('block')
    expect(appNavigationDecision('', mac)).toBe('block')
  })
})
