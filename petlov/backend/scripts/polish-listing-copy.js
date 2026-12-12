const fs=require('fs'),path=require('path');
const {query,exec,withTransaction,pool}=require('../src/config/db');
const copy={
'aquarium-filter-sponge':'Open-cell foam for aquarium filtration. Use as replacement media in a compatible filter.',
'backyard-chicken-coop':'Timber chicken house with a covered shelter and attached wire run.',
'bolster-dog-bed':'A cushioned fabric dog bed with raised sides for resting and lounging indoors.',
'carpeted-cat-tree':'A multi-level carpeted climbing and scratching structure for indoor cats.',
'ceramic-dog-bowl':'A ceramic bowl for serving your dog’s meals or water.',
'ceramic-heat-emitter':'Screw-base ceramic heating element for suitable reptile habitats. Provides heat without visible light.',
'chinchilla-dust-bath':'A bathing container for offering chinchillas suitable bathing dust.',
'concrete-livestock-water-trough':'Cast-concrete drinking trough for accessible livestock watering points.',
'covered-cat-litter-tray':'Covered litter tray for a sheltered indoor toileting area.',
'covered-cattle-feeder':'Steel cattle feeding station with an overhead corrugated shelter.',
'covered-horse-saddle':'Textile-covered saddle with stirrup. Reference image depicts a museum example; riding suitability requires professional assessment.',
'cuttlebone':'Natural cuttlebone for compatible companion birds; supplemental calcium source.',
'dried-mealworms':'Dried mealworm larvae for compatible insect-eating animals. Supplemental feed only.',
'eheim-classic-canister-filter':'External canister filter for circulating water through compatible aquarium filter media.',
'fleece-ferret-hammock':'Soft hanging fleece sling for a resting area inside a secure ferret enclosure.',
'fluval-fx6-canister-filter':'Fluval FX6 external canister filter for aquarium water circulation and filtration.',
'gex-aquarium-air-pump':'GEX aquarium air pump for use with compatible airline tubing and aeration accessories.',
'glass-rodent-enclosure':'Glass-sided small-animal enclosure for a suitably sized, ventilated habitat.',
'horse-grooming-tools':'Equestrian grooming tools for everyday coat and body care.',
'large-wire-parakeet-cage':'Wire bird enclosure with a base tray. Confirm flight space and bar spacing for the intended bird.',
'leather-saddle-pad':'Saddle pad for use beneath compatible equestrian tack.',
'mealworms':'Live mealworm larvae for suitable insect-eating animals. Not a complete diet.',
'mesh-dog-harness':'Mesh walking harness for dogs, designed for use with a compatible lead.',
'open-plastic-litter-tray':'Open plastic litter tray with easy access for cats.',
'parrot-seed-mix':'Loose seed and nut mixture for compatible parrots. Use as part of a balanced diet.',
'plastic-field-water-trough':'Plastic outdoor drinking trough with a water supply pipe.',
'plastic-pet-travel-crate':'Moulded plastic travel crate with metal door for appropriately sized pets.',
'printed-plastic-cat-bowls':'Two shallow printed plastic bowls for everyday cat feeding and watering.',
'pvc-chicken-feeder':'PVC tube-style dry-feed dispenser for chickens.',
'raised-guinea-pig-hutch':'Raised timber hutch with wire front and solid shelter door.',
'round-bale-feeder-ring':'Metal ring feeder with overhead cover for dispensing suitable round-bale forage.',
'round-hay-bales':'Round bales of dried forage for appropriate grazing livestock.',
'royal-canin-siamese-kibble':'Royal Canin Siamese Adult dry food for Siamese cats aged over 12 months.',
'rumewite-energy-block':'Rumewite high-energy supplementary feed block for cattle and sheep, labelled 22.5 kg.',
'seed-bell':'Pressed seed cake with a hanger for compatible small birds. Supplemental feed.',
'sipper-water-bottle':'Plastic drinking bottle with a metal sipper tube for compatible small pets.',
'small-wire-parakeet-cage':'Compact wire bird enclosure with plastic base. Not a substitute for adequate flight space.',
'solid-wooden-running-wheel':'Solid-surface wooden exercise wheel, 33 cm diameter according to the source identification.',
'stainless-steel-feeding-bowl':'A stainless steel bowl for everyday food and water service. Simple to rinse and clean after meals.',
'striped-nylon-dog-lead':'Striped nylon walking lead with a metal snap hook for compatible collars and harnesses.',
'submersible-aquarium-heater':'Glass-tube aquarium heater with suction cups and power lead. Match wattage to tank requirements before use.',
'timothy-hay':'Bagged dried timothy grass hay for suitable forage-eating small animals.',
'v-dog-vegetarian-kibble':'V-dog adult vegetarian dry dog food, crunchy nuggets.',
'wooden-dandy-brushes':'Two wooden-backed grooming brushes for everyday horse and pony coat care.',
'wooden-guinea-pig-hutch':'Timber hutch with mesh windows and an attached run for guinea pigs.',
'wooden-pigeon-loft':'Timber pigeon loft with shingle roof and landing boards.',
'wooden-poultry-nest-boxes':'Timber nest-box bank for laying chickens.',
'wooden-rabbit-hutch':'Timber rabbit shelter with a wire-mesh front. Requires additional suitable exercise space.'
};
const clean=v=>v==null?null:v.replace(/, as shown\b/gi,'').replace(/\bIncluded items, photographed together\.?/gi,'').replace(/\bThe photograph shows the included items together\. It is not manufacturer packaging\. /gi,'').replace(/\bA kit does not meet every welfare need of a particular animal\./gi,'').trim()||null;
async function main(){
const products=await query("SELECT * FROM products WHERE status='published' AND is_sample=1");
const backup=path.resolve(__dirname,'../../backups/listing-copy-'+Date.now()+'.json');fs.mkdirSync(path.dirname(backup),{recursive:true});fs.writeFileSync(backup,JSON.stringify(products));
await withTransaction(async c=>{
for(const p of products){
let desc=copy[p.slug];
if(p.is_kit){const items=await exec(c,'SELECT cp.name,k.quantity FROM product_variants v JOIN product_kit_components k ON k.kit_variant_id=v.id JOIN product_variants cv ON cv.id=k.component_variant_id JOIN products cp ON cp.id=cv.product_id WHERE v.product_id=?',[p.id]);desc='A coordinated care bundle with '+items.map(x=>x.name.toLowerCase()+(Number(x.quantity)>1?' × '+x.quantity:'')).join(', ')+'.';}
if(p.slug.startsWith('nutrition-')){const pack=p.package_contents&&!/not recorded/i.test(p.package_contents)?' · '+p.package_contents:'';desc=p.name+pack+'. '+(p.usage_note||'Follow the feeding instructions on the package.');}
if(!desc)throw Error('Missing editorial copy '+p.slug);
let usage=clean(p.usage_note);
if(p.slug==='stainless-steel-feeding-bowl')usage='Wash after meals, rinse thoroughly and refresh drinking water regularly. Check the bowl’s size and capacity before selecting it.';
if(p.slug==='bolster-dog-bed')usage='Choose a bed large enough for your dog to stretch out comfortably. Follow the fabric care label when cleaning.';
if(p.slug.startsWith('nutrition-'))usage='Store and serve according to the package instructions. Check the formula and portion size for your animal.';
await exec(c,'UPDATE products SET description=?,materials_text=?,package_contents=?,age_size_note=?,usage_note=? WHERE id=?',[desc,clean(p.materials_text),clean(p.package_contents),clean(p.age_size_note),usage,p.id]);
}
});
console.log('Rewritten',products.length,'published supply descriptions; backup saved');
console.log(await query("SELECT COUNT(*) n FROM animal_listings WHERE status='published' AND (description REGEXP 'demonstration|sandbox|sample listing' OR summary REGEXP 'demonstration|sandbox|sample listing')"));
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
