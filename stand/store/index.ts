/// <reference types="vite/client" />
import { firestoreStore } from './firestore';
import { localStore } from './local';
import type { Store } from './store';

export type { Store } from './store';
/** Files through the dev server by default; Firestore in the hosted build (`--mode hosted`, see stand/.env.hosted). */
export const store: Store = import.meta.env.VITE_STORE === 'firestore' ? firestoreStore() : localStore();
