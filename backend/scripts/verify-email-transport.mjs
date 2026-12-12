import 'dotenv/config';
import { verifyEmailTransport } from '../config/mailTransport.mjs';

const result = await verifyEmailTransport();
if (result.ok) {
  console.log(`Email transport preflight passed (${result.mode}). Verify delivery using a test inbox.`);
} else {
  console.error(`Email transport preflight failed (${result.reason}).`);
  process.exitCode = 1;
}
