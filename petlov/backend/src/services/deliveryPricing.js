const {applyBps}=require('../utils/money');
const {serviceFeeBps}=require('./platformServiceFee');
const {feeBps}=require('./regionalCheckoutFee');
const {taxQuote}=require('./jurisdictionTax');
const {distanceKm,domesticZone}=require('./parcelDistance');
const {AppError}=require('../utils/errors');
async function variantGrams(run,variantId){
 const [row]=await run('SELECT v.weight_grams,w.grams FROM product_variants v JOIN products p ON p.id=v.product_id LEFT JOIN category_parcel_weights w ON w.category_id=p.category_id WHERE v.id=?',[variantId]);
 if(!row)return null;
 if(row.weight_grams)return BigInt(row.weight_grams);
 if(row.grams)return BigInt(row.grams);
 return null;
}
async function chargeableGrams(run,line){
 if(line.weightGrams!=null&&line.weightGrams!=='')return BigInt(line.weightGrams);
 if(line.variantId){
  const parts=await run('SELECT component_variant_id FROM product_kit_components WHERE kit_variant_id=?',[line.variantId]);
  if(parts.length){
   let sum=0n;
   for(const part of parts){
    const grams=await variantGrams(run,part.component_variant_id);
    if(grams==null)return null;
    sum+=grams;
   }
   return sum;
  }
  return variantGrams(run,line.variantId);
 }
 if(line.categoryId){
  const [row]=await run('SELECT grams FROM category_parcel_weights WHERE category_id=?',[line.categoryId]);
  return row?BigInt(row.grams):null;
 }
 return null;
}
async function publishedCharge(run,country,grams,km){
 if(country==='US'){
  const [row]=await run('SELECT amount_minor FROM postal_rates WHERE service=? AND price_group=? AND max_grams>=? ORDER BY max_grams LIMIT 1',['priority-mail',domesticZone(km),grams.toString()]);
  return row?BigInt(row.amount_minor):null;
 }
 const [group]=await run('SELECT price_group,max_pounds FROM country_postal_groups WHERE country_code=?',[country]);
 if(!group)return null;
 if(Math.ceil(Number(grams)/453.59237)>Number(group.max_pounds))return null;
 const [row]=await run('SELECT amount_minor FROM postal_rates WHERE service=? AND price_group=? AND max_grams>=? ORDER BY max_grams LIMIT 1',['priority-mail-international',group.price_group,grams.toString()]);
 return row?BigInt(row.amount_minor):null;
}
async function billableLines(run,lines){
 const ids=lines.map(l=>l.variantId).filter(Boolean);
 if(!ids.length)return lines;
 const parts=await run('SELECT kit_variant_id,component_variant_id FROM product_kit_components WHERE kit_variant_id IN ('+ids.map(()=>'?').join(',')+')',ids);
 const kits=new Set(parts.map(p=>String(p.kit_variant_id)));
 const included=new Set(parts.map(p=>String(p.component_variant_id)));
 return lines.filter(l=>!l.variantId||!included.has(String(l.variantId))||kits.has(String(l.variantId)));
}
async function deliveryPricing(run,lines,country,currency,address=null,animalTransport=0n){
 const countries=await run('SELECT code FROM countries WHERE code=?',[country]);
 if(!countries.length)throw new AppError(400,'invalid_country','Choose a delivery country.');
 let subtotal=0n,shipping=0n,grams=0n,available=true,ships=false,distance=null;
 for(const line of lines){
  subtotal+=BigInt(line.unitPrice)*BigInt(line.quantity);
  if(!Number(line.shippingRequired))continue;
  ships=true;
  const each=await chargeableGrams(run,line);
  if(each==null||each<=0n){available=false;continue;}
  grams+=each*BigInt(line.quantity);
 }
 if(ships&&available&&currency==='USD'){
  const [origin]=await run('SELECT latitude,longitude FROM warehouses WHERE latitude IS NOT NULL AND longitude IS NOT NULL ORDER BY id LIMIT 1');
  const [dest]=await run('SELECT latitude,longitude FROM countries WHERE code=?',[country]);
  if(!origin||!dest||dest.latitude==null||dest.longitude==null)available=false;
  else{
   distance=distanceKm(origin.latitude,origin.longitude,dest.latitude,dest.longitude);
   const charge=await publishedCharge(run,country,grams,distance);
   const [share]=await run('SELECT share_bps FROM parcel_tariff WHERE id=1');
   if(charge==null||!share)available=false;
   else shipping=applyBps(charge,share.share_bps);
  }
 }else if(ships)available=false;
 const feeRate=await serviceFeeBps(run);
 const serviceFee=applyBps(subtotal,feeRate);
 const regionalFeeBps=await feeBps(run,country);
 const regionalFee=applyBps(subtotal,regionalFeeBps);
 const taxes=await taxQuote(run,address,subtotal,shipping+BigInt(animalTransport),serviceFee);
 const tax=BigInt(taxes.tax);
 const due=subtotal+shipping+tax+serviceFee+regionalFee;
 return {subtotal:subtotal.toString(),shipping:available?shipping.toString():null,weightGrams:available&&ships?grams.toString():null,distanceKm:available?distance:null,...taxes,serviceFee:serviceFee.toString(),serviceFeeBps:feeRate,regionalFee:regionalFee.toString(),regionalFeeBps,amountDue:available?due.toString():null,country};
}
module.exports={billableLines,deliveryPricing};
