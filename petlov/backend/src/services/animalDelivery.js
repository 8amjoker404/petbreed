const {AppError}=require('../utils/errors');
function quoteAmount(route,weight){
 const grams=BigInt(weight);
 return BigInt(route.base_minor)+BigInt(route.distance_km)*BigInt(route.per_km_minor)+(grams*BigInt(route.per_kg_minor)+999n)/1000n;
}
async function animalDelivery(run,animal,address,currency,mode){
 if(mode==='collection')return {mode,amount:'0',available:true};
 if(mode!=='delivery')throw new AppError(400,'delivery_method_required','Choose animal delivery or collection.');
 if(!Number(animal.transport_available))return {mode,available:false,reason:'Delivery is not offered for this animal.'};
 if(!Number(animal.weight_grams))return {mode,available:false,reason:'The seller needs to confirm the animal’s weight before delivery can be priced.'};
 if(!address?.city?.trim()||!address?.region?.trim())return {mode,available:false,reason:'Enter the destination city and region for an animal delivery estimate.'};
 const routes=await run('SELECT * FROM animal_delivery_routes WHERE origin_country=? AND origin_region=? AND origin_city=? AND destination_country=? AND destination_region=? AND destination_city=? AND species_id=? AND currency_code=? AND active=1 AND arrangement_reference IS NOT NULL AND max_weight_grams>=? LIMIT 1',[animal.country_code,animal.region_name||'',animal.city,address.countryCode,address.region.trim(),address.city.trim(),animal.species_id,currency,animal.weight_grams]);
 if(!routes.length)return {mode,available:false,reason:'Animal delivery is not yet arranged for this route. Choose collection or contact the seller.'};
 const r=routes[0];
 const amount=quoteAmount(r,animal.weight_grams);
 if(amount<=0n)return {mode,available:false,reason:'Animal delivery pricing is unavailable.'};
 return {mode,available:true,amount:String(amount),distanceKm:Number(r.distance_km),weightGrams:Number(animal.weight_grams),routeId:String(r.id),origin:[r.origin_city,r.origin_region,r.origin_country].filter(Boolean).join(', '),destination:[r.destination_city,r.destination_region,r.destination_country].filter(Boolean).join(', ')};
}
module.exports={animalDelivery,quoteAmount};
