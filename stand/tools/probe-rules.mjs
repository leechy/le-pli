// Checks the deployed Firestore rules from outside, as an anonymous visitor would: a well-formed document can be
// created; nothing can be read, changed or deleted; malformed documents are refused.
// Usage: npm run stand:probe-rules        Leaves one small probe document in `checks` per run. Exit code 1 on a mismatch.
import { initializeApp } from 'firebase/app';
import { deleteDoc, doc, getDoc, getFirestore, setDoc, setLogLevel } from 'firebase/firestore/lite';
import { firebaseConfig } from '../firebase-config.ts';

setLogLevel('silent'); // refusals are expected here; the SDK would log each one
const db = getFirestore(initializeApp(firebaseConfig));
const id = `probe-${Date.now().toString(36)}`;
const device = { ua: 'probe-rules', dpr: 1, viewport: { width: 1, height: 1 } };
const check = { version: 1, id, createdAt: new Date().toISOString(), device, results: { probe: true } };
const event = { t: 0, id: 1, type: 'down', x: 0, y: 0, pointerType: 'mouse', pressure: 0 };
const recording = (rid, events) => ({ version: 1, id: rid, createdAt: check.createdAt, device, sheet: { width: 600, height: 800 }, events, durationMs: 10, expectedFlip: null });

let failed = false;
async function expect(name, allowed, action) {
  let ok;
  try { await action(); ok = allowed; } catch (e) { ok = !allowed && e.code === 'permission-denied'; if (!ok) name += ` (${e.code || e.message})`; }
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${allowed ? 'allowed' : 'denied '} ${name}`);
  if (!ok) failed = true;
}

await expect('create a well-formed check', true, () => setDoc(doc(db, 'checks', id), check));
await expect('read it back', false, () => getDoc(doc(db, 'checks', id)));
await expect('change it', false, () => setDoc(doc(db, 'checks', id), { ...check, results: { probe: false } }));
await expect('delete it', false, () => deleteDoc(doc(db, 'checks', id)));
await expect('create a check with an extra field', false, () => setDoc(doc(db, 'checks', id + '-x'), { ...check, id: id + '-x', extra: 1 }));
await expect('create a check under another id', false, () => setDoc(doc(db, 'checks', id + '-y'), check));
await expect('create a recording with 8001 events', false, () => setDoc(doc(db, 'recordings', id + '-big'), recording(id + '-big', Array.from({ length: 8001 }, () => event))));
await expect('create a 31 s recording', false, () => setDoc(doc(db, 'recordings', id + '-long'), { ...recording(id + '-long', [event]), durationMs: 31000 }));
await expect('create a document in another collection', false, () => setDoc(doc(db, 'other', id), check));
await expect('read a recording', false, () => getDoc(doc(db, 'recordings', 'anything')));
process.exit(failed ? 1 : 0);
