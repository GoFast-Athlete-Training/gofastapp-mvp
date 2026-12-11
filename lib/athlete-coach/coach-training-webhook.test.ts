import assert from 'node:assert/strict';
import test from 'node:test';
import type Stripe from 'stripe';
import {
  isAthleteCoachTrainingCheckoutSession,
  validateAthleteCoachTrainingCheckoutSession,
  CoachTrainingWebhookValidationError,
} from './coach-training-webhook';

function baseSession(
  overrides: Partial<Stripe.Checkout.Session> = {},
): Stripe.Checkout.Session {
  return {
    id: 'cs_test_coach',
    object: 'checkout.session',
    payment_status: 'paid',
    amount_total: 9900,
    currency: 'usd',
    metadata: {
      type: 'athlete_coach_training',
      paymentId: 'pay_1',
      registrationId: 'reg_1',
      athleteId: 'ath_1',
      coachAthleteId: 'coach_1',
    },
    ...overrides,
  } as Stripe.Checkout.Session;
}

test('isAthleteCoachTrainingCheckoutSession detects training metadata', () => {
  assert.equal(isAthleteCoachTrainingCheckoutSession(baseSession()), true);
  assert.equal(
    isAthleteCoachTrainingCheckoutSession(baseSession({ metadata: { type: 'brand_partnership' } })),
    false,
  );
});

test('validateAthleteCoachTrainingCheckoutSession rejects unpaid sessions', () => {
  assert.throws(
    () =>
      validateAthleteCoachTrainingCheckoutSession(
        baseSession({ payment_status: 'unpaid' }),
      ),
    CoachTrainingWebhookValidationError,
  );
});

test('validateAthleteCoachTrainingCheckoutSession requires paymentId', () => {
  assert.throws(
    () =>
      validateAthleteCoachTrainingCheckoutSession(
        baseSession({ metadata: { type: 'athlete_coach_training' } }),
      ),
    CoachTrainingWebhookValidationError,
  );
});

test('validateAthleteCoachTrainingCheckoutSession returns paymentId', () => {
  const { paymentId } = validateAthleteCoachTrainingCheckoutSession(baseSession());
  assert.equal(paymentId, 'pay_1');
});
