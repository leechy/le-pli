// Copies documents from the hosted stand's Firestore into stand/data/, where they live with the repository.
// Usage: npm run stand:pull
// Needs application-default credentials of an account with access to the project:
//   gcloud auth application-default login && gcloud auth application-default set-quota-project le-pli-dev
// (or GOOGLE_APPLICATION_CREDENTIALS pointing at a service-account key kept outside the repository).
import fs from 'node:fs';
import path from 'node:path';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { validateCheck, validateRecording, validateReview } from '../recording.ts';

const DATA = path.resolve(import.meta.dirname, '../data');
const SETS = { recordings: validateRecording, reviews: validateReview, checks: validateCheck };

let db;
try { db = getFirestore(initializeApp({ credential: applicationDefault(), projectId: 'le-pli-dev' })); }
catch (e) { console.error(`Cannot start: ${e.message}`); process.exit(1); }

let added = 0, skipped = 0;
for (const [set, validate] of Object.entries(SETS)) {
  let docs;
  try { docs = (await db.collection(set).get()).docs; }
  catch (e) {
    console.error(`Cannot read "${set}": ${e.message}\nSign in first:\n  gcloud auth application-default login\n  gcloud auth application-default set-quota-project le-pli-dev`);
    process.exit(1);
  }
  fs.mkdirSync(path.join(DATA, set), { recursive: true });
  for (const d of docs) {
    const value = d.data();
    if (d.id.startsWith('probe-')) continue; // left by stand:probe-rules
    // The database is writable by anyone who opens the site: treat every document as untrusted.
    const reason = validate(value) ?? (value.id === d.id ? null : 'id does not match the document name');
    if (reason) { console.warn(`skip ${set}/${d.id}: ${reason}`); skipped++; continue; }
    const file = path.join(DATA, set, `${value.id}.json`);
    if (fs.existsSync(file)) continue;
    fs.writeFileSync(file, JSON.stringify(value, null, 1) + '\n'); added++;
    console.log(`new  ${set}/${value.id}`);
  }
}
console.log(`${added} new, ${skipped} skipped`);
