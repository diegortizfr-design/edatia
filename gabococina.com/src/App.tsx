import React, { useState, useEffect } from 'react';
import { Toaster } from 'react-hot-toast';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { AboutSection } from './components/AboutSection';
import { CreationsGallery } from './components/CreationsGallery';
import { ServicesSection } from './components/ServicesSection';
import { PrivateDiningCalculator } from './components/PrivateDiningCalculator';
import { TestimonialsSection } from './components/TestimonialsSection';
import { ContactSection } from './components/ContactSection';
import { Footer } from './components/Footer';
import { DishModal } from './components/DishModal';
import { MiContenidoPage } from './components/MiContenidoPage';
import { Dish } from './types';

type ActivePage = 'home' | 'mi-contenido';

function resolveInitialPage(): ActivePage {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/mi-contenido')) {
    return 'mi-contenido';
  }
  return 'home';
}

export const App: React.FC = () => {
  const [selectedDish, setSelectedDish] = useState<Dish | null>(null);
  const [activePage, setActivePage] = useState<ActivePage>(resolveInitialPage);

  useEffect(() => {
    const onPopState = () => {
      setActivePage(resolveInitialPage());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToPage = (page: ActivePage, sectionId?: string) => {
    const targetPath = page === 'mi-contenido' ? '/mi-contenido' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setActivePage(page);

    if (page === 'home' && sectionId) {
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        el?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenBooking = () => {
    navigateToPage('home', 'cotizador');
  };

  const handleSelectService = (_serviceTitle: string) => {
    navigateToPage('home', 'cotizador');
  };

  return (
    <div className="min-h-screen bg-warm-50 text-stone-800 flex flex-col font-sans selection:bg-amber-200 selection:text-stone-900">
      <Toaster position="top-right" />

      {/* Navigation */}
      <Navbar
        activePage={activePage}
        onNavigateHome={(sectionId) => navigateToPage('home', sectionId)}
        onOpenContent={() => navigateToPage('mi-contenido')}
        onOpenBooking={handleOpenBooking}
      />

      {activePage === 'mi-contenido' ? (
        <MiContenidoPage
          onBackHome={() => navigateToPage('home')}
          onOpenBooking={handleOpenBooking}
        />
      ) : (
        <>
          {/* Hero */}
          <Hero onOpenBooking={handleOpenBooking} />

          {/* About & Philosophy */}
          <AboutSection onOpenContent={() => navigateToPage('mi-contenido')} />

          {/* Creations Menu Gallery */}
          <CreationsGallery onSelectDish={(dish) => setSelectedDish(dish)} />

          {/* Services & Formats */}
          <ServicesSection onSelectService={handleSelectService} />

          {/* Interactive Event Calculator */}
          <PrivateDiningCalculator />

          {/* Testimonials */}
          <TestimonialsSection />

          {/* Contact & Date Booking */}
          <ContactSection />
        </>
      )}

      {/* Footer */}
      <Footer />

      {/* Dish Detail Modal */}
      <DishModal
        dish={selectedDish}
        onClose={() => setSelectedDish(null)}
      />
    </div>
  );
};
