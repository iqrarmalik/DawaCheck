// Email alerts (FR-11 price changes, FR-12 restock in the user's city).
// Sending happens in the background so the triggering request returns quickly.
import { q, nowIso, byIds } from '../db/index.js';
import { sendEmail, emailTemplates } from './mailer.js';

const RESTOCK_THROTTLE_HOURS = 12;

const runInBackground = (task) => {
  const promise = Promise.resolve().then(task).catch((err) => console.error('[notify]', err.message));
  pending.add(promise);
  promise.finally(() => pending.delete(promise));
  return promise;
};
const pending = new Set();
/** Used by tests and shutdown to wait until queued emails are written. */
export const flushNotifications = () => Promise.all([...pending]);

export function notifyPriceChange(medicine, oldMrp, newMrp) {
  if (oldMrp === newMrp) return;
  return runInBackground(async () => {
    const saves = await q.many('saved_medicines', { medicine_id: medicine.id, price_alerts: true });
    const recipients = saves.length
      ? await q.many('users', { id: { $in: saves.map((s) => s.user_id) }, email_verified: true, suspended: false }, { projection: { name: 1, email: 1 } })
      : [];
    for (const r of recipients) {
      const mail = emailTemplates.priceChange(r.name, medicine, oldMrp, newMrp);
      await sendEmail({ to: r.email, subject: mail.subject, text: mail.text, kind: 'price-alert' });
    }
  });
}

export async function notifyRestock(report, medicine, pharmacy) {
  if (report.status !== 'in') return;
  const throttle = new Date(Date.now() - RESTOCK_THROTTLE_HOURS * 3600000).toISOString();
  const alerts = await q.many('restock_alerts', {
    medicine_id: medicine.id, city: pharmacy.city, user_id: { $ne: report.user_id },
    $or: [{ last_notified_at: null }, { last_notified_at: { $lt: throttle } }]
  });
  const users = await byIds('users', alerts.map((a) => a.user_id));
  const subs = alerts
    .map((a) => ({ id: a.id, user: users.get(a.user_id) }))
    .filter((s) => s.user && s.user.email_verified && !s.user.suspended)
    .map((s) => ({ id: s.id, name: s.user.name, email: s.user.email }));
  if (subs.length) await q.updateMany('restock_alerts', { id: { $in: subs.map((s) => s.id) } }, { $set: { last_notified_at: nowIso() } });
  return runInBackground(async () => {
    for (const s of subs) {
      const mail = emailTemplates.restock(s.name, medicine, pharmacy, pharmacy.city);
      await sendEmail({ to: s.email, subject: mail.subject, text: mail.text, kind: 'restock-alert' });
    }
  });
}
