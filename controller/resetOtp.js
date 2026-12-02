import crypto from "crypto";

export const hashOtp = (email, otp, secret) => crypto
  .createHmac("sha256", secret)
  .update(`${email.toLowerCase()}:${otp}`)
  .digest("hex");

const encryptionKey = (secret) => crypto.createHash("sha256").update(secret).digest();

export const encryptOtp = (otp, secret) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(otp, "utf8"), cipher.final()]);
  return [
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    encrypted.toString("base64"),
  ].join(".");
};

export const decryptOtp = (value, secret) => {
  const parts = value.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted reset code");
  }

  const [encodedIv, encodedTag, encodedOtp] = parts;
  const iv = Buffer.from(encodedIv, "base64");
  const tag = Buffer.from(encodedTag, "base64");
  const encrypted = Buffer.from(encodedOtp, "base64");
  if (iv.length !== 12 || tag.length !== 16 || encrypted.length !== 6) {
    throw new Error("Invalid encrypted reset code");
  }

  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(secret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
};

export const prepareResetOtp = (user, email, secret, ttlMinutes, now = Date.now()) => {
  const currentExpiresAt = user.resetOtpExpiresAt
    ? new Date(user.resetOtpExpiresAt).getTime()
    : 0;

  if (user.resetOtpHash && user.resetOtpCiphertext && currentExpiresAt > now) {
    try {
      const currentOtp = decryptOtp(user.resetOtpCiphertext, secret);
      const storedHash = Buffer.from(user.resetOtpHash, "hex");
      const expectedHash = Buffer.from(hashOtp(email, currentOtp, secret), "hex");
      if (/^\d{6}$/.test(currentOtp) &&
        storedHash.length === expectedHash.length &&
        crypto.timingSafeEqual(storedHash, expectedHash)) {
        const expiresAt = new Date(now + ttlMinutes * 60 * 1000);
        return {
          otp: currentOtp,
          expiresAt,
          updates: { resetOtpExpiresAt: expiresAt },
        };
      }
    } catch (error) {
      console.warn("Unable to reuse the active reset code; issuing a new one:", error.message);
    }
  }

  const otp = crypto.randomInt(100000, 1000000).toString();
  const expiresAt = new Date(now + ttlMinutes * 60 * 1000);
  return {
    otp,
    expiresAt,
    updates: {
      resetOtpHash: hashOtp(email, otp, secret),
      resetOtpCiphertext: encryptOtp(otp, secret),
      resetOtpExpiresAt: expiresAt,
      resetOtpAttempts: 0,
    },
  };
};
