import type { TranslationOverrides } from './en'

export const de: TranslationOverrides = {
  common: {
    settings: 'Einstellungen',
    custom: 'Benutzerdefiniert',
    version: 'Version',
    build: 'Build',
    manual: 'Manuell',
    connected: 'Verbunden',
    connecting: 'Verbinden…',
    disconnected: 'Getrennt',
    error: 'Fehler',
    connectionError: 'Connection error',
    idle: 'Idle',
    allNamespaces: 'Alle Namespaces',
    selectNamespaces: 'Namespaces auswählen',
    namespacesSelected: '{{count}} Namespaces',
    total: 'gesamt',
    clusters: 'Cluster',
    favorites: 'Favoriten',
    cancel: 'Stornieren',
    close: 'Schließen'
  },
  chrome: {
    searchPlaceholder: 'Cluster, Ressourcen, Namespaces suchen…',
    manageClusters: 'Cluster verwalten',
    clustersMeta: '{{total}} gesamt · {{connected}} verbunden',
    searchFavorites: 'Favoriten suchen',
    searchWorkspaces: 'Workspaces suchen…',
    noWorkspaceMatch: 'Keine passenden Workspaces',
    noFavoriteClusters: 'Keine Lieblingscluster',
    collapseSidebar: 'Seitenleiste einklappen',
    expandSidebar: 'Seitenleiste ausklappen',
    resizeSidebar: 'Cluster-Menü skalieren',
    favoritesHint: 'Angepinnte Cluster',
    fullscreen: 'Vollbild',
    exitFullscreen: 'Beenden Sie den Vollbildmodus'
  },
  settings: {
    title: 'Einstellungen',
    sections: {
      general: 'Allgemein',
      updates: 'Updates',
      display: 'Anzeige',
      portForwarding: 'Port-Weiterleitung',
      keyboard: 'Tastatur',
      appearance: 'Erscheinungsbild',
      sparks: 'Sparks',
      about: 'Info',
      developer: 'Entwickler'
    },
    language: {
      title: 'Sprache',
      hint:
        'Wählen Sie die App-Sprache. Ant-Design-Steuerelemente und Datumsangaben folgen dieser Einstellung.'
    },
    general: {
      refreshTitle: 'Aktualisierungsintervall für Ressourcen',
      refreshHint:
        'Wie oft Ressourcenlisten und Metriken automatisch aktualisiert werden. Gilt für jeden offenen Cluster-Tab; die Live-Aktualisierung kann pro Ressourcenansicht pausiert werden.',
      kubeconfigPathTitle: 'Lokaler kubeconfig-Pfad',
      kubeconfigPathHint:
        'MagicLens scannt automatisch nur diese Datei oder diesen Ordner, wenn Sie „Cluster hinzufügen“ öffnen. Lassen Sie das Feld leer, um ~/.kube zu verwenden.',
      kubeconfigPathPlaceholder: '~/.kube (Standard)',
      kubeconfigPickFile: 'Datei auswählen',
      kubeconfigPickFolder: 'Ordner auswählen',
      kubeconfigReset: 'Verwenden Sie ~/.kube',
      dedupeTitle: 'Doppelte Cluster',
      dedupeHint:
        'Reduzieren Sie Cluster, die denselben Namen/Kontext, denselben API-Server und dieselben Anmeldeinformationen haben, in einem Eintrag. Favoriten und Einstellungen der besten Übereinstimmung bleiben erhalten.',
      dedupe: 'Duplikate zusammenführen',
      dedupeConfirmTitle: 'Doppelte Cluster zusammenführen?',
      dedupeConfirmBody:
        'Cluster mit demselben Namen/Kontext, demselben API-Server und denselben Anmeldeinformationen werden in einem Eintrag zusammengefasst. Favoriten und Einstellungen der besten Übereinstimmung bleiben erhalten.',
      dedupeConfirmOk: 'Duplikate zusammenführen',
      dedupeNone: 'Keine doppelten Cluster gefunden.',
      dedupeDone:
        '{{groups}} Gruppe(n) zusammengeführt, {{removed}} Duplikat(e) entfernt. {{kept}} Cluster bleiben übrig.'
    },
    updates: {
      checkAutomatically: 'Automatisch nach Updates suchen',
      checkOnStartup: 'Beim Start prüfen',
      includePrerelease: 'Vorabversionen einbeziehen',
      autoDownload: 'Updates automatisch herunterladen',
      askBeforeInstall: 'Vor der Installation fragen',
      checkNow: 'Jetzt nach Updates suchen',
      preferencesTitle: 'Einstellungen',
      preferencesHint: 'Wie MagicLens nach Updates sucht und sie installiert.'
    },
    portForwarding: {
      title: 'Inaktivitäts-Zeitlimit',
      hint: 'Port-Weiterleitungen ohne offene lokale Verbindung werden nach dieser Zeit automatisch geschlossen.',
      idleTimeout: 'Inaktive Port-Weiterleitungen automatisch schließen',
      idleTimeoutHint: 'Gilt für jede Port-Weiterleitung, auf jedem Cluster.',
      timeoutNever: 'Nie',
      timeout15: '15 Minuten',
      timeout30: '30 Minuten',
      timeout60: '1 Stunde',
      timeout120: '2 Stunden',
      timeout240: '4 Stunden',
      activeTitle: 'Offene Port-Weiterleitungen',
      activeHint: 'Jede aktuell offene Port-Weiterleitung, über alle Cluster hinweg.',
      empty: 'Keine aktiven Port-Weiterleitungen.',
      stop: 'Stoppen'
    },
    display: {
      detailsTitle: 'Ressourcendetails',
      detailsHint:
        'Wählen Sie, ob ein Klick auf eine Ressource die Detailansicht in einem rechten Panel oder als Tab im unteren Dock öffnet (neben Terminal und YAML-Editor).',
      placementDrawer: 'Rechte Schublade (empfohlen)',
      placementRight: 'Rechtes Panel (geteilte Ansicht)',
      placementBottom: 'Unterer Tab',
      nodesTitle: 'Layout der Nodes-Seite',
      nodesHint:
        'Abschnitte ein- oder ausblenden und per Drag & Drop neu ordnen. Der Tabellenabschnitt bleibt flexibel und füllt den Restplatz.',
      nodesChooser:
        'Wählen Sie, welche Abschnitte auf der Nodes-Seite erscheinen, und ordnen Sie sie per Drag & Drop.',
      sidebarTitle: 'Seitenleiste',
      showFavorites: 'Favoriten-Bereich anzeigen',
      showFavoritesHint:
        'Wenn aktiv, erscheinen Favoriten oberhalb der Workspaces in der linken Seitenleiste. Klicken Sie auf die Überschrift zum Ein- und Ausklappen.',
      showWorkspaces: 'Workspaces-Bereich anzeigen',
      showWorkspacesHint:
        'Wenn aktiv, erscheinen Workspaces in der linken Seitenleiste. In der eingeklappten Leiste markiert ein W die Workspace-Cluster.',
      workspaceOrderTitle: 'Workspace-Reihenfolge',
      workspaceOrderHint: 'Ziehen Sie, um Workspaces in der linken Seitenleiste neu anzuordnen.',
      workspaceOrderChooser: 'Ziehen Sie Workspaces, um ihre Reihenfolge in der Seitenleiste zu ändern.',
      workspaceOrderEmpty: 'Noch keine Workspaces — legen Sie zuerst einen in der Seitenleiste an.',
      workspaceOrderClusters: '{{count}} Cluster',
      showSidebarLogos: 'Logos in der Seitenleiste anzeigen',
      showSidebarLogosHint:
        'Wenn aktiv, zeigen Workspace- und Cluster-Zeilen ihre Logos. Wenn aus, werden Ordner- und Statussymbole verwendet.',
      tabIconsTitle: 'Tab-Symbole',
      showClusterLogos: 'Logos auf Cluster-Tabs anzeigen',
      showResourceIcons: 'Symbole auf Ressourcen-Tabs anzeigen',
      tabIconsHint:
        'Cluster-Tabs verwenden das Logo, das Sie beim Hinzufügen eines Clusters festlegen. Ressourcen-Tabs nutzen dieselben Symbole wie das linke Menü.',
      chromeToolbarTitle: 'Symbolleistensymbole',
      chromeToolbarHint:
        'Obere Leistensymbole ein-/ausblenden und neu ordnen. Einstellungen bleibt rechts fixiert und kann nicht verschoben oder ausgeblendet werden.',
      chromeToolbarChooser:
        'Ziehen zum Neuordnen. Sichtbarkeit umschalten. Einstellungen bleibt gesperrt.',
      chromeToolbarFixed: 'Fixiert',
      resourceNavOrderTitle: 'Reihenfolge des Ressourcenmenüs',
      resourceNavOrderHint:
        'Ziehen Sie, um die Cluster-Ressourcenleiste neu anzuordnen. Favoriten bleiben oben, sofern vorhanden.',
      resourceNavOrderChooser: 'Ziehen Sie Einträge, um die Reihenfolge im Ressourcenmenü festzulegen.',
      resourceNavOrderFixed: 'Immer zuerst',
      resourceNavOrderReset: 'Standardreihenfolge wiederherstellen',
      detailMaskBlur: 'Verwischen Sie den Hintergrund hinter Details',
      detailMaskBlurHint:
        'Wenn eine Schublade mit Ressourcendetails geöffnet ist, verwischen Sie die Liste dahinter. Standardmäßig deaktiviert, damit der Tisch scharf bleibt.',
      panelTitle: 'Terminal- und YAML-Panel',
      panelHint:
        'Docken Sie das Bedienfeld „Terminal“ und „YAML bearbeiten“ unten, rechts oder links im Arbeitsbereich an. Sie können auch über die Symbolleistensymbole des Panels wechseln.',
      panelPlacementBottom: 'Unten',
      panelPlacementRight: 'Rechts',
      panelPlacementLeft: 'Links',
      showClusterNamespace: 'Verbundenen Namespace anzeigen',
      showClusterNamespaceHint:
        'Wenn diese Option aktiviert ist, wird der ausgewählte Namespace als Chip auf verbundenen Clustern in der linken Seitenleiste angezeigt.'
    },
    chromeToolbar: {
      search: 'Suche',
      terminal: 'Terminal',
      theme: 'Design',
      fullscreen: 'Vollbild',
      split: 'Cluster teilen',
      settings: 'Einstellungen'
    },
    resourceNavOrder: {
      favorites: 'Favoriten',
      nodes: 'Nodes',
      topology: 'Topology',
      visualizer: 'Visualizer',
      security: 'Security',
      workloads: 'Workloads',
      config: 'Config',
      network: 'Network',
      storage: 'Storage',
      namespaces: 'Namespaces',
      events: 'Events',
      timeline: 'Timeline',
      helm: 'Helm',
      grafana: 'Grafana',
      prometheus: 'Prometheus',
      argocd: 'Argo CD',
      'access-control': 'Access Control',
      'custom-resources': 'Custom Resources'
    },
    nodesSections: {
      health: 'Cluster-Gesundheit',
      resources: 'Ressourcennutzung',
      quickInsights: 'Schnelle Einblicke',
      topConsumers: 'Top-Verbraucher',
      table: 'Nodes-Tabelle',
      events: 'Ereignisbereich'
    },
    keyboard: {
      hint:
        'Klicken Sie auf eine Tastenkombination, um eine neue aufzuzeichnen. Konflikte tauschen automatisch. Esc bricht ab.',
      reset: 'Standard wiederherstellen',
      pressKeys: 'Tasten drücken…',
      recordError: 'Verwenden Sie eine Kombination mit ⌘/Strg (oder Alt), oder Esc zum Abbrechen',
      changeAria: 'Tastenkombination für {{label}} ändern',
      workspacesTitle: 'Workspaces',
      workspacesHint:
        'Weisen Sie einem Workspace eine Verknüpfung zu (öffnet ihn und seine Cluster). Auch beim Bearbeiten eines Workspace möglich.',
      workspacesEmpty: 'Erstellen Sie in der Seitenleiste einen Workspace, um eine Verknüpfung zuzuweisen.',
      workspaceOpenDesc: 'Workspace öffnen · {{count}} Cluster',
      actions: {
        globalSearch: {
          label: 'Globale Suche',
          description: 'Cluster-/Ressourcensuche öffnen oder schließen'
        },
        toggleSplitView: {
          label: 'Geteilte Ansicht umschalten',
          description: 'Zwei Cluster-Tabs nebeneinander vergleichen'
        },
        goToClusters: {
          label: 'Zu Clustern',
          description: 'Clusterliste öffnen'
        },
        toggleSidebar: {
          label: 'Seitenleiste umschalten',
          description: 'Linke Seitenleiste ein- oder ausklappen'
        },
        openSettings: {
          label: 'Einstellungen öffnen',
          description: 'Einstellungsfenster öffnen'
        }
      },
      globalTitle: 'App-Verknüpfungen'
    },
    appearance: {
      intro:
        'Wählen Sie eine Vorgabe oder Ihre eigene Akzentfarbe. Seitenleiste, Ressourcenmenü und Panels folgen dem aktiven Theme. Hell-/Dunkelmodus über den Schalter in der Kopfzeile.',
      customAccent: 'Benutzerdefinierter Akzent',
      customAccentHint: 'Gilt für Seitenleisten, Schaltflächen, Hervorhebungen und Diagrammakzente.',
      customSwatch: 'Eigene Akzentfarbe',
      modeTitle: 'Modus',
      modeHint: 'Hell, dunkel oder System folgen.',
      modeLight: 'Hell',
      modeDark: 'Dunkel',
      modeSystem: 'System',
      themesTitle: 'Design',
      themesHint: 'Wähle ein helles und ein dunkles Design. Der Modus entscheidet, welches angezeigt wird.',
      lightThemes: 'Helle Designs',
      darkThemes: 'Dunkle Designs',
      themeActive: 'Aktiv',
      themeUsedFor: 'Im {{mode}}-Modus verwendet',
      customThemesTitle: 'Eigenes',
      customThemesHint: 'Eigene Akzent- und Flächenfarben für den {{mode}}-Modus. Status- und Textfarben bleiben die des Designs.',
      presetCloud: 'Neutrales, kühles Weiß mit Lens-Blau. Beste Lesbarkeit für lange Sitzungen.',
      presetSlate: 'Blendarmes graues Papier mit tieferem Blau. Für helle Räume und ganztägige Nutzung.',
      presetLavender: 'Sanftes Violett mit violettem Akzent. Statusfarben unverändert.',
      presetMidnight: 'Tiefes Marineblau aus dem App-Symbol mit Lens-Blau.',
      presetGraphite: 'Neutrales Anthrazit ohne Blaustich. Farbe nur für Marke und Status.',
      presetOcean: 'Tiefes Petrolblau mit Cyan-Akzent. Ruhige Flächen für Nachtschichten.',
      colorTitle: 'Farbe',
      colorHint: 'Gilt im {{mode}}-Modus. Oben den Modus wechseln, um die andere Palette zu setzen.'
    },
    about: {
      platform: 'Plattform',
      appTitle: 'MagicLens',
      appHint: 'Desktop-Kubernetes-Client – ​​Versions- und Laufzeitdetails für diese Installation.'
    },
    subtitle: 'Einstellungen für MagicLens',
    navGroups: {
      preferences: 'Präferenzen',
      system: 'System'
    },
    sectionHints: {
      general: 'Sprache, Aktualisierungsrhythmus, kubeconfig-Scanpfad und Clusterverwaltung.',
      updates: 'Steuern Sie, wie MagicLens nach Updates sucht und diese installiert.',
      display:
        'Wo Details geöffnet werden, wo Terminal/YAML andockt und was in der Seitenleiste angezeigt wird.',
      portForwarding:
        'Alle offenen Port-Weiterleitungen über Cluster hinweg anzeigen und festlegen, wie lange eine inaktive Weiterleitung offen bleibt.',
      keyboard:
        'Passen Sie globale Verknüpfungen an. Widersprüchliche Bindungen werden automatisch ausgetauscht.',
      appearance: 'Hell-/Dunkelmodus und Farbthemen für die gesamte App.',
      sparks: 'Sparks-Vault-Themen und Module.',
      developer: 'Host-Spezifikationen und Live-Prozessnutzung zum Debuggen.',
      about: 'Versions- und Laufzeitinformationen für diesen MagicLens-Build.'
    },
    sparks: {
      themesTitle: 'Sparks vault themes',
      themesHint: 'Only changes the Sparks notebook look.',
      lightThemes: 'Light',
      darkThemes: 'Dark',
      pluginsTitle: 'Sparks modules',
      pluginsHint: 'Toggle built-in features. Your vault stays on this machine.',
      localHint: 'Notes, graph, and canvas are stored locally in your Sparks vault folder.'
    },
    developer: {
      hostTitle: 'Computerspezifikationen',
      hostHint:
        'Hardware- und Betriebssystemdetails für diesen Computer (werden einmal geladen, wenn Sie diesen Abschnitt öffnen).',
      hostHostname: 'Hostname',
      hostOs: 'Betriebssystem',
      hostCpu: 'CPU',
      hostCores: '{{count}} Kerne',
      hostCpuSpeed: '{{mhz}} MHz',
      hostMemory: 'Erinnerung',
      hostMemoryValue: '{{free}} kostenlos / {{total}}',
      hostDisplay: 'Primäre Anzeige',
      hostDisplayValue: '{{width}}×{{height}} @ {{scale}}×',
      hostRuntime: 'Laufzeit',
      hostApiMissing:
        'Die Host-Info-API ist nicht verfügbar. Starten Sie MagicLens neu, um die neuen Entwicklertools zu laden.',
      liveTitle: 'Live-App-Nutzung',
      liveHint:
        'Liest kontinuierlich MagicLens-CPU und -Speicher (Haupt, GPU, Renderer, Dienstprogramme). Die Werte werden im folgenden Intervall aktualisiert.',
      pollLabel: 'Alle aktualisieren',
      cpuTotal: 'CPU (alle Prozesse)',
      memTotal: 'Speicher (Arbeitssatz)',
      mainHeap: 'Haupt-V8-Haufen',
      heapOf: 'von {{total}} zugewiesen',
      systemMem: 'Systemspeicher',
      systemMemValue: '{{free}} kostenlos / {{total}}',
      processes: '{{count}} Prozesse',
      noSamples: 'Warten auf die erste Probe…',
      sampleFailed: 'Prozessmetriken konnten nicht gelesen werden.',
      apiMissing:
        'Die Prozessmetrik-API ist nicht verfügbar. Starten Sie MagicLens neu, um die neuen Entwicklertools zu laden.',
      colType: 'Typ',
      colName: 'Name',
      colCpu: 'CPU',
      colMem: 'Erinnerung',
      controlsTitle: 'Leistungskontrollen',
      controlsHint:
        'Optimieren Sie die Live-Ressourcenaktualisierung und fordern Sie Renderer-Caches zurück, wenn der Speicher steigt.',
      liveRefresh: 'Live-Ressourcenaktualisierung',
      pauseRefresh: 'Aktualisierung anhalten',
      resumeRefresh: 'Aktualisierung fortsetzen',
      clearCache: 'Renderer-Cache leeren',
      cacheCleared: 'Renderer-Cache geleert',
      openDevTools: 'Öffnen Sie DevTools',
      diagnosticsTitle: 'Lokale Diagnose',
      diagnosticsHint:
        'Bei Hang oder Renderer-/GPU-Absturz schreibt MagicLens eine Diagnose-JSON in den Logs-Ordner (Crashpad-Dumps separat). Nichts wird hochgeladen — Dateien manuell teilen.',
      saveDiagnostics: 'Diagnosebericht speichern',
      diagnosticsSaved: 'Diagnose gespeichert',
      openLogsFolder: 'Logs-Ordner öffnen',
      openCrashDumpsFolder: 'Crash-Dumps-Ordner öffnen',
      diagnosticsShareHint:
        'Hängen Sie die neueste diagnostics-*.json (und ggf. .dmp-Dateien) an, wenn Sie einen Freeze melden.'
    }
  },
  tour: {
    skip: 'Überspringen',
    back: 'Zurück',
    next: 'Weiter',
    getStarted: 'Loslegen',
    continue: 'Weiter',
    chooseLanguage: 'Sprache wählen',
    languageHint: 'Sie können das jederzeit in den Einstellungen ändern. Die Tipps folgen Ihrer Auswahl.',
    slidesAria: 'Feature-Folien',
    slides: {
      welcome: {
        eyebrow: 'Willkommen',
        title: 'MagicLens für Kubernetes',
        body:
          'Ein schneller Desktop-Client für Cluster, Ressourcen, Logs und Terminals — offline-first auf Ihrem Rechner.'
      },
      clusters: {
        eyebrow: 'Cluster',
        title: 'Mehrere Cluster, ein Arbeitsbereich',
        body: 'Kubeconfigs importieren, Favoriten anheften und sofort zwischen allen Clustern wechseln.'
      },
      split: {
        eyebrow: 'Geteilte Ansicht',
        title: 'Zwei Cluster gleichzeitig vergleichen',
        body: 'Geteilte Ansicht hält zwei Cluster-Tabs nebeneinander — ideal für Staging vs. Produktion.'
      },
      search: {
        eyebrow: 'Suche',
        title: 'Alles schnell finden',
        body:
          'Die globale Suche springt mit einem Shortcut zu Clustern, Namespaces und Ressourcen (⌘K / Ctrl+K — änderbar unter Einstellungen → Tastatur).'
      },
      resources: {
        eyebrow: 'Explorer',
        title: 'Jede Ressource durchsuchen',
        body:
          'Workloads, Config, Network, Storage und mehr — Live-Watch, YAML-Bearbeitung, Batch-Aktionen und Detailpanel.'
      },
      topology: {
        eyebrow: 'Topologie',
        title: 'Verbindungen Ihrer Apps sehen',
        body:
          'Deployments, Services und Ingress in einem Graphen — ungesunde Pods erkennen, Details öffnen und von Apps zur Abhängigkeitskarte springen.'
      },
      sparks: {
        eyebrow: 'Sparks',
        title: 'Lokale Notizen, die bei Ihnen bleiben',
        body:
          'Markdown in einem Vault auf Ihrem Rechner — Ordner, Wiki-Links, Graph & Canvas, Zeichnungen, Erinnerungen und Split-Ansichten. Nichts verlässt das Gerät, außer Sie verschieben den Vault-Ordner.'
      },
      ai: {
        eyebrow: 'Copilot',
        title: 'Ask your cluster, get real answers',
        body: 'Open Copilot from the top bar. Configure Ollama, OpenAI, Claude, or a local CLI in Settings → AI Agent.'
      },
      security: {
        eyebrow: 'Security',
        title: 'Scan the cluster for risk',
        body: 'Run a Security scan from the resource menu — findings, charts, and tables help prioritize issues.'
      },
      ops: {
        eyebrow: 'Alltag',
        title: 'Logs, Exec & Terminals',
        body:
          'Pod-Logs verfolgen und laden, in Container exec’en, lokale Terminals öffnen — alles im unteren Panel.'
      },
      forward: {
        eyebrow: 'Zugriff',
        title: 'Port-Forwarding leicht gemacht',
        body:
          'Pod oder Service mit wenigen Klicks auf einen lokalen Port weiterleiten — die Sitzung bleibt sichtbar.'
      }
    }
  },
  resourceNav: {
    virtual: {
      topology: 'Topologie',
      visualizer: 'Visualizer',
      clusterOverview: 'Cluster',
      applications: 'Anwendungen',
      workloadsOverview: 'Überblick',
      configOverview: 'Überblick',
      portForwarding: 'Portweiterleitung',
      helmCharts: 'Diagramme',
      helmReleases: 'Veröffentlichungen',
      operatorResources: 'Installierte CRDs',
      dynamicCustomResources: 'Dynamische Ressourcen',
      definitions: 'Definitionen'
    },
    search: 'Ressourcen durchsuchen',
    favorites: 'Favoriten',
    addFavorite: 'Zu Favoriten hinzufügen',
    removeFavorite: 'Aus Favoriten entfernen',
    pin: 'An Tabs anheften',
    unpin: 'Von Tabs lösen',
    pinned: 'An Tabs angeheftet',
    emptyFavorites: 'Klicken Sie mit der rechten Maustaste auf eine Ressource, um Favoriten hinzuzufügen.',
    aria: 'Ressourcen',
    resize: 'Ressourcenmenü skalieren',
    sections: {
      overview: 'Überblick',
      workloads: 'Arbeitsbelastungen',
      config: 'Konfig',
      network: 'Netzwerk',
      storage: 'Lagerung',
      helm: 'Helm',
      "access-control": 'Zugangskontrolle',
      "custom-resources": 'Benutzerdefinierte Ressourcen'
    }
  },
  topology: {
    brandEyebrow: 'MagicLens',
    title: 'Topologie & Anwendungen',
    subtitle: 'Live-Karte von Workloads, Services und Abhängigkeiten in diesem Namespace.',
    modes: {
      graph: 'Topologie',
      apps: 'Anwendungen',
      resources: 'Ressourcen'
    },
    refresh: 'Aktualisieren',
    empty: 'Keine Ressourcen zum Abbilden in diesem Namespace.',
    loading: 'Topologie wird erstellt…',
    error: 'Topologie konnte nicht geladen werden',
    search: 'Ressourcen suchen…',
    filterKind: 'Art',
    filterHealth: 'Status',
    filterAll: 'Alle',
    insights: 'Hinweise',
    noInsights: 'Keine Probleme erkannt.',
    health: {
      healthy: 'Gesund',
      degraded: 'Eingeschränkt',
      error: 'Fehler',
      unknown: 'Unbekannt'
    },
    apps: {
      replicas: 'Replicas',
      uptime: 'Alter',
      errors: 'Fehler',
      search: 'Anwendungen suchen…',
      noMatch: 'Keine Anwendungen entsprechen der Suche.',
      empty: 'Keine Anwendungen gefunden. Workloads mit app.kubernetes.io/name kennzeichnen.'
    },
    drawer: {
      overview: 'Übersicht',
      yaml: 'YAML',
      events: 'Ereignisse',
      logs: 'Logs',
      metrics: 'Metriken',
      actions: 'Aktionen',
      close: 'Schließen',
      restart: 'Neustart',
      scale: 'Skala',
      delete: 'Löschen',
      editYaml: 'Bearbeiten Sie YAML'
    },
    insightItems: {
      crashloopTitle: 'CrashLoopBackOff: {{name}}',
      crashloopDetail: 'Pod startet ständig neu',
      serviceEmptyTitle: 'Service ohne Endpoints: {{name}}',
      serviceEmptyDetail: 'Selector trifft in diesem Namespace auf keine Pods.',
      ingressOrphanTitle: 'Ingress ohne Backends: {{name}}',
      ingressOrphanDetail: 'Keine HTTP-Pfade oder Default-Backend konfiguriert.',
      brokenRouteTitle: 'Kaputte Ingress-Abhängigkeit',
      brokenRouteDetail: 'Route zeigt auf fehlenden Service ({{target}}).',
      zeroReadyTitle: 'Keine bereiten Replicas: {{name}}',
      zeroReadyDetail: '{{ready}}/{{desired}} bereit'
    },
    zoomIn: 'Vergrößern',
    zoomOut: 'Herauszoomen',
    fitView: 'Zur Ansicht anpassen',
    openWindow: 'Im Fenster öffnen',
    openWindowMissingCluster: 'No cluster selected for topology window',
    pickNamespace: 'Wählen Sie einen Namespace aus, um die Topologiekarte zu erstellen',
    pickNamespaceHint:
      'Die Topologie benötigt einen einzelnen Namespace. Wählen Sie einen aus der Namespace-Auswahl oben aus.',
    graphCrash:
      'Das Diagramm konnte nicht gerendert werden. Versuchen Sie, den Namensraum zu aktualisieren oder einen anderen Namensraum auszuwählen.',
    live: 'Live',
    updating: 'Aktualisierung…',
    filterNamespace: 'Namensraum',
    sortName: 'Name',
    sortKind: 'Art',
    sortHealth: 'Gesundheit',
    relation: {
      owns: 'besitzt',
      selects: 'wählt',
      routes: 'Routen',
      mounts: 'Reittiere',
      dependsOn: 'hängt davon ab'
    },
    edge: {
      ports: 'Häfen',
      protocol: 'Protokoll',
      rate: '{{rate}} erforderlich/s'
    }
  },
  workspaces: {
    title: 'Arbeitsbereiche',
    sectionHint: 'Gruppierte Cluster',
    compactMark: 'W',
    compactTooltip: 'Arbeitsbereiche',
    new: 'Neuer Arbeitsbereich',
    newTooltip: 'Neuer Arbeitsbereich',
    edit: 'Arbeitsbereich bearbeiten',
    delete: 'Arbeitsbereich löschen',
    empty: 'Gruppieren Sie Cluster in Arbeitsbereiche',
    noClusters: 'Noch keine Cluster – bearbeiten Sie den Arbeitsbereich, um welche hinzuzufügen.',
    defaultName: 'Arbeitsplatz',
    name: 'Name',
    logo: 'Logo',
    changeLogo: 'Logo ändern',
    removeLogo: 'Entfernen',
    clusters: 'Cluster',
    selectClusters: 'Wählen Sie Cluster für diesen Arbeitsbereich aus',
    shortcut: 'Tastenkombination',
    shortcutHint:
      'Öffnet diesen Arbeitsbereich und seine Cluster. Verwenden Sie ⌘/Strg (oder Alt) mit einer Taste.',
    shortcutAssign: 'Verknüpfung zuweisen',
    shortcutListening: 'Tasten drücken…',
    shortcutClear: 'Klar',
    shortcutNone: 'Keiner',
    shortcutRecordError:
      'Verwenden Sie eine Tastenkombination mit ⌘/Strg (oder Alt) oder drücken Sie Esc, um den Vorgang abzubrechen',
    save: 'Speichern',
    created: 'Arbeitsbereich erstellt',
    updated: 'Arbeitsbereich aktualisiert'
  },
  nodesOverview: {
    tableTitle: 'Knoten',
    tableCount: '{{count}} insgesamt',
    emptyTitle: 'Keine Knoten gefunden',
    emptyHint:
      'Dieser Cluster hat keine registrierten Knoten oder Ihr Suchfilter hat alle Ergebnisse ausgeschlossen.',
    hiddenTitle: 'Knoten-Dashboard ausgeblendet',
    hiddenHint: 'Aktivieren Sie Abschnitte unter Einstellungen → Anzeige → Knotenseitenlayout.',
    hotspots: 'Hotspots',
    hotspotsCount: '{{count}} Erkenntnisse',
    topConsumers: 'Top-Verbraucher',
    usage: {
      cpu: 'CPU',
      memory: 'Speicher',
      pods: 'Pod-Plätze',
      of: '/ {{capacity}}',
      unavailable: 'Metriken nicht verfügbar'
    },
    charts: {
      pods: 'Pod-Status',
      running: 'Läuft',
      pending: 'Ausstehend',
      failed: 'Fehlgeschlagen',
      noMetrics: 'Für diese Nodes sind keine Metriken verfügbar',
      historyRange: 'Verlauf',
      range1h: '1 Std.',
      range6h: '6 Std.',
      range24h: '24 Std.',
      cpuHistory: 'CPU im Zeitverlauf',
      memoryHistory: 'Speicher im Zeitverlauf',
      historyHint: 'Auslastung je Node. Für Werte darüberfahren, Linie anklicken öffnet den Node.',
      noHistory: 'Der Verlauf benötigt Prometheus mit node-exporter.',
      utilization: 'Auslastung je Node',
      utilizationHint: 'CPU und Speicher vom Zuweisbaren, vollste Disk. Node anklicken zum Öffnen.',
      busiestOf: 'Die {{count}} am stärksten ausgelasteten von {{total}} Nodes. Node anklicken zum Öffnen.',
      cpuShort: 'CPU',
      memoryShort: 'Speicher',
      diskShort: 'Disk',
      podsOfCapacity: '{{count}} / {{capacity}}',
      podCapacity: 'Genutzte Pod-Kapazität',
      clickPods: 'Status anklicken, um Pods zu öffnen.'
    }
  },
  clusterOverview: {
    title: 'Clusterübersicht',
    subtitle: 'Zustand, Kapazität und aktuelle Aktivitäten im gesamten Cluster.',
    metricsUnavailable: 'Nutzungsmetriken nicht verfügbar – metrics-server installieren oder Prometheus verbinden',
    nodes: 'Knoten',
    nodesHint: '{{ready}} bereit · {{notReady}} nicht bereit',
    pods: 'Schoten',
    podsHint: '{{running}} wird ausgeführt · {{pending}} steht aus · {{failed}} ist fehlgeschlagen',
    namespaces: 'Namensräume',
    deployments: 'Bereitstellungen',
    services: 'Dienstleistungen',
    problemPods: 'Problemkapseln',
    resources: 'Ressourcennutzung',
    cpuCapacity: 'CPU-Kapazität',
    memCapacity: 'Speicherkapazität',
    cpuAlloc: 'CPU zuweisbar',
    memAlloc: 'Speicher zuweisbar',
    recentEvents: 'Aktuelle Ereignisse'
  },
  workloadsOverview: {
    title: 'Übersicht über die Arbeitslasten',
    subtitle: 'Anzahl, Zustand und Problem-Workloads über Namespaces hinweg.',
    healthy: 'Gesund',
    unhealthy: 'Ungesund',
    byNamespace: 'Nach Namensraum',
    empty: 'No workloads found',
    problems: 'Problematische Arbeitslasten',
    noProblems: 'No unhealthy workloads detected',
    highRestarts: 'Pods mit hohem Neustart',
    noRestarts: 'Keine Pods mit hoher Neustartanzahl',
    restarts: '{{count}} wird neu gestartet'
  },
  applicationsOverview: {
    title: 'Anwendungen',
    subtitle: 'Apps grouped from workload labels in the selected namespace.',
    pickNamespace: 'Namensraum',
    search: 'Apps suchen…',
    needNamespace: 'Wählen Sie einen Namensraum',
    needNamespaceHint: 'Für die Anwendungsgruppierung ist ein Namespace-Kontext erforderlich.',
    error: 'Anwendungen konnten nicht geladen werden',
    total: 'Apps',
    apps: 'Anwendungen',
    empty: 'No applications in this namespace',
    replicas: 'Repliken',
    errors: 'Fehler',
    resources: 'Ressourcen'
  },
  configOverview: {
    title: 'Konfigurationsübersicht',
    subtitle: 'ConfigMaps, Secrets, Kontingente, Autoscaling und Zulassungs-Webhooks.',
    highlights: 'Höhepunkte',
    configMaps: 'ConfigMaps',
    secrets: 'Geheimnisse',
    tlsSecrets: 'TLS-Geheimnisse',
    hpas: 'HPAs',
    pdbs: 'PDBs',
    webhooks: 'Webhooks',
    quotas: 'Ressourcenkontingente',
    noQuotas: 'Keine Ressourcenkontingente',
    quotaWarnings: '{{count}} Kontingente scheinen begrenzt zu sein',
    hpaList: 'Horizontale Pod-Autoskalierer',
    noHpas: 'Keine HPAs definiert'
  },
  clusterActions: {
    open: 'Offen',
    disconnect: 'Trennen',
    removeFavorite: 'Aus Favoriten entfernen',
    addFavorite: 'Zu Favoriten hinzufügen',
    removeCluster: 'Cluster entfernen',
    edit: 'Bearbeiten',
    testConnection: 'Testverbindung',
    openDashboard: 'Dashboard öffnen',
    removeConfirm: 'Diesen Cluster entfernen?',
    namespacesCount: '{{count}} Namespaces',
    lastOpened: 'Zuletzt geöffnet',
    splitScreen: 'Geteilter Bildschirm',
    exitSplit: 'Geteilte Ansicht verlassen'
  },
  clusterEdit: {
    title: 'Cluster bearbeiten',
    displayName: 'Anzeigename',
    displayNamePlaceholder: 'Mein Cluster',
    changeLogo: 'Logo ändern',
    removeLogo: 'Logo entfernen',
    prometheus: 'Prometheus-URL',
    prometheusHint:
      'Optional. Wird für Metriken verwendet, wenn die automatische Erkennung nicht verfügbar ist.',
    prometheusPlaceholder: 'https://prometheus.example.com',
    prometheusUnknown: 'Unbekannt',
    prometheusConnected: 'Verbunden ({{method}})',
    prometheusNotFound: 'Nicht gefunden',
    prometheusConnectHint: 'Stellen Sie eine Verbindung zu diesem Cluster her, um die Prometheus-Erkennung zu testen.',
    kubeconfig: 'Kubeconfig',
    kubeconfigHint: 'Sehen, kopieren oder bearbeiten Sie die für diesen Cluster verwendete kubeconfig.',
    kubeconfigCopied: 'Kubeconfig in die Zwischenablage kopiert',
    kubeconfigScopedFile: 'Geltungsbereich (aus Datei)',
    kubeconfigScopedInline: 'Bereichsbezogen (inline)',
    view: 'Sicht',
    copy: 'Kopie',
    editYaml: 'Bearbeiten',
    saveKubeconfig: 'Kubeconfig speichern',
    noKubeconfigChanges: 'Keine Änderungen zum Speichern',
    kubeconfigSaved: 'Kubeconfig wurde für diesen Cluster gespeichert',
    reconnectHint: 'Verbinden Sie den Cluster erneut, um die kubeconfig-Änderungen anzuwenden',
    save: 'Speichern',
    cancel: 'Stornieren',
    close: 'Schließen'
  },
  clusterBg: {
    title: 'Arbeitsbereich-Hintergrund',
    hint:
      'Wird angezeigt, wenn diese Cluster-Registerkarte geöffnet ist. Wählen Sie eine Standardlandschaft oder laden Sie PNG/JPG hoch.',
    remove: 'Entfernen',
    upload: 'PNG/JPG hochladen',
    panelTransparency: 'Panel-Transparenz',
    solidPct: '{{Opacity}} % Feststoff',
    clear: 'Klar',
    default: 'Standard',
    solid: 'Solide',
    panelHint:
      'Steuert, wie durchsichtige Ressourcenmenüs, Tabellen (Pods, Bereitstellungen usw.) und Kopfzeilen über dem Hintergrund angezeigt werden.'
  },
  clusterView: {
    disconnectedTitle: 'Cluster getrennt',
    disconnectedBody: 'Stellen Sie eine Verbindung her, um Namespaces und Ressourcen für diesen Cluster zu laden.',
    connect: 'Verbinden',
    connecting: 'Verbinden…'
  },
  clusterAdd: {
    title: 'Cluster hinzufügen',
    pickFile: 'Wählen Sie die kubeconfig-Datei aus',
    pasteYaml: 'YAML einfügen',
    scan: 'Scan',
    rescan: 'Erneut scannen',
    selectAllNew: 'Wählen Sie „Alles neu“ aus',
    alreadyAdded: 'Bereits hinzugefügt',
    addN: '{{count}} Cluster hinzufügen',
    addN_plural: 'Fügen Sie {{count}} Cluster hinzu',
    noContexts: 'In dieser Kubeconfig wurden keine Kontexte gefunden.',
    duplicate: 'Bereits in Ihrer Liste'
  },
  auth: {
    signInTitle: 'Melden Sie sich bei MagicLens an',
    signInBody:
      'Verwenden Sie die E-Mail-Adresse und das Passwort Ihrer Organisation. Administratoren öffnen die Admin-Konsole; Mitglieder öffnen ihr Profil. Sie können auch offline nur mit lokalen kubeconfigs fortfahren.',
    email: 'E-Mail',
    emailPlaceholder: 'you@company.com',
    password: 'Passwort',
    passwordPlaceholder: 'Passwort',
    apiBase: 'API-Basis-URL',
    apiBasePlaceholder: 'http://localhost:3000',
    signIn: 'anmelden',
    apiSettings: 'API-Einstellungen',
    hideApiSettings: 'API-Einstellungen ausblenden',
    continueOffline: 'Offline weitermachen',
    syncedToast: 'Synchronisierte {{kubeconfigs}}-Clusterkontext(e)',
    syncFailedToast: 'Angemeldet, aber die Synchronisierung ist fehlgeschlagen: {{error}}'
  },
  search: {
    all: 'Alle',
    navigate: 'Navigieren',
    open: 'Öffnen',
    close: 'Schließen',
    placeholder: 'Suchcluster, Pods…',
    searching: 'Suche...',
    noResults: 'Keine Ergebnisse',
    connectHint: 'Verbinden Sie einen Cluster, um Ressourcen über Namespaces hinweg zu durchsuchen.',
    typeHint:
      'Geben Sie ein, um zu suchen. Verwenden Sie Schlüsselwörter wie pod:nginx, @deploy api oder klicken Sie oben auf einen Typfilter.',
    searchingIn: 'Suche nach Ressourcen in: {{cluster}}',
    recent: 'Jüngste',
    clusters: 'Cluster',
    resources: 'Ressourcen',
    hint: '↑↓ navigieren · Enter öffnen · Esc schließen'
  },
  onboarding: {
    title: 'Ihnen zugewiesene Ressourcen',
    body:
      'Wählen Sie aus, welche Organisations-Kubekonfigurationen mit diesem Gerät synchronisiert werden sollen.',
    syncSelected: 'Mit diesem Gerät synchronisieren ausgewählt',
    notNow: 'Nicht jetzt',
    kubeconfigs: 'Kubeconfigs',
    empty: 'Noch keine Aufgaben'
  },
  profile: {
    title: 'Profil',
    assignedClusters: 'Zugewiesene Cluster',
    syncAssignments: 'Aufgaben synchronisieren',
    adminConsole: 'Admin-Konsole',
    updatePassword: 'Update password',
    notifications: 'Benachrichtigungen',
    markAllRead: 'Alles als gelesen markieren',
    fullAccess: 'Voller Zugriff',
    readOnly: 'Nur lesen',
    noClusters: 'Noch keine Cluster zugewiesen',
    noNotifications: 'Keine Benachrichtigungen',
    currentPassword: 'Aktuelles Passwort',
    newPassword: 'Neues Passwort',
    confirmPassword: 'Passwort bestätigen'
  },
  admin: {
    title: 'Admin-Konsole',
    signInRequired: 'Anmeldung erforderlich',
    accessRequired: 'Administratorzugriff erforderlich',
    nav: {
      dashboard: 'Armaturenbrett',
      users: 'Users',
      teams: 'Mannschaften',
      kubeconfigs: 'Kubeconfigs',
      permissions: 'Berechtigungen',
      invitations: 'Einladungen',
      audit: 'Prüfung'
    },
    dashboard: {
      pendingInvitations: 'Ausstehende Einladungen',
      recentActions: 'Aktuelle Verwaltungsmaßnahmen',
      users: 'Users',
      teams: 'Mannschaften'
    }
  },
  chromeExtra: {
    splitScreen: 'Geteilter Bildschirm',
    exitSplit: 'Geteilte Ansicht verlassen',
    terminal: 'Terminal',
    closePanel: 'Panel schließen'
  },
  resourceDetail: {
    tabs: {
      overview: 'Überblick',
      events: 'Veranstaltungen',
      yaml: 'YAML',
      portForward: 'Portweiterleitung',
      replicaHistory: 'Replikatgeschichte',
      exec: 'Geschäftsführer',
      metrics: 'Metriken',
      pressure: 'Druck',
      pods: 'Pods'
    },
    overview: {
      title: 'Überblick',
      status: 'Status',
      age: 'Alter',
      namespace: 'Namensraum'
    },
    metadata: {
      title: 'Eigentum und Metadaten',
      controlledBy: 'Kontrolliert von',
      labels: 'Labels',
      annotations: 'Anmerkungen',
      selector: 'Wähler',
      apiVersion: 'API-Version'
    },
    conditions: {
      title: 'Bedingungen'
    },
    data: {
      secretTitle: 'Geheime Daten',
      configMapTitle: 'ConfigMap-Daten',
      empty: 'Keine Datenschlüssel'
    },
    actions: {
      kubectl: 'Kubectl kopieren',
      copyGet: 'kubectl get',
      copyDescribe: 'kubectl beschreiben',
      copyDelete: 'kubectl löschen',
      copyYaml: 'kubectl get -o yaml',
      copied: 'Command copied to clipboard',
      copyFailed: 'Der Kopiervorgang ist fehlgeschlagen',
      editYaml: 'Bearbeiten Sie YAML',
      delete: 'Löschen',
      deleteTitle: '„{{name}}“ löschen?',
      deleteBody: 'Diese Aktion kann nicht rückgängig gemacht werden.',
      deleted: '„{{name}}“ gelöscht',
      deleteFailed: 'Löschen fehlgeschlagen: {{error}}'
    }
  },
  podDetail: {
    loadError: 'Pod-Details konnten nicht geladen werden',
    tabs: {
      overview: 'Überblick',
      containers: 'Container',
      metrics: 'Metriken',
      network: 'Netzwerk',
      logs: 'Protokolle',
      exec: 'Geschäftsführer',
      events: 'Veranstaltungen',
      yaml: 'YAML'
    },
    overview: {
      title: 'Überblick',
      status: 'Status',
      ready: 'Bereit',
      restarts: 'Neustarts',
      age: 'Alter',
      node: 'Knoten',
      podIP: 'Pod-IP',
      hostIP: 'Host-IP',
      qos: 'QoS-Klasse',
      serviceAccount: 'Dienstkonto',
      priorityClass: 'Prioritätsklasse',
      restartPolicy: 'Richtlinie neu starten'
    },
    metadata: {
      title: 'Eigentum und Metadaten',
      controlledBy: 'Kontrolliert von',
      labels: 'Labels',
      annotations: 'Anmerkungen'
    },
    conditions: {
      title: 'Bedingungen'
    },
    scheduling: {
      title: 'Terminplanung',
      node: 'Knoten',
      nodeSelector: 'Knotenauswahl',
      tolerations: 'Toleranzen',
      affinity: 'Affinität',
      none: 'Keiner'
    },
    security: {
      title: 'Sicherheit',
      pod: 'Pod-Sicherheitskontext',
      container: 'Containersicherheitskontext',
      none: 'Nicht festgelegt'
    },
    storage: {
      title: 'Lagerung',
      volume: 'Volumen',
      type: 'Typ',
      source: 'Quelle',
      mounts: 'Volumen steigt',
      none: 'Keine Bände'
    },
    health: {
      title: 'Gesundheitschecks',
      liveness: 'Lebendigkeit',
      readiness: 'Bereitschaft',
      startup: 'Start-up'
    },
    containers: {
      title: 'Container',
      initTitle: 'Container initialisieren',
      init: 'init',
      ready: 'Bereit',
      notReady: 'Nicht bereit',
      restarts: '{{count}} wird neu gestartet',
      image: 'Bild',
      pullPolicy: 'Pull-Richtlinie',
      requests: 'Anfragen',
      limits: 'Grenzen',
      message: 'Nachricht',
      lastState: 'Letzter Zustand',
      ports: 'Häfen',
      env: 'Umfeld',
      containers: 'Container'
    },
    actions: {
      kubectl: 'Kubectl kopieren',
      copyGet: 'kubectl get -o yaml',
      copyDescribe: 'kubectl beschreiben',
      copyLogs: 'kubectl-Protokolle',
      copyExec: 'kubectl exec',
      copyDelete: 'kubectl löschen',
      copied: 'Command copied to clipboard',
      copyFailed: 'Der Kopiervorgang ist fehlgeschlagen',
      restart: 'Neustart',
      restartTitle: '„{{name}}“ neu starten?',
      restartBody: 'Der Pod wird gelöscht und von seinem Controller neu erstellt.',
      restartBodyOrphan:
        'Dieser Pod hat keinen Controller – durch das Löschen wird er NICHT neu erstellt. Weitermachen?',
      delete: 'Löschen',
      deleteTitle: '„{{name}}“ löschen?',
      deleteBody: 'Diese Aktion kann nicht rückgängig gemacht werden.',
      deleted: '„{{name}}“ gelöscht',
      deleteFailed: 'Löschen fehlgeschlagen: {{error}}'
    },
    insights: {
      crashLoop: '{{container}} stürzt ab ({{reason}}).',
      oomKilled: '{{container}} wurde OOMKilled – erwägen Sie eine Erhöhung des Speicherlimits.',
      highRestarts: 'Hohe Neustartanzahl ({{count}}) – der Pod ist instabil.',
      notReady: 'Nur {{ready}} von {{total}} Containern sind bereit.',
      unschedulable: 'Pod kann nicht geplant werden: {{reason}}.',
      noLiveness: '{{container}} hat keine Liveness-Prüfung.',
      noReadiness: '{{container}} has no readiness probe.',
      noLimits: 'Für {{container}} sind keine CPU-/Speicherbeschränkungen festgelegt.',
      floatingTag:
        '{{container}} verwendet ein Floating-Image-Tag (:latest) – pinnen Sie eine Version für reproduzierbare Bereitstellungen an.',
      privileged: '{{container}} wird im privilegierten Modus ausgeführt – ein Sicherheitsrisiko.',
      privilegeEscalation: '{{container}} ermöglicht eine Rechteausweitung.',
      bestEffort: 'QoS ist BestEffort – dieser Pod wird als erster unter Druck geräumt.',
      healthy: 'Keine Probleme festgestellt. Die Schote sieht gesund aus.'
    }
  }
}
