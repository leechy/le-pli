import { test, expect } from '@playwright/test';
import { pointersAt, type TimedEvent } from '../../packages/le-pli/src/paper/timeline';

const ev = (t: number, id: number, type: TimedEvent['type'], x: number, y: number): TimedEvent => ({ t, id, type, x, y });

test('pointersAt: down, move, up', () => {
  const events = [ev(0, 1, 'down', 500, 700), ev(10, 1, 'move', 400, 690), ev(20, 1, 'up', 400, 690)];
  expect(pointersAt(events, -1)).toEqual([]);
  expect(pointersAt(events, 0)).toEqual([{ id: 1, x: 500, y: 700 }]);
  expect(pointersAt(events, 15)).toEqual([{ id: 1, x: 400, y: 690 }]);
  expect(pointersAt(events, 20)).toEqual([]);
});

test('pointersAt: cancel counts as up', () => {
  expect(pointersAt([ev(0, 1, 'down', 1, 2), ev(5, 1, 'cancel', 1, 2)], 5)).toEqual([]);
});

test('pointersAt: order is by first contact, and a second finger survives the first lifting', () => {
  const events = [ev(0, 7, 'down', 10, 10), ev(5, 3, 'down', 20, 20), ev(8, 7, 'move', 11, 11), ev(12, 7, 'up', 11, 11), ev(14, 3, 'move', 25, 25)];
  expect(pointersAt(events, 9)).toEqual([{ id: 7, x: 11, y: 11 }, { id: 3, x: 20, y: 20 }]);
  expect(pointersAt(events, 14)).toEqual([{ id: 3, x: 25, y: 25 }]);
});
