const fs=require('fs'),path=require('path');
const {query,exec,withTransaction,pool}=require('../src/config/db');
const {env}=require('../src/config/env');const {uuid}=require('../src/utils/cryptoBox');
const root=path.resolve(__dirname,'../../frontend/public/media/supplies');
const source=JSON.parse(fs.readFileSync(path.join(root,'review/openpetfood/index.json')));
const DOG='dogs',CAT='cats',RAB='rabbits',HOR=['horses','ponies'];
// Visually inspected front packaging; exact selected SKU only. Prices are sandbox asking prices.
const rows=[
[1,'Select Gold Medium Senior Lamb','food',['border-collie','beagle','boxer'],3299,'mara-ellison','Senior dogs; check adult weight and feeding directions.'],
[2,'Select Gold Medium Insect dry dog food','food',DOG,3699,'mara-ellison','Check size and life stage against packaging.'],
[3,'Select Gold Mini Adult Beef','food',['dachshund','shih-tzu','french-bulldog'],5499,'north-end-pet-supply','Adult small dogs only; confirm adult weight.'],
[6,'Royal Canin Digestive Care dog food','food',DOG,2199,'north-end-pet-supply','Check size and life stage on the photographed package. Not a prescription diet.'],
[10,'Real Nature Wilderness Dark Fjord Adult','food',DOG,1599,'mara-ellison','Adult formulation; check exact package size.'],
[15,'Friskies shredded turkey & cheese dinner','food',CAT,149,'lena-moreau','Check life stage and feeding directions on label.'],
[28,'Harrison’s High Potency Pepper','food',['african-grey-parrot'],1699,'helen-cho','High-potency pepper formula; confirm pellet size and nutrition with avian veterinarian.'],
[42,'Dr. Bassleer Biofish Food','food',['clownfish','cardinalfish','firefish','royal-gramma','watchman-goby','freshwater-community-fish'],1499,'benito-alvarez','Check exact formulation and granule size for the species; not a complete herbivore diet.'],
[45,'Carrefour dwarf rabbit grain and vegetable mix','food',['netherland-dwarf-rabbit'],749,'jonah-hale','Supplemental mixed feed; hay remains essential. Avoid selective feeding.'],
[51,'Netto rabbit food','food',RAB,899,'jonah-hale','Check the exact package formula; hay remains essential.'],

[62,'Riga tropical fruit rodent sticks','treats',['syrian-hamster','fancy-mouse','fancy-rat'],499,'ruth-okonkwo','Occasional treat; not for sugar-sensitive species.'],
[64,'Cora three-vegetable rodent biscuits','treats',['syrian-hamster','fancy-mouse','fancy-rat'],349,'ruth-okonkwo','Occasional treat, not staple feed.'],
[65,'Riga hazelnut rodent donut','treats',['syrian-hamster','fancy-mouse','fancy-rat'],349,'ruth-okonkwo','Occasional treat; check ingredients and portion size.']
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
for(const id of ids(slugs)){await exec(c,'INSERT INTO product_species_compatibility(product_id,species_id) VALUES(?,?)',[p.insertId,id]);if(category==='food'&&[15].includes(idx))await exec(c,"INSERT IGNORE INTO care_requirement_products(requirement_id,product_id) SELECT id,? FROM care_requirements WHERE species_id=? AND code IN ('food','forage') AND is_active=1",[p.insertId,id]);}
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
