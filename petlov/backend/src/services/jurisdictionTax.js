const {query,exec,withTransaction}=require('../config/db');
const {AppError}=require('../utils/errors');
const {audit}=require('./auditService');
const norm=v=>String(v||'').trim().toLowerCase();
function regionFor(country,v){const r=norm(v);return country==='US'&&r==='ca'?'california':r;}
async function taxQuote(run,address,subtotal,shipping,fee){
 if(!address?.countryCode||!address.city)return {tax:'0',taxConfigured:false,taxQuote:null};
 const country=address.countryCode,region=regionFor(country,address.region),city=norm(address.city);
 const rows=await run("SELECT * FROM jurisdiction_tax_rules WHERE country_code=? AND (region='' OR region=?) AND (city='' OR city=?) AND active=1 AND UTC_DATE() BETWEEN effective_from AND effective_until ORDER BY (city<>'') DESC,(region<>'') DESC,effective_from DESC,id DESC LIMIT 1",[country,region,city]);
 const r=rows[0];if(!r)return {tax:'0',taxConfigured:false,taxQuote:null};
 const base=BigInt(subtotal)+(Number(r.include_delivery)?BigInt(shipping):0n)+(Number(r.include_service_fee)?BigInt(fee):0n);
 const tax=(base*BigInt(r.rate_mills)+50000n)/100000n;
 return {tax:String(tax),taxConfigured:true,taxQuote:{ruleId:String(r.id),ratePercent:Number(r.rate_mills)/1000,taxableMinor:String(base),source:r.source_url,country,region,city,includeDelivery:Boolean(Number(r.include_delivery)),includeServiceFee:Boolean(Number(r.include_service_fee))}};
}
async function list(){return query('SELECT * FROM jurisdiction_tax_rules ORDER BY country_code,region,city,effective_from DESC');}
async function save(actor,b,ip){
 const country=String(b.country||'').toUpperCase(),region=regionFor(country,b.region),city=norm(b.city),rate=Number(b.rateMills),start=String(b.start||''),end=String(b.end||''),source=String(b.source||'');
 const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!/^[A-Z]{2}$/.test(country)||region.length>120||city.length>120||(city&&!region)||!Number.isInteger(rate)||rate<0||rate>100000||!date(start)||!date(end)||end<start||!/^https:\/\//.test(source)||source.length>500||typeof b.active!=='boolean'||typeof b.includeDelivery!=='boolean'||typeof b.includeServiceFee!=='boolean')throw new AppError(400,'invalid_tax_rule','Enter a valid jurisdiction, tax rate, effective dates and official source.');
 if(country==='US'&&(!region||!city))throw new AppError(400,'local_tax_required','US rules require a verified state and city.');
 return withTransaction(async c=>{
 await exec(c,'SELECT code FROM countries WHERE code=? FOR UPDATE',[country]);
 const overlaps=await exec(c,'SELECT id FROM jurisdiction_tax_rules WHERE country_code=? AND region=? AND city=? AND effective_from<>? AND effective_from<=? AND effective_until>=? AND active=1',[country,region,city,start,end,start]);
 if(b.active&&overlaps.length)throw new AppError(409,'tax_overlap','Resolve overlapping active tax periods first.');
 await exec(c,`INSERT INTO jurisdiction_tax_rules(country_code,region,city,rate_mills,effective_from,effective_until,source_url,include_delivery,include_service_fee,active) VALUES(?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE rate_mills=VALUES(rate_mills),effective_until=VALUES(effective_until),source_url=VALUES(source_url),include_delivery=VALUES(include_delivery),include_service_fee=VALUES(include_service_fee),active=VALUES(active)`,[country,region,city,rate,start,end,source,b.includeDelivery?1:0,b.includeServiceFee?1:0,b.active?1:0]);
 await audit(c,{actorUserId:actor.id,action:'tax.rule.configure',entityType:'jurisdiction_tax',metadata:{country,region,city,rate,start,end,source},ip});return {saved:true};
 });
}
module.exports={taxQuote,list,save};
