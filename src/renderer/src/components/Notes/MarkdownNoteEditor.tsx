import { useEffect, useMemo, useRef, useState } from 'react'
import Editor, { type OnMount } from '@monaco-editor/react'
import type { IDisposable, Position as MonacoPosition } from 'monaco-editor'
import type { editor as MonacoEditorNS } from 'monaco-editor'
import { marked } from 'marked'
import type { NoteEditorMode, ResourceNote } from '@shared/types/notes'
import type {
  SparksPaperExtend,
  SparksPaperStyle,
  SparksPaperWidth,
  SparksPaperZoom,
  SparksSurfaceMode
} from '@shared/types/sparks'
import { setupMonaco } from '../Editor/setupMonaco'
import { useThemeTokens } from '../../stores/useAppPalette'
import { normalizeHex } from '../../theme/colorUtils'
import type { ThemeTokens } from '../../theme/presets'
import { renderWikiLinksHtml, resolveWikiTarget } from './wikiLinks'
import { toSparksMediaUrl } from './sparksMedia'
import { SparksSketchPad } from './SparksSketchPad'

interface MarkdownNoteEditorProps {
  noteId: string
  title: string
  body: string
  mode: NoteEditorMode
  notes: ResourceNote[]
  paperStyle?: SparksPaperStyle
  paperWidth?: SparksPaperWidth
  paperZoom?: SparksPaperZoom
  paperExtend?: SparksPaperExtend
  surfaceMode?: SparksSurfaceMode
  vaultPath?: string | null
  /** Seeded Welcome note — preview only, no title/body edits. */
  readOnly?: boolean
  onTitleChange: (title: string) => void
  onBodyChange: (body: string) => void
  onOpenNote: (id: string) => void
  onCreateMissing: (title: string) => void
}

function rewriteLocalMedia(html: string): string {
  return html
    .replace(/\ssrc="(?!https?:|data:|file:|blob:|sparks-media:)([^"]+)"/gi, (_m, src: string) => {
      const rel = src.replace(/^\.?\//, '')
      return ` src="${toSparksMediaUrl(rel)}"`
    })
    .replace(/\shref="(?!https?:|mailto:|file:|#|sparks-media:)([^"]+)"/gi, (_m, href: string) => {
      if (href.startsWith('[[')) return ` href="${href}"`
      const rel = href.replace(/^\.?\//, '')
      return ` href="${toSparksMediaUrl(rel)}"`
    })
}

marked.setOptions({ gfm: true, breaks: true })

/** Fully transparent, in the #rrggbbaa form Monaco takes. */
const NONE = '#00000000'

/** #rrggbb plus a two-digit alpha: the only color form Monaco's theme API takes. */
function monacoColor(hex: string, alpha = 1): string {
  const base = normalizeHex(hex)
  if (alpha >= 1) return base
  return `${base}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`
}

/**
 * The note editor's Monaco theme, built from the theme preset on screen so the writing surface
 * matches the sheet around it (--ml-panel-raised, --ml-text-*, --ml-accent). One theme name per
 * preset and family; redefining it on a preset change updates the open editors in place.
 */
function sparksMonacoThemeName(t: ThemeTokens): string {
  return `sparks-${t.family}-${normalizeHex(t.surface.surfaceElevated).slice(1)}-${normalizeHex(t.brand.primary).slice(1)}`
}

function defineSparksMonacoTheme(monaco: typeof import('monaco-editor'), t: ThemeTokens): string {
  const name = sparksMonacoThemeName(t)
  const bg = monacoColor(t.surface.surfaceElevated)
  const fg = monacoColor(t.text.primary)
  const accent = monacoColor(t.brand.primary)
  const muted = monacoColor(t.text.muted)
  const select = monacoColor(t.brand.primary, t.family === 'dark' ? 0.3 : 0.18)
  const widget = monacoColor(t.surface.surface)
  const border = monacoColor(t.border.default)
  monaco.editor.defineTheme(name, {
    base: t.family === 'dark' ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: muted.slice(1), fontStyle: 'italic' },
      { token: 'keyword', foreground: accent.slice(1) },
      { token: 'string', foreground: fg.slice(1) },
      { token: 'emphasis', fontStyle: 'italic' },
      { token: 'strong', fontStyle: 'bold' }
    ],
    colors: {
      'editor.background': bg,
      'editor.foreground': fg,
      'editorCursor.foreground': accent,
      'editor.lineHighlightBackground': NONE,
      'editor.lineHighlightBorder': NONE,
      'editor.selectionBackground': select,
      'editor.inactiveSelectionBackground': select,
      'editorBracketMatch.background': NONE,
      'editorBracketMatch.border': NONE,
      // [[wiki links]] read as an unbalanced "]" to Monaco; never paint prose brackets as errors.
      'editorBracketHighlight.unexpectedBracket.foreground': fg,
      'editorWidget.background': widget,
      'editorWidget.border': border,
      'editorSuggestWidget.background': widget,
      'editorSuggestWidget.border': border,
      'editorSuggestWidget.selectedBackground': select,
      'editorGutter.background': bg,
      'editorLineNumber.foreground': muted,
      'scrollbarSlider.background': monacoColor(t.text.muted, 0.27),
      'scrollbarSlider.hoverBackground': monacoColor(t.text.muted, 0.4),
      'scrollbar.shadow': NONE,
      'editorOverviewRuler.border': NONE,
      focusBorder: NONE
    }
  })
  return name
}

export function MarkdownNoteEditor({
  noteId,
  title,
  body,
  mode,
  notes,
  paperStyle = 'plain',
  paperWidth = 'md',
  paperZoom = 'normal',
  paperExtend = 'normal',
  surfaceMode = 'write',
  vaultPath,
  readOnly = false,
  onTitleChange,
  onBodyChange,
  onOpenNote,
  onCreateMissing
}: MarkdownNoteEditorProps): React.JSX.Element {
  const tokens = useThemeTokens()
  const [html, setHtml] = useState('')
  const [editorHeight, setEditorHeight] = useState(520)
  const notesRef = useRef(notes)
  notesRef.current = notes
  const disposables = useRef<IDisposable[]>([])
  const editorRef = useRef<MonacoEditorNS.IStandaloneCodeEditor | null>(null)
  const monacoRef = useRef<typeof import('monaco-editor') | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const pageMinRef = useRef(520)

  const monacoTheme = sparksMonacoThemeName(tokens)

  useEffect(() => {
    const map = { normal: 520, tall: 1100, long: 1800 } as const
    pageMinRef.current = map[paperExtend] ?? 520
    const ed = editorRef.current
    if (ed) {
      const content = Math.ceil(ed.getContentHeight())
      setEditorHeight(Math.max(pageMinRef.current, content + 24))
    } else {
      setEditorHeight(pageMinRef.current)
    }
  }, [paperExtend])

  useEffect(() => {
    setupMonaco()
  }, [])

  useEffect(() => {
    let cancelled = false
    void Promise.resolve(marked.parse(body || ''))
      .then((result) => {
        if (cancelled) return
        const raw = typeof result === 'string' ? result : String(result)
        setHtml(rewriteLocalMedia(renderWikiLinksHtml(raw, notesRef.current)))
      })
      .catch(() => {
        if (!cancelled) setHtml('')
      })
    return () => {
      cancelled = true
    }
  }, [body, notes])

  useEffect(() => {
    const monaco = monacoRef.current
    if (!monaco) return
    monaco.editor.setTheme(defineSparksMonacoTheme(monaco, tokens))
  }, [tokens])

  const showEditor = !readOnly && (mode === 'edit' || mode === 'live')
  const showPreview = readOnly || mode === 'preview' || mode === 'live'
  const sketchOpen = !readOnly && surfaceMode === 'draw'

  const editorOptions = useMemo(
    () =>
      ({
        readOnly: false,
        fontSize: 15,
        lineHeight: 26,
        fontFamily:
          'ui-sans-serif, "Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontLigatures: false,
        wordWrap: 'on' as const,
        wrappingStrategy: 'advanced' as const,
        minimap: { enabled: false },
        lineNumbers: 'off' as const,
        glyphMargin: false,
        folding: false,
        renderLineHighlight: 'none' as const,
        scrollBeyondLastLine: false,
        padding: { top: 8, bottom: 48 },
        overviewRulerLanes: 0,
        hideCursorInOverviewRuler: true,
        overviewRulerBorder: false,
        scrollbar: {
          vertical: 'hidden' as const,
          horizontal: 'hidden' as const,
          handleMouseWheel: false,
          alwaysConsumeMouseWheel: false
        },
        automaticLayout: true,
        contextmenu: false,
        quickSuggestions: false,
        suggestOnTriggerCharacters: true,
        wordBasedSuggestions: 'off' as const,
        renderWhitespace: 'none' as const,
        guides: { indentation: false },
        cursorBlinking: 'smooth' as const,
        cursorSmoothCaretAnimation: 'on' as const,
        smoothScrolling: true,
        occurrencesHighlight: 'off' as const,
        selectionHighlight: false,
        matchBrackets: 'never' as const,
        bracketPairColorization: { enabled: false },
        links: false
      }) as const,
    []
  )

  const handleMount: OnMount = (ed, monaco) => {
    editorRef.current = ed
    monacoRef.current = monaco
    // The editor writes in the UI font (Inter). If Monaco measured glyphs before that font finished
    // loading, word wrap runs past the sheet; measure again once the document fonts are in.
    void document.fonts?.ready.then(() => monaco.editor.remeasureFonts())

    disposables.current.forEach((d) => d.dispose())
    disposables.current = []

    const syncHeight = (): void => {
      const content = Math.ceil(ed.getContentHeight())
      setEditorHeight(Math.max(pageMinRef.current, content + 24))
    }
    syncHeight()
    disposables.current.push(ed.onDidContentSizeChange(syncHeight))

    const completion = monaco.languages.registerCompletionItemProvider('markdown', {
      triggerCharacters: ['['],
      provideCompletionItems: (model: MonacoEditorNS.ITextModel, position: MonacoPosition) => {
        const textUntil = model.getValueInRange({
          startLineNumber: position.lineNumber,
          startColumn: Math.max(1, position.column - 80),
          endLineNumber: position.lineNumber,
          endColumn: position.column
        })
        const m = /\[\[([^\]]*)$/.exec(textUntil)
        if (!m) return { suggestions: [] }
        const query = m[1].toLowerCase()
        const startCol = position.column - m[1].length
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: startCol,
          endColumn: position.column
        }
        return {
          suggestions: notesRef.current
            .filter((n) => !query || n.title.toLowerCase().includes(query))
            .slice(0, 30)
            .map((n) => ({
              label: n.title,
              kind: monaco.languages.CompletionItemKind.Reference,
              insertText: `${n.title}]]`,
              detail: n.path,
              range
            }))
        }
      }
    })
    disposables.current.push(completion)

    ed.onMouseDown((e) => {
      if (!e.event.metaKey && !e.event.ctrlKey) return
      const pos = e.target.position
      if (!pos) return
      const model = ed.getModel()
      if (!model) return
      const line = model.getLineContent(pos.lineNumber)
      const re = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g
      let match: RegExpExecArray | null
      while ((match = re.exec(line)) !== null) {
        const start = match.index + 1
        const end = match.index + match[0].length
        if (pos.column >= start && pos.column <= end + 1) {
          const resolved = resolveWikiTarget(match[1], notesRef.current)
          if (resolved) onOpenNote(resolved.id)
          else onCreateMissing(match[1].trim())
          break
        }
      }
    })
  }

  useEffect(() => {
    return () => {
      disposables.current.forEach((d) => d.dispose())
      disposables.current = []
    }
  }, [])

  function handlePreviewClick(e: React.MouseEvent<HTMLElement>): void {
    const target = (e.target as HTMLElement).closest('a.ml-wikilink') as HTMLAnchorElement | null
    if (!target) return
    e.preventDefault()
    const id = target.dataset.noteId
    if (id) {
      onOpenNote(id)
      return
    }
    const missing = target.dataset.wikiTarget
    if (missing) onCreateMissing(missing)
  }

  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller) return
    const onWheel = (e: WheelEvent): void => {
      const target = e.target as HTMLElement | null
      if (!target) return
      // Always drive the page scroller — Monaco/preview must not trap the wheel.
      if (target.closest('.ml-md-editor__pane--edit, .ml-md-editor__pane--preview, .monaco-editor')) {
        scroller.scrollTop += e.deltaY
        scroller.scrollLeft += e.deltaX
        e.preventDefault()
      }
    }
    scroller.addEventListener('wheel', onWheel, { passive: false })
    return () => scroller.removeEventListener('wheel', onWheel)
  }, [noteId, mode, showEditor, showPreview])

  return (
    <div
      className={`ml-md-editor ml-md-editor--${mode} ml-md-editor--paper-${paperStyle} ml-md-editor--w-${paperWidth} ml-md-editor--zoom-${paperZoom} ml-md-editor--extend-${paperExtend}${sketchOpen ? ' is-sketching' : ''}`}
    >
      <div className="ml-md-editor__scroll" ref={scrollRef}>
        <div
          className={`ml-md-editor__sheet ml-md-editor__sheet--${paperStyle} ml-md-editor__sheet--w-${paperWidth} ml-md-editor__sheet--zoom-${paperZoom} ml-md-editor__sheet--extend-${paperExtend}`}
        >
          <header className="ml-md-editor__header">
            <input
              className="ml-md-editor__title"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="Untitled"
              spellCheck
              readOnly={readOnly}
              disabled={readOnly}
            />
            <div className="ml-md-editor__rule" aria-hidden />
          </header>

          <div className="ml-md-editor__panes">
            {showEditor ? (
              <div className="ml-md-editor__pane ml-md-editor__pane--edit">
                <Editor
                  height={editorHeight}
                  language="markdown"
                  theme={monacoTheme}
                  beforeMount={(monaco) => {
                    defineSparksMonacoTheme(monaco, tokens)
                  }}
                  value={body}
                  onChange={(v) => onBodyChange(v ?? '')}
                  onMount={handleMount}
                  options={editorOptions}
                  loading={<div className="ml-md-editor__loading">Loading editor…</div>}
                />
              </div>
            ) : null}
            {showPreview ? (
              <div className="ml-md-editor__pane ml-md-editor__pane--preview">
                <article
                  className="ml-md-preview"
                  onClick={handlePreviewClick}
                  dangerouslySetInnerHTML={{
                    __html: html || '<p class="ml-md-preview__empty"></p>'
                  }}
                />
              </div>
            ) : null}
          </div>

          <SparksSketchPad
            noteId={noteId}
            active={sketchOpen}
            vaultPath={vaultPath}
            onInsertMarkdown={(snippet) => onBodyChange(`${body.trimEnd()}\n${snippet}`)}
          />
        </div>
      </div>
    </div>
  )
}
