import { useState, useEffect } from 'react'
import { Gift, Clock } from 'lucide-react'
import { InstagramIcon } from './InstagramIcon'
import { FacebookIcon } from './FacebookIcon'
import { TikTokIcon } from './TikTokIcon'
import { WhatsAppIcon } from './WhatsAppIcon'
import { FACEBOOK_URL, INSTAGRAM_URL, TIKTOK_URL } from '../constants/social'

interface BlackDaysTopBarProps {
  onPromoClick?: () => void
}

interface TimeRemaining {
  days: number
  hours: number
  minutes: number
  seconds: number
  isExpired: boolean
}

const CHRISTMAS_CUTOFF_ITEM = {
  icon: '🎄',
  highlight: 'ENTREGAS ANTES DEL 24 DIC:',
  text: 'Garantizadas en Cali, Candelaria, Palmira, Jamundí, Yumbo y Valle cercano • Envíos a otras ciudades salen el lunes 21 (sin garantía antes del 24)',
  action: 'Ver Juguetería →',
}

const MARQUEE_ITEMS = [
  {
    icon: '🎄',
    highlight: 'DESCUENTOS DE TEMPORADA:',
    text: '¡Hasta 60% DTO en Juguetería seleccionada!',
    action: 'Ver Ofertas →',
  },
  {
    icon: '🚚',
    highlight: 'ENVÍO GRATIS:',
    text: 'Desde $150.000 en Cali, Palmira, Buga, Tuluá y alrededores • Desde $300.000 a toda Colombia',
    action: 'Aprovechar →',
  },
  {
    icon: '🤝',
    highlight: 'PAGO CONTRA ENTREGA:',
    text: 'Recibe tu pedido y paga en casa • Envíos a toda Colombia',
    action: 'Comprar ahora →',
  },
  {
    icon: '💳',
    highlight: 'CRÉDITO INMEDIATO:',
    text: 'Paga a cuotas con Addi y Sistecrédito sin tarjeta',
    action: 'Comprar a cuotas →',
  },
  {
    icon: '🎁',
    highlight: 'REGALOS DE NAVIDAD:',
    text: 'Adelanta tus regalos infantiles hasta agotar existencias',
    action: 'Explorar regalos →',
  },
]

function calculateTimeLeft(): TimeRemaining {
  const now = new Date()
  const targetMs = new Date(`${now.getFullYear()}-12-24T23:59:59-05:00`).getTime()
  const difference = targetMs - now.getTime()

  if (difference <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true }
  }

  return {
    days: Math.floor(difference / (1000 * 60 * 60 * 24)),
    hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((difference / 1000 / 60) % 60),
    seconds: Math.floor((difference / 1000) % 60),
    isExpired: false,
  }
}

export function BlackDaysTopBar({ onPromoClick }: BlackDaysTopBarProps) {
  const [timeLeft, setTimeLeft] = useState<TimeRemaining>(() => calculateTimeLeft())

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const formatDigits = (n: number) => n.toString().padStart(2, '0')
  const whatsappUrl =
    'https://wa.me/573136546975?text=Hola%20Baby-World,%20deseo%20asesor%C3%ADa%20para%20un%20pedido%20de%20Descuentos%20de%20Temporada'

  const activeMarqueeItems = timeLeft.isExpired
    ? MARQUEE_ITEMS
    : [CHRISTMAS_CUTOFF_ITEM, ...MARQUEE_ITEMS]

  const renderMarqueeSequence = (keyPrefix: string) => (
    <div key={keyPrefix} className="flex items-center gap-7 md:gap-8 shrink-0 py-0.5">
      {activeMarqueeItems.map((item, idx) => (
        <div
          key={`${keyPrefix}-${idx}`}
          className="flex items-center gap-2 cursor-pointer group shrink-0"
          onClick={onPromoClick}
        >
          <span className="text-sm md:text-base select-none">{item.icon}</span>
          <span className="font-black text-amber-200 uppercase tracking-wider text-[11px] md:text-[13px] drop-shadow-xs">
            {item.highlight}
          </span>
          <span className="font-extrabold text-white text-[11px] md:text-[13px] tracking-tight group-hover:text-amber-200 transition-colors">
            {item.text}
          </span>
          <span className="inline-flex items-center gap-1 bg-amber-300 hover:bg-amber-200 text-[#0B2C4D] font-black text-[10px] md:text-[11px] px-2 py-0.5 rounded-full uppercase tracking-wider shadow-sm group-hover:scale-105 transition-transform ml-0.5">
            {item.action}
          </span>
          <span className="text-amber-300/45 text-xs ml-3 md:ml-4 select-none">✦</span>
        </div>
      ))}
    </div>
  )

  return (
    <>
      <style>{`
        @keyframes marquee-scroll {
          0% { transform: translateX(0%); }
          100% { transform: translateX(-50%); }
        }
        .animate-marquee-smooth {
          display: flex;
          width: max-content;
          animation: marquee-scroll 34s linear infinite;
        }
        .marquee-fade-mask {
          -webkit-mask-image: linear-gradient(to right, transparent, black 24px, black calc(100% - 24px), transparent);
          mask-image: linear-gradient(to right, transparent, black 24px, black calc(100% - 24px), transparent);
        }
        .marquee-container:hover .animate-marquee-smooth {
          animation-play-state: paused;
        }
        @keyframes gold-shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        .shimmer-badge {
          background: linear-gradient(90deg, #FCD34D 0%, #FEF3C7 50%, #FCD34D 100%);
          background-size: 200% 100%;
          animation: gold-shimmer 3s ease-in-out infinite;
        }
      `}</style>

      <div
        className="relative z-50 bg-gradient-to-r from-[#0B2C4D] via-[#7A162B] to-[#0B2C4D] text-white border-b-2 border-amber-300/40 shadow-md select-none"
        role="region"
        aria-label="Campaña promocional Descuentos de Temporada Baby World"
      >
        {/* Línea de resplandor dorado superior */}
        <div className="absolute top-0 inset-x-0 h-[1.5px] bg-gradient-to-r from-transparent via-amber-200 to-transparent opacity-80" />

        {/* VISTA DESKTOP / TABLET (≥ 768px) */}
        <div className="hidden md:flex items-center justify-between h-11 px-3 sm:px-4 max-w-7xl mx-auto gap-3">
          {/* 1. Ancla Izquierda: Badge de Campaña + Reloj al 24 dic */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onPromoClick}
              className="shimmer-badge text-[#0B2C4D] font-black px-2.5 py-1 rounded-full text-[11px] tracking-wider uppercase flex items-center gap-1.5 shadow-md hover:scale-105 active:scale-95 transition-transform cursor-pointer"
              title="Ir al catálogo Descuentos de Temporada"
            >
              <Gift size={13} className="text-[#A81D34]" />
              <span>TEMPORADA</span>
            </button>

            {!timeLeft.isExpired && (
              <div
                onClick={onPromoClick}
                className="flex items-center gap-1 bg-[#0B2C4D]/75 backdrop-blur-md border border-amber-300/35 px-2 py-0.5 rounded-lg shadow-inner cursor-pointer hover:border-amber-200 transition-colors"
                title="Cuenta regresiva hasta el 24 de diciembre"
              >
                <Clock size={13} className="text-amber-300 animate-pulse" />
                <span className="text-[10px] font-black uppercase text-amber-100 tracking-wider mr-1">
                  Navidad en:
                </span>
                <div className="flex items-center gap-1 font-mono text-xs font-black text-amber-200">
                  <span className="bg-[#0B2C4D] border border-amber-300/30 min-w-[34px] px-1.5 py-0.5 rounded text-amber-200 shadow-2xs inline-flex items-center justify-center">
                    {formatDigits(timeLeft.days)}d
                  </span>
                  <span className="text-amber-300 font-bold">:</span>
                  <span className="bg-[#0B2C4D] border border-amber-300/30 min-w-[34px] px-1.5 py-0.5 rounded text-amber-200 shadow-2xs inline-flex items-center justify-center">
                    {formatDigits(timeLeft.hours)}h
                  </span>
                  <span className="text-amber-300 font-bold">:</span>
                  <span className="bg-[#0B2C4D] border border-amber-300/30 min-w-[34px] px-1.5 py-0.5 rounded text-amber-200 shadow-2xs inline-flex items-center justify-center">
                    {formatDigits(timeLeft.minutes)}m
                  </span>
                  <span className="text-amber-300 font-bold">:</span>
                  <span className="bg-amber-300/20 border border-amber-300/55 min-w-[34px] px-1.5 py-0.5 rounded text-amber-100 shadow-2xs inline-flex items-center justify-center">
                    {formatDigits(timeLeft.seconds)}s
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 2. Centro: Cinta Continua Marquee con fade mask */}
          <div className="flex-1 overflow-hidden relative marquee-container marquee-fade-mask cursor-pointer">
            <div className="animate-marquee-smooth flex items-center">
              {renderMarqueeSequence('seq-1')}
              {renderMarqueeSequence('seq-2')}
            </div>
          </div>

          {/* 3. Ancla Derecha: Redes Sociales + WhatsApp */}
          <div className="flex items-center gap-2 lg:gap-3 shrink-0">
            <div className="flex items-center gap-1">
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/15 transition-all active:scale-95 group"
                title="Instagram @distribuidorababyworld"
                aria-label="Instagram @distribuidorababyworld"
              >
                <InstagramIcon size={15} className="group-hover:scale-110 transition-transform" />
              </a>

              <a
                href={FACEBOOK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/15 transition-all active:scale-95 group"
                title="Facebook Pañalera y Juguetería Baby World"
                aria-label="Facebook Pañalera y Juguetería Baby World"
              >
                <FacebookIcon size={15} className="group-hover:scale-110 transition-transform" />
              </a>

              <a
                href={TIKTOK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/15 transition-all active:scale-95 group"
                title="TikTok @baby.world426"
                aria-label="TikTok @baby.world426"
              >
                <TikTokIcon size={15} chromatic={true} className="group-hover:scale-110 transition-transform" />
              </a>
            </div>

            <span className="text-white/25 select-none">|</span>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-white bg-[#25D366]/25 hover:bg-[#25D366]/35 border border-[#25D366]/60 hover:border-[#25D366] px-2.5 py-1 rounded-full font-extrabold text-xs transition-all shadow-xs hover:shadow-emerald-500/30 active:scale-95 shrink-0"
              title="Asesoría por WhatsApp"
            >
              <WhatsAppIcon size={14} />
              <span className="text-emerald-200">WhatsApp</span>
            </a>
          </div>
        </div>

        {/* VISTA MÓVIL (< 768px): Contador fijo a la izquierda + marquee + WhatsApp compacto */}
        <div className="flex md:hidden items-center h-9 px-2 gap-1.5">
          {!timeLeft.isExpired && (
            <button
              type="button"
              onClick={onPromoClick}
              className="shrink-0 bg-[#0B2C4D]/85 border border-amber-300/40 px-1.5 py-0.5 rounded-md flex items-center gap-1 font-mono text-[10px] font-black text-amber-200 shadow-inner cursor-pointer active:scale-95 transition-transform"
              title="Cuenta regresiva hasta el 24 de diciembre"
            >
              <span className="text-[11px] leading-none" aria-hidden="true">🎄</span>
              <span>
                {formatDigits(timeLeft.days)}d:{formatDigits(timeLeft.hours)}h:{formatDigits(timeLeft.minutes)}m:{formatDigits(timeLeft.seconds)}s
              </span>
            </button>
          )}

          <div
            className="flex-1 min-w-0 overflow-hidden relative marquee-container marquee-fade-mask flex items-center cursor-pointer"
            onClick={onPromoClick}
          >
            <div className="animate-marquee-smooth flex items-center">
              {renderMarqueeSequence('mob-1')}
              {renderMarqueeSequence('mob-2')}
            </div>
          </div>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 w-7 h-7 sm:w-auto sm:h-auto sm:px-2 sm:py-0.5 flex items-center justify-center gap-1 text-white bg-[#25D366]/25 border border-[#25D366]/60 rounded-full text-[10px] font-extrabold active:scale-95 transition-all"
            title="Asesoría por WhatsApp"
            aria-label="Asesoría por WhatsApp"
          >
            <WhatsAppIcon size={13} />
            <span className="hidden sm:inline text-emerald-200">Asesoría</span>
          </a>
        </div>
      </div>
    </>
  )
}
