import { spawn } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from 'electron'

function debugLog(message: string): void {
  try {
    const logPath = join(app.getPath('logs'), 'fix-shell-path.log')
    appendFileSync(logPath, `[${new Date().toISOString()}] ${message}\n`)
  } catch {
    // best-effort diagnostics only
  }
}

/** Hard cap: a broken shell profile must not hold cluster connections hostage. */
const SHELL_ENV_TIMEOUT_MS = 15_000

/**
 * Keys from the login shell that must not leak into the app's own environment: they either
 * describe the throw-away shell itself or would change how later Electron/Node children start.
 */
const SKIP_KEYS = new Set([
  '_',
  'SHLVL',
  'PWD',
  'OLDPWD',
  'TERM',
  'PS1',
  'ELECTRON_RUN_AS_NODE',
  'ELECTRON_NO_ATTACH_CONSOLE',
  'NODE_OPTIONS',
  'POWERLEVEL9K_INSTANT_PROMPT'
])

let ready: Promise<void> = Promise.resolve()

/** Resolves once the login-shell environment has been merged (or the attempt gave up). */
export function whenShellEnvReady(): Promise<void> {
  return ready
}

/** Exported for tests. */
export function mergeShellEnv(target: NodeJS.ProcessEnv, shellEnv: Record<string, unknown>): string[] {
  const changed: string[] = []
  for (const [key, value] of Object.entries(shellEnv)) {
    if (SKIP_KEYS.has(key) || typeof value !== 'string') continue
    if (key === 'PATH' && value.trim() === '') continue
    if (target[key] !== value) {
      target[key] = value
      changed.push(key)
    }
  }
  return changed
}

function runShell(shell: string, script: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(shell, ['-ilc', script], {
      stdio: ['ignore', 'ignore', 'ignore'],
      detached: false,
      env: {
        ...process.env,
        POWERLEVEL9K_INSTANT_PROMPT: 'off',
        TERM: 'dumb',
        // Lets the app binary print its env as plain Node inside the shell.
        ELECTRON_RUN_AS_NODE: '1'
      }
    })
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`login shell did not finish within ${SHELL_ENV_TIMEOUT_MS / 1000}s`))
    }, SHELL_ENV_TIMEOUT_MS)
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    child.on('exit', () => {
      clearTimeout(timer)
      resolve()
    })
  })
}

async function loadShellEnv(): Promise<void> {
  let tmpDir: string | undefined
  const shell = process.env.SHELL || '/bin/zsh'
  try {
    tmpDir = mkdtempSync(join(tmpdir(), 'magiclens-env-'))
    const outFile = join(tmpDir, 'env.json')
    const pathFile = join(tmpDir, 'path.txt')
    // Output goes to files, never stdout: interactive startup (oh-my-zsh, p10k, nvm banners)
    // prints arbitrary text that would corrupt a piped capture.
    const dumpEnv = `require("fs").writeFileSync(process.argv[1], JSON.stringify(process.env))`
    const script =
      `printf '%s' "$PATH" > ${JSON.stringify(pathFile)}; ` +
      `${JSON.stringify(process.execPath)} -e '${dumpEnv}' ${JSON.stringify(outFile)}`
    await runShell(shell, script)

    let merged: string[] = []
    try {
      merged = mergeShellEnv(process.env, JSON.parse(readFileSync(outFile, 'utf8')) as Record<string, unknown>)
    } catch {
      // Full env dump failed (exotic shell) — fall back to PATH alone, as before.
      const shellPath = readFileSync(pathFile, 'utf8').trim()
      if (shellPath) {
        process.env.PATH = shellPath
        merged = ['PATH']
      }
    }
    debugLog(`success shell=${shell} keys=${merged.join(',')} PATH=${process.env.PATH}`)
  } catch (error) {
    debugLog(`error shell=${shell} ${error instanceof Error ? error.stack || error.message : String(error)}`)
    console.error('[fixShellPath] Failed to resolve login shell environment:', error)
  } finally {
    if (tmpDir) {
      try {
        rmSync(tmpDir, { recursive: true, force: true })
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

/**
 * macOS/Linux GUI apps launched from Finder/Dock do NOT inherit the user's shell profile, so
 * `process.env` is the bare launchd environment: PATH is `/usr/bin:/bin:/usr/sbin:/sbin` and
 * everything users export in ~/.zshrc is missing — HTTPS_PROXY / NO_PROXY, AWS_PROFILE,
 * AWS_REGION, KUBECONFIG, GOOGLE_APPLICATION_CREDENTIALS, USE_GKE_GCLOUD_AUTH_PLUGIN, custom CA
 * bundles. kubeconfig exec plugins then fail ("not found", wrong account) and proxied clusters
 * look like network errors, while the same kubeconfig works in a terminal or in Lens (which
 * imports the whole shell environment).
 *
 * This imports the full environment of the user's login+interactive shell. It runs
 * asynchronously — the previous synchronous version could block the main process (and the first
 * window) for up to 10 s on a slow shell profile. Anything that spawns user tools awaits
 * `whenShellEnvReady()` first.
 */
export function fixShellPath(): void {
  if (process.platform === 'win32') return
  if (!app.isPackaged) return // dev mode is already launched from a terminal with the full env
  ready = loadShellEnv()
}
