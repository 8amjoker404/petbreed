function clean(value) {
  return String(value || '').replace(/\.jpe?g$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function ageLabel(iso) {
  if (!iso) return 'an unrecorded age';
  const born = new Date(iso);
  if (Number.isNaN(born.getTime())) return 'an unrecorded age';
  const days = Math.floor((Date.now() - born.getTime()) / 86400000);
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  if (days < 60) return `${plural(days, 'day')} old`;
  if (days < 365) return `${plural(Math.floor(days / 30), 'month')} old`;
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  return months ? `${plural(years, 'year')} ${plural(months, 'month')} old` : `${plural(years, 'year')} old`;
}

function pick(options, seed) {
  return options[Math.abs(Number(seed) || 0) % options.length];
}

function categoryDetail(row, pronoun) {
  const name = row.name;
  const type = row.breed_name || row.common_name;
  const seed = row.seed;
  const lines = {
    dogs: [
      `${pronoun} is a companion ${type}. A home for ${name} needs daily walks, basic training, and regular brushing.`,
      `${pronoun} suits an active household. A ${type} needs room to move and a consistent daily routine.`,
    ],
    cats: [
      `${pronoun} is an indoor ${type}. ${name} needs a scratching post, a litter area, and time for play.`,
      `${pronoun} suits a quiet indoor home. Coat care and a predictable routine are part of keeping a ${type}.`,
    ],
    rabbits: [
      `${name} needs unlimited hay, a secure hutch or exercise pen, and a daily period out of that enclosure.`,
      `${pronoun} should be lifted with support under the hindquarters. Sudden noise is a poor fit for this ${type}.`,
    ],
    'guinea-pigs': [
      `${name} needs hay all day, vegetables that supply vitamin C, and company from another guinea pig or regular human time.`,
    ],
    hamsters: [
      `${name} needs deep bedding for burrowing, a solid wheel, and a cage kept for one hamster.`,
    ],
    ferrets: [
      `${name} needs several hours out of a secure enclosure each day and a diet based on animal protein.`,
    ],
    'small-mammals': [
      `${name} needs an enclosure that can be closed securely, a diet suited to a ${type}, and a daily check of food and water.`,
    ],
    birds: [
      `${name} needs a cage wide enough to stretch both wings, out-of-cage time, and food that is not seed alone.`,
      `${pronoun} needs daily contact, clean water, and something to forage for. A ${type} left without company becomes noisy or withdrawn.`,
    ],
    reptiles: [
      `${name} needs a warm end and a cool end in the enclosure, a hide, and prey or greens on a schedule suited to a ${type}.`,
    ],
    'freshwater-fish': [
      `${name} needs a cycled freshwater aquarium, a stable temperature, and tank mates that will not nip or be eaten.`,
    ],
    'marine-fish': [
      `${name} needs a mature saltwater aquarium and food suited to a ${type}. A newly mixed tank is not appropriate.`,
    ],
    horses: [
      `${name} needs turnout or daily exercise, forage as the main feed, and regular hoof care.`,
    ],
    ponies: [
      `${name} needs turnout, grazing or hay, and regular hoof care.`,
    ],
    goats: [
      `${name} needs fencing that cannot be climbed, hay or browse, and a dry shelter.`,
    ],
    sheep: [
      `${name} needs flock company, secure fencing, and forage. Shearing and foot care are part of ordinary sheep keeping.`,
    ],
    cattle: [
      `${name} needs water, pasture or conserved forage, and handling facilities.`,
    ],
    poultry: [
      `${name} needs a predator-proof coop, nest space, and a poultry feed.`,
    ],
    'other-domestic': [
      `${name} needs housing, feed, and handling suited to a ${type}.`,
    ],
  };
  const choices = lines[row.category_slug] || lines['other-domestic'];
  return pick(choices, seed);
}

function buildSampleProfile(row) {
  const type = row.breed_name || row.common_name;
  const sex = row.sex === 'female' || row.sex === 'male' ? row.sex : 'unrecorded sex';
  const pronoun = row.sex === 'female' ? 'She' : row.sex === 'male' ? 'He' : 'This animal';
  const age = ageLabel(row.date_of_birth);
  const description = [
    `${row.name} is ${age}, a ${sex} ${type}.`,
    categoryDetail(row, pronoun),
  ].filter(Boolean).join(' ');
  return {
    title: `${row.name} · ${type}`.slice(0, 180),
    summary: `${row.name} · ${type} · ${sex} · ${age}`.slice(0, 500),
    description: description.slice(0, 8000),
    conditionNotes: null,
    collectionNotes: null,
    dietaryNotes: `${row.name} is fed according to ordinary ${type} care. No special diet is recorded.`,
    temperament: pick(['steady', 'curious', 'calm', 'alert', 'gentle'], row.seed),
  };
}

module.exports = { clean, buildSampleProfile, ageLabel };
