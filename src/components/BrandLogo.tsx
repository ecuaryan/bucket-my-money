import { APP_LOGO } from '@/lib/brand'

type BrandLogoProps = {
  /** Display width/height in CSS pixels. Defaults to 48 (auth header). */
  size?: number
  className?: string
}

/** The app's logo tile (the icon zoomed in on the bucket, so it reads small). */
export function BrandLogo({ size = 48, className = '' }: BrandLogoProps) {
  return (
    <img
      src={APP_LOGO}
      alt=""
      width={size}
      height={size}
      className={
        className.includes('rounded')
          ? className
          : ['rounded-2xl', className].filter(Boolean).join(' ')
      }
    />
  )
}
