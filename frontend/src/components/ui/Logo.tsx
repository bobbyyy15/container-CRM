/**
 * Stack C symbol from brand/logo-kit. Per the logo guidelines, the small cut is
 * used at 32 px and below and the master cut above that.
 */
const SMALL = 'M96 40H212A10 10 0 0 1 222 50V80A10 10 0 0 1 212 90H46V90A50 50 0 0 1 96 40ZM46 108H84A2 2 0 0 1 86 110V146A2 2 0 0 1 84 148H46ZM46 166H212A10 10 0 0 1 222 176V206A10 10 0 0 1 212 216H96A50 50 0 0 1 46 166Z'
const MASTER = 'M94 40H210A12 12 0 0 1 222 52V80A12 12 0 0 1 210 92H46V88A48 48 0 0 1 94 40ZM46 102H86A4 4 0 0 1 90 106V150A4 4 0 0 1 86 154H46ZM46 164H210A12 12 0 0 1 222 176V204A12 12 0 0 1 210 216H94A48 48 0 0 1 46 168Z'

const LogoSymbol = ({ size = 22, color = '#315EF6' }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 256 256" aria-hidden="true">
    <path fill={color} d={size <= 32 ? SMALL : MASTER} />
  </svg>
)

export default LogoSymbol
