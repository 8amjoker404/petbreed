const {query,exec,withTransaction,pool}=require('../src/config/db');
const {env}=require('../src/config/env');
const {uuid}=require('../src/utils/cryptoBox');
const bases={dogs:'dog',cats:'cat',rabbits:'rabbit',birds:'budgerigar','guinea-pigs':'guinea-pig',ferrets:'ferret',hamsters:'syrian-hamster','freshwater-fish':'freshwater-community-fish','marine-fish':'clownfish',horses:'horse',ponies:'horse',goats:'goat',sheep:'sheep',cattle:'cattle',poultry:'chicken'};
const equipment={
 dogs:[['carrier','Travel restraint','transport',4500],['clean','Waste bags','hygiene',900]],
 cats:[['water','Water bowl','feeding',1200],['bed','Resting bed','bedding',2900]],
 rabbits:[['hay','Hay feeder','feeding',1800],['hide','Shelter and hide','enclosures',3500]],
 birds:[['perch','Perch set','enclosures',2200],['enrichment','Foraging equipment','toys',1800]],
 'freshwater-fish':[['filter','Filtration equipment','aquariums',4800],['test','Water testing kit','aquariums',2800],['condition','Water preparation equipment','aquariums',1900]],
 'marine-fish':[['filter','Marine filtration equipment','aquariums',8500],['test','Marine water testing kit','aquariums',4200],['salinity','Salinity measuring equipment','aquariums',3200]],
 reptiles:[['monitor','Temperature and humidity monitor','terrariums',2400],['hide','Shelter and hide','terrariums',2200]],
 'small-mammals':[['hide','Shelter and hide','enclosures',1900],['clean','Enclosure cleaning equipment','hygiene',1500]],
 hamsters:[['hide','Shelter and hide','enclosures',1900],['bedding','Suitable bedding','bedding',1700]],
 'guinea-pigs':[['hide','Shelter and hide','enclosures',2600],['hay','Hay feeder','feeding',1800]],
 ferrets:[['bed','Resting shelter','bedding',2600],['clean','Cleaning equipment','hygiene',1500]],
 horses:[['groom','Grooming equipment','equestrian',4500],['water','Water equipment','farm',6000]],
 ponies:[['groom','Grooming equipment','equestrian',4500],['water','Water equipment','farm',6000]],
 poultry:[['feeder','Poultry feeder','farm',2500],['clean','Cleaning equipment','hygiene',2200]]
};
const prices={food:2500,feeding:1800,bedding:2800,enclosures:9500,aquariums:12000,terrariums:11000,grooming:2400,hygiene:1800,collars:2800,toys:1600,transport:4900,identification:1200,farm:8500,equestrian:6500};
async function main(){
 if(env.isProduction||env.paymentMode!=='sandbox')throw Error('Sandbox catalogue only');
 const species=await query("SELECT s.id,s.slug,s.common_name,s.care_summary,s.housing_summary,c.slug category FROM animal_species s JOIN animal_categories c ON c.id=s.category_id WHERE s.commerce_status='permitted'");
 await withTransaction(async c=>{
 const [org]=await exec(c,"SELECT id,country_code,city FROM organizations WHERE slug='petlov'");
 let [wh]=await exec(c,"SELECT id FROM warehouses WHERE organization_id=? AND name='Sample care supplies'",[org.id]);
 if(!wh)wh={id:(await exec(c,"INSERT INTO warehouses(organization_id,name,country_code,city) VALUES (?,'Sample care supplies',?,?)",[org.id,org.country_code,org.city])).insertId};
 const cats=await exec(c,'SELECT id,slug FROM product_categories');const cat=new Map(cats.map(r=>[r.slug,r.id]));
 for(const sp of species){
 let rules=await exec(c,'SELECT * FROM care_requirements WHERE species_id=? AND is_active=1',[sp.id]);
 if(!rules.length){
 const base=bases[sp.category];
 // Copy only applicable general equipment roles; descriptions require species-specific sizing/diet.
 const source=base?await exec(c,"SELECT r.* FROM care_requirements r JOIN animal_species s ON s.id=r.species_id WHERE s.slug=? AND r.is_active=1 AND r.breed_id IS NULL AND r.product_category_id IS NOT NULL",[base]):[];
 const defaults=source.length?source.map(r=>[r.code,r.title,r.tier,r.product_category_id]):[['food','Species-appropriate food','essential',cat.get('food')],['housing','Suitable habitat or shelter','essential',cat.get('enclosures')],['water','Water provision','essential',cat.get('feeding')]];
 for(const [code,title,tier,categoryId] of defaults)await exec(c,'INSERT INTO care_requirements(species_id,code,title,tier,description,product_category_id,evidence_required,blocks_handover) VALUES (?,?,?,?,?,?,0,?)',[sp.id,code,title,tier,'Select equipment appropriate to the individual '+sp.common_name+' and its care needs. '+(code==='housing'?sp.housing_summary||'':sp.care_summary||''),categoryId,tier==='essential'?1:0]);
 }
 for(const [code,title,category,price] of equipment[sp.category]||[['clean','Cleaning equipment','hygiene',1800]]){
 const [exists]=await exec(c,'SELECT id FROM care_requirements WHERE species_id=? AND code=?',[sp.id,code]);
 if(!exists)await exec(c,"INSERT INTO care_requirements(species_id,code,title,tier,description,product_category_id) VALUES (?,?,?,'recommended',?,?)",[sp.id,code,title,'Choose the appropriate specification for this animal and its habitat.',cat.get(category)]);
 }
 rules=await exec(c,'SELECT r.*,pc.slug category FROM care_requirements r JOIN product_categories pc ON pc.id=r.product_category_id WHERE r.species_id=? AND r.is_active=1',[sp.id]);
 for(const r of rules){
 const slug='sample-care-'+sp.slug+'-'+r.id;let [p]=await exec(c,'SELECT id FROM products WHERE slug=?',[slug]);
 if(!p){
 const name=sp.common_name+' · '+r.title;
 p={id:(await exec(c,"INSERT INTO products(public_id,slug,organization_id,category_id,name,description,status,currency_code,shipping_required,is_sample) VALUES (?,?,?,?,?,?,'published','USD',1,1)",[uuid(),slug,org.id,r.product_category_id,name,'Demonstration supply listing for '+sp.common_name+'. '+r.description+' Exact dimensions, formulation and supplier stock must be confirmed before any real purchase.'])).insertId};
 const v=await exec(c,"INSERT INTO product_variants(product_id,sku,name,price_minor) VALUES (?,?,?,?)",[p.id,'CARE-SAMPLE-'+r.id,'Sample configuration',prices[r.category]||2500]);
 await exec(c,'INSERT INTO inventory(variant_id,warehouse_id,quantity,reserved) VALUES (?,?,100,0)',[v.insertId,wh.id]);
 }
 await exec(c,'INSERT IGNORE INTO product_species_compatibility(product_id,species_id) VALUES (?,?)',[p.id,sp.id]);
 await exec(c,'INSERT IGNORE INTO care_requirement_products(requirement_id,product_id) VALUES (?,?)',[r.id,p.id]);
 }
 }
 });
 console.log(await query("SELECT COUNT(*) products,COUNT(DISTINCT c.species_id) species FROM products p JOIN product_species_compatibility c ON c.product_id=p.id WHERE p.is_sample=1"));
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
