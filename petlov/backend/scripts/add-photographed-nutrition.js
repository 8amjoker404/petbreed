const fs=require('fs'),path=require('path');
const {query,exec,withTransaction,pool}=require('../src/config/db');
const {env}=require('../src/config/env');const {uuid}=require('../src/utils/cryptoBox');
const root=path.resolve(__dirname,'../../frontend/public/media/supplies');
const source=JSON.parse(fs.readFileSync(path.join(root,'review/openpetfood/index.json')));
const DOG='dogs',CAT='cats',RAB='rabbits',HOR=['horses','ponies'];
// Visually inspected front packaging; exact selected SKU only. Prices are sandbox asking prices.
const rows=[
[4,'Royal Canin Mini Adult 8+','food', ['beagle','dachshund','shih-tzu'], 2599,'mara-ellison','Small adult dogs aged 8 years and older; check adult weight on package.'],
[7,'ACANA Puppy & Junior Heritage','food',DOG,7499,'mara-ellison','Puppies and juniors only; verify breed-size suitability and feeding instructions.'],
[8,'Real Nature Wilderness Adult','food',DOG,3499,'mara-ellison','Adult dogs only.'],
[11,'ORIJEN Regional Red dog food','food',DOG,9999,'north-end-pet-supply','Confirm life stage on current package.'],
[12,'Mila’s World game & poultry chunks in gravy','food',CAT,199,'lena-moreau','Check label for complete or complementary feeding status.'],
[13,'Mila’s World adult chicken breast gourmet soup','treats',CAT,249,'lena-moreau','Complementary adult cat food; not a complete diet.'],
[14,'ORIJEN Cat & Kitten','food',CAT,6799,'north-end-pet-supply','Check current package for life-stage suitability.'],
[16,'Friskies chicken dinner pâté','food',CAT,149,'lena-moreau','Check feeding directions and life stage.'],
[17,'Friskies ocean whitefish & tuna dinner pâté','food',CAT,149,'lena-moreau','Check feeding directions and life stage.'],
[18,'Mila’s World adult liver, beef & tomato mousse','food',CAT,149,'lena-moreau','Adult cats; check label for complete or complementary status.'],
[19,'Amazon dry cat food','food',CAT,1699,'north-end-pet-supply','Check the exact formula and life stage on the label.'],
[20,'Kitekat poultry selection wet cat food','food',CAT,999,'lena-moreau','Adult cats; check package feeding instructions.'],
[21,'Ultima dry cat food','food',CAT,1299,'lena-moreau','Check specific formula and age before use.'],
[22,'Hello My Cat selection in jelly','food',CAT,999,'lena-moreau','Check package for appropriate life stage.'],
[23,'ProLife red mullet cat fish sticks','treats',CAT,299,'lena-moreau','Complementary snack, not a complete diet.'],
[25,'Lafeber Sunny Orchard Nutri-Berries small birds','food',['budgerigar','cockatiel','lovebird','conure'],1299,'helen-cho','Use only for the birds named on the package.'],
[26,'Lafeber Sunny Orchard Nutri-Berries parrot','food',['african-grey-parrot'],1399,'helen-cho','Check parrot feeding instructions and veterinary nutrition advice.'],
[27,'Harrison’s High Potency Fine','food',['budgerigar','cockatiel','lovebird','conure'],1499,'helen-cho','High-potency formulation; follow manufacturer transition and feeding advice.'],
[30,'Roudybush low-fat maintenance pellets','food',['budgerigar','cockatiel','lovebird','conure'],2499,'helen-cho','Confirm pellet size and suitability with avian veterinarian.'],
[32,'Lafeber Fruit Delight Avi-Cakes','food',['budgerigar','cockatiel','lovebird','conure'],1199,'helen-cho','Check size and feeding instructions on package.'],
[33,'Lafeber Tropical Fruit Nutri-Berries cockatiel','food',['cockatiel'],1299,'helen-cho','Cockatiel formulation.'],
[35,'Allegri Canarini Mix','food',['canary'],899,'helen-cho','Canary seed mix; not necessarily a complete diet.'],
[36,'Sera Viformo Nature tablets','food',['corydoras'],899,'benito-alvarez','Sinking tablets for compatible bottom-feeding fish.'],
[38,'TetraMin Crisps','food',['guppy','molly','platy','neon-tetra','angelfish','freshwater-community-fish'],1199,'benito-alvarez','Tropical freshwater fish; confirm mouth size and diet.'],
[39,'Tetra Wafer Mix','food',['corydoras'],999,'benito-alvarez','Sinking wafers; confirm diet and size.'],
[41,'JBL ProNovo Betta Insect','food',['betta'],899,'benito-alvarez','Betta formulation.'],
[43,'TetraBits tropical granules','food',['angelfish','freshwater-community-fish'],1399,'benito-alvarez','Check granule size and specific fish diet.'],
[44,'Vitakraft rabbit vegetable and berry Kräcker','treats',RAB,499,'jonah-hale','Occasional treat, not a staple diet.'],
[46,'Herbal hay with birch & cornflower','food',[RAB,'guinea-pigs','chinchilla'],899,'jonah-hale','Forage; verify plant ingredients and suitability for individual animal.'],
[47,'Vitakraft woodland berry rabbit Kräcker','treats',RAB,399,'jonah-hale','Occasional treat only.'],
[48,'Vitakraft carrot drops','treats',RAB,349,'jonah-hale','Occasional treat only; not a staple diet.'],
[49,'Versele-Laga Nature Original rabbit food','food',RAB,1499,'jonah-hale','Check formulation on package; hay remains essential.'],
[50,'MultiFit packaged hay','food',[RAB,'guinea-pigs','chinchilla'],699,'jonah-hale','Grass hay; check quality and ingredients.'],
[53,'Riga X’Perf Digest+ rabbit feed','food',RAB,899,'jonah-hale','Follow label and ensure adequate hay.'],
[54,'Blijkie adult white feeder mice','food',['corn-snake'],1499,'samir-haddad','Frozen feeder mice only; verify prey size, frozen handling, and snake size.'],
[55,'Fouganza horse treats','treats',HOR,1599,'patrick-reilly','Occasional horse or pony treats.'],
[56,'Fouganza red-fruit puffed horse treats','treats',HOR,499,'patrick-reilly','Occasional horse or pony treats.'],
[57,'Versele-Laga Nature Degu','food',['degu'],999,'ruth-okonkwo','Degu food; follow package directions and avoid excess sugars.']
];
async function main(){
if(env.isProduction||env.paymentMode!=='sandbox')throw Error('Sandbox only');
const backup={};for(const t of ['products','product_variants','product_media','product_species_compatibility','care_requirement_products','product_kit_components','inventory'])backup[t]=await query('SELECT * FROM '+t);
const backupDir=path.resolve(__dirname,'../../backups');fs.mkdirSync(backupDir,{recursive:true});fs.writeFileSync(path.join(backupDir,'nutrition-before-'+Date.now()+'.json'),JSON.stringify(backup));
await withTransaction(async c=>{
const [org]=await exec(c,"SELECT id FROM organizations WHERE slug='petlov'");const [wh]=await exec(c,'SELECT id FROM warehouses WHERE organization_id=? ORDER BY id LIMIT 1',[org.id]);
const cats=new Map((await exec(c,'SELECT id,slug FROM product_categories')).map(x=>[x.slug,x.id]));
const sellers=new Map((await exec(c,'SELECT id,slug FROM demonstration_sellers')).map(x=>[x.slug,x.id]));
const species=await exec(c,"SELECT s.id,s.slug,c.slug category FROM animal_species s JOIN animal_categories c ON c.id=s.category_id WHERE s.commerce_status='permitted'");
const ids=arr=>[...new Set([arr].flat(Infinity).flatMap(x=>species.filter(s=>s.slug===x||s.category===x).map(s=>s.id)))];
const [platform]=await exec(c,"SELECT id FROM demonstration_sellers WHERE slug='petlov'");
let added=0;const addedIds=[];
for(const [idx,name,category,slugs,price,seller,note] of rows){
const x=source[idx],slug='nutrition-'+x.code;const [existing]=await exec(c,'SELECT id FROM products WHERE slug=?',[slug]);if(existing)continue;
const photo='nutrition-'+x.code+'.jpg';const from=path.join(root,'review/openpetfood',x.code+'.jpg');if(!fs.existsSync(from))throw Error('Missing '+from);fs.copyFileSync(from,path.join(root,'catalogue',photo));
const p=await exec(c,`INSERT INTO products(public_id,slug,organization_id,category_id,brand,name,description,status,currency_code,shipping_required,is_sample,is_kit,demonstration_seller_id,model_name,package_contents,age_size_note,delivery_note,usage_note) VALUES(?,?,?,?,?,?,?,'published','USD',1,1,0,?,?,?,?,?,?)`,[uuid(),slug,org.id,cats.get(category),x.brands.slice(0,120),name,name+'. Photographed retail package. Demonstration asking price, not a verified supplier quote.',sellers.get(seller),x.code,(x.quantity||'Package quantity not recorded').slice(0,800),note.slice(0,300),'Sandbox inventory only.',note]);
const v=await exec(c,"INSERT INTO product_variants(product_id,sku,name,price_minor) VALUES(?,?,'Standard',?)",[p.insertId,'FOOD-'+x.code,price]);await exec(c,'INSERT INTO inventory(variant_id,warehouse_id,quantity,reserved) VALUES(?,?,40,0)',[v.insertId,wh.id]);
await exec(c,'INSERT INTO product_media(product_id,storage_key,mime_type,sort_order,source_url,license_name,license_url,author_name) VALUES(?,?,\'image/jpeg\',0,?,?,?,?)',[p.insertId,'/media/supplies/catalogue/'+photo,'https://world.openpetfoodfacts.org/product/'+x.code,'CC BY-SA 3.0','https://creativecommons.org/licenses/by-sa/3.0/','Open Pet Food Facts contributors']);
for(const id of ids(slugs)){await exec(c,'INSERT INTO product_species_compatibility(product_id,species_id) VALUES(?,?)',[p.insertId,id]);if(category==='food'&&idx!==54&&idx!==4&&idx!==7&&idx!==8&&idx!==27)await exec(c,"INSERT IGNORE INTO care_requirement_products(requirement_id,product_id) SELECT id,? FROM care_requirements WHERE species_id=? AND code IN ('food','forage') AND is_active=1",[p.insertId,id]);}
added++;addedIds.push(p.insertId);
}
// Breed-specific formula: do not advertise the Siamese kibble or its kit to all breeds.
for(const slug of ['royal-canin-siamese-kibble','cat-feeding-kit']){
await exec(c,"DELETE x FROM product_species_compatibility x JOIN products p ON p.id=x.product_id JOIN animal_species s ON s.id=x.species_id WHERE p.slug=? AND s.slug<>'siamese-cat'",[slug]);
await exec(c,"DELETE rp FROM care_requirement_products rp JOIN products p ON p.id=rp.product_id JOIN care_requirements r ON r.id=rp.requirement_id JOIN animal_species s ON s.id=r.species_id WHERE p.slug=? AND s.slug<>'siamese-cat'",[slug]);
}
const [count]=await exec(c,"SELECT COUNT(*) n,SUM(demonstration_seller_id=?) platform FROM products WHERE status='published' AND is_sample=1",[platform.id]);
let needed=Math.round(Number(count.n)*.4)-Number(count.platform);for(const id of addedIds.slice(0,Math.max(0,needed)))await exec(c,'UPDATE products SET demonstration_seller_id=? WHERE id=?',[platform.id,id]);
console.log({added});
});
console.log(await query("SELECT COUNT(*) total,SUM(is_kit) kits FROM products WHERE status='published'"));
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
