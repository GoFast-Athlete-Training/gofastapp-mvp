import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HARDCODED_COACH_TRAINING_PLATFORM_FEE_BPS,
  splitCoachTrainingAmount,
} from './coach-training-platform-fee';

test('splitCoachTrainingAmount uses 5% default bps on whole dollars', () => {
  const split = splitCoachTrainingAmount(10_000, HARDCODED_COACH_TRAINING_PLATFORM_FEE_BPS);
  assert.equal(split.platformFeeCents, 500);
  assert.equal(split.coachShareCents, 9500);
});

test('splitCoachTrainingAmount rounds fee and keeps remainder with the coach', () => {
  const split = splitCoachTrainingAmount(99, 500);
  assert.equal(split.platformFeeCents + split.coachShareCents, 99);
  assert.equal(split.platformFeeCents, 5);
});
