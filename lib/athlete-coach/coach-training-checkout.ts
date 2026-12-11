import {
  AthleteCoachRegistrationMembershipStatus,
  AthleteCoachRegistrationPaymentStatus,
  AthleteCoachRegistrationStatus,
  AthleteTrainingPaymentStatus,
} from "@prisma/client";
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import {
  AthletePayoutSetupRequiredError,
  requireAthletePayoutDestination,
} from "@/lib/sponsorship/athlete-stripe-connect-service";
import {
  resolveCoachTrainingPlatformFeeBps,
  splitCoachTrainingAmount,
} from "@/lib/athlete-coach/coach-training-platform-fee";
import { getGoFastAppPublicUrl } from "@/lib/gofast-app-public-url";
import { ATHLETE_COACH_TRAINING_CHECKOUT_TYPE } from "@/lib/athlete-coach/coach-training-webhook";

function getStripe(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) throw new Error("STRIPE_SECRET_KEY is not configured");
  return new Stripe(secretKey, { apiVersion: "2026-02-25.clover" });
}

export function coachTrainingCheckoutPath(registrationId: string): string {
  return `/coach-checkout/${encodeURIComponent(registrationId)}`;
}

export function coachTrainingCheckoutSuccessPath(registrationId: string): string {
  return `${coachTrainingCheckoutPath(registrationId)}/success`;
}

export class CoachTrainingCheckoutError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "CoachTrainingCheckoutError";
    this.status = status;
  }
}

export async function createCoachTrainingCheckoutSession(input: {
  registrationId: string;
  payerAthleteId: string;
  successUrl?: string;
  cancelUrl?: string;
}): Promise<{ checkoutUrl: string; sessionId: string; paymentId: string }> {
  const registration = await prisma.athlete_coach_registrations.findUnique({
    where: { id: input.registrationId },
    select: {
      id: true,
      name: true,
      priceCents: true,
      status: true,
      coachAthleteId: true,
    },
  });
  if (!registration || registration.status !== AthleteCoachRegistrationStatus.OPEN) {
    throw new CoachTrainingCheckoutError("Registration is not open", 404);
  }
  if (registration.coachAthleteId === input.payerAthleteId) {
    throw new CoachTrainingCheckoutError("Coaches cannot purchase their own program", 400);
  }

  const amountCents = registration.priceCents;
  if (amountCents == null || amountCents <= 0) {
    throw new CoachTrainingCheckoutError("This registration does not require payment", 400);
  }

  let destinationAccountId: string;
  try {
    destinationAccountId = await requireAthletePayoutDestination(registration.coachAthleteId);
  } catch (error) {
    if (error instanceof AthletePayoutSetupRequiredError) {
      throw new CoachTrainingCheckoutError(
        "This coach has not finished Stripe payout setup",
        409,
      );
    }
    throw error;
  }

  const existingMembership = await prisma.athlete_coach_registration_memberships.findUnique({
    where: {
      registrationId_athleteId: {
        registrationId: registration.id,
        athleteId: input.payerAthleteId,
      },
    },
  });
  if (
    existingMembership?.status === AthleteCoachRegistrationMembershipStatus.ACTIVE &&
    existingMembership.paymentStatus === AthleteCoachRegistrationPaymentStatus.PAID
  ) {
    throw new CoachTrainingCheckoutError("You already have an active paid seat", 409);
  }

  const membership =
    existingMembership ??
    (await prisma.athlete_coach_registration_memberships.create({
      data: {
        registrationId: registration.id,
        athleteId: input.payerAthleteId,
        coachAthleteId: registration.coachAthleteId,
        status: AthleteCoachRegistrationMembershipStatus.ACTIVE,
        paymentStatus: AthleteCoachRegistrationPaymentStatus.UNPAID,
      },
    }));

  const payment = await prisma.athlete_training_payments.create({
    data: {
      registrationId: registration.id,
      registrationMembershipId: membership.id,
      athleteId: input.payerAthleteId,
      coachAthleteId: registration.coachAthleteId,
      amountCents,
      currency: "usd",
      status: AthleteTrainingPaymentStatus.PENDING,
    },
  });

  const feeBps = resolveCoachTrainingPlatformFeeBps();
  const { platformFeeCents } = splitCoachTrainingAmount(amountCents, feeBps);
  const appBase = getGoFastAppPublicUrl();
  const successUrl =
    input.successUrl?.trim() ||
    `${appBase}${coachTrainingCheckoutSuccessPath(registration.id)}`;
  const cancelUrl =
    input.cancelUrl?.trim() || `${appBase}${coachTrainingCheckoutPath(registration.id)}`;

  const metadata = {
    type: ATHLETE_COACH_TRAINING_CHECKOUT_TYPE,
    paymentId: payment.id,
    registrationId: registration.id,
    membershipId: membership.id,
    athleteId: input.payerAthleteId,
    coachAthleteId: registration.coachAthleteId,
    stripeConnectAccountId: destinationAccountId,
    platformFeeBps: String(feeBps),
  };

  const stripe = getStripe();
  const paymentIntentData: Stripe.Checkout.SessionCreateParams.PaymentIntentData = {
    transfer_data: { destination: destinationAccountId },
    metadata,
  };
  if (platformFeeCents > 0) {
    paymentIntentData.application_fee_amount = platformFeeCents;
  }

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    success_url: successUrl,
    cancel_url: cancelUrl,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: amountCents,
          product_data: {
            name: registration.name,
            description: "GoFast coaching program",
          },
        },
      },
    ],
    payment_intent_data: paymentIntentData,
    metadata,
  });

  if (!session.url) {
    throw new CoachTrainingCheckoutError("Stripe Checkout session did not return a URL", 502);
  }

  await prisma.athlete_training_payments.update({
    where: { id: payment.id },
    data: { stripeCheckoutSessionId: session.id },
  });

  return {
    checkoutUrl: session.url,
    sessionId: session.id,
    paymentId: payment.id,
  };
}
