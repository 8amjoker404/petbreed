-- Dog breed entries were incorrectly created as species records. Move them
-- beneath the canonical Dog species so breed routes can filter real listings.
INSERT INTO animal_breeds (species_id, slug, name, description, adult_size, is_active)
SELECT dog.id, legacy.slug, legacy.common_name, legacy.care_summary, 'varies', 1
FROM animal_species legacy
JOIN animal_species dog ON dog.slug = 'dog'
WHERE legacy.slug IN (
  'beagle', 'border-collie', 'boxer', 'dachshund',
  'french-bulldog', 'golden-retriever', 'shih-tzu'
)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  description = VALUES(description),
  is_active = 1;

UPDATE catalogue_media media
JOIN animal_species legacy ON legacy.id = media.species_id
JOIN animal_species dog ON dog.slug = 'dog'
JOIN animal_breeds breed ON breed.species_id = dog.id AND breed.slug = legacy.slug
SET media.species_id = dog.id,
    media.breed_id = breed.id
WHERE legacy.slug IN (
  'beagle', 'border-collie', 'boxer', 'dachshund',
  'french-bulldog', 'golden-retriever', 'shih-tzu'
)
AND media.breed_id IS NULL;

UPDATE animal_species
SET is_active = 0
WHERE slug IN (
  'beagle', 'border-collie', 'boxer', 'dachshund',
  'french-bulldog', 'golden-retriever', 'shih-tzu'
);
