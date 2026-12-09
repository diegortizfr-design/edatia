import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Instagram,
  Youtube,
  ExternalLink,
  BadgeCheck,
  Flame,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Sparkles,
  AtSign,
} from 'lucide-react';
import { CHEF_INFO } from '../data/chef-creations';

interface BeholdPost {
  id: string;
  permalink: string;
  mediaType: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  mediaUrl: string;
  thumbnailUrl?: string;
  caption?: string;
  timestamp?: string;
}

interface MiContenidoPageProps {
  onBackHome: () => void;
  onOpenBooking: () => void;
}

const BEHOLD_FEED_URL = (import.meta.env.VITE_BEHOLD_FEED_URL || '').trim();

export const MiContenidoPage: React.FC<MiContenidoPageProps> = ({
  onBackHome,
  onOpenBooking,
}) => {
  const [beholdPosts, setBeholdPosts] = useState<BeholdPost[]>([]);
  const [loadingFeed, setLoadingFeed] = useState<boolean>(Boolean(BEHOLD_FEED_URL));
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (!BEHOLD_FEED_URL) return;
    let active = true;
    setLoadingFeed(true);
    fetch(BEHOLD_FEED_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const list = Array.isArray(data) ? data : Array.isArray(data.posts) ? data.posts : [];
        setBeholdPosts(list);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingFeed(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  };

  return (
    <main className="min-h-screen bg-[#faf8f4] pt-28 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        {/* Top Back Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 text-xs font-bold uppercase tracking-wider shadow-2xs transition-all"
          >
            <ArrowLeft className="w-4 h-4 text-amber-700" />
            <span>Volver al Inicio</span>
          </button>

          <button
            type="button"
            onClick={onOpenBooking}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wider shadow-sm transition-all"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Cotizar Experiencia con Gabo</span>
          </button>
        </div>

        {/* Creator Profile Hero Card (Verified @gabo_cocinav) */}
        <section className="rounded-3xl bg-white border border-stone-200/90 shadow-lg p-6 sm:p-10">
          <div className="flex flex-col md:flex-row items-center md:items-start gap-6 md:gap-10">
            {/* Avatar with Instagram Gradient Ring */}
            <a
              href={CHEF_INFO.instagramUrl}
              target="_blank"
              rel="noreferrer"
              className="p-1 rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 shadow-lg shrink-0 hover:scale-105 transition-transform"
            >
              <div className="p-1 bg-white rounded-full">
                <img
                  src="/media/img_6152.jpg"
                  alt="Gabriel Cárdenas @gabo_cocinav"
                  className="w-28 h-28 sm:w-32 sm:h-32 rounded-full object-cover object-top"
                />
              </div>
            </a>

            {/* Profile Bio & Social Links */}
            <div className="flex-1 text-center md:text-left space-y-4">
              <div>
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                  <h1 className="font-serif text-2xl sm:text-3xl font-bold text-stone-950">
                    {CHEF_INFO.instagramHandle}
                  </h1>
                  <BadgeCheck className="w-6 h-6 text-sky-500 fill-sky-500/15" />
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold uppercase tracking-wider">
                    Chef · Creador de Contenido
                  </span>
                </div>
                <p className="text-sm font-semibold text-stone-600 mt-1">
                  {CHEF_INFO.fullName}
                </p>
              </div>

              {/* Real Instagram Counters */}
              <div className="flex items-center justify-center md:justify-start gap-6 text-sm">
                <div>
                  <strong className="font-bold text-stone-950">{CHEF_INFO.postsCount}</strong>{' '}
                  <span className="text-stone-500">publicaciones</span>
                </div>
                <div>
                  <strong className="font-bold text-stone-950">{CHEF_INFO.followers}</strong>{' '}
                  <span className="text-stone-500">seguidores</span>
                </div>
              </div>

              {/* Bio */}
              <p className="text-sm text-stone-600 max-w-2xl leading-relaxed font-light">
                Cocinero y creador de contenido. <strong className="font-medium text-stone-800">Tradición, aromas, técnica y pasión por el fuego.</strong> 🔥 · {CHEF_INFO.city}.
              </p>

              {/* Platform Action Buttons */}
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-1">
                <a
                  href={CHEF_INFO.instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-pink-600 to-purple-600 hover:opacity-95 text-white font-bold text-xs uppercase tracking-wider shadow-md transition-all"
                >
                  <Instagram className="w-4 h-4" />
                  <span>Abrir Instagram {CHEF_INFO.instagram}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <a
                  href={CHEF_INFO.youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-red-600 text-white font-bold text-xs uppercase tracking-wider shadow-sm transition-colors"
                >
                  <Youtube className="w-4 h-4" />
                  <span>YouTube</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <a
                  href={CHEF_INFO.threadsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs uppercase tracking-wider border border-stone-200 transition-colors"
                >
                  <AtSign className="w-4 h-4" />
                  <span>Threads</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Main Content Grid: Instagram Live Feed + Featured Reel */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left / Main: Live Instagram Feed */}
          <div className="lg:col-span-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-amber-700">
                  <Flame className="w-3.5 h-3.5" />
                  <span>Feed Oficial de Instagram</span>
                </span>
                <h2 className="font-serif text-2xl sm:text-3xl font-bold text-stone-950">
                  Últimas Publicaciones de <span className="italic font-normal text-amber-700">{CHEF_INFO.instagram}</span>
                </h2>
              </div>
              <a
                href={CHEF_INFO.instagramUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-bold text-amber-700 hover:text-amber-800 inline-flex items-center gap-1"
              >
                <span>Ver las {CHEF_INFO.postsCount} publicaciones</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {/* Mode A: Native High-Res Grid when Behold.so JSON Feed URL is configured */}
            {BEHOLD_FEED_URL && beholdPosts.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {beholdPosts.map((post) => (
                  <a
                    key={post.id}
                    href={post.permalink}
                    target="_blank"
                    rel="noreferrer"
                    className="group relative aspect-square rounded-2xl overflow-hidden bg-stone-100 border border-stone-200 shadow-xs hover:shadow-xl transition-all"
                  >
                    <img
                      src={post.mediaType === 'VIDEO' ? post.thumbnailUrl || post.mediaUrl : post.mediaUrl}
                      alt={post.caption || 'Publicación de @gabo_cocinav'}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                    />
                    {post.mediaType === 'VIDEO' && (
                      <span className="absolute top-3 right-3 px-2 py-1 rounded-full bg-stone-950/75 text-white text-[10px] font-bold flex items-center gap-1">
                        <Play className="w-3 h-3 fill-current" /> Reel
                      </span>
                    )}
                    <div className="absolute inset-0 bg-stone-950/60 opacity-0 group-hover:opacity-100 transition-opacity p-4 flex flex-col justify-end">
                      <p className="text-white text-xs line-clamp-3 leading-snug">
                        {post.caption || 'Ver publicación en Instagram'}
                      </p>
                      <span className="text-amber-300 text-[10px] font-bold uppercase tracking-wider mt-2 inline-flex items-center gap-1">
                        Ver en Instagram <ExternalLink className="w-3 h-3" />
                      </span>
                    </div>
                  </a>
                ))}
              </div>
            ) : (
              /* Mode B: Official Instagram Profile Embed (works immediately without API tokens) */
              <div className="bg-white rounded-3xl border border-stone-200/90 shadow-md overflow-hidden">
                {loadingFeed ? (
                  <div className="py-24 text-center text-stone-400 text-sm">
                    Cargando feed de Instagram {CHEF_INFO.instagram}...
                  </div>
                ) : (
                  <iframe
                    title={`Instagram oficial ${CHEF_INFO.instagram}`}
                    src={`https://www.instagram.com/${CHEF_INFO.instagramHandle}/embed/`}
                    className="w-full min-h-[680px] sm:min-h-[760px] border-0 bg-white"
                    loading="lazy"
                    allowTransparency
                  />
                )}
                <div className="px-5 py-3.5 bg-warm-50 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
                  <span>¿No ves todas las publicaciones o Reels?</span>
                  <a
                    href={CHEF_INFO.instagramUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-amber-700 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Ver perfil completo en Instagram</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Featured Villa Reel Video + YouTube Card */}
          <aside className="lg:col-span-4 space-y-6">
            <div className="bg-[#181512] rounded-3xl p-5 border border-stone-800 shadow-xl space-y-4 text-stone-100">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-amber-300">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
                  <span>Reel Destacado</span>
                </span>
                <span className="text-[10px] text-stone-400 font-mono">{CHEF_INFO.instagram}</span>
              </div>

              <div className="relative w-full aspect-[9/16] rounded-2xl overflow-hidden bg-stone-900 border border-stone-700/80">
                <video
                  ref={videoRef}
                  className="w-full h-full object-cover"
                  poster="/media/img_6688.jpg"
                  autoPlay
                  loop
                  muted
                  playsInline
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                >
                  <source src="/media/villa-experience.mp4" type="video/mp4" />
                  <source src="/media/villa-raw.mov" type="video/quicktime" />
                </video>
                <div className="absolute inset-0 bg-gradient-to-t from-stone-950/80 via-transparent to-transparent pointer-events-none"></div>

                <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                  <div>
                    <p className="font-serif font-bold text-white text-sm leading-tight">
                      Cocina en Vivo · Villa Privada
                    </p>
                    <p className="text-[11px] text-stone-300">
                      Mise en place, fumet y carpaccio
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? 'Pausar video' : 'Reproducir video'}
                      className="w-8 h-8 rounded-full bg-white/15 hover:bg-amber-500 text-white hover:text-stone-950 backdrop-blur-md border border-white/20 flex items-center justify-center transition-all"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                      className="w-8 h-8 rounded-full bg-white/15 hover:bg-amber-500 text-white hover:text-stone-950 backdrop-blur-md border border-white/20 flex items-center justify-center transition-all"
                    >
                      {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* YouTube Channel Card */}
            <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-sm space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-red-50 border border-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <Youtube className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-base text-stone-900">
                    Canal Oficial de YouTube
                  </h3>
                  <p className="text-xs text-stone-500">Recetas completas, técnicas y fuegos</p>
                </div>
              </div>
              <p className="text-xs text-stone-600 leading-relaxed font-light">
                Aprende técnicas reales de parrilla, salsas y cocina de autor directamente en los videos largos de Gabriel Cárdenas.
              </p>
              <a
                href={CHEF_INFO.youtubeUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-2"
              >
                <Youtube className="w-4 h-4" />
                <span>Suscribirme en YouTube</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </aside>
        </section>
      </div>
    </main>
  );
};
