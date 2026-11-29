import type { CheckReport, Recording, Review } from '../recording';

/** Where the stand keeps gestures and their evaluations. Every save rejects with a readable reason on failure. */
export interface Store {
  saveRecording(r: Recording): Promise<void>;
  saveReview(r: Review): Promise<void>;
  saveCheck(c: CheckReport): Promise<void>;
  /** Newest first. */
  listRecordings(): Promise<Recording[]>;
}
