import assert from "node:assert/strict";
import test from "node:test";
import {
  peekGoogleOAuthCapability,
  resolveGoogleOAuthForwardTarget,
} from "./google-oauth-callback-routing";

test("peekGoogleOAuthCapability reads capability from state payload", () => {
  const payload = Buffer.from(
    JSON.stringify({ purpose: "google_oauth", capability: "gmail_read", operatorId: "x", exp: 9_999_999_999_999 }),
  ).toString("base64url");
  const state = `${payload}.fake-mac`;
  assert.equal(peekGoogleOAuthCapability(state), "gmail_read");
});

test("resolveGoogleOAuthForwardTarget routes calendar to Admin callback", () => {
  const target = resolveGoogleOAuthForwardTarget("calendar");
  assert.match(target, /\/api\/scheduler\/google\/callback$/);
});

test("resolveGoogleOAuthForwardTarget routes gmail to Sponsor Manage integrations callback", () => {
  const target = resolveGoogleOAuthForwardTarget("gmail_read");
  assert.match(target, /\/api\/integrations\/google\/callback$/);
});