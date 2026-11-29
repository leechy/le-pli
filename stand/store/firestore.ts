/// <reference types="vite/client" />
import { initializeApp } from 'firebase/app';
import { doc, getFirestore, setDoc } from 'firebase/firestore/lite';
import { firebaseConfig } from '../firebase-config';
import type { Recording } from '../recording';
import type { Store } from './store';

// Recordings that were in the repository when the site was built: the hosted stand may not read the database.
const bundled = Object.values(import.meta.glob<Recording>('../data/recordings/*.json', { eager: true, import: 'default' }));

/** Store for the hosted stand: create-only writes to Firestore (see firestore.rules). */
export function firestoreStore(): Store {
  const db = getFirestore(initializeApp(firebaseConfig));
  const session: Recording[] = [];
  const create = async (set: string, value: { id: string }): Promise<void> => {
    try { await setDoc(doc(db, set, value.id), value); }
    catch (e) { throw new Error(`could not save to the database: ${(e as Error).message}`); }
  };
  return {
    async saveRecording(r) { await create('recordings', r); session.push(r); },
    saveReview: r => create('reviews', r),
    saveCheck: c => create('checks', c),
    async listRecordings() {
      return [...session, ...bundled].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    },
  };
}
