function handoverReadiness({payment,address,supplyCount,undeliveredCount}) {
  if(!['paid','partially_fulfilled','fulfilled'].includes(payment)) return {allowed:false,reason:'Payment must be confirmed first.'};
  if(Number(supplyCount)>0&&!address) return {allowed:false,reason:'Add a delivery address before arranging handover.'};
  if(Number(undeliveredCount)>0) return {allowed:false,reason:'Your care supplies must be delivered before handover can be confirmed.'};
  return {allowed:true,reason:null};
}
function validateEstimate(start,end,today=new Date().toISOString().slice(0,10)) {
  const valid=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  return valid(start)&&valid(end)&&start>=today&&end>=start;
}
module.exports={handoverReadiness,validateEstimate};
