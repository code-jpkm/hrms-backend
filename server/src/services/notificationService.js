const nodemailer = require('nodemailer');
const axios = require('axios');
const env = require('../config/env');
const NotificationLog = require('../models/NotificationLog');

function hasSmtp() {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

async function sendEmail({ tenantId, to, subject, body, html, attachments = [] }) {
  const log = await NotificationLog.create({ tenantId, channel: 'EMAIL', to, subject, body, status: 'PENDING' });
  if (!to) {
    log.status = 'SKIPPED';
    log.error = 'Recipient email not supplied';
    await log.save();
    return log;
  }
  if (!hasSmtp()) {
    log.status = 'SKIPPED';
    log.error = 'SMTP not configured';
    await log.save();
    return log;
  }
  try {
    const transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth: { user: env.smtp.user, pass: env.smtp.pass }
    });
    const info = await transporter.sendMail({ from: env.smtp.from, to, subject, text: body, html, attachments });
    log.status = 'SENT';
    log.providerResponse = info;
    await log.save();
    return log;
  } catch (error) {
    log.status = 'FAILED';
    log.error = error.message;
    await log.save();
    return log;
  }
}

function hasMaytapi() {
  return Boolean(env.maytapi.productId && env.maytapi.phoneId && env.maytapi.token);
}

async function sendWhatsapp({ tenantId, to, body }) {
  const log = await NotificationLog.create({ tenantId, channel: 'WHATSAPP', to, body, status: 'PENDING' });
  if (!to) {
    log.status = 'SKIPPED';
    log.error = 'WhatsApp number not supplied';
    await log.save();
    return log;
  }
  if (!hasMaytapi()) {
    log.status = 'SKIPPED';
    log.error = 'Maytapi not configured';
    await log.save();
    return log;
  }
  try {
    const url = `${env.maytapi.baseUrl}/${env.maytapi.productId}/${env.maytapi.phoneId}/sendMessage`;
    const response = await axios.post(url, { to_number: to, type: 'text', message: body }, {
      headers: { 'x-maytapi-key': env.maytapi.token }
    });
    log.status = 'SENT';
    log.providerResponse = response.data;
    await log.save();
    return log;
  } catch (error) {
    log.status = 'FAILED';
    log.error = error.response?.data?.message || error.message;
    await log.save();
    return log;
  }
}

module.exports = { sendEmail, sendWhatsapp };
