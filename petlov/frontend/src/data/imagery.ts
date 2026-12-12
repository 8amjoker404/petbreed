export const discovery = [
  { name: 'Dogs', href: '/species/dogs', image: '/media/catalogue/dog-1.jpg', alt: 'A dog photographed outdoors', lead: true },
  { name: 'Cats', href: '/species/cats', image: '/media/catalogue/cat-1.jpg', alt: 'A domestic cat' },
  { name: 'Birds', href: '/species/birds', image: '/media/catalogue/budgerigar-1.jpg', alt: 'A budgerigar perched naturally' },
  { name: 'Small animals', href: '/species/rabbits', image: '/media/catalogue/rabbit-1.jpg', alt: 'A rabbit photographed in a natural setting' },
  { name: 'Aquatic life', href: '/species/freshwater-fish', image: '/media/catalogue/betta-1.jpg', alt: 'A freshwater betta fish' },
  { name: 'Permitted reptiles', href: '/species/reptiles', image: '/media/catalogue/bearded-dragon-1.jpg', alt: 'A bearded dragon' },
  { name: 'Horses', href: '/species/horses', image: '/media/catalogue/horse-1.jpg', alt: 'A horse in a paddock' },
  { name: 'Farm animals', href: '/species/poultry', image: '/media/catalogue/chicken-1.jpg', alt: 'A domestic chicken' },
];

export const shopLinks = [
  ['food', 'Food and nutrition'],
  ['enclosures', 'Housing'],
  ['bedding', 'Comfort'],
  ['grooming', 'Grooming'],
  ['transport', 'Travel equipment'],
  ['aquariums', 'Aquariums'],
] as const;

export const serviceLinks = [
  ['veterinary', 'Veterinary care', '/media/services/unsplash/veterinary.jpg', 'A veterinarian with a dog in a bright clinic'],
  ['grooming', 'Grooming', '/media/services/unsplash/grooming.jpg', 'A dog being brushed in daylight'],
  ['training', 'Training', '/media/services/unsplash/training.jpg', 'A person and a dog practicing a sit outdoors'],
  ['boarding', 'Boarding', '/media/services/unsplash/boarding.jpg', 'A dog resting on a bed beside a window'],
  ['transport', 'Transportation', '/media/services/unsplash/transport-real.jpg', 'An open travel crate in daylight'],
] as const;
