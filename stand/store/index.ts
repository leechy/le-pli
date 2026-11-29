/// <reference types="vite/client" />
import { localStore } from './local';
import type { Store } from './store';

export type { Store } from './store';
export const store: Store = localStore();
