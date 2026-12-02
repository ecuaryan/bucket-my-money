import { APP_LOGO } from '@/lib/brand'

type BrandLogoProps = {
  /** Display width/height in CSS pixels. Defaults to 48 (auth header). */
  size?: number
  className?: string
}

/** The app's logo: the bucket alone on transparency, filling its square. */
export function BrandLogo({ size = 48, className = '' }: BrandLogoProps) {
  return (
    <img
      src={APP_LOGO}
      alt=""
      width={size}
      height={size}
      className={className || undefined}
    />
  )
}
