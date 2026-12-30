import type { WebContents } from 'electron'
import { IPC } from '@shared/ipc-contract'
import { sendSessionData, shellSessions } from '../sessions/shellSessions'

/**
 * A pretend shell for pod exec on demo clusters: a prompt, line editing and canned answers to a
 * few everyday commands. Nothing runs anywhere; it only lets the demo show what exec looks like.
 */

type Session = { sender: WebContents; line: string; prompt: string; podName: string }

const sessions = new Map<string, Session>()

const ANSWERS: Record<string, string> = {
  ls: 'bin  config  node_modules  package.json  server.js  static',
  'ls -la': [
    'total 48',
    'drwxr-xr-x 1 app  app  4096 Dec 20 09:12 .',
    'drwxr-xr-x 1 root root 4096 Dec 20 09:12 ..',
    'drwxr-xr-x 2 app  app  4096 Dec 20 09:12 bin',
    'drwxr-xr-x 2 app  app  4096 Dec 20 09:12 config',
    'drwxr-xr-x 1 app  app  4096 Dec 20 09:12 node_modules',
    '-rw-r--r-- 1 app  app  1214 Dec 20 09:11 package.json',
    '-rw-r--r-- 1 app  app  8932 Dec 20 09:11 server.js',
    'drwxr-xr-x 2 app  app  4096 Dec 20 09:12 static'
  ].join('\n'),
  'ps aux': [
    'PID   USER     TIME  COMMAND',
    '    1 app      2:14  node server.js',
    '   27 app      0:00  /bin/sh',
    '   34 app      0:00  ps aux'
  ].join('\n'),
  'df -h': [
    'Filesystem      Size  Used Avail Use% Mounted on',
    'overlay          80G   31G   49G  39% /',
    'tmpfs            64M     0   64M   0% /dev',
    '/dev/nvme0n1p1   80G   31G   49G  39% /etc/hosts'
  ].join('\n'),
  'env | grep PORT': 'PORT=8080\nCHECKOUT_API_SERVICE_PORT=80',
  whoami: 'app',
  pwd: '/app',
  'uname -a': 'Linux checkout-api 6.1.0-demo #1 SMP x86_64 Linux'
}

export function startDemoExec(sessionId: string, sender: WebContents, podName: string): void {
  const prompt = `\x1b[32mapp@${podName}\x1b[0m:\x1b[34m/app\x1b[0m$ `
  sessions.set(sessionId, { sender, line: '', prompt, podName })
  send(sessionId, `Connected to ${podName} (demo shell: nothing runs on a real cluster)\r\n\r\n${prompt}`)
}

export function isDemoExecSession(sessionId: string): boolean {
  return sessions.has(sessionId)
}

/** Point a running demo shell at the view that joined it. False when none runs under this id. */
export function attachDemoExec(sessionId: string, sender: WebContents): boolean {
  const s = sessions.get(sessionId)
  if (!s) return false
  s.sender = sender
  return true
}

export function demoExecInput(sessionId: string, data: string): void {
  const s = sessions.get(sessionId)
  if (!s) return
  for (const ch of data) {
    if (ch === '\r' || ch === '\n') {
      const cmd = s.line.trim()
      s.line = ''
      const answer = cmd === 'hostname' ? s.podName : ANSWERS[cmd]
      const out = cmd ? (answer ?? `sh: ${cmd.split(' ')[0]}: not available in the demo shell`) : ''
      send(sessionId, `\r\n${out ? out.replace(/\n/g, '\r\n') + '\r\n' : ''}${s.prompt}`)
    } else if (ch === '\x7f' || ch === '\b') {
      if (s.line) {
        s.line = s.line.slice(0, -1)
        send(sessionId, '\b \b')
      }
    } else if (ch >= ' ') {
      s.line += ch
      send(sessionId, ch)
    }
  }
}

export function stopDemoExec(sessionId: string, reason = 'Closed', notify = false): void {
  const s = sessions.get(sessionId)
  if (!s) return
  sessions.delete(sessionId)
  shellSessions.end(sessionId, { reason })
  if (notify && !s.sender.isDestroyed()) s.sender.send(IPC.POD_EXEC_EXIT, { sessionId, reason })
}

function send(sessionId: string, chunk: string): void {
  const s = sessions.get(sessionId)
  if (!s) return
  sendSessionData(s.sender, IPC.POD_EXEC_DATA, { sessionId, stream: 'stdout', chunk })
}
