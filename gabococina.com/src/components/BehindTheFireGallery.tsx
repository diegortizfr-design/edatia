import React, { useState, useRef } from 'react';
import { Play, Pause, Volume2, VolumeX, Flame, Camera, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { GALLERY_MOMENTS } from '../data/chef-creations';
import { GalleryItem } from '../types';

const GROUPS = ['Todos', 'Fuego & Josper', 'En Cocina Privada', 'Emplatado', 'Platos'] as const;

export const BehindTheFireGallery: React.FC = () => {
  const [activeGroup, setActiveGroup] = useState<string>('Todos');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const filtered: GalleryItem[] =
    activeGroup === 'Todos'
      ? GALLERY_MOMENTS
      : GALLERY_MOMENTS.filter((item) => item.group === activeGroup);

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

  const openLightbox = (idx: number) => setLightboxIdx(idx);
  const closeLightbox = () => setLightboxIdx(null);
  const prevPhoto = () => {
    if (lightboxIdx === null) return;
    setLightboxIdx((lightboxIdx - 1 + filtered.length) % filtered.length);
  };
  const nextPhoto = () => {
    if (lightboxIdx === null) return;
    setLightboxIdx((lightboxIdx + 1) % filtered.length);
  };

  const currentLightboxItem = lightboxIdx !== null ? filtered[lightboxIdx] : null;

  return (
    <section id="galeria-vivo" className="py-20 md:py-28 bg-[#181512] text-stone-100 relative overflow-hidden">
      {/* Subtle warm ember glow */}
      <div className="pointer-events-none absolute -top-24 left-1/4 w-96 h-96 bg-amber-600/10 rounded-full blur-3xl"></div>
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl"></div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-14">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-bold uppercase tracking-wider mb-4">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>Detrás del Fuego · Material Real</span>
          </div>
          <h2 className="font-serif text-3xl sm:text-4xl md:text-5xl font-bold text-white leading-tight mb-4">
            Así se Vive una <span className="italic font-normal text-amber-400">Experiencia Gabo</span>
          </h2>
          <p className="text-stone-400 text-sm sm:text-base font-light leading-relaxed">
            Sin fotos de catálogo: cada brasa, cada emplatado y cada mesa corresponde a servicios reales de Chef Gabo en cocinas privadas, villas y hornos de carbón.
          </p>
        </div>

        {/* Featured Video + Story Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center mb-16">
          <div className="lg:col-span-5 flex justify-center">
            <div className="relative w-full max-w-[340px] aspect-[9/16] rounded-3xl overflow-hidden border border-stone-700/80 shadow-2xl bg-stone-900 group">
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

              <div className="absolute inset-0 bg-gradient-to-t from-stone-950/80 via-transparent to-stone-950/30 pointer-events-none"></div>

              {/* Top badge */}
              <div className="absolute top-4 left-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-stone-950/75 backdrop-blur-md border border-white/15 text-[10px] font-bold uppercase tracking-widest text-amber-300">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
                <span>En Vivo · Villa Privada</span>
              </div>

              {/* Controls */}
              <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3">
                <div>
                  <p className="font-serif font-bold text-white text-base leading-tight">
                    Mise en Place frente a la Terraza
                  </p>
                  <p className="text-[11px] text-stone-300 mt-0.5">
                    Carpaccio de tomates, fumet artesanal y cocina en vivo
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pausar video' : 'Reproducir video'}
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-amber-500 text-white hover:text-stone-950 backdrop-blur-md border border-white/20 flex items-center justify-center transition-all"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-amber-500 text-white hover:text-stone-950 backdrop-blur-md border border-white/20 flex items-center justify-center transition-all"
                  >
                    {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Highlight Collage + Editorial Text */}
          <div className="lg:col-span-7 space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <div
                onClick={() => {
                  setActiveGroup('Todos');
                  openLightbox(0);
                }}
                className="relative aspect-[4/5] rounded-2xl overflow-hidden border border-stone-800 cursor-pointer group"
              >
                <img
                  src="/media/img_6143.jpg"
                  alt="Chef Gabo al fuego vivo"
                  className="w-full h-full object-cover object-[50%_25%] group-hover:scale-105 transition-transform duration-700"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-stone-950/80 via-transparent to-transparent"></div>
                <div className="absolute bottom-3 left-3 right-3">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Fuego Vivo</span>
                  <p className="font-serif text-sm text-white font-semibold">Carnes a la Piedra & Josper</p>
                </div>
              </div>

              <div
                onClick={() => {
                  setActiveGroup('Todos');
                  const idx = GALLERY_MOMENTS.findIndex((g) => g.id === 'gal-7070');
                  if (idx >= 0) openLightbox(idx);
                }}
                className="relative aspect-[4/5] rounded-2xl overflow-hidden border border-stone-800 cursor-pointer group"
              >
                <img
                  src="/media/img_7070.jpg"
                  alt="Showcooking en casa"
                  className="w-full h-full object-cover object-[50%_25%] group-hover:scale-105 transition-transform duration-700"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-stone-950/80 via-transparent to-transparent"></div>
                <div className="absolute bottom-3 left-3 right-3">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Tu Propia Cocina</span>
                  <p className="font-serif text-sm text-white font-semibold">Showcooking con tus Invitados</p>
                </div>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-stone-900/80 border border-stone-800 space-y-3">
              <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-widest">
                <Camera className="w-4 h-4" />
                <span>Galería Fotográfica Real ({GALLERY_MOMENTS.length} momentos)</span>
              </div>
              <p className="text-stone-300 text-sm font-light leading-relaxed">
                Desde el rigor del horno de carbón en cocinas internacionales de Ibiza hasta la intimidad de una cena privada en casa: explora cada detalle de nuestro trabajo haciendo clic en cualquier fotografía.
              </p>
            </div>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center justify-center gap-2 overflow-x-auto no-scrollbar pb-4 mb-8">
          {GROUPS.map((grp) => {
            const isActive = activeGroup === grp;
            return (
              <button
                key={grp}
                type="button"
                onClick={() => setActiveGroup(grp)}
                className={`px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-amber-500 text-stone-950 shadow-md shadow-amber-500/20'
                    : 'bg-stone-900 hover:bg-stone-800 text-stone-300 border border-stone-700/80'
                }`}
              >
                {grp}
              </button>
            );
          })}
        </div>

        {/* Photo Mosaic Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {filtered.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openLightbox(idx)}
              className="group relative aspect-[4/5] rounded-xl overflow-hidden bg-stone-900 border border-stone-800 hover:border-amber-500/60 text-left transition-all focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <img
                src={item.src}
                alt={item.title}
                loading="lazy"
                className={`w-full h-full object-cover ${item.imagePosition || 'object-center'} group-hover:scale-105 transition-transform duration-700`}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950/85 via-stone-950/15 to-transparent opacity-80 group-hover:opacity-95 transition-opacity"></div>
              <div className="absolute bottom-2.5 left-3 right-3">
                <span className="text-[9px] font-bold uppercase tracking-widest text-amber-300 block">
                  {item.group}
                </span>
                <span className="font-serif text-xs sm:text-sm font-semibold text-white leading-tight block mt-0.5">
                  {item.title}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Lightbox Modal */}
      {currentLightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/95 backdrop-blur-md flex items-center justify-center p-4"
          onClick={closeLightbox}
        >
          <button
            type="button"
            onClick={closeLightbox}
            aria-label="Cerrar"
            className="absolute top-4 right-4 z-10 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <X className="w-6 h-6" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              prevPhoto();
            }}
            aria-label="Anterior"
            className="absolute left-3 sm:left-6 z-10 p-2.5 rounded-full bg-white/10 hover:bg-amber-500 hover:text-stone-950 text-white transition-colors"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <div
            className="max-w-3xl w-full flex flex-col items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={currentLightboxItem.src}
              alt={currentLightboxItem.title}
              className="max-h-[78vh] w-auto max-w-full object-contain rounded-2xl shadow-2xl border border-stone-800"
            />
            <div className="text-center max-w-xl">
              <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                {currentLightboxItem.group} · {(lightboxIdx ?? 0) + 1} / {filtered.length}
              </span>
              <h3 className="font-serif text-lg sm:text-xl font-bold text-white mt-0.5">
                {currentLightboxItem.title}
              </h3>
              <p className="text-xs sm:text-sm text-stone-300 mt-1 font-light">
                {currentLightboxItem.caption}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              nextPhoto();
            }}
            aria-label="Siguiente"
            className="absolute right-3 sm:right-6 z-10 p-2.5 rounded-full bg-white/10 hover:bg-amber-500 hover:text-stone-950 text-white transition-colors"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>
      )}
    </section>
  );
};
