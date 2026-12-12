const fs = require('fs/promises');
const path = require('path');
const { env } = require('../config/env');
const { AppError } = require('../utils/errors');
const { uuid } = require('../utils/cryptoBox');

const MIME = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'image/webp': [0x52, 0x49, 0x46, 0x46],
  'application/pdf': [0x25, 0x50, 0x44, 0x46],
};

function detectMime(buffer) {
  for (const [mime, signature] of Object.entries(MIME)) {
    const matches = signature.every((byte, index) => buffer[index] === byte);
    if (matches) return mime;
  }
  return null;
}

function uploadRoot() {
  return path.resolve(__dirname, '../../', env.localUploadDir);
}

async function saveBuffer(buffer, folder) {
  const mime = detectMime(buffer);
  if (!mime) {
    throw new AppError(400, 'unsupported_file', 'Upload a JPEG, PNG, WebP, or PDF file.');
  }
  const extension = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
  const key = `${folder}/${uuid()}.${extension}`;
  if (env.storageDriver === 'r2' && env.r2.bucket && env.r2.accessKeyId) {
    const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
    const client = new S3Client({
      region: 'auto',
      endpoint: `https://${env.r2.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.r2.accessKeyId,
        secretAccessKey: env.r2.secretAccessKey,
      },
    });
    await client.send(new PutObjectCommand({
      Bucket: env.r2.bucket,
      Key: key,
      Body: buffer,
      ContentType: mime,
    }));
    return { key, mime, driver: 'r2' };
  }
  const full = path.join(uploadRoot(), key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buffer);
  return { key, mime, driver: 'local' };
}

async function readLocal(key) {
  const value = String(key || '');
  if (value.startsWith('catalogue/')) {
    const root = path.resolve(__dirname, '../../../frontend/public/media/catalogue');
    const full = path.resolve(root, value.slice('catalogue/'.length));
    if (full !== root && !full.startsWith(`${root}${path.sep}`)) {
      throw new AppError(400, 'invalid_file', 'That file could not be opened.');
    }
    return fs.readFile(full);
  }
  const root = uploadRoot();
  const full = path.resolve(root, value);
  if (full !== root && !full.startsWith(`${root}${path.sep}`)) {
    throw new AppError(400, 'invalid_file', 'That file could not be opened.');
  }
  return fs.readFile(full);
}

async function readStored(key,driver){
 if(driver!=='r2')return readLocal(key);
 const {S3Client,GetObjectCommand}=require('@aws-sdk/client-s3');
 const client=new S3Client({region:'auto',endpoint:`https://${env.r2.accountId}.r2.cloudflarestorage.com`,credentials:{accessKeyId:env.r2.accessKeyId,secretAccessKey:env.r2.secretAccessKey}});
 const result=await client.send(new GetObjectCommand({Bucket:env.r2.bucket,Key:key}));
 return Buffer.from(await result.Body.transformToByteArray());
}

function scanStatus() {
  if (!env.clamav.host) return 'scanner_unavailable';
  return 'pending';
}

module.exports = { saveBuffer, readLocal, readStored, detectMime, scanStatus };
