import {
  AthleteCoachRegistrationMembershipStatus,
  AthleteCoachRegistrationPaymentStatus,
  AthleteTrainingPaymentStatus,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type Stripe from "stripe";

export const ATHLETE_COACH_TRAINING_CHECKOUT_TYPE = "athlete_coach_training";

export class CoachTrainingWebhookValidationError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "CoachTrainingWebhookValidationError";
    this.status = status;
  }
}

export function isAthleteCoachTrainingCheckoutSession(
  session: Stripe.Checkout.Session,
): boolean {
  return session.metadata?.type === ATHLETE_COACH_TRAINING_CHECKOUT_TYPE;
}

export function validateAthleteCoachTrainingCheckoutSession(
  session: Stripe.Checkout.Session,
): { paymentId: string } {
  if (!isAthleteCoachTrainingCheckoutSession(session)) {
    throw new CoachTrainingWebhookValidationError("Not an athlete coach training checkout session");
  }
  if (session.payment_status !== "paid") {
    throw new CoachTrainingWebhookValidationError("Checkout session is not paid");
  }
  const paymentId = session.metadata?.paymentId?.trim();
  if (!paymentId) {
    throw new CoachTrainingWebhookValidationError("Missing paymentId metadata");
  }
  return { paymentId };
}

function resolvePaymentIntentId(session: Stripe.Checkout.Session): string | null {
  if (typeof session.payment_intent === "string") return session.payment_intent;
  return session.payment_intent?.id ?? null;
}

export type CoachTrainingCheckoutResult = {
  handled: boolean;
  newlyActivated: boolean;
  paymentId?: string;
};

export async function handleAthleteCoachTrainingCheckoutCompleted(
  session: Stripe.Checkout.Session,
): Promise<CoachTrainingCheckoutResult> {
  if (!isAthleteCoachTrainingCheckoutSession(session)) {
    return { handled: false, newlyActivated: false };
  }

  const { paymentId } = validateAthleteCoachTrainingCheckoutSession(session);
  const payment = await prisma.athlete_training_payments.findUnique({
    where: { id: paymentId },
  });
  if (!payment) {
    throw new CoachTrainingWebhookValidationError("Training payment not found", 404);
  }

  if (
    payment.stripeCheckoutSessionId &&
    payment.stripeCheckoutSessionId !== session.id
  ) {
    throw new CoachTrainingWebhookValidationError("Checkout session id mismatch");
  }

  const amountPaidCents = session.amount_total ?? 0;
  if (payment.amountCents !== amountPaidCents) {
    throw new CoachTrainingWebhookValidationError("Paid amount does not match quoted amount");
  }

  const sessionCurrency = (session.currency ?? "usd").toLowerCase();
  if (payment.currency.toLowerCase() !== sessionCurrency) {
    throw new CoachTrainingWebhookValidationError("Paid currency does not match quoted currency");
  }

  if (payment.status === AthleteTrainingPaymentStatus.SUCCEEDED) {
    return { handled: true, newlyActivated: false, paymentId };
  }

  if (payment.status !== AthleteTrainingPaymentStatus.PENDING) {
    throw new CoachTrainingWebhookValidationError(
      `Payment status ${payment.status} cannot be finalized`,
    );
  }

  const paymentIntentId = resolvePaymentIntentId(session);

  await prisma.$transaction(async (tx) => {
    await tx.athlete_training_payments.update({
      where: { id: payment.id },
      data: {
        status: AthleteTrainingPaymentStatus.SUCCEEDED,
        stripeCheckoutSessionId: session.id,
        stripePaymentIntentId: paymentIntentId,
      },
    });

    if (payment.registrationMembershipId) {
      await tx.athlete_coach_registration_memberships.update({
        where: { id: payment.registrationMembershipId },
        data: {
          status: AthleteCoachRegistrationMembershipStatus.ACTIVE,
          paymentStatus: AthleteCoachRegistrationPaymentStatus.PAID,
        },
      });
    }
  });

  return { handled: true, newlyActivated: true, paymentId };
}

export async function handleAthleteCoachTrainingChargeRefunded(
  charge: Stripe.Charge,
): Promise<{ handled: boolean }> {
  const metadata = charge.metadata ?? {};
  if (metadata.type !== ATHLETE_COACH_TRAINING_CHECKOUT_TYPE) {
    return { handled: false };
  }

  const paymentId = metadata.paymentId?.trim();
  if (!paymentId) {
    throw new CoachTrainingWebhookValidationError("Missing paymentId metadata on refund");
  }

  const payment = await prisma.athlete_training_payments.findUnique({
    where: { id: paymentId },
  });
  if (!payment) {
    throw new CoachTrainingWebhookValidationError("Training payment not found", 404);
  }

  await prisma.$transaction(async (tx) => {
    await tx.athlete_training_payments.update({
      where: { id: payment.id },
      data: { status: AthleteTrainingPaymentStatus.REFUNDED },
    });
    if (payment.registrationMembershipId) {
      await tx.athlete_coach_registration_memberships.update({
        where: { id: payment.registrationMembershipId },
        data: {
          paymentStatus: AthleteCoachRegistrationPaymentStatus.UNPAID,
        },
      });
    }
  });

  return { handled: true };
}
