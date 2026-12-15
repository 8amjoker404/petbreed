const PETLOV_SHARE = 18;

const SELLERS_BY_CITY = {
  Portland: ['Helen Cho', 'Marcus Hale', 'Priya Nand', 'Owen Briggs'],
  Missoula: ['Clara Voss', 'Jonah Peck', 'Amira Solano', 'Rhett Calder'],
  Bend: ['Nora Feldman', 'Luis Ortega', 'Sadie Quinn', 'Ivan Brooks'],
  Louisville: ['Camille Doucet', 'Henry Walsh', 'Amina Farah', 'Cole Brennan'],
  Austin: ['Rosa Vega', 'Caleb Nguyen', 'June Okonkwo', 'Elliot Marsh'],
  'Ann Arbor': ['Leah Kim', 'Patrick Osei', 'Mira Lang', 'Theo Barrett'],
  Boise: ['Grace Holloway', 'Andre Silva', 'Willa Chen', 'Miles Harper'],
  Madison: ['Sophie Lind', 'Rafael Costa', 'Ingrid Moore', 'Dean Alvarez'],
  Charleston: ['Beatrice Langley', 'Omar Haddad', 'Lucy Fenn', 'Grant Iverson'],
  Ithaca: ['Hannah Reeve', 'Malik Jordan', 'Elise Moreau', 'Peter Croft'],
  Asheville: ['Juliet Ramsey', 'Mateo Ruiz', 'Celeste Park', 'Nolan Blake'],
  Spokane: ['Audrey Stein', 'Diego Morales', 'Freya Holm', 'Simon Adeyemi'],
  Savannah: ['Margaret Poe', 'Isaiah Grant', 'Lila Hartman', 'Conrad Wells'],
  Burlington: ['Evelyn Shaw', 'Yusuf Demir', 'Cora Bennett', 'Hugh Malloy'],
  Providence: ['Natalie Okada', 'Victor Langston', 'Irene Popov', 'Samir Desai'],
  Omaha: ['Claire Dubois', 'Felix Hart', 'Aisha Bello', 'Warren Pike'],
  Flagstaff: ['Marisol Reyes', 'Graham Foster', 'Tessa Holm', 'Reid Callahan'],
  Tucson: ['Carmen Ortiz', 'Joel Andersson', 'Sienna Berg', 'Tariq Hassan'],
  Denver: ['Naomi Brooks', 'Colin Price', 'Farah Mensah', 'Derek Sloan'],
  'Santa Fe': ['Paloma Ibarra', 'Emmett Doyle', 'Hana Sato', 'Lewis Crane'],
};

const FALLBACK = ['Helen Cho', 'Rosa Vega', 'Naomi Brooks', 'Claire Dubois'];

function hash(value) {
  let total = 2166136261;
  const text = String(value || '');
  for (let index = 0; index < text.length; index += 1) {
    total ^= text.charCodeAt(index);
    total = Math.imul(total, 16777619);
  }
  return total >>> 0;
}

function catalogueSeller(id, city) {
  if (hash(id) % 100 < PETLOV_SHARE) {
    return { platform: true, name: 'Loving Hearts Pet' };
  }
  const pool = SELLERS_BY_CITY[city] || FALLBACK;
  return { platform: false, name: pool[hash(`${id}:seller`) % pool.length] };
}

module.exports = { catalogueSeller, SELLERS_BY_CITY, PETLOV_SHARE };
