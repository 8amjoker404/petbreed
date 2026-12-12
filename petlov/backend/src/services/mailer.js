const nodemailer = require('nodemailer');
const logger = require('../utils/logger');
const { env } = require('../config/env');

const {renderEmail}=require('./emailDesign');
const captured = [];

function createTransport() {
  if (!env.smtp.host) return null;
  return nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.password } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
}

async function sendMail({ to, subject, text, kind, data, code, resetPath, messageKey }) {
  const message = { from: env.smtp.from, to, subject: String(subject).replace(/[\r\n]+/g,' ').slice(0,180), ...renderEmail({subject,text,kind,data,code,resetPath}) };
  if (messageKey) message.messageId = `<petlov-outbox-${messageKey}@${new URL(env.appUrl).hostname}>`;
  if (env.isTest) {
    captured.push(message);
    return { accepted: true, captured: true };
  }
  const transport = createTransport();
  if (!transport) {
    logger.warn('Email transport is not configured', { to, subject });
    return { accepted: false, reason: 'smtp_unconfigured' };
  }
  if (env.smtp.user && !env.smtp.password) {
    logger.warn('Email transport is missing SMTP_PASSWORD', { to, subject });
    return { accepted: false, reason: 'smtp_password_required' };
  }
  try {
    const result = await transport.sendMail(message);
    return { accepted: Boolean(result.accepted?.length), messageId:result.messageId, reason: result.accepted?.length?undefined:'smtp_rejected' };
  } catch (error) {
    logger.error('Email delivery failed', { error: error.message, subject });
    return { accepted: false, reason: 'smtp_failed' };
  } finally { transport.close(); }
}

function testInbox() {
  return captured;
}

function clearTestInbox() {
  captured.length = 0;
}

module.exports = { sendMail, testInbox, clearTestInbox };
