import type { SparksTemplate, SparksPluginManifest } from '@shared/types/sparks'

export const SPARKS_TEMPLATES: SparksTemplate[] = [
  {
    id: 'daily-journal',
    name: 'Daily journal',
    description: 'Quick end-of-day capture',
    folder: 'Journal',
    title: '{{date}}',
    tags: ['journal', 'daily'],
    body: [
      '## Today',
      '',
      '- ',
      '',
      '## Blockers',
      '',
      '- ',
      '',
      '## Tomorrow',
      '',
      '- ',
      '',
      '## Links',
      '',
      '- [[Getting Started]]'
    ].join('\n')
  },
  {
    id: 'incident',
    name: 'Incident note',
    description: 'Cluster / outage scratchpad',
    folder: 'Clusters',
    title: 'Incident {{date}}',
    tags: ['incident', 'ops'],
    body: [
      '## Summary',
      '',
      '',
      '',
      '## Impact',
      '',
      '- Cluster:',
      '- Namespace:',
      '- Symptoms:',
      '',
      '## Timeline',
      '',
      '- {{time}} — noticed',
      '',
      '## Commands / checks',
      '',
      '```bash',
      'kubectl get pods -A | head',
      '```',
      '',
      '## Follow-ups',
      '',
      '- [ ] '
    ].join('\n')
  },
  {
    id: 'knowledge-base',
    name: 'Concept',
    description: 'Evergreen knowledge note',
    folder: 'Inbox',
    title: 'Untitled concept',
    tags: ['kb'],
    body: [
      '> One-sentence definition.',
      '',
      '## Why it matters',
      '',
      '',
      '',
      '## How we use it',
      '',
      '',
      '',
      '## Related',
      '',
      '- [[Getting Started]]',
      '',
      '## Sources',
      '',
      '- '
    ].join('\n')
  },
  {
    id: 'project',
    name: 'Project',
    description: 'Lightweight project tracker',
    folder: 'Inbox',
    title: 'Untitled project',
    tags: ['project'],
    body: [
      '**Status:** planning  ',
      '**Owner:** ',
      '',
      '## Goal',
      '',
      '',
      '',
      '## Next actions',
      '',
      '- [ ] ',
      '- [ ] ',
      '',
      '## Notes',
      '',
      '',
      '',
      '## Links',
      '',
      '- '
    ].join('\n')
  }
]

export const BUILTIN_PLUGINS: SparksPluginManifest[] = [
  {
    id: 'templates',
    name: 'Templates',
    description: 'Journal, incident, concept, and project starters',
    version: '1.0.0',
    enabled: true
  },
  {
    id: 'graph',
    name: 'Graph view',
    description: 'Map of [[wiki links]] between notes',
    version: '1.0.0',
    enabled: true
  },
  {
    id: 'canvas',
    name: 'Canvas',
    description: 'Spatial board for arranging notes',
    version: '1.0.0',
    enabled: true
  },
  {
    id: 'wikilinks',
    name: 'Wiki links',
    description: '[[Note]] linking with backlinks panel',
    version: '1.0.0',
    enabled: true
  }
]

export const DEFAULT_PLUGINS_ENABLED: Record<string, boolean> = Object.fromEntries(
  BUILTIN_PLUGINS.map((p) => [p.id, p.enabled])
)

export function applyTemplatePlaceholders(input: string, now = new Date()): string {
  const date = now.toISOString().slice(0, 10)
  const time = now.toTimeString().slice(0, 5)
  return input.replaceAll('{{date}}', date).replaceAll('{{time}}', time)
}

