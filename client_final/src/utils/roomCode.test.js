import assert from 'node:assert/strict';
import test from 'node:test';
import { isRoomCodeValid, normalizeRoomCode } from './roomCode.js';

test('accepts and canonicalizes the supported room formats', () => {
  for (const value of ['A1.105', 'B3.214', 'C7.212', 'D2.308']) assert.equal(isRoomCodeValid(value), true);
  assert.equal(normalizeRoomCode(' c7.212 '), 'C7.212');
});

test('rejects invalid building and room components', () => {
  for (const value of ['E1.105', 'F-CSEN502-1-lecture', 'A.105', 'A11.105', 'A1.12', 'A1-105']) assert.equal(isRoomCodeValid(value), false);
});
