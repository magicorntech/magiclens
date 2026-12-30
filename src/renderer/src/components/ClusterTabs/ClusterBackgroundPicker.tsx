import { useRef } from 'react'
import { Button, Slider } from 'antd'
import { ImagePlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  DEFAULT_CLUSTER_BACKGROUNDS,
  compressBackgroundToDataUrl,
  cssBackgroundImage,
  normalizeBackgroundPanelOpacity
} from '../../clusterBackgrounds'
import { SettingsRow, SettingsSection } from '../Layout/SettingsPrimitives'
import { Icon } from '../ui/Icon'

interface ClusterBackgroundValue {
  backgroundId?: string
  backgroundCustomUrl?: string
  backgroundPanelOpacity?: number
}

interface ClusterBackgroundPickerProps extends ClusterBackgroundValue {
  onChange: (next: ClusterBackgroundValue) => void
}

interface Tile {
  id: string | undefined
  name: string
  image?: string
}

export function ClusterBackgroundPicker({
  backgroundId,
  backgroundCustomUrl,
  backgroundPanelOpacity,
  onChange
}: ClusterBackgroundPickerProps): React.JSX.Element {
  const { t } = useTranslation()
  const fileRef = useRef<HTMLInputElement>(null)
  const opacity = normalizeBackgroundPanelOpacity(backgroundPanelOpacity)
  const selectedId = backgroundId || undefined

  // "None" is a tile like the others, so removing a background is the same gesture as picking one.
  const tiles: Tile[] = [
    { id: undefined, name: t('clusterBg.none') },
    ...DEFAULT_CLUSTER_BACKGROUNDS.map((bg) => ({ id: bg.id as string, name: bg.name as string, image: bg.src })),
    ...(backgroundCustomUrl ? [{ id: 'custom', name: t('clusterBg.customTile'), image: backgroundCustomUrl }] : [])
  ]

  async function handleFile(file: File): Promise<void> {
    const dataUrl = await compressBackgroundToDataUrl(file)
    onChange({ backgroundId: 'custom', backgroundCustomUrl: dataUrl, backgroundPanelOpacity: opacity })
  }

  return (
    <SettingsSection title={t('clusterBg.title')} description={t('clusterBg.hint')}>
      <SettingsRow
        stacked
        title={t('clusterBg.image')}
        control={
          <div className="ml-cluster-bg-tiles">
            {tiles.map((tile) => {
              const selected = selectedId === tile.id
              return (
                <button
                  key={tile.id ?? 'none'}
                  type="button"
                  className={`ml-cluster-bg-tile${selected ? ' is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() =>
                    onChange({
                      backgroundId: tile.id,
                      // The uploaded image stays in the draft while another tile is tried.
                      backgroundCustomUrl,
                      backgroundPanelOpacity: tile.id ? opacity : undefined
                    })
                  }
                >
                  <span
                    className="ml-cluster-bg-tile__preview"
                    style={tile.image ? { backgroundImage: cssBackgroundImage(tile.image) } : undefined}
                    aria-hidden
                  />
                  <span className="ml-cluster-bg-tile__name">{tile.name}</span>
                </button>
              )
            })}
          </div>
        }
      />
      <SettingsRow
        title={t('clusterBg.ownImage')}
        control={
          <>
            <Button icon={<Icon icon={ImagePlus} variant="detail" />} onClick={() => fileRef.current?.click()}>
              {t('clusterBg.upload')}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,.png,.jpg,.jpeg"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void handleFile(file)
              }}
            />
          </>
        }
      />
      {selectedId ? (
        <SettingsRow
          stacked
          title={t('clusterBg.panelTransparency')}
          description={t('clusterBg.panelHint')}
          control={
            <div className="ml-cluster-bg-opacity">
              <Slider
                min={15}
                max={100}
                value={opacity}
                aria-label={t('clusterBg.panelTransparency')}
                onChange={(value) =>
                  onChange({
                    backgroundId,
                    backgroundCustomUrl,
                    backgroundPanelOpacity: normalizeBackgroundPanelOpacity(value)
                  })
                }
                marks={{ 15: t('clusterBg.clear'), 70: t('clusterBg.default'), 100: t('clusterBg.solid') }}
              />
              <span className="ml-cluster-bg-opacity__value">{t('clusterBg.solidPct', { opacity })}</span>
            </div>
          }
        />
      ) : null}
    </SettingsSection>
  )
}
