import { Button, Slider } from 'antd'
import { useTranslation } from 'react-i18next'
import {
  GLASS_STRENGTHS,
  TRANSPARENCY_LIMITS,
  prefsForStrength,
  type GlassStrength
} from '@shared/types/windowGlass'
import { useDisplaySettingsStore } from '../../stores/displaySettingsStore'
import { PLATFORM_CLASS } from '../../theme/windowChrome'
import { SettingsRow, SettingsToggleRow } from './SettingsPrimitives'

type GlassChoice = Exclude<GlassStrength, 'off'>

const STRENGTH_LABELS: Record<GlassChoice, string> = {
  opaque: 'settings.appearance.glassOpaque',
  regular: 'settings.appearance.glassRegular',
  clear: 'settings.appearance.glassClear'
}

/** Off has no button of its own: it is the state with none of them chosen. */
const STRENGTH_BUTTONS = GLASS_STRENGTHS.filter((strength): strength is GlassChoice => strength !== 'off')

/**
 * Appearance > Theme, the rows for Liquid Glass: the look of the frame, and (macOS) how much of
 * the desktop the window lets through. The window rows are left out where the window cannot do
 * it. Pressing the chosen strength again turns the glass off.
 */
export function WindowGlassSettings({
  platformClass = PLATFORM_CLASS
}: {
  platformClass?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const glass = useDisplaySettingsStore((s) => s.windowGlass)
  const setWindowGlass = useDisplaySettingsStore((s) => s.setWindowGlass)
  const frameIsSolid = glass.strength === 'opaque'
  const transparencyValue =
    glass.transparency === 0 ? t('settings.appearance.glassOff') : `${glass.transparency}%`

  return (
    <>
      <SettingsRow
        stacked
        title={t('settings.appearance.glassTitle')}
        control={
          <div className="ml-choice-row" role="group" aria-label={t('settings.appearance.glassTitle')}>
            {STRENGTH_BUTTONS.map((strength) => {
              const selected = glass.strength === strength
              return (
                <Button
                  key={strength}
                  type={selected ? 'primary' : 'default'}
                  aria-pressed={selected}
                  onClick={() => void setWindowGlass(prefsForStrength(selected ? 'off' : strength, glass))}
                >
                  {t(STRENGTH_LABELS[strength])}
                </Button>
              )
            })}
          </div>
        }
      />

      {platformClass === 'ml-platform-mac' ? (
        <>
          <SettingsRow
            title={t('settings.appearance.glassTransparency')}
            description={frameIsSolid ? t('settings.appearance.glassTransparencyOpaqueHint') : transparencyValue}
            control={
              <Slider
                className="ml-glass-transparency"
                min={TRANSPARENCY_LIMITS.min}
                max={TRANSPARENCY_LIMITS.max}
                step={TRANSPARENCY_LIMITS.step}
                value={glass.transparency}
                disabled={frameIsSolid}
                tooltip={{ formatter: (value) => `${value ?? 0}%` }}
                aria-label={t('settings.appearance.glassTransparency')}
                onChange={(transparency: number) => void setWindowGlass({ transparency })}
              />
            }
          />
          <SettingsToggleRow
            title={t('settings.appearance.glassBlur')}
            description={t('settings.appearance.glassBlurHint')}
            checked={glass.blur}
            disabled={glass.transparency === 0}
            onChange={(blur) => void setWindowGlass({ blur })}
          />
        </>
      ) : null}
    </>
  )
}
