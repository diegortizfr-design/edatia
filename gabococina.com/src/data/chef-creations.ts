import { Dish, ExperienceService, Testimonial } from '../types';

export const CHEF_INFO = {
  name: 'Chef Gabo',
  fullName: 'Gabriel Cárdenas',
  title: 'Cocinero y Creador de Contenido · Fuegos Vivos & Cocina Privada',
  tagline: 'Tradición, aromas, técnica y pasión por el fuego',
  phone: '573105559876',
  email: 'contacto@gabococina.com',
  instagramHandle: 'gabo_cocinav',
  instagram: '@gabo_cocinav',
  instagramUrl: 'https://www.instagram.com/gabo_cocinav/',
  youtubeUrl: 'https://www.youtube.com/channel/UCnilgzvTO5509cgunjB9vHA',
  threadsUrl: 'https://www.threads.net/@gabo_cocinav',
  followers: '53.9K',
  postsCount: '474',
  city: 'España · Colombia · Venezuela',
  bio: `Tradición, aromas, técnica y pasión por el fuego. Como cocinero y creador de contenido entre España y Latinoamérica, transformo el producto fresco, las brasas vivas y la alta cocina en experiencias íntimas diseñadas exclusivamente para tu mesa.`,
  stats: [
    { value: '53.9K', label: 'Seguidores en Instagram' },
    { value: '474+', label: 'Publicaciones & Recetas' },
    { value: '250+', label: 'Cenas Privadas & Villas' },
    { value: '100%', label: 'Fuegos Vivos & Producto Fresco' },
  ],
};

export const CATEGORIES = [
  'Todas',
  'Brasas & Carnes',
  'Mar & Paellas',
  'Entradas & Huerta',
  'Eventos & Crudos',
] as const;

export const CREATIONS: Dish[] = [
  {
    id: 'chuleton-tomahawk-padron',
    name: 'Chuletón Madurado a la Brasa con Pimientos de Padrón',
    subtitle: 'Corte con hueso trinchado al punto exacto',
    category: 'Brasas & Carnes',
    description:
      'Chuletón de res seleccionado, sellado a alta temperatura sobre brasas vivas de carbón para lograr costra caramelizada e interior jugoso término medio. Servido trinchado en cerámica artesanal con pimientos de Padrón salteados y sal en escamas.',
    story:
      'El ritual del fuego y la carne compartida al centro de la mesa: sin artificios, solo técnica, maduración y respeto por el corte.',
    ingredients: ['Chuletón madurado con hueso', 'Pimientos de Padrón', 'Sal marina en escamas', 'Aceite de oliva virgen extra', 'Carbón de encina'],
    pairing: 'Ribera del Duero Crianza, Rioja Reserva o Malbec de altura',
    image: '/media/img_5393.jpg',
    imagePosition: 'object-center',
    tag: 'Firma del Chef',
    prepTechnique: 'Sellado en parrilla Josper a alta brasa + reposo térmico antes del trinchado',
  },
  {
    id: 'paella-mediterranea-mariscos',
    name: 'Paella Mediterránea de Mariscos & Socarrat',
    subtitle: 'Arroz fino en fumet concentrado de crustáceos',
    category: 'Mar & Paellas',
    description:
      'Auténtica paella preparada al momento en capa fina para conseguir el socarrat crujiente y dorado. Elaborada con fumet casero de cabezas de marisco, sofrito lento de tomate maduro y langostinos sellados al punto.',
    story:
      'Pensada para tardes largas frente a la terraza o piscina, cuando el aroma del azafrán y el mar reúne a todos alrededor de la paellera.',
    ingredients: ['Arroz bomba de grano corto', 'Langostinos y mariscos frescos', 'Fumet artesanal de roca', 'Azafrán en hebra', 'Sofrito de tomate y ñora'],
    pairing: 'Vino Rosado provenzal bien frío o Albariño mineral',
    image: '/media/img_6686.jpg',
    imagePosition: 'object-[50%_68%]',
    tag: 'Experiencia Villa',
    prepTechnique: 'Cocción en paellera abierta con control preciso de fuego para socarrat natural',
  },
  {
    id: 'carpaccio-tomates-burrata',
    name: 'Carpaccio de Tomates Heirloom con Burrata Artesanal',
    subtitle: 'Frescura de huerta, aceite verde y brotes',
    category: 'Entradas & Huerta',
    description:
      'Láminas finas de tomates maduros de huerta en abanico, coronadas con burrata cremosa fresca, reducción de balsámico añejo, cebolla tierna, hierbas aromáticas y aceite de oliva virgen extra.',
    story:
      'La apertura ligera y luminosa perfecta para despertar el paladar en almuerzos de verano y cenas en terraza.',
    ingredients: ['Tomates heirloom maduros', 'Burrata fresca italiana', 'Reducción balsámica', 'Brotes y microgreens', 'AOVE primera prensa'],
    pairing: 'Pinot Grigio, Sauvignon Blanc o Spritz botánico',
    image: '/media/img_6688.jpg',
    imagePosition: 'object-[50%_62%]',
    tag: 'Fresco & Ligero',
    prepTechnique: 'Corte fino en carpaccio y aliño en frío al momento de servir',
  },
  {
    id: 'rodaballo-salvaje-brasa',
    name: 'Rodaballo Salvaje Entero al Horno de Carbón',
    subtitle: 'Pescado entero de roca con emulsión de aceite de oliva',
    category: 'Mar & Paellas',
    description:
      'Rodaballo salvaje asado entero conservando su piel dorada y gelatina natural. Terminado con emulsión tibia de aceite de oliva virgen extra, ajos confitados y sus propios jugos.',
    story:
      'Un clásico de los asadores del norte y el Mediterráneo llevado directamente a la mesa privada.',
    ingredients: ['Rodaballo salvaje entero', 'Aceite de oliva virgen extra', 'Ajo laminado', 'Guindilla suave', 'Sal en escamas'],
    pairing: 'Txakoli, Verdejo fermentado en barrica o Chardonnay mineral',
    image: '/media/img_6234.jpg',
    imagePosition: 'object-[50%_68%]',
    tag: 'Asador de Mar',
    prepTechnique: 'Cocción a brasa viva en Josper para punto jugoso al hueso',
  },
  {
    id: 'ensalada-huerta-mediterranea',
    name: 'Ensalada de Huerta Mediterránea & Grissini',
    subtitle: 'Hojas tiernas, rábanos, cherrys y huevo de campo',
    category: 'Entradas & Huerta',
    description:
      'Composición fresca de brotes verdes crujientes, tomates cherry dulces, láminas de rábano, huevo de pastoreo y vinagreta cítrica de la casa, servida con cesta de grissini artesanales.',
    story:
      'El equilibrio vegetal y crujiente que acompaña los cortes al carbón y armoniza menús de degustación.',
    ingredients: ['Cogollos y hojas orgánicas', 'Tomates cherry', 'Rábanos frescos', 'Huevo de campo', 'Grissini artesanales'],
    pairing: 'Vino Blanco joven seco o Agua con gas y piel de limón',
    image: '/media/img_6222.jpg',
    imagePosition: 'object-[50%_62%]',
    tag: 'Huerta Viva',
    prepTechnique: 'Selección en frío y emulsión ligera de cítricos y mostaza antigua',
  },
  {
    id: 'langosta-brasa-josper',
    name: 'Langosta Entera a la Brasa con Hierbas Frescas',
    subtitle: 'Asada al momento en horno de carbón',
    category: 'Mar & Paellas',
    description:
      'Langosta fresca abierta a la mitad y asada sobre brasas de carbón, pincelada con mantequilla clarificada de ajo y cítricos, terminada con hierbas aromáticas y flor de sal.',
    story:
      'Inspirada en los beach clubs y cenas frente al mar en Ibiza, donde el marisco se respeta con fuego limpio y frescura absoluta.',
    ingredients: ['Langosta fresca entera', 'Mantequilla noisette', 'Ajo confitado', 'Hierbas mediterráneas', 'Limón amarillo'],
    pairing: 'Champagne Brut, Cava Gran Reserva o Chablis Premier Cru',
    image: '/media/img_5749.jpg',
    imagePosition: 'object-[50%_88%]',
    tag: 'Alta Marisquería',
    prepTechnique: 'Asado vivo en Josper con emulsión cítrica terminada al pase',
  },
  {
    id: 'chuleton-piedra-volcanica',
    name: 'Corte Premium en Piedra Volcánica Humeante',
    subtitle: 'Servicio teatral al calor de la piedra',
    category: 'Brasas & Carnes',
    description:
      'Corte grueso sellado en brasa viva y presentado sobre piedra volcánica ardiente aromatizada con romero y mantequilla de hierbas, permitiendo disfrutar cada bocado al punto ideal.',
    story:
      'El sonido del chisporroteo y el humo aromático convierten el plato principal en el clímax sensorial de la velada.',
    ingredients: ['Corte premium de res madurada', 'Romero fresco', 'Tomillo limón', 'Sal maldon', 'Mantequilla de hierbas'],
    pairing: 'Cabernet Sauvignon Reserva o Syrah con crianza en roble',
    image: '/media/img_6150.jpg',
    imagePosition: 'object-[50%_82%]',
    tag: 'Fuego Vivo',
    prepTechnique: 'Sellado intenso al carbón + acabado en piedra volcánica a 300°C',
  },
  {
    id: 'estacion-bocados-crudos',
    name: 'Estación de Bocados & Crudos de Autor',
    subtitle: 'Pase sincronizado para cócteles y eventos boutique',
    category: 'Eventos & Crudos',
    description:
      'Bocados de precisión montados en serie frente a los invitados: tostadas crujientes con pescados curados, tártaros frescos, emulsiones cítricas, lima y brotes delicados.',
    story:
      'Precisión de alta cocina aplicada a bodas boutique, lanzamientos y celebraciones privadas.',
    ingredients: ['Pesca fresca curada', 'Base crocante artesanal', 'Emulsión de lima y ají', 'Cebolla morada encurtida', 'Microbrotes'],
    pairing: 'Champagne, Prosecco DOCG o Cóctel de Ginebra Botánica',
    image: '/media/img_6159.jpg',
    imagePosition: 'object-[50%_85%]',
    tag: 'Eventos Boutique',
    prepTechnique: 'Montaje a pinza justo antes del pase para textura crocante impecable',
  },
];

export const SERVICES: ExperienceService[] = [
  {
    id: 'cena-privada-en-casa',
    title: 'Cenas Privadas & Villas a Domicilio',
    tagline: 'El restaurante de alta cocina en tu propia cocina',
    description:
      'Llevo ingredientes de primera línea, técnica internacional y cocina de autor directamente a tu casa o villa. Cocino en vivo en tu espacio, presento cada plato y dejamos tu cocina impecable.',
    courses: 'Menús de 4, 5 o 7 Tiempos Maridados',
    idealFor: 'Aniversarios, cenas en villas, reuniones de negocios o celebraciones íntimas VIP.',
    features: [
      'Menú 100% personalizado según tus gustos y restricciones alimentarias',
      'Cocina en vivo y explicación de cada tiempo por Chef Gabo',
      'Opcional: Vajilla artesanal, cristalería y servicio de sommelier',
      'Limpieza y orden completo de tu cocina al terminar el servicio',
    ],
    image: '',
    priceNote: 'Desde $160.000 COP por comensal (mínimo 4 personas)',
  },
  {
    id: 'catering-alta-gama',
    title: 'Eventos Boutique & Bodas Culinarias',
    tagline: 'Estaciones en vivo y bocados de precisión',
    description:
      'Experiencias gastronómicas diseñadas para grupos de hasta 80 personas que buscan alejarse de los banquetes convencionales. Estaciones de crudos, mariscos a la brasa y cortes trinchados al momento.',
    courses: 'Finger food premium, estaciones en vivo o cena emplatada',
    idealFor: 'Bodas boutique, lanzamientos de marca, aniversarios y celebraciones exclusivas.',
    features: [
      'Showcooking interactivo y emplatado sincronizado en vivo',
      'Estaciones de mariscos, fuegos al carbón y bocados de autor',
      'Coordinación logística completa y personal de servicio calificado',
      'Degustación previa para los anfitriones',
    ],
    image: '',
    priceNote: 'Propuestas a la medida según el aforo y locación',
  },
  {
    id: 'fuegos-paellas-talleres',
    title: 'Paellas de Autor, Fuegos Vivos & Masterclasses',
    tagline: 'Tardes de brasa, paellera en vivo y aprendizaje',
    description:
      'Desde una paella mediterránea preparada en vivo frente a tu terraza hasta talleres prácticos donde tú y tus invitados aprenden puntos de cocción, fondos, carnes a la brasa y emplatado profesional.',
    courses: 'Experiencia de 3 a 4 horas con degustación completa',
    idealFor: 'Tardes en finca o villa, grupos de amigos, team building y regalos gourmet.',
    features: [
      'Paellas de mariscos o carnes al carbón preparadas frente a los invitados',
      'Ingredientes frescos seleccionados el mismo día',
      'Tips profesionales de fuego, fondos y maridaje con Chef Gabo',
      'Modalidad en tu hogar, finca, terraza o espacio privado',
    ],
    image: '',
    priceNote: 'Grupos desde 4 hasta 30+ participantes',
  },
];

export const TESTIMONIALS: Testimonial[] = [
  {
    id: '1',
    author: 'Dra. Marcela Restrepo',
    role: 'Celebración Aniversario 15 Años',
    occasion: 'Cena Privada 6 Tiempos en Casa',
    quote:
      'Gabo convirtió el comedor de nuestra casa en una experiencia sensorial que superó a los mejores restaurantes de la ciudad. El chuletón a la brasa y la langosta dejaron a nuestros invitados sin palabras. ¡Impecable en técnica y calidez humana!',
    rating: 5,
  },
  {
    id: '2',
    author: 'Santiago Echeverry',
    role: 'Socio Director Firma Legal',
    occasion: 'Cena Corporativa de Cierre de Negocios',
    quote:
      'Para cerrar una negociación clave necesitábamos privacidad absoluta y un nivel gastronómico sobresaliente. La atención de Gabo y la narrativa detrás de cada plato generaron la atmósfera perfecta para el éxito de la noche.',
    rating: 5,
  },
  {
    id: '3',
    author: 'Valentina & Alejandro',
    role: 'Pareja',
    occasion: 'Celebración Privada en Villa · 45 Invitados',
    quote:
      'No queríamos el típico banquete aburrido. Gabo preparó una paella espectacular en vivo, estación de crudos y carnes al carbón que todos nuestros invitados recuerdan hoy, meses después. La mejor decisión gastronómica de nuestro evento.',
    rating: 5,
  },
];
