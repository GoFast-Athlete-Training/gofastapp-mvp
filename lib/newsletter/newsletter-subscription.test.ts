import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isNewsletterSubscribed } from "@/lib/newsletter/newsletter-subscription";

describe("isNewsletterSubscribed", () => {
  it("defaults missing preference to subscribed", () => {
    assert.equal(isNewsletterSubscribed(null), true);
    assert.equal(isNewsletterSubscribed(undefined), true);
  });

  it("respects explicit unsubscribed row", () => {
    assert.equal(isNewsletterSubscribed({ newsletterSubscribed: false }), false);
    assert.equal(isNewsletterSubscribed({ newsletterSubscribed: true }), true);
  });
});