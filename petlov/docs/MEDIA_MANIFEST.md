# Media manifest

Petlov's catalogue photograph metadata is stored in the MySQL `catalogue_media` table. Original image files are stored on the Petlov host under `frontend/public/media/catalogue/` and served from Petlov URLs. No Cloudflare R2 dependency is used for the catalogue library.

The JSON file `frontend/public/media/catalogue/catalogue.json` is retained as an import/source manifest, not as the frontend catalogue data source. The frontend requests `GET /api/v1/catalogue/media`; the API builds the response from MySQL and serves only permitted, active species. Production responses include only media with approved rights status. Local development can preview pending-rights images, with their rights status included in the response.

## Current imported catalogue

- 227 image records imported into MySQL.
- 101 species have at least one catalogue photograph.
- 17 breed records have at least one photograph.
- 18 animal categories are represented in the taxonomy.
- 125 records have a recognised public-domain/CC0/CC BY/CC BY-SA rights status.
- 102 records are pending rights review and are excluded from production catalogue responses.
- Breed coverage is not yet complete: the 17 existing breed entries currently have one photograph each. The requested 4–12 distinct images per breed has not yet been achieved.
- Many species also have fewer than four images. Do not present a catalogue placeholder as a seller's animal listing.

## Rights and attribution

Each imported record retains its title, photographer/credit, licence name, licence URL and source page where available. Records without recoverable licence details are marked `pending_review`; they are not approved for production display. Confirm attribution and licence obligations before commercial use.

## Decorative brand imagery

These are editorial/brand images and are not photographs of animals offered for sale:

| File | Use |
| --- | --- |
| `public/media/hero/companions-1600.jpg` | Homepage hero |
| `public/media/hero/companions-800.jpg` | Hero, smaller screens |
| `public/media/categories/dogs-1200.jpg` | Dogs |
| `public/media/categories/cats-1200.jpg` | Cats |
| `public/media/categories/birds-1200.jpg` | Birds |
| `public/media/categories/small-1200.jpg` | Small animals |
| `public/media/categories/aquatic-1200.jpg` | Aquatic life |
| `public/media/categories/reptiles-1200.jpg` | Permitted reptiles |
| `public/media/categories/horses-1200.jpg` | Horses |
| `public/media/categories/farm-1200.jpg` | Farm animals |
| `public/media/services/veterinary-1600.jpg` | Veterinary |
| `public/media/services/grooming-1600.jpg` | Grooming |
| `public/media/services/training-1600.jpg` | Training |
| `public/media/services/boarding-1600.jpg` | Boarding |
| `public/media/services/transport-1600.jpg` | Transportation |
| `public/media/services/adoption-1600.jpg` | Adoption |
| `public/media/editorial/care-1600.jpg` | Care package editorial image |

Seller listing photographs remain separate from the species/breed reference catalogue and must depict the actual animal being offered.
