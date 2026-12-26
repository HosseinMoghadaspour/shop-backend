import crypto from "node:crypto";

const ADMIN_PASSWORD_SCRYPT_OPTIONS = {
  N: 1 << 14,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
};

export function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derivedKey = crypto.scryptSync(
    password,
    salt,
    64,
    ADMIN_PASSWORD_SCRYPT_OPTIONS,
  );

  return `scrypt$${salt.toString("base64url")}$${derivedKey.toString("base64url")}`;
}

/**
 * Performs one full scrypt derivation without using the result. Failure paths
 * call it so response timing stays close to a real password check and does not
 * reveal whether the account exists or which credential format it uses.
 */
export function spendPasswordHashWork(password: string): void {
  crypto.scryptSync(
    password,
    Buffer.alloc(16),
    64,
    ADMIN_PASSWORD_SCRYPT_OPTIONS,
  );
}

export function isAdminPasswordHash(
  value: string | null | undefined,
): value is string {
  if (!value) return false;

  const [algorithm, saltValue, keyValue, ...extra] = value.split("$");
  if (algorithm !== "scrypt" || !saltValue || !keyValue || extra.length > 0) {
    return false;
  }

  try {
    return (
      Buffer.from(saltValue, "base64url").length === 16 &&
      Buffer.from(keyValue, "base64url").length === 64
    );
  } catch {
    return false;
  }
}

export function verifyAdminPasswordHash(
  password: string,
  storedHash: string,
): boolean {
  try {
    if (!isAdminPasswordHash(storedHash)) return false;

    const [, saltValue, keyValue] = storedHash.split("$");
    const salt = Buffer.from(saltValue, "base64url");
    const expectedKey = Buffer.from(keyValue, "base64url");

    const actualKey = crypto.scryptSync(
      password,
      salt,
      expectedKey.length,
      ADMIN_PASSWORD_SCRYPT_OPTIONS,
    );

    return crypto.timingSafeEqual(expectedKey, actualKey);
  } catch {
    return false;
  }
}
