/**
 * Inserts market quotations taken from pages opened on 2026-12-06.
 * A quotation is linked, and a sample asking price is replaced, only when the
 * advertised unit and age class fit the listing. Day-old and hundredweight
 * prices stay on file and are not copied onto per-animal asking prices.
 */
const { query, pool } = require('../src/config/db');
const market = require('../src/services/marketService');
const { applySamplePriceSpread } = require('../src/services/samplePriceSpread');

const QUOTES = [
  { speciesSlug: 'syrian-hamster', priceMin: '15.59', priceMax: '25.99', asking: '25.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Short-haired, long-haired and fancy bear hamsters. Regular price 25.99 USD. The same page also showed a sale price of 15.59 USD. In-store live animal.' },
  { speciesSlug: 'dwarf-hamster', priceMin: '14.39', priceMax: '23.99', asking: '23.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Russian dwarf and winter white hamsters. Regular price 23.99 USD. Sale price shown as 14.39 USD.' },
  { speciesSlug: 'roborovski-hamster', priceMin: '14.39', priceMax: '23.99', asking: '23.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Roborovski dwarf hamster. Regular price 23.99 USD. Sale price shown as 14.39 USD.' },
  { speciesSlug: 'chinese-hamster', priceMin: '14.39', priceMax: '23.99', asking: '23.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Chinese dwarf hamster. Regular price 23.99 USD. Sale price shown as 14.39 USD.' },
  { speciesSlug: 'guinea-pig', priceMin: '35.99', priceMax: '59.99', asking: '59.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Regular guinea pig. Regular price 59.99 USD. Sale price shown as 35.99 USD.' },
  { speciesSlug: 'american-guinea-pig', priceMin: '35.99', priceMax: '59.99', asking: '59.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'PetSmart lists this coat as the regular guinea pig, not the fancy coat. Regular price 59.99 USD. Sale price shown as 35.99 USD.' },
  { speciesSlug: 'abyssinian-guinea-pig', priceMin: '53.99', priceMax: '89.99', asking: '89.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Fancy guinea pig. Regular price 89.99 USD. Sale price shown as 53.99 USD.' },
  { speciesSlug: 'peruvian-guinea-pig', priceMin: '53.99', priceMax: '89.99', asking: '89.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Fancy guinea pig. Regular price 89.99 USD. Sale price shown as 53.99 USD.' },
  { speciesSlug: 'teddy-guinea-pig', priceMin: '53.99', priceMax: '89.99', asking: '89.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Fancy guinea pig. Regular price 89.99 USD. Sale price shown as 53.99 USD.' },
  { speciesSlug: 'fancy-rat', price: '11.99', asking: '11.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Fancy rat, one animal, in-store.' },
  { speciesSlug: 'fancy-mouse', price: '7.99', asking: '7.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Fancy mouse, one animal, in-store.' },
  { speciesSlug: 'gerbil', price: '21.99', asking: '21.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Gerbil, one animal, in-store.' },
  { speciesSlug: 'chinchilla', price: '249.99', asking: '249.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/small-pet/live-small-pets?sort=best-sellers', notes: 'Chinchilla, one animal, 249.99 USD. In-store.' },
  { speciesSlug: 'budgerigar', priceMin: '25.00', priceMax: '44.99', asking: '25.00', unit: 'animal', sourceName: 'Petco', sourceUrl: 'https://www.petco.com/content/content-hub/home/articlePages/adoption-rescue/How-to-Choose-the-Right-Pet-Birds-for-You.html', notes: 'Petco care article, updated 22 April 2025 and still published on 6 December 2026, says a budgie is usually about 25 USD. The fancy parakeet product page also showed a blue parakeet at 44.99 USD: https://www.petco.com/shop/en/petcostore/product/rare-parakeet' },
  { speciesSlug: 'cockatiel', priceMin: '80.00', priceMax: '150.00', asking: '80.00', unit: 'animal', sourceName: 'Petco', sourceUrl: 'https://www.petco.com/content/content-hub/home/articlePages/adoption-rescue/How-to-Choose-the-Right-Pet-Birds-for-You.html', notes: 'Petco states cockatiels range from 80 to 150 USD. The sample asking price uses the lower published figure. The product page itself does not show a single shelf price.' },
  { speciesSlug: 'finch', priceMin: '20.00', priceMax: '100.00', unit: 'batch', link: false, sourceName: 'Petco', sourceUrl: 'https://www.petco.com/content/content-hub/home/articlePages/adoption-rescue/How-to-Choose-the-Right-Pet-Birds-for-You.html', notes: 'Petco states a pair of finches can cost between 20 and 100 USD. This is a pair price, not a price for one finch, so it was not used as an asking price.', gap: 'Petco publishes a pair price of 20–100 USD for finches. No single-bird price was found, so none was applied.' },
  { speciesSlug: 'neon-tetra', priceMin: '18.99', priceMax: '24.99', asking: '24.99', unit: 'animal', sourceName: 'LiveAquaria', sourceUrl: 'https://www.liveaquaria.com/products/neon-tetra', notes: 'One neon tetra. Sale price 18.99 USD, regular price 24.99 USD. Approximate purchase size 1/2 to 1 inch.' },
  { speciesSlug: 'platy', priceMin: '15.99', priceMax: '21.99', asking: '21.99', unit: 'animal', sourceName: 'LiveAquaria', sourceUrl: 'https://www.liveaquaria.com/products/assorted-platy', notes: 'One assorted platy. Sale price 15.99 USD, regular price 21.99 USD. Approximate purchase size 3/4 to 1-1/2 inches.' },
  { speciesSlug: 'guppy', priceMin: '15.99', priceMax: '35.99', asking: '18.99', unit: 'animal', sourceName: 'LiveAquaria', sourceUrl: 'https://www.liveaquaria.com/collections/fancy-guppies', notes: 'Male fancy guppies on the collection page. Several varieties were 18.99 USD on sale. Tiger mosaic cobra was 15.99 USD. Silverado crowntail and turquoise black lyretail were 35.99 USD. The sample asking price uses the repeated 18.99 USD figure.' },
  { speciesSlug: 'corydoras', priceMin: '26.99', priceMax: '53.99', asking: '32.99', unit: 'animal', sourceName: 'LiveAquaria', sourceUrl: 'https://www.liveaquaria.com/collections/cory-corydoras-catfish', notes: 'Commonly listed corydoras from albino aeneus at 26.99 USD to panda cory at 53.99 USD. Sterba’s cory was listed at 32.99 USD, which is the sample asking price. Sold-out outliers at 8.99 and 101.99 USD were not used.' },
  { speciesSlug: 'molly', price: '24.99', asking: '24.99', unit: 'animal', sourceName: 'LiveAquaria', sourceUrl: 'https://www.liveaquaria.com/products/black-molly', notes: 'Black molly, one fish, 24.99 USD. Approximate purchase size 1 to 2 inches. Also offered in 6 and 12 packs; the pack price was not used.' },
  { speciesSlug: 'royal-gramma', price: '32.99', asking: '32.99', unit: 'animal', sourceName: 'LiveAquaria', sourceUrl: 'https://www.liveaquaria.com/products/royal-gramma-basslet', notes: 'Royal gramma basslet, one fish, 32.99 USD. A second retailer, Salty Underground, listed the same species at 39.99 USD on https://www.saltyunderground.com/ the same day.' },
  { speciesSlug: 'watchman-goby', price: '36.99', asking: '36.99', unit: 'animal', sourceName: 'LiveAquaria', sourceUrl: 'https://www.liveaquaria.com/products/spotted-watchman-goby', notes: 'Spotted watchman goby, Cryptocentrus cinctus, which the page identifies as a regional variety of the yellow prawn goby. 36.99 USD. Purchase sizes from 1 to 4 inches. Salty Underground listed a yellow watchman goby of the same species at 39.99 USD on https://www.saltyunderground.com/ the same day.' },
  { speciesSlug: 'bearded-dragon', priceMin: '129.99', priceMax: '249.99', link: true, unit: 'animal', sourceName: 'LLLReptile', sourceUrl: 'https://www.lllreptile.com/store/price-list', notes: 'Baby zero bearded dragons, 4 to 5.5 inches, 249.99 USD. Adult females, 16 to 19 inches, 129.99 USD. The sample listings are 5 to 7 months old and have no recorded length, so neither size class was used as an asking price.', gap: 'LLLReptile prices a 4–5.5 inch baby at 249.99 USD and a 16–19 inch adult female at 129.99 USD. Listing length is not recorded, so the asking price was left unchanged.' },
  { speciesSlug: 'leopard-gecko', priceMin: '34.99', priceMax: '89.99', unit: 'animal', sourceName: 'LLLReptile', sourceUrl: 'https://www.lllreptile.com/store/price-list', notes: 'Baby leopard geckos, 3.5 to 5 inches, 34.99 to 44.99 USD. Adult females of common morphs are mostly 49.99 to 69.99 USD. Diablo Blanco females are 89.99 USD. Regrown-tail adults were as low as 24.99 USD and were not used. Listings under 12 months use 34.99 USD. Listings 12 months and older use 49.99 USD.', askingByAge: [{ maxMonths: 11, asking: '34.99' }, { minMonths: 12, asking: '49.99' }] },
  { speciesSlug: 'crested-gecko', priceMin: '34.99', priceMax: '129.99', unit: 'animal', sourceName: 'LLLReptile', sourceUrl: 'https://www.lllreptile.com/store/price-list', notes: 'Common baby crested geckos (flame, harlequin, dalmatian, brindle) 34.99 to 39.99 USD at 2.5 to 4 inches. Lily white and frappuccino morphs reach 129.99 USD and were not used for the sample asking price. Only listings under 10 months use 39.99 USD.', askingByAge: [{ maxMonths: 9, asking: '39.99' }] },
  { speciesSlug: 'corn-snake', priceMin: '49.99', priceMax: '169.99', unit: 'animal', sourceName: 'LLLReptile', sourceUrl: 'https://www.lllreptile.com/store/price-list', notes: 'Baby corn snakes, 11 to 19 inches. Common morphs including Okeetee, albino, snow and black are 49.99 USD. Palmetto is 169.99 USD. Only listings of 8 months or younger use the 49.99 USD baby price. Older listings were not given a baby price.', askingByAge: [{ maxMonths: 8, asking: '49.99' }] },
  { speciesSlug: 'blue-tongue-skink', price: '199.99', asking: '199.99', unit: 'animal', sourceName: 'LLLReptile', sourceUrl: 'https://www.lllreptile.com/store/price-list', notes: 'Sub-adult Tanimbar blue-tongued skink, Tiliqua scincoides chimaerea, 11 to 16 inches, 199.99 USD.' },
  { speciesSlug: 'hermanns-tortoise', priceMin: '199.99', priceMax: '269.99', asking: '269.99', minMonths: 7, unit: 'animal', sourceName: 'LLLReptile', sourceUrl: 'https://www.lllreptile.com/store/price-list', notes: 'Baby Dalmatian Hermann’s tortoises, 1.25 to 1.75 inches, 199.99 USD. Medium eastern Hermann’s tortoises, Testudo hermanni boettgeri, 4 to 5 inches, 269.99 USD. Listings are at least 7 months old, so the hatchling price was not used. The asking price uses the medium juvenile price.' },
  { speciesSlug: 'uromastyx', priceMin: '89.99', priceMax: '399.99', link: true, unit: 'animal', sourceName: 'LLLReptile', sourceUrl: 'https://www.lllreptile.com/store/price-list', notes: 'The catalogue species is not identified to one Uromastyx species. Advertised examples: female Uromastyx geyri, 7 to 13 inches, 89.99 USD; baby Uromastyx aegyptia, 4 to 6 inches, 249.99 USD; sub-adult Uromastyx ornata, 8 to 13 inches, 349.99 to 399.99 USD. No single species price was copied onto the asking price.', gap: 'LLLReptile prices differ by Uromastyx species. The listings do not name geyri, ornata or aegyptia, so no asking price was taken from those advertisements.' },
  { speciesSlug: 'bengal-cat', price: '3300.00', asking: '3300.00', maxMonths: 12, unit: 'animal', sourceName: 'Happy Paws US', sourceUrl: 'https://www.happypawsus.com/pages/all-breeds', notes: 'Dexter, a male black spotted tabby Bengal kitten, listed at 3300.00 USD. Pembroke Pines, Florida. Kitten price, applied only to listings under 12 months.' },
  { speciesSlug: 'british-shorthair', priceMin: '2900.00', priceMax: '3100.00', asking: '2900.00', maxMonths: 12, unit: 'animal', sourceName: 'Happy Paws US', sourceUrl: 'https://www.happypawsus.com/pages/all-breeds', notes: 'Kittens listed the same day: Umka and Lumi at 2900 USD, Beckham at 3000 USD, Lily at 3100 USD. The sample asking price uses the lowest listed kitten price. Applied only under 12 months.' },
  { speciesSlug: 'maine-coon', priceMin: '3200.00', priceMax: '3500.00', asking: '3200.00', maxMonths: 12, unit: 'animal', sourceName: 'Happy Paws US', sourceUrl: 'https://www.happypawsus.com/pages/all-breeds', notes: 'Kittens listed the same day: Estel at 3200 USD, Casper and Oliver at 3300 USD, Smoky Eran at 3500 USD. The sample asking price uses 3200 USD. Applied only under 12 months.' },
  { speciesSlug: 'ragdoll-cat', price: '3300.00', asking: '3300.00', maxMonths: 12, unit: 'animal', sourceName: 'Happy Paws US', sourceUrl: 'https://www.happypawsus.com/pages/all-breeds', notes: 'Yale and Yeshi, male blue mitted Ragdoll kittens, each listed at 3300.00 USD. Applied only under 12 months.' },
  { speciesSlug: 'dog', breedSlug: 'boxer', price: '3000.00', asking: '3000.00', maxMonths: 12, unit: 'animal', sourceName: 'Grayson Boxers', sourceUrl: 'https://www.graysonboxers.com/boxerpuppies', notes: 'Boxer puppies are 3000.00 USD, with a 500 USD deposit. Puppy price from Montgomery County, Texas. Applied only to Boxer listings under 12 months. Not a price for an adult Boxer.' },
  { speciesSlug: 'dog', breedSlug: 'poodle', price: '1950.00', asking: '1950.00', maxMonths: 8, unit: 'animal', sourceName: 'Family Affair Standard Poodles', sourceUrl: 'https://www.familyaffairstandards.com/litters/', notes: 'Page updated 1 November 2026: all standard poodle puppies are 1950 USD. This is a standard poodle puppy price, not a toy or miniature price, and it was applied only to poodle listings under 8 months.' },
  { speciesSlug: 'dog', breedSlug: 'french-bulldog', priceMin: '4000.00', priceMax: '10000.00', asking: '4000.00', maxMonths: 12, unit: 'animal', sourceName: 'Peerless French Bulldogs', sourceUrl: 'https://peerlessfrenchbulldogs.com/f-a-qs', notes: 'Pet puppies from 4000 USD. Breeding or show puppies up to 10000 USD. The sample asking price uses the published pet price and only listings under 12 months.' },
  { speciesSlug: 'silkie-chicken', price: '17.00', unit: 'animal', link: false, sourceName: 'Meyer Hatchery', sourceUrl: 'https://meyerhatchery.com/products/silkies', notes: 'Cuckoo silkie bantam day-old chicks, 17.00 USD. The listed silkies are 8 to 22 months old, so this day-old price was not used.', gap: 'Meyer Hatchery lists day-old silkie chicks at 17.00 USD. The listings are not day-old chicks, so that price was not applied.' },
  { speciesSlug: 'duck', priceMin: '9.22', priceMax: '22.29', unit: 'animal', link: false, sourceName: 'Meyer Hatchery', sourceUrl: 'https://meyerhatchery.com/products/pet-ducks', notes: 'Day-old ducklings. Hatchery choice 9.22 USD on https://meyerhatchery.com/products/hatchery-choice-day-old-ducklings. Pet breeds on this page run from Cayuga, Swedish, Rouen and mallard at 11.72 USD to Welsh Harlequin at 22.29 USD. Not an adult duck price.', gap: 'Only day-old duckling prices were found, from 9.22 to 22.29 USD. The listings are not day-old, so no asking price was taken from them.' },
  { speciesSlug: 'goose', priceMin: '29.62', priceMax: '52.15', unit: 'animal', link: false, sourceName: 'Meyer Hatchery', sourceUrl: 'https://meyerhatchery.com/products/goslings', notes: 'Day-old goslings. African and white Chinese 29.62 USD. Pilgrim and buff Toulouse 52.15 USD. Large dewlap Toulouse 163.39 USD and super African 274.63 USD are separate varieties and were not folded into this range. Not an adult goose price.', gap: 'Only day-old gosling prices were found. The listings are not day-old, so no asking price was taken from them.' },
  { speciesSlug: 'guinea-fowl', price: '7.50', unit: 'animal', link: false, sourceName: 'Meyer Hatchery', sourceUrl: 'https://meyerhatchery.com/products/game-birds-and-guinea-fowl', notes: 'Pearl guinea day-old keets, 7.50 USD, minimum order 6. Not an adult guinea fowl price.', gap: 'Meyer Hatchery lists day-old pearl guinea keets at 7.50 USD. The listings are not day-old, so that price was not applied.' },
  { speciesSlug: 'netherland-dwarf-rabbit', priceMin: '100.00', priceMax: '420.00', asking: '250.00', unit: 'animal', sourceName: "Amber's Flock Homestead", sourceUrl: 'https://www.ambersflockhomestead.com/currently-available/available-netherland-dwarf', notes: 'Crown of Embers, born 4 July 2026, 250 USD. Fiona, adult, 350 USD. Ducky 275 USD. Same day: Brambleberry Periwinkle 400 USD; Bae’s Magic Top Hat 140–420 USD; Royal Lop Willow 100, Ash 189, Luna 200. Asking price uses the 250 USD rabbit.' },
  { speciesSlug: 'dorper-sheep', priceMin: '380.00', priceMax: '420.00', unit: 'hundredweight', link: true, sourceName: 'USDA AMS', sourceUrl: 'https://www.ams.usda.gov/mnreports/ams_2081.pdf', observedOn: '2026-11-23', notes: 'Livestock weighted average report for 23 November 2026. Hair-breed slaughter lambs, Choice and Prime 2-3, 50 to 59 pounds, 380.00 to 420.00 USD per hundredweight. Dorper is a hair breed. This is not a per-head price and was not used as an asking price.' },
  { speciesSlug: 'pygmy-goat', priceMin: '350.00', priceMax: '365.00', unit: 'hundredweight', link: true, sourceName: 'USDA AMS', sourceUrl: 'https://www.ams.usda.gov/mnreports/ams_2081.pdf', observedOn: '2026-11-23', notes: 'Same report. Slaughter kids, Selection 1, 40 to 46 pounds, marked pygmies, 350.00 to 365.00 USD per hundredweight. This is not a per-head price and was not used as an asking price.' },
  { speciesSlug: 'dog', breedSlug: 'golden-retriever', priceMin: '1400.00', priceMax: '2500.00', asking: '1400.00', maxMonths: 12, unit: 'animal', sourceName: 'Big Lake Golden Retrievers', sourceUrl: 'https://biglakegoldens.com/puppy-pricing/', notes: '2026 and 2027 puppy price is 1400 USD with limited AKC registration. Full AKC registration, if approved, is 2500 USD. Deposit 400 USD. Puppy price, applied only under 12 months.' },
  { speciesSlug: 'dog', breedSlug: 'beagle', priceMin: '1750.00', priceMax: '2000.00', asking: '1750.00', maxMonths: 12, unit: 'animal', sourceName: 'Lane Rae Beagles', sourceUrl: 'https://www.laneraebeagles.com/purchasing', notes: 'Beagle puppies are currently 1750 to 2000 USD. Deposit 300 USD. The sample asking price uses 1750 USD and only listings under 12 months.' },
  { speciesSlug: 'dog', breedSlug: 'dachshund', priceMin: '1800.00', priceMax: '3500.00', unit: 'animal', link: true, maxMonths: 12, sourceName: 'Dachshund Dude Ranch', sourceUrl: 'https://dachshundduderanch.com/puppies.htm', notes: 'Miniature or tweenie dachshund puppies, expected 12 to 14 pounds, 1800 to 3500 USD with limited AKC registration. Jeremy and Parker were listed at 2100 USD. This is not a standard dachshund price.', gap: 'The sourced prices are for miniature or tweenie puppies, about 12 to 14 pounds. The listings do not record miniature or standard size, so the asking price was left unchanged.' },
  { speciesSlug: 'dog', breedSlug: 'border-collie', price: '2000.00', asking: '2000.00', maxMonths: 12, unit: 'animal', sourceName: 'JBK Border Collies', sourceUrl: 'https://www.jbkbordercollies.com/available-border-collie-puppies-texas', notes: 'Juno and Kelly puppies, born 3 August 2026, 2000 USD each. Joshua, Texas. Puppy price, applied only under 12 months.' },
  { speciesSlug: 'dog', breedSlug: 'shih-tzu', priceMin: '2500.00', priceMax: '3500.00', asking: '2500.00', maxMonths: 12, unit: 'animal', sourceName: "Lala's All Star Shih Tzu", sourceUrl: 'https://www.allstarshihtzu.com/adoption-process-pricing', notes: 'AKC Shih Tzu puppies typically 2500 to 3500 USD depending on size, color and lineage. Deposit 500 USD. Asking price uses 2500 USD for listings under 12 months.' },
  { speciesSlug: 'dog', breedSlug: 'labrador-retriever', priceMin: '2600.00', priceMax: '3000.00', asking: '2600.00', maxMonths: 12, unit: 'animal', sourceName: 'Preuss Labradors', sourceUrl: 'https://www.preusslabradors.com/puppies/', notes: 'Limited AKC registration puppies are 2600 to 3000 USD. Full registration is 3600 to 5000 USD and was not used. Deposit 500 USD. Applied only under 12 months.' },
  { speciesSlug: 'dog', breedSlug: 'german-shepherd', priceMin: '2500.00', priceMax: '3500.00', asking: '2500.00', maxMonths: 12, unit: 'animal', sourceName: 'Von der Haus Gill', sourceUrl: 'https://www.gillsgermanshepherds.com/puppies/puppy-pricing-and-deposit-info/', notes: '2026 puppy price is 2500 USD, either sex, with full AKC registration. Full DDR puppies are 3500 USD. Deposit 500 USD. Applied only under 12 months. Shipping is extra and was not included.' },
  { speciesSlug: 'siamese-cat', priceMin: '900.00', priceMax: '2000.00', asking: '1000.00', maxMonths: 12, unit: 'animal', sourceName: 'Sweet Siamese', sourceUrl: 'https://sweetsiamese.com/index.html', notes: 'Pet kittens are 1000 USD with a spay or neuter agreement. Breeding rights are 1500 USD. CFA registration on selected litters is 2000 USD. Kautz Cats lists a 12-week Siamese at 900 USD: https://kautzcats.com/kitten-prices. Asking price uses the 1000 USD pet price, only under 12 months.' },
  { speciesSlug: 'persian-cat', priceMin: '1000.00', priceMax: '1800.00', asking: '1000.00', maxMonths: 12, unit: 'animal', sourceName: 'Precious Persians', sourceUrl: 'https://www.preciouspersians.net/', notes: 'Stanton, Missouri. Oliver, shaded silver male born 8 July 2026, 1000 USD. Bisquit, white male born 26 July 2026, 1400 USD. Baron, shaded silver male born 17 September 2026, 1800 USD. CFA papers, no breeding rights. Deposit 200 USD. Applied only under 12 months.' },
  { speciesSlug: 'lovebird', price: '300.00', asking: '300.00', maxMonths: 12, unit: 'animal', sourceName: 'Parrots Paradise', sourceUrl: 'https://theavianexchange.com/listings/parrots-paradise-squawks-a-lot-aviary-peach-faced-lovebird-30f82', notes: 'Fully weaned turquoise pied peach-faced lovebird, female, hatched 23 July 2026, about 4 months old, 300 USD. Spokane Valley, Washington. Mini Macaws and More also listed weaning peach-faced lovebirds at 300 USD: https://www.birdbreeders.com/bird/228922/peach-face-lovebird. Applied to listings under 12 months.' },
  { speciesSlug: 'conure', priceMin: '329.99', priceMax: '799.99', unit: 'animal', link: false, sourceName: 'Golden Cockatoo', sourceUrl: 'https://goldencockatoo.com/pages/bird-collections/conures', notes: 'Green cheek conure 329.99 to 599.99 USD. Sun conure 699.99 to 799.99 USD. PetSmart lists a green cheek conure at 799.99 USD: https://www.petsmart.com/bird/live-birds/conure-parakeets-and-more/green-cheek-conure-22842.html. The listings do not name the conure species.', gap: 'Green cheek conures were 329.99–799.99 USD and sun conures 699.99–799.99 USD. The listings do not identify the conure species, so no asking price was copied.' },
  { speciesSlug: 'ferret', price: '200.00', asking: '200.00', unit: 'animal', sourceName: 'Adopt a Ferret', sourceUrl: 'https://adoptaferret.com/ferret-price/', observedOn: '2026-10-01', notes: 'Page updated October 2026. Their ferrets are 200 USD each, any color, sex or age. A bonded pair is 350 USD and was not used as a per-animal price. Middle Earth Ferretry lists 8–12 week standard kits at 525 USD, which was not applied to these older ferrets: https://www.middleearthferretry.net/planned-litters--prices-and-info.html' },
  { speciesSlug: 'albino-ferret', price: '200.00', asking: '200.00', unit: 'animal', sourceName: 'Adopt a Ferret', sourceUrl: 'https://adoptaferret.com/ferret-price/', observedOn: '2026-10-01', notes: 'Same page. Price is 200 USD per ferret regardless of color, including albino, and regardless of age. The 350 USD pair price was not used.' },
  { speciesSlug: 'sable-ferret', price: '200.00', asking: '200.00', unit: 'animal', sourceName: 'Adopt a Ferret', sourceUrl: 'https://adoptaferret.com/ferret-price/', observedOn: '2026-10-01', notes: 'Same page. Price is 200 USD per ferret regardless of color, including sable, and regardless of age. The 350 USD pair price was not used.' },
  { speciesSlug: 'arabian-horse', price: '4000.00', asking: '4000.00', maxMonths: 9, unit: 'animal', sourceName: 'DreamHorse', sourceUrl: 'https://www.dreamhorse.com/ad/2315302.html', notes: 'SSA Lionheart, chestnut Arabian colt foaled May 2026, advertised as a weanling, asking 4000 USD. Hayward, Wisconsin. Applied only to listings of 9 months or younger.' },
  { speciesSlug: 'canary', price: '149.99', asking: '149.99', unit: 'animal', sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/bird/live-birds/conure-parakeets-and-more/yellow-canary-15359.html', notes: 'Yellow canary, one bird, 149.99 USD. In-store only. The page describes a domestic canary that grows to about 5 inches.' },
  { speciesSlug: 'hedgehog', priceMin: '215.00', priceMax: '250.00', unit: 'animal', link: false, sourceName: "Millermeade Farm's Critter Connection", sourceUrl: 'https://www.critterconnection.cc/availablehh.php', notes: 'Babies born 3 to 13 September 2026. Cristelle, Aticus and Asterisk 215 USD. Acorn and Ariel 250 USD. Montpelier, Ohio. These are young babies, not 6 to 15 month hedgehogs.', gap: 'Millermeade lists babies born in September 2026 at 215 to 250 USD. Carolina Quillery lists pet-only females around 2 years old at 120 USD. The listings are 6 and 15 months old, so neither price was used.' },
  { speciesSlug: 'african-grey-parrot', priceMin: '2700.00', priceMax: '3000.00', asking: '2700.00', minMonths: 5, maxMonths: 8, unit: 'animal', sourceName: 'Legacy Birds US', sourceUrl: 'https://www.legacybirdsus.com/product/lilo-7-months-old-congo-african-grey-sweet-silly-and-seeking-her-soulmate/', notes: 'Lilo, female Congo African grey, 7 months old and fully weaned. Current price 2700 USD. The page also shows an original price of 3000 USD. The price includes a starter cage, four toys, three perches, two weeks of food and a health record. Applied to listings of 5 to 8 months. The page does not name a city.' },
  { speciesSlug: 'rex-rabbit', priceMin: '50.00', priceMax: '100.00', asking: '50.00', minMonths: 6, unit: 'animal', sourceName: 'Hidden Brook Acres', sourceUrl: 'https://hiddenbrookacres.com/rex-rabbits', notes: 'Wild Rose Rex, ARBA registered as W.R. Rabbitry, Rhode Island. Breeding-age pedigreed Rex: pet or breeding quality 50 USD, free of show disqualifications 100 USD. Asking price uses 50 USD for listings of 6 months or older. The 5-month listing was not given this breeding-age price.' },
  { speciesSlug: 'domestic-pigeon', priceMin: '30.00', priceMax: '130.00', asking: '80.00', unit: 'animal', sourceName: "Jamila's Ragdolls", sourceUrl: 'https://jamilasragdolls.com/pet-pigeons/', notes: 'Common racing homer pigeons are 80 USD tame and 30 USD untamed. Other colors are 100 to 130 USD tame. Deposit 20 USD. The 80 USD figure is the tame common-homer price. Listings are 5-month domestic pigeons. The page lists a 512 phone number and does not name the city.' },
  { speciesSlug: 'dog', breedSlug: 'german-shepherd', price: '3000.00', asking: '3000.00', minMonths: 18, maxMonths: 36, unit: 'animal', sourceName: 'Ally K9', sourceUrl: 'https://www.allyk9.com/available-adults.html', notes: 'Tess von Sonnenhugel, female, born 1 July 2024, 3000 USD, described as just above puppy price. Lee County, Illinois. Ember vom Eisenherz, born 31 July 2021, is 3900 USD full registration or 2500 USD limited and was not used. Applied from 18 to 36 months.' },
  { speciesSlug: 'dog', breedSlug: 'labrador-retriever', priceMin: '1200.00', priceMax: '1800.00', asking: '1200.00', minMonths: 18, maxMonths: 36, unit: 'animal', sourceName: 'MistyWoods Labradors', sourceUrl: 'https://www.mistywoodslabradors.com/adults-available-', notes: 'Alton, Missouri. Eclipse, fox-red male, 2 years old, 1200 USD if the buyer neuters him or 1600 USD if the breeder does. Jasmine, 3 years old, 1800 USD after cruciate surgery, was not used as the asking price. Lucy, 6 years old, 950 USD, was not used. Applied from 18 to 36 months.' },
  { speciesSlug: 'finch', price: '49.99', unit: 'animal', link: false, sourceName: 'PetSmart', sourceUrl: 'https://www.petsmart.com/bird/live-birds/conure-parakeets-and-more/zebra-finch-15360.html', notes: 'Zebra finch, one bird, 49.99 USD, in-store. The page labels the species as finch and also mentions society finches without a separate price.', gap: 'PetSmart lists one zebra finch at 49.99 USD. The listings are not identified as zebra finches, so that price was not applied. Petco publishes a pair price of 20–100 USD, which is not a single-bird price.' },
  { speciesSlug: 'sugar-glider', price: '100.00', unit: 'animal', link: false, sourceName: 'Glider Pets', sourceUrl: 'https://www.gliderpets.com/index.php?main_page=index&cPath=96', notes: 'Billy, adult male standard gray born 22 May 2019, 100 USD. Willy, adult male white face blonde born 3 September 2019, 100 USD. These are older breeding-stock adults.', gap: 'Glider Pets lists adult gliders born in 2019 at 100 USD. The listings are 6 and 16 months old, so that older-adult price was not used.' },
  { speciesSlug: 'hedgehog', price: '120.00', unit: 'animal', link: false, sourceName: 'Carolina Quillery', sourceUrl: 'https://www.carolinaquillery.com/product-page/adult-female', notes: 'Adult female, general age around 2 years, pet home only, 120 USD. Northeastern North Carolina. Includes starter kibble, a carrier and an information packet. No warranty on adults.', gap: 'Carolina Quillery lists females around 2 years old at 120 USD. Millermeade lists September 2026 babies at 215 to 250 USD. The listings are 6 and 15 months old, so neither price was used.' },
  { speciesSlug: 'boer-goat', priceMin: '600.00', priceMax: '800.00', asking: '600.00', maxMonths: 12, unit: 'animal', sourceName: 'The Goat Circus', sourceUrl: 'https://thegoatcircus.com/available-goat-kids-1', notes: 'Hollister, California. Bourbon, registered 86.75 percent Boer buckling born 20 March 2026, 600 USD. Rhythm and Sonnet, purebred Boer doelings born 4 April 2026, 800 USD each. Half Nigerian crosses at 400 USD and wethers at 300 USD were not used. Deposit 100 USD. Applied to Boer listings of 12 months or younger.' },
  { speciesSlug: 'quail', priceMin: '5.50', priceMax: '6.00', asking: '6.00', minMonths: 2, unit: 'animal', sourceName: 'BRM Gamebirds', sourceUrl: 'https://www.brmgamebirds.com/coturnix-quail/', notes: 'East Central Iowa. Mature Coturnix quail, straight run, 6.00 USD each for 1 to 25 birds, 5.75 USD for 26 to 99, and 5.50 USD for 100 or more. Deposit 2 USD per bird. Farm pickup. Day-old chicks at 2.50 USD were not used. Listings are 7 to 9 months old, so the mature-bird price applies.' },
  { speciesSlug: 'degu', priceMin: '39.99', priceMax: '89.99', asking: '69.99', unit: 'animal', sourceName: 'Garden State Pet Center', sourceUrl: 'https://www.gardenstatepetcenter.com/products/brown-degu', notes: 'Brown degu, one animal, 69.99 USD. Audubon, New Jersey. The page does not state age. Cat’s Critters in Norman, Oklahoma lists degus at 39.99 to 89.99 USD: https://www.wearecatscritters.com/ourmammals. That page also does not state age.' },
  { speciesSlug: 'chicken', skipBreeds: ['bantam'], priceMin: '18.22', priceMax: '21.22', asking: '18.22', maxMonths: 6, matchKind: 'life_stage', unit: 'animal', sourceName: 'Meyer Hatchery', sourceUrl: 'https://meyerhatchery.com/products/hatchery-choice-started-chickens', notes: 'Hatchery Choice started chickens, any standard breed and no bantams, currently 18.22 USD. The page also shows a previous price of 21.22 USD. The birds are about 16 to 20 weeks old. Polk, Ohio. Pickup or overnight shipping; shipping is not included. This is a started-juvenile life-stage price, not an exact age match. Applied only to non-bantam chicken listings of 6 months or younger.' },
  { speciesSlug: 'chicken', breedSlug: 'hybrid-layer', price: '46.00', asking: '46.00', maxMonths: 6, matchKind: 'life_stage', unit: 'animal', sourceName: 'Cackle Hatchery', sourceUrl: 'https://www.cacklehatchery.com/product/cinnamon-queen-started-pullet/', notes: 'Cinnamon Queen started pullet, a hybrid brown-egg layer, 46.00 USD each for a 15 to 22 week old female. Maximum two birds. Shipping is separate: 231 USD for one bird and 276 USD for two, and was not added to the animal price. Lebanon, Missouri. Life-stage price for a started pullet, applied to the hybrid-layer listing at 6 months.' },
  { speciesSlug: 'shetland-pony', price: '3500.00', asking: '3500.00', maxMonths: 10, matchKind: 'life_stage', unit: 'animal', sourceName: 'DreamHorse', sourceUrl: 'https://www.dreamhorse.com/ad/2316529.html', notes: 'OYY Love Me Tender, black American Shetland colt foaled May 2026, ASPC registered, available at weaning, 3500 USD. Springfield, Vermont. Weanling life-stage price, applied to Shetland listings of 10 months or younger.' },
  { speciesSlug: 'shetland-pony', price: '6498.00', asking: '6498.00', minMonths: 16, maxMonths: 30, matchKind: 'life_stage', unit: 'animal', sourceName: 'DreamHorse', sourceUrl: 'https://www.dreamhorse.com/ad/2320375.html', notes: 'Boss Baby, bay Shetland gelding foaled in 2024 and described as a 2-year-old, 11 hands, 6498 USD and negotiable. Rides and drives. Stafford, Virginia. Young-horse life-stage price, not an exact age match for a 19-month pony. Applied from 16 to 30 months.' },
  { speciesSlug: 'alpaca', price: '2000.00', asking: '2000.00', maxMonths: 12, matchKind: 'life_stage', unit: 'animal', sourceName: 'New Groove Alpacas', sourceUrl: 'https://www.newgroovealpacas.com/animal/3970629/new-grooves-dancing-thru-life', notes: 'New Groove’s Dancing Thru Life, huacaya cria male born 18 June 2026, 2000 USD. Middletown, Delaware. The page says the price increases after weaning in January 2027. Cria life-stage price, applied to alpaca listings of 12 months or younger. The 22-month listings were not given this cria price. Updated 31 August 2026.' },
  { speciesSlug: 'crested-gecko', price: '125.00', asking: '125.00', minMonths: 12, matchKind: 'life_stage', unit: 'animal', sourceName: 'Olympian Exotics', sourceUrl: 'https://www.morphmarket.com/us/c/reptiles/lizards/crested-geckos/4249548', notes: 'Harlequin crested gecko, adult male, 40 grams, born 2023, 125 USD. Brooksville, Florida. Shipping is 75 to 85 USD and was not included. This is an adult life-stage price, not an exact match for an 18-month gecko. Applied to listings of 12 months or older.' },
  { speciesSlug: 'duck', price: '75.00', asking: '75.00', minMonths: 6, matchKind: 'life_stage', unit: 'animal', sourceName: 'Harr Family Farms', sourceUrl: 'https://harrfamilyfarms.com/hatchery/', notes: 'Adult ducks at Soulard Farmers Market, St. Louis: White Pekin 75 USD each and Rouen 75 USD each. Local pickup. The page does not give an age in months. Listings are not identified as Pekin or Rouen. This is an adult-duck life-stage price, applied from 6 months because both advertised adult breeds are the same price. Day-old duckling prices were not used.' },
  { speciesSlug: 'goose', price: '150.00', asking: '150.00', minMonths: 6, matchKind: 'life_stage', unit: 'animal', sourceName: 'Harr Family Farms', sourceUrl: 'https://harrfamilyfarms.com/hatchery/', notes: 'Adult geese at the same St. Louis market: White Embden 150 USD each and White Chinese 150 USD each. Local pickup. Listings are not identified as Embden or Chinese. This is an adult-goose life-stage price, applied from 6 months. Day-old gosling prices were not used.' },
];

function cents(value) {
  return String(Math.round(Number(value) * 100));
}

async function main() {
  let inserted = 0;
  for (const quote of QUOTES) {
    const species = await query('SELECT id FROM animal_species WHERE slug = ?', [quote.speciesSlug]);
    if (!species.length) throw new Error(`Unknown species ${quote.speciesSlug}`);
    let breedId = null;
    if (quote.breedSlug) {
      const breeds = await query('SELECT id FROM animal_breeds WHERE species_id = ? AND slug = ?', [species[0].id, quote.breedSlug]);
      if (!breeds.length) throw new Error(`Unknown breed ${quote.breedSlug}`);
      breedId = breeds[0].id;
    }
    const existing = await query(
      'SELECT id FROM market_quotations WHERE species_id = ? AND source_url = ? AND (breed_id <=> ?)',
      [species[0].id, quote.sourceUrl, breedId],
    );
    if (existing.length) {
      quote.quoteId = existing[0].id;
      continue;
    }
    const created = await market.create({
      speciesSlug: quote.speciesSlug,
      breedSlug: quote.breedSlug,
      countryCode: quote.countryCode || 'US',
      currency: quote.currency || 'USD',
      matchKind: quote.matchKind || 'exact',
      unit: quote.unit,
      price: quote.price,
      priceMin: quote.priceMin,
      priceMax: quote.priceMax,
      sourceName: quote.sourceName,
      sourceUrl: quote.sourceUrl,
      observedOn: quote.observedOn || '2026-12-06',
      notes: quote.notes,
    });
    quote.quoteId = created.id;
    inserted += 1;
  }

  await query(
    `UPDATE animal_listings l
     JOIN animal_records a ON a.id = l.animal_record_id
     JOIN animal_species s ON s.id = a.species_id
     JOIN market_quotations q ON q.id = l.market_quote_id
     SET l.market_quote_id = NULL
     WHERE s.slug = 'chicken' AND q.notes LIKE 'Day-old%'`,
  );
  const chicken = await query("SELECT id FROM animal_species WHERE slug = 'chicken'");
  await query(
    `INSERT INTO market_quotation_gaps (species_id, country_code, reason, checked_on)
     VALUES (?, 'US', ?, '2026-12-06')
     ON DUPLICATE KEY UPDATE reason = VALUES(reason), checked_on = VALUES(checked_on)`,
    [chicken[0].id, 'Meyer Hatchery lists day-old chicks at 3.57–5.13 USD. These listings are 5–23 months old, so that price was not used as their market reference or asking price.'],
  );

  let linked = 0;
  let repriced = 0;
  for (const quote of QUOTES) {
    if (quote.link === false) {
      const species = await query('SELECT id FROM animal_species WHERE slug = ?', [quote.speciesSlug]);
      if (quote.gap) {
        await query(
          `INSERT INTO market_quotation_gaps (species_id, country_code, reason, checked_on)
           VALUES (?, 'US', ?, '2026-12-06')
           ON DUPLICATE KEY UPDATE reason = VALUES(reason), checked_on = VALUES(checked_on)`,
          [species[0].id, quote.gap],
        );
      }
      continue;
    }
    const rows = await query(
      `SELECT l.id, TIMESTAMPDIFF(MONTH, a.date_of_birth, CURDATE()) AS months
       FROM animal_listings l
       JOIN animal_records a ON a.id = l.animal_record_id
       JOIN animal_species s ON s.id = a.species_id
       LEFT JOIN animal_breeds b ON b.id = a.breed_id
       WHERE l.catalogue_media_id IS NOT NULL AND l.status = 'published'
         AND s.slug = ? AND l.country_code = 'US'
         AND (? IS NULL OR b.slug = ?)
         ${quote.skipBreeds && quote.skipBreeds.length ? `AND (b.slug IS NULL OR b.slug NOT IN (${quote.skipBreeds.map(() => '?').join(',')}))` : ''}`,
      [quote.speciesSlug, quote.breedSlug || null, quote.breedSlug || null, ...(quote.skipBreeds || [])],
    );
    const bands = quote.askingByAge || [{ minMonths: quote.minMonths, maxMonths: quote.maxMonths, asking: quote.asking }];
    for (const row of rows) {
      const months = Number(row.months);
      const band = bands.find((item) => item.asking && (item.minMonths == null || months >= item.minMonths) && (item.maxMonths == null || months <= item.maxMonths));
      const ageFits = (quote.minMonths == null || months >= quote.minMonths) && (quote.maxMonths == null || months <= quote.maxMonths);
      if (quote.asking || quote.askingByAge) {
        if (!band) continue;
        await query('UPDATE animal_listings SET market_quote_id = ?, price_minor = ?, price_basis = \'platform_asking\' WHERE id = ?', [quote.quoteId, cents(band.asking), row.id]);
        linked += 1;
        repriced += 1;
      } else if (ageFits) {
        await query('UPDATE animal_listings SET market_quote_id = ? WHERE id = ?', [quote.quoteId, row.id]);
        linked += 1;
      }
    }
    const species = await query('SELECT id FROM animal_species WHERE slug = ?', [quote.speciesSlug]);
    const attached = await query(
      `SELECT COUNT(*) AS total FROM animal_listings l
       JOIN animal_records a ON a.id = l.animal_record_id
       WHERE a.species_id = ? AND l.market_quote_id IS NOT NULL`,
      [species[0].id],
    );
    if (Number(attached[0].total) > 0 && !quote.gap) {
      await query('DELETE FROM market_quotation_gaps WHERE species_id = ? AND country_code = ?', [species[0].id, 'US']);
    } else if (quote.gap) {
      await query(
        `INSERT INTO market_quotation_gaps (species_id, country_code, reason, checked_on)
         VALUES (?, 'US', ?, '2026-12-06')
         ON DUPLICATE KEY UPDATE reason = VALUES(reason), checked_on = VALUES(checked_on)`,
        [species[0].id, quote.gap],
      );
    }
  }

  const spread = await applySamplePriceSpread(query);

  const totals = await query(
    `SELECT
       (SELECT COUNT(*) FROM market_quotations) quotations,
       (SELECT COUNT(*) FROM animal_listings WHERE market_quote_id IS NOT NULL) quoted_listings,
       (SELECT COUNT(*) FROM animal_listings WHERE status = 'published' AND catalogue_media_id IS NOT NULL AND market_quote_id IS NULL) unquoted_listings,
       (SELECT COUNT(*) FROM market_quotation_gaps) gaps,
       (SELECT COUNT(*) FROM animal_listings WHERE status = 'published' AND catalogue_media_id IS NOT NULL) sample_listings`,
  );
  console.log(JSON.stringify({ inserted, linked, repriced, spread, totals: totals[0] }, null, 2));
  await pool.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
