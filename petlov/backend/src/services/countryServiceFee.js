const {randomInt}=require('node:crypto');
async function countryServiceFee(run,country){
 let [rate]=await run('SELECT service_fee_bps FROM country_service_fees WHERE country_code=?',[country]);
 if(!rate){
  await run('INSERT IGNORE INTO country_service_fees(country_code,service_fee_bps) VALUES (?,?)',[country,randomInt(300,801)]);
  [rate]=await run('SELECT service_fee_bps FROM country_service_fees WHERE country_code=?',[country]);
 }
 if(!rate)throw new Error('Country service fee unavailable');
 return Number(rate.service_fee_bps);
}
module.exports={countryServiceFee};
