import { describe, expect, it, vi } from 'vitest'

vi.mock('@shared/ipc-contract', () => ({ IPC: { POD_EXEC_DATA: 'pod:execData' } }))

import { demoExecInput, isDemoExecSession, startDemoExec, stopDemoExec } from './demoExecShell'

function fakeSender() {
  const chunks: string[] = []
  const sender = {
    isDestroyed: () => false,
    send: (_channel: string, payload: { chunk: string }) => chunks.push(payload.chunk)
  }
  return { sender: sender as unknown as Electron.WebContents, output: () => chunks.join('') }
}

describe('demo exec shell', () => {
  it('greets with a prompt, echoes typing and answers known commands', () => {
    const { sender, output } = fakeSender()
    startDemoExec('s1', sender, 'checkout-api-1')
    expect(isDemoExecSession('s1')).toBe(true)
    expect(output()).toContain('demo shell')
    demoExecInput('s1', 'pwd\r')
    expect(output()).toContain('pwd\r\n/app\r\n')
    demoExecInput('s1', 'hostname\r')
    expect(output()).toContain('hostname\r\ncheckout-api-1\r\n')
    stopDemoExec('s1')
  })

  it('says a command is unavailable instead of running it, and handles backspace', () => {
    const { sender, output } = fakeSender()
    startDemoExec('s2', sender, 'pod')
    demoExecInput('s2', 'rmx\x7f -rf /\r')
    expect(output()).toContain('\b \b')
    expect(output()).toContain('sh: rm: not available in the demo shell')
    stopDemoExec('s2')
    expect(isDemoExecSession('s2')).toBe(false)
  })
})
