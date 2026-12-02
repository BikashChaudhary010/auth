import assert from "node:assert/strict";
import test from "node:test";
import { decryptOtp, hashOtp, prepareResetOtp } from "../controller/resetOtp.js";

const email = "reset@example.com";
const secret = "test-reset-secret";

test("resending an active reset code reuses the emailed code", () => {
  const user = {};
  const issued = prepareResetOtp(user, email, secret, 2, 1_000);
  Object.assign(user, issued.updates);
  user.resetOtpAttempts = 3;

  assert.match(issued.otp, /^\d{6}$/);
  assert.equal(hashOtp(email, issued.otp, secret), user.resetOtpHash);
  assert.equal(decryptOtp(user.resetOtpCiphertext, secret), issued.otp);

  const resent = prepareResetOtp(user, email, secret, 2, 30_000);
  assert.equal(resent.otp, issued.otp);
  assert.equal(resent.expiresAt.getTime(), 150_000);
  assert.deepEqual(resent.updates, { resetOtpExpiresAt: resent.expiresAt });
  assert.equal(user.resetOtpAttempts, 3);
});

test("an expired reset code is replaced with a fresh code record", () => {
  const user = {};
  const issued = prepareResetOtp(user, email, secret, 1, 1_000);
  Object.assign(user, issued.updates);

  const renewed = prepareResetOtp(user, email, secret, 1, 61_001);

  assert.ok(renewed.updates);
  assert.equal(hashOtp(email, renewed.otp, secret), renewed.updates.resetOtpHash);
  assert.equal(decryptOtp(renewed.updates.resetOtpCiphertext, secret), renewed.otp);
  assert.equal(renewed.expiresAt.getTime(), 121_001);
});
