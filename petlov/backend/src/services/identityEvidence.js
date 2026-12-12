const {createHash}=require('node:crypto');
const {AppError}=require('../utils/errors');
const storage=require('./storageService');
const types=Object.freeze({national_id:['front','back'],drivers_license:['front','back'],residence_permit:['front','back'],passport:['passport_page'],single_sided_id:['front']});
function requiredSides(type){return typeof type==='string'&&Object.hasOwn(types,type)?types[type]:null}
function validateIdentity(input,files){
 const sides=requiredSides(input.documentType);
 if(!sides)throw new AppError(400,'invalid_identity_type','Choose an identity document type.');
 if(typeof input.issuingCountry!=='string'||! /^[A-Z]{2}$/.test(input.issuingCountry))throw new AppError(400,'invalid_issuing_country','Choose the issuing country.');
 let supplied;try{supplied=JSON.parse(input.documentSides)}catch{}
 if(!Array.isArray(supplied)||supplied.length!==sides.length||files.length!==sides.length||new Set(supplied).size!==sides.length||!sides.every(s=>supplied.includes(s)))throw new AppError(400,'identity_sides_required','Upload each required document side separately.');
 const hashes=new Set();
 for(const f of files){
 const mime=storage.detectMime(f.buffer);
 if(!['image/jpeg','image/png','image/webp'].includes(mime)||mime==='image/webp'&&f.buffer.toString('ascii',8,12)!=='WEBP'||f.buffer.length>8*1024*1024)throw new AppError(400,'invalid_identity_image','Upload a JPEG, PNG or WebP photograph up to 8 MB for each side.');
 const hash=createHash('sha256').update(f.buffer).digest('hex');
 if(hashes.has(hash))throw new AppError(400,'duplicate_identity_image','Front and back must be different photographs.');
 hashes.add(hash);
 }
 return supplied;
}
function completeIdentity(type,docs){const sides=requiredSides(type);return !!sides&&docs.length===sides.length&&sides.every(s=>docs.some(d=>d.document_side===s))}
module.exports={requiredSides,validateIdentity,completeIdentity};
