import { pruneRetention } from '../config/database.mjs';

let timer = null;

async function run() {
  try {
    const removed = await pruneRetention();
    const total = Object.values(removed).reduce((sum, value) => sum + Number(value || 0), 0);
    if (total > 0) {
      console.log(`Retention pass removed ${total} expired records.`);
    }
  } catch (error) {
    console.error('Retention pass failed:', error.message);
  }
}

export function startRetentionJob() {
  if (timer) return;
  const hours = Math.max(1, parseInt(process.env.RETENTION_INTERVAL_HOURS, 10) || 6);

  setTimeout(run, 20 * 1000).unref();
  timer = setInterval(run, hours * 60 * 60 * 1000);
  timer.unref();
}

export function stopRetentionJob() {
  if (timer) clearInterval(timer);
  timer = null;
}
