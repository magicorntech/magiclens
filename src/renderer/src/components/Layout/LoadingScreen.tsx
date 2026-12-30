import { Spin, theme } from 'antd'
import logo from '../../assets/logo.svg'
import { BrandName } from '../ui/BrandName'

export function LoadingScreen(): React.JSX.Element {
  const { token } = theme.useToken()

  return (
    <div
      style={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        background: token.colorBgLayout
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <img src={logo} alt="MagicLens" style={{ width: 36, height: 36, borderRadius: 0 }} />
        <BrandName style={{ fontSize: 22, color: token.colorText }} />
      </div>
      <Spin size="large" />
    </div>
  )
}
