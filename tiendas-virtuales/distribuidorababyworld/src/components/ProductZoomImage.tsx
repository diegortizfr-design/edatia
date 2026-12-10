import React, { useRef, useState } from 'react'
import { ZoomIn } from 'lucide-react'
import { FALLBACK_IMAGE } from '../lib/imageOptimizer'

interface ProductZoomImageProps {
  src: string
  zoomSrc?: string
  alt: string
  className?: string
  imgClassName?: string
  onClick?: () => void
  lensSize?: number
  zoomFactor?: number
  children?: React.ReactNode
}

interface LensState {
  visible: boolean
  cursorX: number
  cursorY: number
  xInImg: number
  yInImg: number
  drawnW: number
  drawnH: number
}

export function ProductZoomImage({
  src,
  zoomSrc,
  alt,
  className = '',
  imgClassName = '',
  onClick,
  lensSize = 176,
  zoomFactor = 2.0,
  children,
}: ProductZoomImageProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const [lens, setLens] = useState<LensState | null>(null)

  const handleMouseEnter = () => {
    if (zoomSrc && zoomSrc !== src && typeof window !== 'undefined') {
      const preloader = new window.Image()
      preloader.src = zoomSrc
    }
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const stageEl = stageRef.current
    const imgEl = imgRef.current
    if (!stageEl || !imgEl) return

    const stageRect = stageEl.getBoundingClientRect()
    const box = imgEl.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) return

    const natW = imgEl.naturalWidth || box.width
    const natH = imgEl.naturalHeight || box.height
    const ratio = Math.min(box.width / natW, box.height / natH)
    const drawnW = natW * ratio
    const drawnH = natH * ratio
    const drawnLeft = box.left + (box.width - drawnW) / 2
    const drawnTop = box.top + (box.height - drawnH) / 2

    const xInImg = e.clientX - drawnLeft
    const yInImg = e.clientY - drawnTop

    if (xInImg < 0 || xInImg > drawnW || yInImg < 0 || yInImg > drawnH) {
      if (lens?.visible) setLens(null)
      return
    }

    setLens({
      visible: true,
      cursorX: e.clientX - stageRect.left,
      cursorY: e.clientY - stageRect.top,
      xInImg,
      yInImg,
      drawnW,
      drawnH,
    })
  }

  const handleMouseLeave = () => {
    setLens(null)
  }

  return (
    <div
      ref={stageRef}
      onClick={onClick}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative bg-white overflow-hidden flex items-center justify-center select-none group ${className}`}
    >
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        className={`w-full h-full object-contain pointer-events-none ${imgClassName}`}
        loading="eager"
        decoding="async"
        onError={(e) => {
          const target = e.currentTarget
          if (target.src !== FALLBACK_IMAGE) {
            target.src = FALLBACK_IMAGE
          }
        }}
      />

      {/* Lupa circular localizada en el cursor (no distorsiona ni mueve la foto completa) */}
      {lens?.visible && (
        <div
          aria-hidden="true"
          style={{
            width: lensSize,
            height: lensSize,
            left: lens.cursorX - lensSize / 2,
            top: lens.cursorY - lensSize / 2,
            backgroundImage: `url("${zoomSrc || src}")`,
            backgroundRepeat: 'no-repeat',
            backgroundColor: '#ffffff',
            backgroundSize: `${lens.drawnW * zoomFactor}px ${lens.drawnH * zoomFactor}px`,
            backgroundPosition: `${-(lens.xInImg * zoomFactor - lensSize / 2)}px ${-(
              lens.yInImg * zoomFactor - lensSize / 2
            )}px`,
          }}
          className="hidden sm:block absolute rounded-full border-2 border-white ring-2 ring-sky-400/75 shadow-2xl pointer-events-none z-20"
        />
      )}

      {children}

      {/* Indicador discreto de lupa */}
      <div
        className={`hidden sm:flex absolute bottom-3 right-3 bg-white/95 backdrop-blur-md text-slate-700 text-[10px] sm:text-xs font-bold px-3 py-1.5 rounded-full shadow-md border border-slate-200/80 items-center gap-1.5 pointer-events-none transition-all duration-200 z-10 ${
          lens?.visible ? 'opacity-0 scale-95' : 'opacity-100 scale-100'
        }`}
      >
        <ZoomIn size={13} className="text-sky-600" />
        <span>Pasa el cursor para lupa o clic para ampliar</span>
      </div>
    </div>
  )
}
