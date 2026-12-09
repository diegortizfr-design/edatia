export type DishCategory =
  | 'Brasas & Carnes'
  | 'Mar & Paellas'
  | 'Entradas & Huerta'
  | 'Eventos & Crudos';

export interface Dish {
  id: string;
  name: string;
  subtitle: string;
  category: DishCategory;
  description: string;
  story: string;
  ingredients: string[];
  pairing: string;
  image: string;
  imagePosition?: string;
  tag?: string;
  prepTechnique: string;
}

export interface ExperienceService {
  id: string;
  title: string;
  tagline: string;
  description: string;
  courses: string;
  idealFor: string;
  features: string[];
  image: string;
  imagePosition?: string;
  priceNote: string;
}

export interface Testimonial {
  id: string;
  author: string;
  role: string;
  occasion: string;
  quote: string;
  rating: number;
}

export interface GalleryItem {
  id: string;
  src: string;
  title: string;
  caption: string;
  group: 'Fuego & Josper' | 'En Cocina Privada' | 'Emplatado' | 'Platos';
  imagePosition?: string;
}
