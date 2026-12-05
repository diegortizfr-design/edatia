interface FacebookIconProps {
  className?: string
  size?: number
  variant?: 'brand' | 'white'
}

/**
 * Icono vectorial SVG oficial de Facebook ('f').
 * - variant="brand": círculo #1877F2 con 'f' blanca.
 * - variant="white": 'f' blanca sobre fondo azul propio (FloatingSocialDock).
 */
export function FacebookIcon({ className = '', size = 18, variant = 'brand' }: FacebookIconProps) {
  if (variant === 'white') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`inline-block shrink-0 ${className}`}
        aria-label="Facebook"
      >
        <path
          d="M14.2 13.5H16.8L17.6 9.8H14.2V7.9C14.2 6.8 14.7 6 16.3 6H17.8V2.7C17 2.6 15.8 2.5 14.7 2.5C11.6 2.5 9.8 4.4 9.8 7.5V9.8H6.8V13.5H9.8V21.5H14.2V13.5Z"
          fill="currentColor"
        />
      </svg>
    )
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`inline-block shrink-0 ${className}`}
      aria-label="Facebook"
    >
      <circle cx="12" cy="12" r="11" fill="#1877F2" />
      <path
        d="M13.6 12.9H15.8L16.4 9.9H13.6V8.4C13.6 7.5 14 6.9 15.2 6.9H16.5V4.2C15.9 4.1 14.9 4 14.1 4C11.5 4 10 5.6 10 8.1V9.9H7.5V12.9H10V20H13.6V12.9Z"
        fill="white"
      />
    </svg>
  )
}
