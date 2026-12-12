export type WeightUnit='g'|'kg'|'lb';
export const WEIGHT_FACTORS:Record<WeightUnit,number>={g:1000,kg:1000000,lb:453592.37};
export const MAX_WEIGHT_MG=2000000000;
export function weightInMilligrams(value:string,unit:WeightUnit):number|null{
 if(!value.trim())return null;
 const number=Number(value);
 return Number.isFinite(number)&&number>0?Math.round(number*WEIGHT_FACTORS[unit]):null;
}
export function weightInUnit(milligrams:number,unit:WeightUnit):string{
 return (milligrams/WEIGHT_FACTORS[unit]).toFixed(9).replace(/\.?0+$/,'');
}
export function preferredWeightUnit(milligrams:number):WeightUnit{return milligrams>=1000000?'kg':'g'}
export function weightRangeError(value:string,unit:WeightUnit):string{
 const mg=weightInMilligrams(value,unit);
 if(mg===null||mg<1)return 'Enter a positive weight of at least 1 mg.';
 if(mg>MAX_WEIGHT_MG)return 'The maximum recordable weight is 2,000 kg (approximately 4,409.25 lb).';
 return '';
}
