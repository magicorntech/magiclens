import { create } from 'zustand'

export type SettingsSection =
  | 'general'
  | 'alerts'
  | 'updates'
  | 'display'
  | 'widget'
  | 'keyboard'
  | 'search'
  | 'appearance'
  | 'sparks'
  | 'aiAgent'
  | 'portForwarding'
  | 'developer'
  | 'about'

interface SettingsUiState {
  open: boolean
  section: SettingsSection
  /** A pane the settings page should switch to once, e.g. the update status for 'updates'. */
  pane: string | null
  openSettings: (section?: SettingsSection) => void
  closeSettings: () => void
  setOpen: (open: boolean) => void
  setSection: (section: SettingsSection) => void
  clearPane: () => void
  /** The intro tour, replayed from Settings → About on top of the running app. */
  introTourOpen: boolean
  openIntroTour: () => void
  closeIntroTour: () => void
}

/** `updates` is kept as an alias: About and Updates are one page now. */
const resolveSection = (section: SettingsSection): SettingsSection => (section === 'updates' ? 'about' : section)
/** "Updates" links (update banner, sidebar) want the status card, not the remembered preferences pane. */
const paneFor = (section: SettingsSection): string | null => (section === 'updates' ? 'overview' : null)

export const useSettingsUiStore = create<SettingsUiState>()((set) => ({
  open: false,
  section: 'general',
  pane: null,
  openSettings: (section) =>
    set((state) => ({
      open: true,
      section: resolveSection(section ?? state.section),
      pane: section ? paneFor(section) : null
    })),
  closeSettings: () => set({ open: false }),
  setOpen: (open) => set({ open }),
  setSection: (section) => set({ section: resolveSection(section), pane: paneFor(section) }),
  clearPane: () => set({ pane: null }),
  introTourOpen: false,
  openIntroTour: () => set({ open: false, introTourOpen: true }),
  closeIntroTour: () => set({ introTourOpen: false })
}))
