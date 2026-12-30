import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Input, Select, Tooltip } from 'antd'
import { ArrowUpRight, Bot, Mic, Minimize2, Plus, Settings2, Sparkles, Square, Trash2, Send } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { VirtualPageKey } from '@shared/types/navigation'
import { Icon } from '../ui/Icon'
import { useClusterStore } from '../../stores/clusterStore'
import { useSettingsUiStore } from '../../stores/settingsUiStore'
import { useResizableDrawerWidth } from '../../hooks/useResizableDrawerWidth'
import { resolveActiveProvider, useAiAgentStore, type AiChatMessage } from '../../stores/aiAgentStore'
import { selectActiveLines, useMollyStore, type MollyChatLine } from '../../stores/mollyStore'
import { MollyToolCharts } from '../Molly/MollyToolCharts'
import { MollyWorkloadProposal } from '../Molly/MollyWorkloadProposal'
import { MollyVoiceHud, orbStateToHudPhase } from '../Molly/MollyVoiceHud'
import { MollyRing } from './MollyRing'
import './aiAssistant.css'

interface AiAssistantPanelProps {
  clusterId: string
  clusterName: string
  namespace: string
  selectedKind: string | null
  selectedVirtualPage: VirtualPageKey | null
}

// v4: widths stored by older builds (up to 72% of the window) are dropped.
const WIDTH_KEY = 'ml.aiAssistantWidth.v4'
/** Rails (~140px) plus the narrowest table that stays readable next to the panel. */
const MAIN_VIEW_RESERVE_PX = 760
/**
 * Distance from the window's right edge to the top bar's action-area divider. Molly grows up to
 * this line and no further, so the panel's border and the divider above it stay one line.
 */
function useTopBarLineInset(): number | null {
  const [inset, setInset] = useState<number | null>(null)
  useEffect(() => {
    let observed: Element | null = null
    const measure = (): void => {
      const el = document.querySelector('.ml-cluster-tab-strip--browser .ml-browser-tabs__actions')
      if (el !== observed) {
        if (observed) observer.unobserve(observed)
        if (el) observer.observe(el)
        observed = el
      }
      setInset(el ? Math.round(window.innerWidth - el.getBoundingClientRect().left) : null)
    }
    const observer = new ResizeObserver(measure)
    measure()
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])
  return inset
}

const PROMPTS = ['aiChat.promptExplain', 'aiChat.promptLogs', 'aiChat.promptMitigate'] as const

function legacyMessageText(message: AiChatMessage): string {
  return message.blocks
    .map((block) => block.text || block.code || '')
    .map((part) => part.trim())
    .filter(Boolean)
    .join('\n')
}

function legacyToMollyLines(messages: AiChatMessage[]): MollyChatLine[] {
  return messages.flatMap((message) => {
    const text = legacyMessageText(message)
    if (!text) return []
    const role = message.role === 'user' || message.role === 'system' ? message.role : 'assistant'
    return [{ id: `legacy-${message.id}`, role, text, at: message.createdAt }]
  })
}

export function AiAssistantPanel({
  clusterId,
  clusterName,
  namespace,
  selectedKind,
  selectedVirtualPage
}: AiAssistantPanelProps): React.JSX.Element {
  const { t } = useTranslation()
  const resourceFocus = useClusterStore((s) => s.clusters.find((c) => c.id === clusterId)?.resourceFocus ?? null)
  const openSettings = useSettingsUiStore((s) => s.openSettings)
  const hideAssistant = useAiAgentStore((s) => s.hideAssistant)
  const panelOpen = useAiAgentStore((s) => s.panelOpen)
  const setPanelOpen = useAiAgentStore((s) => s.setPanelOpen)
  const chats = useMollyStore((s) => s.chats)
  const activeChatId = useMollyStore((s) => s.activeChatId)
  const adoptLinesIfEmpty = useMollyStore((s) => s.adoptLinesIfEmpty)
  const legacyMessages = useAiAgentStore((s) => s.messages)
  const lines = useMemo(
    () => selectActiveLines({ chats, activeChatId }),
    [chats, activeChatId]
  )
  const liveDraftUser = useMollyStore((s) => s.liveDraftUser)
  const liveDraftAssistant = useMollyStore((s) => s.liveDraftAssistant)
  const listening = useMollyStore((s) => s.listening)
  const liveConnected = useMollyStore((s) => s.liveConnected)
  const voiceActive = useMollyStore((s) => s.voiceActive)
  const voiceRms = useMollyStore((s) => s.voiceRms)
  const orbState = useMollyStore((s) => s.orbState)
  const startListening = useMollyStore((s) => s.startListening)
  const finishListening = useMollyStore((s) => s.finishListening)
  const stopAll = useMollyStore((s) => s.stopAll)
  const selectChat = useMollyStore((s) => s.selectChat)
  const createChat = useMollyStore((s) => s.createChat)
  const orderedChats = useMemo(
    () => [...chats].sort((a, b) => b.updatedAt - a.updatedAt),
    [chats]
  )
  const committedLines = lines.length > 0 ? lines : legacyToMollyLines(legacyMessages)
  const visibleLines = [
    ...committedLines,
    ...(liveDraftUser.trim()
      ? [{ id: 'live-draft-user', role: 'user' as const, text: liveDraftUser, at: Date.now() }]
      : []),
    ...(liveDraftAssistant.trim()
      ? [{ id: 'live-draft-assistant', role: 'assistant' as const, text: liveDraftAssistant, at: Date.now() }]
      : [])
  ]
  const sending = useMollyStore((s) => s.busy)
  const lastSystem = useMemo(() => {
    for (let i = committedLines.length - 1; i >= 0; i--) {
      if (committedLines[i]?.role === 'system') return committedLines[i]!.text
    }
    return null
  }, [committedLines])
  const hudPhase = orbStateToHudPhase(orbState, {
    listening,
    rms: voiceRms,
    busy: sending,
    error: lastSystem && /error|başarısız|izin|denied|503|404/i.test(lastSystem) ? lastSystem : null
  })
  const statusHint =
    orbState === 'speaking'
      ? t('molly.voiceHintMollySpeaking')
      : listening
        ? t('molly.voiceHintListening')
        : undefined

  const clearTranscript = useMollyStore((s) => s.clearTranscript)
  const sendText = useMollyStore((s) => s.sendText)
  const providers = useAiAgentStore((s) => s.providers)
  const defaultProviderId = useAiAgentStore((s) => s.defaultProviderId)
  const setDefaultProvider = useAiAgentStore((s) => s.setDefaultProvider)
  const [draft, setDraft] = useState('')
  const scrollerRef = useRef<HTMLDivElement>(null)

  const lineInset = useTopBarLineInset()
  const { width, resizing, handleProps } = useResizableDrawerWidth({
    storageKey: WIDTH_KEY,
    defaultWidth: lineInset ?? 420,
    minWidth: 340,
    maxWidth: lineInset ?? 720,
    maxRatio: 0.4,
    reservePx: MAIN_VIEW_RESERVE_PX,
    edge: 'right'
  })

  const activeProvider = useMemo(
    () => resolveActiveProvider({ defaultProviderId, providers }),
    [defaultProviderId, providers]
  )

  const readyProviders = useMemo(() => providers, [providers])

  const contextHint = useMemo(
    () =>
      [
        `clusterId=${clusterId}`,
        clusterName ? `cluster=${clusterName}` : '',
        namespace ? `namespace=${namespace}` : '',
        selectedKind ? `kind=${selectedKind}` : '',
        selectedVirtualPage ? `page=${selectedVirtualPage}` : '',
        resourceFocus?.name ? `resource=${resourceFocus.name}` : ''
      ]
        .filter(Boolean)
        .join(', '),
    [clusterId, clusterName, namespace, selectedKind, selectedVirtualPage, resourceFocus?.name]
  )

  useEffect(() => {
    if (lines.length > 0) return
    adoptLinesIfEmpty(legacyToMollyLines(legacyMessages))
  }, [lines.length, legacyMessages, adoptLinesIfEmpty])

  // Follow new content only: visibleLines is a new array on every render, so depending on it
  // forced a scroll (and layout) on each keystroke in the composer.
  const scrollSignature = `${committedLines.length}:${liveDraftUser.length}:${liveDraftAssistant.length}:${sending}`
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [scrollSignature])

  // Lets the top bar's action area end on the panel's left edge, so the divider above the
  // panel and the panel's own border form one line (see window-chrome.css).
  const panelVisible = !hideAssistant && panelOpen
  useEffect(() => {
    const root = document.documentElement
    if (!panelVisible) return
    root.classList.add('ml-has-ai-panel')
    root.style.setProperty('--ml-ai-panel-w', `${width}px`)
    return () => {
      root.classList.remove('ml-has-ai-panel')
      root.style.removeProperty('--ml-ai-panel-w')
    }
  }, [panelVisible, width])

  if (!panelVisible) return <></>

  async function submit(text?: string): Promise<void> {
    const value = (text ?? draft).trim()
    if (!value || sending) return
    setDraft('')
    await sendText(value, { contextHint })
  }

  const contextChips = [
    clusterName,
    namespace === 'ALL' ? t('common.allNamespaces') : namespace,
    selectedVirtualPage || selectedKind || null,
    resourceFocus?.name || null
  ].filter(Boolean) as string[]

  return (
    <aside
      className={`ml-ai-assistant${resizing ? ' is-resizing' : ''}`}
      style={{ width }}
      aria-label={t('aiChat.title')}
    >
      <button
        type="button"
        className="ml-ai-assistant__resize titlebar-no-drag"
        aria-label={t('aiChat.resize')}
        title={t('aiChat.resize')}
        {...handleProps}
      />

      <header className="ml-ai-assistant__header">
        <div className="ml-ai-assistant__identity">
          <span className="ml-ai-assistant__mark">
            <Icon icon={Sparkles} variant="action" />
          </span>
          <div>
            <div className="ml-ai-assistant__name">{t('aiChat.title')}</div>
            <div className="ml-ai-assistant__subtitle">
              {activeProvider ? (
                <>
                  <span
                    className={`ml-ai-assistant__model-dot${activeProvider.kind === 'LOCAL' ? ' is-local' : ''}`}
                    aria-hidden
                  />
                  {activeProvider.name} · {activeProvider.model}
                </>
              ) : (
                t('aiChat.pickProvider')
              )}
            </div>
          </div>
        </div>
        <div className="ml-ai-assistant__header-actions">
          <Tooltip title={t('aiChat.clear')}>
            <button type="button" className="ml-icon-btn" onClick={clearTranscript} aria-label={t('aiChat.clear')}>
              <Icon icon={Trash2} variant="micro" />
            </button>
          </Tooltip>
          <Tooltip title={t('settings.sections.aiAgent')}>
            <button
              type="button"
              className="ml-icon-btn"
              onClick={() => openSettings('aiAgent')}
              aria-label={t('settings.sections.aiAgent')}
            >
              <Icon icon={Settings2} variant="micro" />
            </button>
          </Tooltip>
          <Tooltip title={t('aiChat.minimize')}>
            <button
              type="button"
              className="ml-icon-btn"
              onClick={() => setPanelOpen(false)}
              aria-label={t('aiChat.minimize')}
            >
              <Icon icon={Minimize2} variant="micro" />
            </button>
          </Tooltip>
        </div>
      </header>

      <div className="ml-ai-assistant__context">
        {contextChips.map((chip) => (
          <span key={chip} className="ml-ai-assistant__chip">
            {chip}
          </span>
        ))}
      </div>

      <div className="ml-ai-assistant__toolbar" aria-label={t('molly.chats')}>
        <Select
          size="small"
          className="ml-ai-assistant__chat-select"
          showSearch
          value={activeChatId}
          popupMatchSelectWidth={false}
          optionFilterProp="label"
          listHeight={320}
          options={orderedChats.map((chat) => ({
            value: chat.id,
            label: `${chat.title} · ${chat.lines.length}`
          }))}
          onChange={(id) => selectChat(id)}
        />
        <Tooltip title={t('molly.newChat')}>
          <button type="button" className="ml-icon-btn" onClick={() => createChat()} aria-label={t('molly.newChat')}>
            <Icon icon={Plus} variant="micro" />
          </button>
        </Tooltip>
        <Select
          size="small"
          className="ml-ai-assistant__provider-select"
          value={activeProvider?.id}
          placeholder={t('aiChat.pickProvider')}
          aria-label={t('aiChat.pickProvider')}
          options={readyProviders.map((p) => ({
            value: p.id,
            label: `${p.name} · ${p.model}${p.kind === 'LOCAL' ? ' (local)' : ''}`
          }))}
          onChange={(id) => setDefaultProvider(id)}
          popupMatchSelectWidth={false}
        />
      </div>

      <div ref={scrollerRef} className="ml-ai-assistant__scroll">
        {visibleLines.length === 0 ? (
          <div className="ml-ai-assistant__empty">
            <span className="ml-ai-assistant__empty-mark" aria-hidden>
              <Icon icon={Sparkles} variant="action" />
            </span>
            <h2 className="ml-ai-assistant__headline">{t('aiChat.headline')}</h2>
            <p className="ml-ai-assistant__lead">{t('aiChat.lead')}</p>
            <p className="ml-ai-assistant__prompts-label">{t('aiChat.tryPrompts')}</p>
            <div className="ml-ai-assistant__prompts">
              {PROMPTS.map((key) => (
                <button key={key} type="button" className="ml-ai-assistant__prompt" onClick={() => void submit(t(key))}>
                  <span>{t(key)}</span>
                  <Icon icon={ArrowUpRight} variant="micro" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="ml-ai-chat">
            {visibleLines.map((line) => (
              <div
                key={line.id}
                className={`ml-ai-chat__bubble${line.role === 'user' ? ' is-user' : ' is-assistant'}`}
              >
                {line.role !== 'user' ? (
                  <span className="ml-ai-chat__avatar" aria-hidden>
                    <Icon icon={line.role === 'assistant' ? Sparkles : Bot} variant="micro" />
                  </span>
                ) : null}
                <div className="ml-ai-chat__bubble-body">
                  <p className="ml-ai-chat__text">{line.text}</p>
                  {line.tools && line.tools.length > 0 ? <MollyToolCharts tools={line.tools} /> : null}
                  {line.tools && line.tools.length > 0 ? (
                    <div className="ml-ai-chat__actions">
                      {line.tools.map((tool, idx) => (
                        <Fragment key={`${line.id}-t-${idx}`}>
                          <span className="ml-ai-assistant__chip">
                            {tool.name}: {tool.summary}
                          </span>
                          <MollyWorkloadProposal tool={tool} />
                        </Fragment>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
            {sending ? (
              <div className="ml-ai-chat__bubble is-assistant is-typing">
                <span className="ml-ai-chat__avatar" aria-hidden>
                  <Icon icon={Bot} variant="micro" />
                </span>
                <div className="ml-ai-chat__bubble-body">
                  <span className="ml-ai-chat__typing">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {listening || voiceActive || orbState === 'speaking' || hudPhase === 'error' ? (
      <div className="ml-ai-assistant__stage">
        <MollyVoiceHud
          variant="dock"
          phase={hudPhase}
          rms={voiceRms}
          caption={statusHint}
          listening={listening}
          voiceActive={voiceActive}
          busy={sending}
          onTalk={() => startListening()}
          onSend={() => finishListening()}
          onStop={() => stopAll()}
        />
      </div>
      ) : null}

      <footer className="ml-ai-assistant__composer">
        <div className="ml-ai-assistant__composer-shell">
          <Input.TextArea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('aiChat.placeholder')}
            autoSize={{ minRows: 2, maxRows: 5 }}
            onPressEnter={(e) => {
              if (!e.shiftKey) {
                e.preventDefault()
                void submit()
              }
            }}
          />
          <div className="ml-ai-assistant__composer-row">
            <span className="ml-ai-assistant__composer-hint">{t('aiChat.composerHint')}</span>
            <div className="ml-ai-assistant__composer-actions">
              {!listening ? (
                <button type="button" className="ml-btn" onClick={() => startListening()} disabled={sending}>
                  <Icon icon={Mic} variant="micro" />
                  <span>{t('molly.startListening')}</span>
                </button>
              ) : liveConnected ? (
                <span className="ml-btn ml-btn--primary ml-ai-assistant__live">
                  <Icon icon={Mic} variant="micro" />
                  <span>
                    {orbState === 'speaking'
                      ? t('molly.hud.assistantStatus')
                      : voiceRms > 0.05
                        ? t('molly.hud.userSpeakingStatus')
                        : t('molly.hud.listeningStatus')}
                  </span>
                </span>
              ) : (
                <button type="button" className="ml-btn ml-btn--primary" onClick={() => finishListening()}>
                  <span>{t('molly.sendVoice')}</span>
                </button>
              )}
              {listening || voiceActive || sending || orbState === 'speaking' ? (
                <Tooltip title={t('molly.stopAll')}>
                  <button type="button" className="ml-icon-btn" onClick={() => stopAll()} aria-label={t('molly.stopAll')}>
                    <Icon icon={Square} variant="micro" />
                  </button>
                </Tooltip>
              ) : null}
              <Button
                type="primary"
                icon={<Icon icon={Send} variant="micro" />}
                loading={sending}
                disabled={!draft.trim()}
                onClick={() => void submit()}
              >
                {t('aiChat.send')}
              </Button>
            </div>
          </div>
        </div>
      </footer>
    </aside>
  )
}

/** Always-visible chrome control to open Copilot (top bar / mobile bar). */
export function AiAssistantToggleButton(): React.JSX.Element | null {
  const { t } = useTranslation()
  const hideAssistant = useAiAgentStore((s) => s.hideAssistant)
  const pulseChromeIcon = useAiAgentStore((s) => s.pulseChromeIcon)
  const panelOpen = useAiAgentStore((s) => s.panelOpen)
  const togglePanel = useAiAgentStore((s) => s.togglePanel)
  const setPanelOpen = useAiAgentStore((s) => s.setPanelOpen)
  const openSettings = useSettingsUiStore((s) => s.openSettings)
  // "Pulse" turns the colour ring around the button; off leaves the ring still.
  const pulseClass = pulseChromeIcon ? ' ml-ai-chrome-btn--glow' : ''
  const content = (
    <>
      <span className="ml-ai-chrome-btn__icon">
        <Icon icon={Bot} variant="action" />
      </span>
      <span className="ml-ai-chrome-btn__label">{t('aiChat.title')}</span>
    </>
  )

  if (hideAssistant) {
    return (
      <Tooltip title={t('aiChat.enableInSettings')}>
        <button
          type="button"
          className="ml-ai-chrome-btn ml-ai-chrome-btn--off"
          onClick={() => openSettings('aiAgent')}
          aria-label={t('aiChat.title')}
        >
          {content}
        </button>
      </Tooltip>
    )
  }

  return (
    <Tooltip title={t('aiChat.title')}>
      <button
        type="button"
        className={`ml-ai-chrome-btn${pulseClass}${panelOpen ? ' is-open' : ''}`}
        onClick={() => (panelOpen ? setPanelOpen(false) : togglePanel())}
        aria-label={t('aiChat.title')}
        aria-pressed={panelOpen}
      >
        <MollyRing />
        {content}
      </button>
    </Tooltip>
  )
}
