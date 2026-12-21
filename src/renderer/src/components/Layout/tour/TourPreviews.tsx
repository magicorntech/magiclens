import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Bot,
  CalendarClock,
  Check,
  FileText,
  Layers,
  Network,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Terminal
} from 'lucide-react'
import { Icon } from '../../ui/Icon'
import { StatusBadge, type StatusBadgeVariant } from '../../ui/StatusBadge'

/*
 * Small, static mock-ups of real MagicLens screens for the intro tour. Everything here is example
 * data (labelled as such in the frame) and purely decorative: screen readers get the slide text.
 */

function PreviewFrame({ title, children }: { title: string; children: ReactNode }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="ml-tour-preview" aria-hidden>
      <div className="ml-tour-preview__bar">
        <span className="ml-tour-preview__title">{title}</span>
        <span className="ml-tour-preview__tag">{t('tour.demo.label')}</span>
      </div>
      <div className="ml-tour-preview__body">{children}</div>
    </div>
  )
}

function ClusterTab({ name, active, tone = 'success' }: { name: string; active?: boolean; tone?: string }) {
  return (
    <span className={`ml-tour-mini-tab${active ? ' is-active' : ''}`}>
      <span className="ml-tour-dot" style={{ background: `var(--ml-status-${tone}-solid)` }} />
      {name}
    </span>
  )
}

const PODS: Array<{ name: string; ns: string; status: string; variant: StatusBadgeVariant; restarts: number; cpu: string }> = [
  { name: 'checkout-api-7d9f4', ns: 'payments', status: 'Running', variant: 'running', restarts: 0, cpu: '120m' },
  { name: 'payments-worker-5c2x', ns: 'payments', status: 'Running', variant: 'running', restarts: 1, cpu: '310m' },
  { name: 'search-indexer-0', ns: 'search', status: 'CrashLoopBackOff', variant: 'crashloop', restarts: 12, cpu: '4m' },
  { name: 'web-frontend-6b8kq', ns: 'web', status: 'Running', variant: 'running', restarts: 0, cpu: '85m' },
  { name: 'redis-cache-0', ns: 'cache', status: 'Pending', variant: 'pending', restarts: 0, cpu: '—' }
]

export function WelcomePreview(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <PreviewFrame title="MagicLens">
      <div className="ml-tour-mini-tabs">
        <ClusterTab name="prod-eu-1" active />
        <ClusterTab name="staging" />
        <ClusterTab name="dev" tone="warning" />
      </div>
      <div className="ml-tour-mini-subtabs">
        <span className="is-active">Pods</span>
        <span>Deployments</span>
        <span>Nodes</span>
        <span className="ml-tour-live">
          <span className="ml-tour-dot ml-tour-dot--pulse" />
          {t('tour.demo.live')}
        </span>
      </div>
      <div className="ml-tour-table">
        {PODS.map((pod) => (
          <div key={pod.name} className="ml-tour-table__row">
            <span className="ml-tour-mono ml-tour-table__name">{pod.name}</span>
            <span className="ml-tour-table__muted">{pod.ns}</span>
            <span className="ml-tour-badge-cell">
              <StatusBadge label={pod.status} variant={pod.variant} />
            </span>
            <span className="ml-tour-mono ml-tour-table__num">{pod.restarts}</span>
            <span className="ml-tour-mono ml-tour-table__num">{pod.cpu}</span>
          </div>
        ))}
      </div>
    </PreviewFrame>
  )
}

const DEPLOYMENTS = [
  { name: 'checkout-api', staging: '3/3', prod: '6/6' },
  { name: 'payments-worker', staging: '2/2', prod: '3/4' },
  { name: 'web-frontend', staging: '2/2', prod: '4/4' },
  { name: 'search-indexer', staging: '1/1', prod: '0/1' }
]

function ReplicaCell({ value }: { value: string }): React.JSX.Element {
  const [ready, want] = value.split('/')
  const tone = ready === want ? 'success' : ready === '0' ? 'danger' : 'warning'
  return (
    <span className="ml-tour-mono ml-tour-replicas" style={{ color: `var(--ml-status-${tone}-fg)` }}>
      {value}
    </span>
  )
}

export function WorkspacePreview(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <PreviewFrame title={t('tour.demo.splitView')}>
      <div className="ml-tour-split">
        {(['staging', 'prod'] as const).map((env) => (
          <div key={env} className="ml-tour-split__pane">
            <div className="ml-tour-split__head">
              <ClusterTab name={env === 'prod' ? 'prod-eu-1' : 'staging'} active />
              <span className="ml-tour-env">{env === 'prod' ? 'PROD' : 'STAGING'}</span>
            </div>
            <div className="ml-tour-mini-subtabs">
              <span className="is-active">Deployments</span>
            </div>
            {DEPLOYMENTS.map((d) => (
              <div key={d.name} className="ml-tour-split__row">
                <span className="ml-tour-mono">{d.name}</span>
                <ReplicaCell value={env === 'prod' ? d.prod : d.staging} />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="ml-tour-keys">
        <kbd>Ctrl</kbd>
        <kbd>1–9</kbd>
        <span>{t('tour.demo.switchTabs')}</span>
      </div>
    </PreviewFrame>
  )
}

const LOGS: Array<{ ts: string; level: 'INFO' | 'WARN' | 'ERROR'; text: string }> = [
  { ts: '20:41:07', level: 'INFO', text: 'GET /api/cart 200 18ms' },
  { ts: '20:41:08', level: 'INFO', text: 'POST /api/checkout 201 142ms' },
  { ts: '20:41:11', level: 'WARN', text: 'payments upstream slow: 812ms' },
  { ts: '20:41:12', level: 'INFO', text: 'GET /api/cart 200 21ms' },
  { ts: '20:41:15', level: 'ERROR', text: 'retry 1/3 payments-worker:8080' },
  { ts: '20:41:16', level: 'INFO', text: 'POST /api/checkout 201 133ms' }
]

const LEVEL_TONE = { INFO: 'info', WARN: 'warning', ERROR: 'danger' } as const

export function ExplorerPreview(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <PreviewFrame title="checkout-api-7d9f4">
      <div className="ml-tour-detail__head">
        <span className="ml-tour-mono ml-tour-detail__name">checkout-api-7d9f4</span>
        <StatusBadge label="Running" variant="running" />
      </div>
      <div className="ml-tour-mini-subtabs">
        <span>{t('tour.demo.overview')}</span>
        <span className="is-active">{t('tour.demo.logs')}</span>
        <span>YAML</span>
        <span>{t('tour.demo.events')}</span>
        <span className="ml-tour-live">
          <span className="ml-tour-dot ml-tour-dot--pulse" />
          {t('tour.demo.following')}
        </span>
      </div>
      <div className="ml-tour-logs">
        {LOGS.map((line) => (
          <div key={line.ts + line.text} className="ml-tour-logs__line">
            <span className="ml-tour-logs__ts">{line.ts}</span>
            <span className="ml-tour-logs__level" style={{ color: `var(--ml-status-${LEVEL_TONE[line.level]}-fg)` }}>
              {line.level}
            </span>
            <span>{line.text}</span>
          </div>
        ))}
      </div>
      <div className="ml-tour-actions">
        <span className="ml-tour-chip">
          <Icon icon={Terminal} size={12} />
          exec /bin/sh
        </span>
        <span className="ml-tour-chip">
          <Icon icon={FileText} size={12} />
          {t('tour.demo.editYaml')}
        </span>
      </div>
    </PreviewFrame>
  )
}

const SEARCH_GROUPS: Array<{ group: string; items: Array<{ name: string; meta: string }> }> = [
  { group: 'Pods', items: [{ name: 'checkout-api-7d9f4', meta: 'payments · prod-eu-1' }] },
  {
    group: 'Deployments',
    items: [
      { name: 'checkout-api', meta: 'payments · prod-eu-1' },
      { name: 'checkout-api', meta: 'payments · staging' }
    ]
  },
  { group: 'Services', items: [{ name: 'checkout', meta: 'payments · prod-eu-1' }] }
]

function Highlight({ text, query }: { text: string; query: string }): React.JSX.Element {
  const at = text.indexOf(query)
  if (at < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  )
}

export function SearchPreview(): React.JSX.Element {
  const { t } = useTranslation()
  const query = 'checkout'
  return (
    <PreviewFrame title={t('tour.demo.search')}>
      <div className="ml-tour-palette">
        <div className="ml-tour-palette__input">
          <Icon icon={Search} size={14} />
          <span className="ml-tour-mono">{query}</span>
          <span className="ml-tour-caret" />
          <span className="ml-tour-keys ml-tour-keys--inline">
            <kbd>Ctrl</kbd>
            <kbd>K</kbd>
          </span>
        </div>
        {SEARCH_GROUPS.map((g) => (
          <div key={g.group} className="ml-tour-palette__group">
            <span className="ml-tour-palette__label">{g.group}</span>
            {g.items.map((item, i) => (
              <div
                key={item.meta}
                className={`ml-tour-palette__item${g.group === 'Deployments' && i === 0 ? ' is-active' : ''}`}
              >
                <span className="ml-tour-mono">
                  <Highlight text={item.name} query={query} />
                </span>
                <span className="ml-tour-table__muted">{item.meta}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </PreviewFrame>
  )
}

const NODES = [
  { name: 'ip-10-0-1-23', cpu: 42, mem: 58 },
  { name: 'ip-10-0-1-87', cpu: 91, mem: 74 },
  { name: 'ip-10-0-2-14', cpu: 36, mem: 49 },
  { name: 'ip-10-0-2-56', cpu: 63, mem: 88 },
  { name: 'ip-10-0-3-09', cpu: 18, mem: 31 }
]

function UsageBar({ value, series }: { value: number; series: 1 | 2 }): React.JSX.Element {
  const hot = value >= 85
  return (
    <span className="ml-tour-bar">
      <span className="ml-tour-bar__track">
        <span
          className="ml-tour-bar__fill"
          style={{ width: `${value}%`, background: `var(--ml-chart-${series})` }}
        />
      </span>
      <span className="ml-tour-mono ml-tour-bar__value" style={hot ? { color: 'var(--ml-status-warning-fg)' } : undefined}>
        {value}%
      </span>
    </span>
  )
}

export function NodesPreview(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <PreviewFrame title="Nodes">
      <div className="ml-tour-health">
        <span>
          <strong className="ml-tour-mono">5</strong> {t('tour.demo.nodes')}
        </span>
        <StatusBadge label={t('tour.demo.ready', { count: 5 })} variant="running" />
        <StatusBadge label={t('tour.demo.hot', { count: 2 })} variant="warning" />
      </div>
      <div className="ml-tour-legend">
        <span>
          <span className="ml-tour-swatch" style={{ background: 'var(--ml-chart-1)' }} />
          CPU
        </span>
        <span>
          <span className="ml-tour-swatch" style={{ background: 'var(--ml-chart-2)' }} />
          {t('tour.demo.memory')}
        </span>
      </div>
      <div className="ml-tour-usage">
        {NODES.map((node) => (
          <div key={node.name} className="ml-tour-usage__row">
            <span className="ml-tour-mono ml-tour-usage__name">{node.name}</span>
            <UsageBar value={node.cpu} series={1} />
            <UsageBar value={node.mem} series={2} />
          </div>
        ))}
      </div>
    </PreviewFrame>
  )
}

export function TopologyPreview(): React.JSX.Element {
  const box = (x: number, y: number, label: string, kind: string): React.JSX.Element => (
    <g key={label + kind}>
      <rect x={x} y={y} width={128} height={40} rx={6} className="ml-tour-topo__box" />
      <text x={x + 10} y={y + 16} className="ml-tour-topo__kind">
        {kind}
      </text>
      <text x={x + 10} y={y + 31} className="ml-tour-topo__name">
        {label}
      </text>
    </g>
  )
  const pods: Array<{ y: number; tone: string; name: string }> = [
    { y: 18, tone: 'success', name: 'checkout-api-7d9f4' },
    { y: 78, tone: 'success', name: 'checkout-api-k2m8p' },
    { y: 138, tone: 'danger', name: 'checkout-api-x91qz' }
  ]
  return (
    <PreviewFrame title="Topology · payments">
      <svg viewBox="0 0 600 196" className="ml-tour-topo" role="presentation">
        <path d="M136 98 H176" className="ml-tour-topo__edge" />
        <path d="M304 98 H344" className="ml-tour-topo__edge" />
        {pods.map((p) => (
          <path key={p.name} d={`M472 98 C 492 98, 492 ${p.y + 20}, 512 ${p.y + 20}`} className="ml-tour-topo__edge" />
        ))}
        {box(8, 78, 'shop.example.com', 'Ingress')}
        {box(176, 78, 'checkout', 'Service')}
        {box(344, 78, 'checkout-api', 'Deployment')}
        {pods.map((p) => (
          <g key={p.name}>
            <rect x={512} y={p.y} width={80} height={40} rx={6} className="ml-tour-topo__box" />
            <circle cx={526} cy={p.y + 20} r={5} style={{ fill: `var(--ml-status-${p.tone}-solid)` }} />
            <text x={537} y={p.y + 24} className="ml-tour-topo__name">
              Pod
            </text>
          </g>
        ))}
      </svg>
      <div className="ml-tour-topo__note">
        <StatusBadge label="CrashLoopBackOff" variant="crashloop" />
        <span className="ml-tour-mono ml-tour-table__muted">checkout-api-x91qz</span>
      </div>
    </PreviewFrame>
  )
}

const SEVERITIES = [
  { key: 'critical', count: 2, tone: 'danger' },
  { key: 'high', count: 5, tone: 'warning' },
  { key: 'medium', count: 11, tone: 'info' },
  { key: 'low', count: 7, tone: 'neutral' }
] as const

export function SecurityPreview(): React.JSX.Element {
  const { t } = useTranslation()
  const score = 72
  const circumference = 2 * Math.PI * 30
  return (
    <PreviewFrame title={t('tour.demo.securityTitle')}>
      <div className="ml-tour-security">
        <div className="ml-tour-score">
          <svg viewBox="0 0 72 72" className="ml-tour-score__ring">
            <circle cx="36" cy="36" r="30" className="ml-tour-score__track" />
            <circle
              cx="36"
              cy="36"
              r="30"
              className="ml-tour-score__value"
              strokeDasharray={`${(score / 100) * circumference} ${circumference}`}
            />
          </svg>
          <span className="ml-tour-score__number ml-tour-mono">{score}</span>
          <span className="ml-tour-score__label">{t('tour.demo.score')}</span>
        </div>
        <div className="ml-tour-severity">
          {SEVERITIES.map((s) => (
            <div key={s.key} className="ml-tour-severity__cell">
              <span className="ml-tour-dot" style={{ background: `var(--ml-status-${s.tone}-solid)` }} />
              <span className="ml-tour-mono ml-tour-severity__count">{s.count}</span>
              <span className="ml-tour-table__muted">{t(`tour.demo.${s.key}`)}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="ml-tour-findings">
        {(
          [
            ['critical', 'danger', 'finding1', 'payments/checkout-api'],
            ['high', 'warning', 'finding2', 'kube-system/metrics-agent'],
            ['medium', 'info', 'finding3', 'web/*']
          ] as const
        ).map(([severity, tone, text, target]) => (
          <div key={text} className="ml-tour-findings__row">
            <span
              className="ml-tour-sev"
              style={{ color: `var(--ml-status-${tone}-fg)`, background: `var(--ml-status-${tone}-bg)` }}
            >
              <Icon icon={ShieldAlert} size={12} />
              {t(`tour.demo.${severity}`)}
            </span>
            <span className="ml-tour-findings__text">{t(`tour.demo.${text}`)}</span>
            <span className="ml-tour-mono ml-tour-table__muted">{target}</span>
          </div>
        ))}
      </div>
    </PreviewFrame>
  )
}

const ALERT_GROUPS = [
  {
    cluster: 'prod-eu-1',
    items: [
      { reason: 'CrashLoopBackOff', target: 'search/search-indexer-0', ago: '2m', variant: 'crashloop' as const },
      { reason: 'OOMKilled', target: 'payments/payments-worker-5c2x', ago: '9m', variant: 'failed' as const },
      { reason: 'NodePressure', target: 'ip-10-0-1-87', ago: '21m', variant: 'warning' as const }
    ]
  },
  {
    cluster: 'staging',
    items: [{ reason: 'ImagePullBackOff', target: 'web/web-frontend-6b8kq', ago: '14m', variant: 'imagepull' as const }]
  }
]

export function AlertsPreview(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <PreviewFrame title={t('tour.demo.notifications')}>
      <div className="ml-tour-filters">
        <span className="is-active">{t('tour.demo.all')}</span>
        <span>{t('tour.demo.critical')}</span>
        <span>{t('tour.demo.warnings')}</span>
        <span className="ml-tour-filters__search">
          <Icon icon={Search} size={12} />
        </span>
      </div>
      {ALERT_GROUPS.map((group) => (
        <div key={group.cluster} className="ml-tour-alerts__group">
          <div className="ml-tour-alerts__head">
            <Icon icon={Layers} size={12} />
            <span>{group.cluster}</span>
            <span className="ml-tour-count">{group.items.length}</span>
          </div>
          {group.items.map((item) => (
            <div key={item.target} className="ml-tour-alerts__row">
              <span className="ml-tour-badge-cell">
                <StatusBadge label={item.reason} variant={item.variant} />
              </span>
              <span className="ml-tour-mono ml-tour-alerts__target">{item.target}</span>
              <span className="ml-tour-table__muted ml-tour-mono">{item.ago}</span>
            </div>
          ))}
        </div>
      ))}
    </PreviewFrame>
  )
}

export function MollyPreview(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <PreviewFrame title="Molly">
      <div className="ml-tour-chat">
        <div className="ml-tour-chat__user">{t('tour.demo.mollyQuestion')}</div>
        <div className="ml-tour-chat__bot">
          <span className="ml-tour-chat__avatar">
            <Icon icon={Bot} size={14} />
          </span>
          <div className="ml-tour-chat__answer">
            <p>{t('tour.demo.mollyAnswer')}</p>
            <ul>
              <li>
                <span className="ml-tour-mono">OOMKilled ×4</span> · {t('tour.demo.mollyEvidence1')}
              </li>
              <li>
                <span className="ml-tour-mono">limits.memory: 256Mi</span> · {t('tour.demo.mollyEvidence2')}
              </li>
            </ul>
            <div className="ml-tour-proposal">
              <span className="ml-tour-proposal__title">
                <Icon icon={Sparkles} size={12} />
                {t('tour.demo.proposal')}
              </span>
              <span className="ml-tour-mono">256Mi → 512Mi</span>
              <span className="ml-tour-fake-btn">{t('tour.demo.review')}</span>
            </div>
          </div>
        </div>
      </div>
    </PreviewFrame>
  )
}

export function SparksPreview(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <PreviewFrame title="Sparks">
      <div className="ml-tour-note">
        <div className="ml-tour-note__side">
          <span className="is-active">
            <Icon icon={FileText} size={12} />
            {t('tour.demo.noteTitle')}
          </span>
          <span>
            <Icon icon={FileText} size={12} />
            Runbooks
          </span>
          <span>
            <Icon icon={Network} size={12} />
            Graph
          </span>
        </div>
        <div className="ml-tour-note__page">
          <h4>{t('tour.demo.noteTitle')}</h4>
          <p>
            {t('tour.demo.noteBody')} <span className="ml-tour-wikilink">[[checkout-api]]</span>
          </p>
          <div className="ml-tour-note__task is-done">
            <Icon icon={Check} size={12} />
            {t('tour.demo.noteTask1')}
          </div>
          <div className="ml-tour-note__task">
            <Icon icon={Square} size={12} />
            {t('tour.demo.noteTask2')}
          </div>
          <span className="ml-tour-chip">
            <Icon icon={CalendarClock} size={12} />
            {t('tour.demo.noteReminder')}
          </span>
        </div>
      </div>
    </PreviewFrame>
  )
}
