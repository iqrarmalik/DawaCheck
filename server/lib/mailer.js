// Outgoing email (OTP codes and alerts). Uses SMTP via Nodemailer when SMTP_HOST
// is configured. Without SMTP (local development) messages are printed to the
// server console. Every message is also recorded in the email_outbox table so
// admins can audit what was sent.
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { q } from '../db/index.js';

let transport;
function getTransport() {
  if (!config.smtp.host) return null;
  transport ||= nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined
  });
  return transport;
}

export async function sendEmail({ to, subject, text, kind }) {
  const smtp = getTransport();
  let status = 'logged';
  let error = null;
  if (smtp) {
    try {
      await smtp.sendMail({ from: config.smtp.from, to, subject, text });
      status = 'sent';
    } catch (err) {
      status = 'failed';
      error = String(err.message || err).slice(0, 500);
      console.error(`[mail] failed to send "${subject}" to ${to}: ${error}`);
    }
  } else if (process.env.NODE_ENV !== 'test') {
    console.log(`\n[mail:console] To: ${to}\n[mail:console] Subject: ${subject}\n${text.split('\n').map((l) => '[mail:console] ' + l).join('\n')}\n`);
  }
  await q.insert('email_outbox', { to_email: to, subject, body: text, kind, status, error });
  return status;
}

export const emailTemplates = {
  otp: (name, code, purpose) => ({
    subject: purpose === 'reset' ? 'Your DawaCheck password reset code' : 'Verify your DawaCheck account',
    text: `Assalam-o-Alaikum ${name},\n\nYour DawaCheck ${purpose === 'reset' ? 'password reset' : 'verification'} code is: ${code}\n\nThe code expires in 15 minutes. If you did not request it, you can ignore this email.\n\nDawaCheck - medicine price clarity\n${config.appUrl}`
  }),
  priceChange: (name, med, oldMrp, newMrp) => ({
    subject: `Price update: ${med.brand} ${med.strength}`,
    text: `Hello ${name},\n\nThe regulated price of ${med.brand} (${med.ingredient} ${med.strength}, ${med.form}) on your saved list changed from Rs ${oldMrp} to Rs ${newMrp}.\nSource: ${med.price_source} (${med.price_updated}).\n\nView it: ${config.appUrl}/#/medicine/${med.slug}\n\nYou receive this because you saved this medicine with price alerts on. Manage alerts from your dashboard.`
  }),
  restock: (name, med, pharmacy, city) => ({
    subject: `Back in stock in ${city}: ${med.brand}`,
    text: `Hello ${name},\n\n${med.brand} (${med.ingredient} ${med.strength}) was just reported IN STOCK at ${pharmacy.name}, ${pharmacy.area}, ${city}.\nCommunity reports can be wrong, so please call ahead before travelling.\n\nSee the map: ${config.appUrl}/#/map?medicine=${med.slug}\n\nManage restock alerts from your dashboard.`
  })
};
