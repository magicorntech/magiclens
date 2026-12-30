/**
 * Release highlights shown once, after the app has been updated.
 *
 * Curated in the repo rather than pulled from the GitHub release body: the notes render at
 * startup, before any network call is guaranteed to have succeeded, and release bodies are
 * auto-generated commit lists that read as changelog noise rather than something worth
 * interrupting someone for. Add an entry when a release has something a user would actually
 * notice; releases with no entry simply show nothing.
 */
export interface WhatsNewEntry {
  /** Short headline for the release. */
  title: string
  /** One line per change, written from the user's point of view. */
  items: string[]
}

export const WHATS_NEW: Record<string, WhatsNewEntry> = {
  '0.1.43': {
    title: 'Liquid Glass, a new logo, and sessions that outlive their tab',
    items: [
      'Liquid Glass: an optional glass look for menus, dialogs and the window frame. Turn it on under Settings → Appearance; it is off by default.',
      'MagicLens has a new logo, a lens holding a command prompt, and a lighter wordmark.',
      'Terminal and exec sessions keep running when you switch clusters or close their tab. The new Sessions drawer lists the running and the finished ones.',
      'Table sorting is remembered per cluster and table. Lock a column and the next one you pick sorts inside it.',
      'A table keeps the page size you picked when you sort, search or change namespace.',
      'The Nodes table opens with 10 rows and its card fits one page of them. Change the row count under Settings → Display → Nodes.',
      'Node CPU and memory charts show the node’s own usage and match the Nodes table. They used to count only the pods on the node.',
      'Lists no longer keep objects that were deleted while a live watch was restarting, and the cluster list shows the live node count.',
      'Switching cluster tabs responds at once, and the page slides in from the side of the tab you picked.',
      'Settings is grouped into sections and can be searched. Edit Cluster asks before it discards unsaved changes.',
      'Workspaces: connect, reconnect or disconnect a cluster from its row, or a whole group at once.',
      'The quick actions button and its menu wear Molly’s colour ring.'
    ]
  },
  '0.1.42': {
    title: 'A smoother Nodes page, provider groups, and Sparks in your theme',
    items: [
      'The Nodes page no longer stutters every few seconds while live refresh runs: when the data has not changed, nothing is redrawn.',
      'Resource menu groups open and close instantly with a short fade, and the rows no longer shift sideways when the list starts to scroll.',
      'Clusters are grouped by provider: AWS, Azure, Google Cloud, Alibaba Cloud, Huawei Cloud, OVH Cloud and OpenShift, then the rest. Alibaba Cloud, OVH Cloud and OpenShift have their own logos.',
      'The Clusters view switcher and filter tabs have clearer icons.',
      'Sparks follows your MagicLens theme, so notes, graph and canvas match the rest of the app. Choose plain, lined, grid or notebook paper from the note toolbar.',
      '“Open in a new tab” in a detail panel now switches to the new tab.',
      'Recent events on the Nodes page keep their column titles above the rows while you scroll.',
      'The quick-launch + button starts in the bottom-right corner.'
    ]
  },
  '0.1.41': {
    title: 'Dashboards you arrange yourself',
    items: [
      'Nodes and the Workloads, Config, Network and Storage overviews are dashboards of widgets. Drag a widget to move it, drag its edge to resize it, hide what you do not need, and Reset layout brings back the default. Each page remembers its own layout.',
      'Overviews point at what needs attention: failing pods and restarts, replicas that are short, certificates and disruption budgets that block drains, services without endpoints, unbound volumes and the fullest disks.',
      'The namespace list opens wider and taller, and the namespace button is the same width as its list.',
      'Separator lines in the top bar and tab bar are the same height and spacing, and line up with each other.',
      'With many tabs open the tab row gives way first, so the toolbar no longer runs over its own buttons; in narrower windows its buttons show icons only.',
      'Hovering a table cell shows only the themed tip, without the grey system tooltip next to it.'
    ]
  },
  '0.1.40': {
    title: 'Clearer themes and a custom theme editor that keeps your colours',
    items: [
      'All 19 themes were redone: the page, panels, table headers and rows now read as separate layers, and each theme has its own accent.',
      'Resource lists sit on a panel of their own instead of the page colour.',
      'Pending has its own amber colour, and CPU and memory keep the same chart colours in every theme.',
      'Theme cards preview a small dashboard in each theme, and one button returns to the default themes.',
      'Custom themes keep exactly the colours you pick. The editor points out what is hard to read and can suggest fixes you preview before applying.',
      'Check boxes and radio buttons are visible in light themes.',
      'In a narrow window or split pane the namespace and search shrink to icons, so tabs keep their room, and split views come back after a restart.'
    ]
  },
  '0.1.39': {
    title: 'A tabbed workspace, live history, and a lighter look',
    items: [
      'Resources open as tabs you can pin, split side by side or below, reopen after closing, and move by dragging. Ctrl-click or middle-click a row to open it in its own tab.',
      'Hover a pod’s CPU or memory to see its usage history.',
      'Choose how bold headings and labels are in Settings. The new default is lighter.',
      'The cluster you are in is tinted, and clusters without a logo get their own colour.',
      'Status badges, hover text in tables, and the list of tabs that do not fit match your theme.',
      'Switching tabs or clusters fades the new view in.',
      'Live data keeps updating after the app has been open for a long time.'
    ]
  },
  '0.1.38': {
    title: 'Tidier tabs, split views, and grouped notifications',
    items: [
      'Notifications are grouped by cluster, with search and filters for errors, warnings, and Sparks reminders. Dismiss one, or a whole cluster at once.',
      'Resource tabs share one row with the namespace, search, and actions. Tabs that do not fit open from a menu, and the strip scrolls with the mouse wheel.',
      'In split view each pane keeps its own menu and shows its cluster name, and its toolbar and detail panel fit the pane.',
      'The namespace list opens as wide as its button.',
      'Molly’s panel grows only up to the top bar’s divider.',
      'On Nodes, the 85% line stays still and nodes named by IP show their full address.',
      'Cloud provider logos on the Clusters page show at the right size on macOS, and the top bar actions stay on the right on every page.'
    ]
  },
  '0.1.37': {
    title: 'Steadier connections, reliable updates, and a refreshed look',
    items: [
      'Cluster requests reuse their connections and follow HTTPS_PROXY and NO_PROXY, so behind a VPN or proxy you see fewer network errors.',
      'Clusters reconnect after your computer wakes from sleep.',
      'On Windows, an update closes MagicLens’ helper processes first, so the app no longer goes missing after updating. On macOS the update is prepared in the background, and a failed install offers a manual download.',
      'Tables refresh only the pods whose CPU or memory changed.',
      'Choose from 18 themes in a gallery. Buttons, scrollbars, and search fields share one look, and cluster tabs behave like browser tabs.',
      'The security scan scores system namespaces separately, recognises TLS set on the load balancer, adds RBAC and seccomp checks, and tells you when it could not read something.',
      'Topology hides old ReplicaSets, highlights everything connected to the card you point at, and zooms and fits with its own controls.',
      'Application cards show replicas, ports, and failing resources. Open one to see only that app on the map.',
      'The Updates and About screens are redesigned.',
      'The VPN page has been removed.'
    ]
  },
  '0.1.36': {
    title: 'Confirmed changes, events, and certificates',
    items: [
      'Molly can propose a scale, restart, or YAML apply. Nothing changes until you confirm, and the action stays on the resource.',
      'Alert history remains after a problem clears. Snooze applies to that alert on that cluster.',
      'A saved table view is listed only on the cluster where you saved it.',
      'HPA rows show pod usage against the request.',
      'TLS certificates have their own page. The Config overview count opens it.',
      'Events for pods, workloads, nodes, and the cluster include newer Kubernetes events. An OOMKilled container still appears after the event expires.',
      'Helm, Grafana, Prometheus, and Argo CD can sit in a split view.',
      'CPU and memory columns sort by usage percent.',
      'The packaged app does not open DevTools from the menu or a shortcut.'
    ]
  },
  '0.1.35': {
    title: 'Alerts, charts, and table defaults',
    items: [
      'Settings → Alerts chooses which cluster problems to watch, the notification sound, and whether macOS notifies too.',
      'Set the default page size for every table. Lists open on that size.',
      'On Nodes, click a chart bar or its name to open that node.',
      'Compare YAML with another cluster and review the diff before you apply.',
      'TLS certificates show how soon they expire.',
      'Save a table’s filters and columns, and open that view again later.'
    ]
  },
  '0.1.34': {
    title: 'Detail tables, node charts, and themes',
    items: [
      'Detail tables sort by column. Pod and child-resource rows include Edit YAML and Delete.',
      'The Nodes page charts CPU, memory, pod status, and disk for the cluster’s nodes.',
      'Security tables sort and filter, and the risk score fits inside its card.',
      'In Workspaces, the open cluster is green, other connected clusters are yellow, problems are red, and clusters you have not opened stay empty.',
      'Custom themes set accent, background, surface, and sidebar, and you can name them. Studio palettes sit beside the refreshed presets.',
      'The first launch asks you to choose a theme after your language.'
    ]
  },
  '0.1.33': {
    title: 'Settings, search, and resource shortcuts',
    items: [
      'Settings groups crowded pages into tabs, and search jumps straight to the matching setting.',
      'Search has its own preferences: which sources to include, how many results, every connected cluster, and recent queries.',
      'AI Agent settings match the rest of Settings and open without freezing.',
      'Remove a cluster from a workspace or drag to reorder it. A cluster with no default namespace opens on All namespaces.',
      'In fullscreen, Clusters, Sparks, and Molly line up with the tabs.',
      'Resource tab shortcuts: press a 2- or 3-key sequence to open that Kubernetes resource. Create a template or edit your own in Settings → Keyboard.'
    ]
  },
  '0.1.32': {
    title: 'Microphone access on macOS',
    items: [
      'MagicLens can request the microphone, so it shows up in System Settings → Privacy & Security → Microphone.',
      'If that switch is off, Molly opens the Microphone page so you can turn MagicLens on.'
    ]
  },
  '0.1.31': {
    title: 'Molly microphone permission',
    items: [
      'macOS asks for the microphone as MagicLens, so the Privacy list matches the app name.',
      'If the microphone is off, Molly opens System Settings on the Microphone page so you can turn it on.'
    ]
  },
  '0.1.30': {
    title: 'Molly, the read-only cluster assistant',
    items: [
      'Molly answers in chat and by voice. She reads any Kubernetes kind the cluster advertises, including CRDs, and never deletes or changes resources.',
      'Answers show up as lists, charts, logs, and short recommendations. CPU is mCPU and memory is Mi or Gi.',
      'The right-hand Molly panel shares the same chats and shows when she is listening or speaking.',
      'Add a Google Gemini API key in Settings → AI Agent to talk with Molly.'
    ]
  },
  '0.1.29': {
    title: 'Update check polish',
    items: [
      'Background update checks no longer throw “Object has been destroyed” when the main window is already closed.',
      'Opening external links fails quietly instead of writing an unhandled rejection to the crash log.',
      'If a new release tag exists but installers are still uploading, MagicLens stays quiet and only notifies once the update is actually ready.'
    ]
  },
  '0.1.28': {
    title: 'Sidebar, stability, and Settings',
    items: [
      'Cursor-style sidebar with clearer workspaces and clusters, hover edit, and drag-to-reorder in Settings.',
      'Reorder the resource menu (Favorites, Workloads, …) from Settings; empty Favorites stay hidden until you star something.',
      'Cluster logos in the sidebar show your image correctly — cloud provider icons no longer win over the logo.',
      'Connection status is a small corner pip instead of a large overlay button.',
      'More reliable after sleep/wake and network changes, with fewer false “update available” prompts.',
      'Smoother on large clusters; Helm decode and security scanning run off the main thread.',
      'Local crash/hang diagnostics on this machine only — open the folder from Settings → Developer.',
      'Larger Settings modal for easier reading and reordering.'
    ]
  },
  '0.1.27': {
    title: 'Security workspace and clean themes',
    items: [
      'Security scans open as named tabs with filters, search, rule book, and a detail drawer that can ask Copilot about a finding.',
      'Scan progress is animated; finished scans stay in history you can reopen, rename, or download.',
      'The first Security visit shows a one-time intro — opening Security again does not start a new scan automatically.',
      'White and Black themes are separated: bright paper vs true OLED black, without the coral accent mix-up.'
    ]
  },
  '0.1.26': {
    title: 'Copilot and Security',
    items: [
      'Copilot lives next to notifications — chat with Ollama, OpenAI, Claude, or local CLIs; each provider has a setup runbook in Settings → AI Agent.',
      'Turn the pulsing toolbar icon on or off from Settings → AI Agent.',
      'Security scans the cluster with findings, charts, and tables from the resource menu.',
      'First-launch tour covers Copilot and Security so new installs see the new tools right away.'
    ]
  },
  '0.1.25': {
    title: 'Visualizer, Timeline, and cluster apps',
    items: [
      'Visualizer maps the cluster by namespace and Helm release, with brand icons on each service and workload.',
      'Timeline shows recent cluster events as a Gantt, filterable by namespace.',
      'Cluster avatars pick up AWS, GCP, Azure, or Huawei from the kubeconfig — a custom logo still wins.',
      'Helm has a chart catalog, Custom Resources live on one page, and Prometheus historical metrics work through the API proxy.',
      'Windows updates sign with the Windows certificate again — 0.1.24 installers were Apple-signed by mistake.'
    ]
  },
  '0.1.24': {
    title: 'Sidebar polish',
    items: [
      'The update badge moved from the sidebar brand to the top-right toolbar, next to the other status icons.',
      'Workspaces expand and collapse smoothly now, matching the rest of the app’s navigation menu.',
      'The workspace header’s "…" menu lines up with its clusters’, and both now only show on hover.',
      'Removed the per-workspace cluster-count badge.'
    ]
  },
  '0.1.23': {
    title: 'Port forwards, fonts, and custom themes',
    items: [
      'Port forwards left idle now close themselves automatically — set the timeout (or turn it off) from Settings → Port Forwarding, which also lists every open forward across all clusters.',
      'Custom accent colors can be saved under a name and switched between, right alongside the built-in themes.',
      'Five new bundled fonts — Manrope, Plus Jakarta Sans, Outfit, Sora, and Inter — and the font picker actually applies your choice now.',
      'Update status and preferences live in one place: Settings → Updates, instead of a separate Update Center window.'
    ]
  },
  '0.1.21': {
    title: 'Automatic updates on macOS',
    items: [
      'MagicLens now downloads and installs its own updates on macOS — releases are signed and notarized, so the manual DMG download is gone.',
      'Workspaces can be given a colour, which tints their clusters in the sidebar.',
      'The menu-bar icon follows the system appearance instead of staying a fixed colour.',
      'Update notifications are readable again — the panel had been rendering without a background.'
    ]
  },
  '0.1.20': {
    title: 'Menu-bar polish',
    items: ['The menu-bar icon is now a monochrome mark that adapts to light and dark menu bars.']
  },
  '0.1.19': {
    title: 'Argo CD',
    items: [
      'New Argo CD section: dashboard, applications, application sets, projects, repositories and clusters.',
      'Sync and refresh applications directly from MagicLens, individually or in bulk.',
      'The macOS menu-bar widget shows its icon again — it was missing from packaged builds.'
    ]
  }
}

/** Highlights for a version, or null when that release has none worth showing. */
export function whatsNewFor(version: string): WhatsNewEntry | null {
  return WHATS_NEW[version] ?? null
}
