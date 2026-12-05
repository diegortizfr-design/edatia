import { ExternalLink } from 'lucide-react'
import { InstagramIcon } from './InstagramIcon'
import { FacebookIcon } from './FacebookIcon'
import { TikTokIcon } from './TikTokIcon'
import { FACEBOOK_URL, INSTAGRAM_URL, TIKTOK_URL } from '../constants/social'

/**
 * FloatingSocialDock: Muelle flotante ultra-compacto anclado al margen derecho.
 * - Móvil: pestañas de 28×28 px ceñidas al icono.
 * - Escritorio: 32×32 px en reposo (0 px de relleno izquierdo fantasma); al hover se expanden mostrando usuario.
 */
export function FloatingSocialDock() {
  const tabs = [
    {
      name: 'Instagram',
      handle: '@distribuidorababyworld',
      href: INSTAGRAM_URL,
      title: 'Síguenos en Instagram @distribuidorababyworld',
      ariaLabel: 'Instagram @distribuidorababyworld',
      tabClass:
        'bg-white/95 hover:bg-gradient-to-r hover:from-amber-50 hover:via-pink-50 hover:to-purple-50 border-y border-l border-pink-200/90 hover:border-pink-300 shadow-[-2px_3px_10px_rgba(220,39,67,0.18)] hover:shadow-[-4px_5px_16px_rgba(220,39,67,0.28)]',
      titleClass: 'text-slate-800',
      handleClass: 'text-pink-600',
      extClass: 'text-pink-400',
      mobileIcon: <InstagramIcon size={14} className="sm:hidden" />,
      desktopIcon: <InstagramIcon size={16} className="hidden sm:inline-block group-hover:scale-110 transition-transform" />,
    },
    {
      name: 'Facebook',
      handle: 'Baby World',
      href: FACEBOOK_URL,
      title: 'Síguenos en Facebook · Pañalera y Juguetería Baby World',
      ariaLabel: 'Facebook Baby World',
      tabClass:
        'bg-[#1877F2] hover:bg-[#166FE5] text-white border-y border-l border-blue-400/60 hover:border-blue-300 shadow-[-2px_3px_10px_rgba(24,119,242,0.28)] hover:shadow-[-4px_5px_16px_rgba(24,119,242,0.4)]',
      titleClass: 'text-white',
      handleClass: 'text-blue-100',
      extClass: 'text-blue-100',
      mobileIcon: <FacebookIcon variant="white" size={13} className="sm:hidden" />,
      desktopIcon: <FacebookIcon variant="white" size={15} className="hidden sm:inline-block group-hover:scale-110 transition-transform" />,
    },
    {
      name: 'TikTok',
      handle: '@baby.world426',
      href: TIKTOK_URL,
      title: 'Síguenos en TikTok @baby.world426',
      ariaLabel: 'TikTok @baby.world426',
      tabClass:
        'bg-[#010101] hover:bg-black border-y border-l border-slate-800 hover:border-slate-700 shadow-[-2px_3px_10px_rgba(0,0,0,0.3)] hover:shadow-[-4px_5px_16px_rgba(0,242,254,0.25)]',
      titleClass: 'text-white',
      handleClass: 'text-cyan-300',
      extClass: 'text-cyan-300',
      mobileIcon: <TikTokIcon size={13} chromatic={true} className="sm:hidden" />,
      desktopIcon: <TikTokIcon size={15} chromatic={true} className="hidden sm:inline-block group-hover:scale-110 transition-transform" />,
    },
  ]

  return (
    <aside
      aria-label="Redes sociales oficiales de Baby World"
      className="fixed right-0 top-1/2 -translate-y-1/2 z-30 flex flex-col gap-1 sm:gap-1.5 select-none items-end"
    >
      {tabs.map((tab) => (
        <a
          key={tab.name}
          href={tab.href}
          target="_blank"
          rel="noopener noreferrer"
          className={`group flex items-center justify-end h-7 sm:h-8 rounded-l-lg transition-all duration-300 ease-out overflow-hidden cursor-pointer active:scale-95 ${tab.tabClass}`}
          title={tab.title}
          aria-label={tab.ariaLabel}
        >
          <div className="hidden md:flex max-w-0 opacity-0 px-0 group-hover:max-w-[165px] group-hover:opacity-100 group-hover:pl-2.5 group-hover:pr-1 transition-all duration-300 ease-out overflow-hidden whitespace-nowrap items-center gap-1.5">
            <div className="flex flex-col text-left">
              <span className={`text-[11px] font-black leading-tight ${tab.titleClass}`}>{tab.name}</span>
              <span className={`text-[10px] font-bold ${tab.handleClass}`}>{tab.handle}</span>
            </div>
            <ExternalLink size={12} className={`shrink-0 ${tab.extClass}`} />
          </div>

          <div className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center shrink-0">
            {tab.mobileIcon}
            {tab.desktopIcon}
          </div>
        </a>
      ))}
    </aside>
  )
}
