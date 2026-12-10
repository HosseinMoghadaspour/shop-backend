import crypto from "node:crypto";

import { prisma } from "../../lib/prisma.js";
import { redis } from "../../lib/redis.js";
import { create as createPerson } from "../persons/person.repository.js";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type AuthKind = "customer" | "admin";

export type SessionRole = "CUSTOMER" | "ADMIN";

export interface SessionRecord {
  sessionId: string;
  userId: number;
  kind: AuthKind;
  createdAt: number;
  lastActivityAt: number;
  absoluteExpiresAt: number;
  idleExpiresAt: number;
  expiresAt: number;
  ip?: string;
  userAgent?: string;
}

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const SESSION_COOKIE_NAME = "shop_session";

export const CUSTOMER_SESSION_TTL_SECONDS =
  60 * 60 * 24 * 30;

export const SESSION_TTL_SECONDS =
  CUSTOMER_SESSION_TTL_SECONDS;

const OTP_TTL_SECONDS = 60 * 3;
const OTP_COOLDOWN_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;

const OTP_PHONE_LIMIT = 5;
const OTP_PHONE_WINDOW_SECONDS = 60 * 15;

const OTP_IP_LIMIT = 20;
const OTP_IP_WINDOW_SECONDS = 60 * 15;

const CUSTOMER_ABSOLUTE_SECONDS =
  60 * 60 * 24 * 30;

const CUSTOMER_IDLE_SECONDS =
  60 * 60 * 24 * 7;

// Admin sessions expire after 30 days without activity.
// The one-year absolute cap is a safety limit for continuously active sessions.
const ADMIN_ABSOLUTE_SECONDS =
  60 * 60 * 24 * 365;

const ADMIN_IDLE_SECONDS =
  60 * 60 * 24 * 30;

const MAX_USER_AGENT_LENGTH = 512;

/* -------------------------------------------------------------------------- */
/* Redis Keys                                                                 */
/* -------------------------------------------------------------------------- */

function otpKey(
  kind: AuthKind,
  phone: string,
) {
  return `auth:otp:${kind}:${phone}`;
}

function otpCooldownKey(
  kind: AuthKind,
  phone: string,
) {
  return `auth:otp:cooldown:${kind}:${phone}`;
}

function otpPhoneRateKey(
  kind: AuthKind,
  phone: string,
) {
  return `auth:otp:rate:phone:${kind}:${phone}`;
}

function otpIpRateKey(
  kind: AuthKind,
  ip: string,
) {
  return `auth:otp:rate:ip:${kind}:${ip}`;
}

function sessionKey(
  tokenHash: string,
) {
  return `auth:session:${tokenHash}`;
}

function sessionOwnerKey(
  kind: AuthKind,
  userId: number,
) {
  return `auth:sessions:${kind}:${userId}`;
}

/* -------------------------------------------------------------------------- */
/* Secret                                                                     */
/* -------------------------------------------------------------------------- */

function getAuthSecret(): string {
  // Prefer the legacy variable first to preserve existing session hashes
  // on deployments that already have AUTH_SECRET configured.
  const secret =
    process.env.AUTH_SECRET ??
    process.env.AUTH_SESSION_SECRET;

  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "AUTH_SESSION_SECRET (or legacy AUTH_SECRET) is required in production.",
      );
    }

    return "development-only-auth-secret-change-me";
  }

  return secret;
}

/* -------------------------------------------------------------------------- */
/* Crypto                                                                     */
/* -------------------------------------------------------------------------- */

function hashToken(
  token: string,
): string {
  return crypto
    .createHmac(
      "sha256",
      getAuthSecret(),
    )
    .update(token)
    .digest("hex");
}

function hashOtp(
  kind: AuthKind,
  phone: string,
  otp: string,
): string {
  return crypto
    .createHmac(
      "sha256",
      getAuthSecret(),
    )
    .update(`${kind}:${phone}:${otp}`)
    .digest("hex");
}

function safeEqual(
  a: string,
  b: string,
): boolean {
  const aa = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");

  if (aa.length !== bb.length) {
    return false;
  }

  return crypto.timingSafeEqual(
    aa,
    bb,
  );
}

function generateSessionToken(): string {
  return crypto
    .randomBytes(32)
    .toString("base64url");
}

function generateSessionId(): string {
  return crypto
    .randomBytes(16)
    .toString("hex");
}

function generateOtp(): string {
  return crypto
    .randomInt(100000, 1000000)
    .toString();
}

const ADMIN_PASSWORD_SCRYPT_OPTIONS = {
  N: 1 << 14,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
};

const ADMIN_PASSWORD_RATE_WINDOW_SECONDS = 60 * 15;
const ADMIN_PASSWORD_USERNAME_LIMIT = 5;
const ADMIN_PASSWORD_IP_LIMIT = 30;
const INVALID_ADMIN_CREDENTIALS = "نام کاربری یا رمز عبور صحیح نیست.";

class AuthRateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthRateLimitError";
  }
}

function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derivedKey = crypto.scryptSync(
    password,
    salt,
    64,
    ADMIN_PASSWORD_SCRYPT_OPTIONS,
  );

  return "scrypt$" + salt.toString("base64url") + "$" + derivedKey.toString("base64url");
}

/**
 * Performs one full scrypt derivation without using the result. Failure paths
 * call it so response timing stays close to a real password check and does not
 * reveal whether the account exists or which credential format it uses.
 */
function spendPasswordHashWork(password: string): void {
  crypto.scryptSync(
    password,
    Buffer.alloc(16),
    64,
    ADMIN_PASSWORD_SCRYPT_OPTIONS,
  );
}

function isAdminPasswordHash(value: string | null | undefined): value is string {
  if (!value) return false;

  const [algorithm, saltValue, keyValue, ...extra] = value.split("$");
  if (
    algorithm !== "scrypt" ||
    !saltValue ||
    !keyValue ||
    extra.length > 0
  ) {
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

function verifyAdminPasswordHash(password: string, storedHash: string): boolean {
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

async function incrementRateCounter(key: string, limit: number): Promise<boolean> {
  const count = await redis.incr(key);

  if (count === 1) {
    await redis.expire(key, ADMIN_PASSWORD_RATE_WINDOW_SECONDS);
  }

  return count <= limit;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

export function normalizePhone(
  phone: string,
): string {
  return phone
    .trim()
    .replace(/\s+/g, "");
}

function normalizeUserAgent(
  userAgent?: string,
): string | undefined {
  if (!userAgent) {
    return undefined;
  }

  return userAgent.slice(
    0,
    MAX_USER_AGENT_LENGTH,
  );
}

function getSessionConfig(
  kind: AuthKind,
) {
  if (kind === "admin") {
    return {
      absoluteSeconds:
        ADMIN_ABSOLUTE_SECONDS,
      idleSeconds:
        ADMIN_IDLE_SECONDS,
    };
  }

  return {
    absoluteSeconds:
      CUSTOMER_ABSOLUTE_SECONDS,
    idleSeconds:
      CUSTOMER_IDLE_SECONDS,
  };
}

/* -------------------------------------------------------------------------- */
/* Customer / Admin Lookup                                                    */
/* -------------------------------------------------------------------------- */

export async function findCustomer(
  phone: string,
) {
  const normalizedPhone =
    normalizePhone(phone);

  return prisma.person.findFirst({
    where: {
      IsActive: true,

      OR: [
        {
          MobileNumber:
            normalizedPhone,
        },
        {
          MobileForSMS:
            normalizedPhone,
        },
      ],
    },
  });
}

export async function findAdmin(
  phone: string,
) {
  const normalizedPhone =
    normalizePhone(phone);

  return prisma.userInfo.findFirst({
    where: {
      Mobile:
        normalizedPhone,

      IsActive:
        true,

      IsAdmin:
        true,
    },
  });
}

/* -------------------------------------------------------------------------- */
/* OTP Rate Limit                                                             */
/* -------------------------------------------------------------------------- */

async function checkOtpRateLimit(
  kind: AuthKind,
  phone: string,
  ip: string,
) {
  const phoneKey =
    otpPhoneRateKey(
      kind,
      phone,
    );

  const ipKey =
    otpIpRateKey(
      kind,
      ip,
    );

  const phoneCount =
    await redis.incr(phoneKey);

  if (phoneCount === 1) {
    await redis.expire(
      phoneKey,
      OTP_PHONE_WINDOW_SECONDS,
    );
  }

  if (
    phoneCount >
    OTP_PHONE_LIMIT
  ) {
    throw new Error(
      "تعداد درخواست کد تأیید برای این شماره بیش از حد مجاز است.",
    );
  }

  const ipCount =
    await redis.incr(ipKey);

  if (ipCount === 1) {
    await redis.expire(
      ipKey,
      OTP_IP_WINDOW_SECONDS,
    );
  }

  if (
    ipCount >
    OTP_IP_LIMIT
  ) {
    throw new Error(
      "تعداد درخواست کد تأیید از این IP بیش از حد مجاز است.",
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Request OTP                                                                */
/* -------------------------------------------------------------------------- */


export async function requestOtp(
  kind: AuthKind,
  phone: string,
  ip: string,
) {
  // --------------------------------------------------
  // 1. Normalize phone
  // --------------------------------------------------

  const normalizedPhone = normalizePhone(phone);

  if (!normalizedPhone) {
    throw new Error("شماره موبایل الزامی است.");
  }

  // --------------------------------------------------
  // 2. Find user
  // --------------------------------------------------

  let user =
    kind === "customer"
      ? await findCustomer(normalizedPhone)
      : await findAdmin(normalizedPhone);

  if (!user && kind === "customer") {
    const existingCustomer =
      await prisma.person.findFirst({
        where: {
          OR: [
            {
              MobileNumber: normalizedPhone,
            },
            {
              MobileForSMS: normalizedPhone,
            },
          ],
        },
      });

    if (existingCustomer) {
      user = existingCustomer;
    } else {
      user = await createPerson({
        MobileNumber: normalizedPhone,
      });
    }
  }

  // --------------------------------------------------
  // 3. User validation
  // --------------------------------------------------

  if (!user) {
    if (kind === "admin") {
      throw new Error(
        "شما مدیر نیستید و اجازه ورود به پنل مدیریت را ندارید.",
      );
    }

    return {
      success: true,
      message:
        "اگر این شماره قابل استفاده باشد، کد تأیید ارسال خواهد شد.",
    };
  }

  // --------------------------------------------------
  // 4. Check cooldown
  // --------------------------------------------------

  const cooldownKey = otpCooldownKey(
    kind,
    normalizedPhone,
  );

  const cooldownExists = await redis.exists(
    cooldownKey,
  );

  if (cooldownExists) {
    throw new Error(
      "لطفاً قبل از درخواست کد جدید کمی صبر کنید.",
    );
  }

  // --------------------------------------------------
  // 5. Rate limit
  // --------------------------------------------------

  await checkOtpRateLimit(
    kind,
    normalizedPhone,
    ip,
  );

  // --------------------------------------------------
  // 6. Generate OTP
  // --------------------------------------------------

  const otp = generateOtp();

  const otpHash = hashOtp(
    kind,
    normalizedPhone,
    otp,
  );

  const key = otpKey(
    kind,
    normalizedPhone,
  );

  const payload = JSON.stringify({
    hash: otpHash,
    attempts: 0,
    createdAt: Date.now(),
  });

  // --------------------------------------------------
  // 7. Save OTP in Redis
  // --------------------------------------------------

  await redis.set(
    key,
    payload,
    {
      EX: OTP_TTL_SECONDS,
    },
  );

  await redis.set(
    cooldownKey,
    "1",
    {
      EX: OTP_COOLDOWN_SECONDS,
    },
  );

  // --------------------------------------------------
  // 8. Development mode
  // --------------------------------------------------

  if (process.env.NODE_ENV !== "production") {
    console.log(
      `[OTP] Development code generated for ${kind}`,
    );

    return {
      success: true,
      message: "کد تأیید ایجاد شد.",
      developmentOtp: otp,
    };
  }

  // --------------------------------------------------
  // 9. Check Kavenegar configuration
  // --------------------------------------------------

  const apiKey = process.env.KAVENEGAR_API_KEY;

  if (!apiKey) {
    await Promise.all([
      redis.del(key),
      redis.del(cooldownKey),
    ]);

    console.error(
      "[OTP] KAVENEGAR_API_KEY is missing.",
    );

    throw new Error(
      "تنظیمات سرویس پیامک کامل نیست.",
    );
  }

  // --------------------------------------------------
  // 10. Prepare Kavenegar request
  // --------------------------------------------------

  const smsUrl = new URL(
    `https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/verify/lookup.json`,
  );

  smsUrl.searchParams.set(
    "receptor",
    normalizedPhone,
  );

  smsUrl.searchParams.set(
    "token",
    otp,
  );

  smsUrl.searchParams.set(
    "template",
    "login",
  );

  // --------------------------------------------------
  // 11. Send SMS
  // --------------------------------------------------

  try {
    const response = await fetch(
      smsUrl,
      {
        method: "GET",
        signal: AbortSignal.timeout(15000),
      },
    );

    const result = await response.json() as {
      return?: {
        status?: number;
        message?: string;
      };

      entries?: {
        status?: number;
        statustext?: string;
      } | {
        status?: number;
        statustext?: string;
      }[];
    };

    const smsEntry = Array.isArray(result.entries)
      ? result.entries[0]
      : result.entries;

    // ------------------------------------------------
    // 12. Validate API response
    // ------------------------------------------------

    if (
      !response.ok ||
      result.return?.status !== 200
    ) {
      console.error(
        "[OTP] Kavenegar API rejected request:",
        {
          httpStatus: response.status,
          apiStatus: result.return?.status,
          apiMessage: result.return?.message,
        },
      );

      throw new Error(
        "Kavenegar API rejected request.",
      );
    }

    // ------------------------------------------------
    // 13. Log SMS status
    // ------------------------------------------------

    console.log(
      "[OTP] Kavenegar accepted request:",
      {
        apiStatus: result.return?.status,
        smsStatus: smsEntry?.status,
        smsStatusText: smsEntry?.statustext,
      },
    );

  } catch (error) {
    // ------------------------------------------------
    // 14. Cleanup after failure
    // ------------------------------------------------

    console.error(
      "[OTP] SMS sending failed:",
      error instanceof Error
        ? error.message
        : error,
    );

    await Promise.all([
      redis.del(key),
      redis.del(cooldownKey),
    ]);

    throw new Error(
      "ارسال کد تأیید با خطا مواجه شد. لطفاً دوباره تلاش کنید.",
    );
  }

  // --------------------------------------------------
  // 15. Success
  // --------------------------------------------------

  return {
    success: true,
    message: "کد تأیید ارسال شد.",
  };
}


async function createAuthSession<T extends { RowID: number }>(
  kind: AuthKind,
  user: T,
  ip?: string,
  userAgent?: string,
) {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const sessionId = generateSessionId();
  const now = Date.now();
  const config = getSessionConfig(kind);
  const absoluteExpiresAt = now + config.absoluteSeconds * 1000;
  const idleExpiresAt = Math.min(
    now + config.idleSeconds * 1000,
    absoluteExpiresAt,
  );

  const session: SessionRecord = {
    sessionId,
    userId: user.RowID,
    kind,
    createdAt: now,
    lastActivityAt: now,
    absoluteExpiresAt,
    idleExpiresAt,
    expiresAt: absoluteExpiresAt,
    ip,
    userAgent: normalizeUserAgent(userAgent),
  };

  const ttlSeconds = Math.max(
    1,
    Math.ceil((idleExpiresAt - now) / 1000),
  );

  await redis.set(
    sessionKey(tokenHash),
    JSON.stringify(session),
    { EX: ttlSeconds },
  );

  const ownerKey = sessionOwnerKey(kind, user.RowID);

  await redis.zAdd(ownerKey, {
    score: absoluteExpiresAt,
    value: tokenHash,
  });

  await redis.expire(ownerKey, config.absoluteSeconds + 60 * 60);

  return { token, session, user };
}

/* -------------------------------------------------------------------------- */
/* Admin password login                                                       */
/* -------------------------------------------------------------------------- */

export async function loginAdminWithPassword(
  userLoginName: string,
  password: string,
  ip?: string,
  userAgent?: string,
) {
  const normalizedLoginName = userLoginName.trim();

  if (!normalizedLoginName || normalizedLoginName.length > 50) {
    throw new Error(INVALID_ADMIN_CREDENTIALS);
  }

  if (!password || password.length > 256) {
    throw new Error(INVALID_ADMIN_CREDENTIALS);
  }

  const usernameDigest = crypto
    .createHash("sha256")
    .update(normalizedLoginName.toLowerCase())
    .digest("hex");
  const ipDigest = crypto
    .createHash("sha256")
    .update(ip || "unknown")
    .digest("hex");

  // Scope the username counter to the requesting IP so a third party
  // cannot lock every admin out by repeatedly guessing a known username.
  const usernameIpDigest = crypto
    .createHash("sha256")
    .update(`${usernameDigest}:${ipDigest}`)
    .digest("hex");
  const usernameRateKey = `auth:admin-password:rate:user-ip:${usernameIpDigest}`;
  const ipRateKey = `auth:admin-password:rate:ip:${ipDigest}`;

  const [usernameAllowed, ipAllowed] = await Promise.all([
    incrementRateCounter(usernameRateKey, ADMIN_PASSWORD_USERNAME_LIMIT),
    incrementRateCounter(ipRateKey, ADMIN_PASSWORD_IP_LIMIT),
  ]);

  if (!usernameAllowed || !ipAllowed) {
    throw new AuthRateLimitError(
      "تعداد تلاش‌های ورود بیش از حد مجاز است. لطفاً ۱۵ دقیقه دیگر دوباره تلاش کنید.",
    );
  }

  const admin = await prisma.userInfo.findUnique({
    where: { UserLoginName: normalizedLoginName },
  });

  if (!admin || !admin.IsActive || !admin.IsAdmin) {
    spendPasswordHashWork(password);
    throw new Error(INVALID_ADMIN_CREDENTIALS);
  }

  let passwordValid = false;
  let verifiedHash: string | null = null;
  let passwordHashWorkDone = false;

  // The primary column is authoritative once it contains a recognized scrypt hash.
  // While it still holds legacy ERP plaintext, the plaintext is checked first
  // because the ERP remains the source of truth for password changes. The
  // transitional hash column written by the earlier deployment is only a
  // fallback, so a stale hash cannot lock an admin out after an ERP password
  // change.
  if (isAdminPasswordHash(admin.UserLoginPassword)) {
    passwordHashWorkDone = true;
    passwordValid = verifyAdminPasswordHash(password, admin.UserLoginPassword);
    if (passwordValid) verifiedHash = admin.UserLoginPassword;
  } else if (safeEqual(admin.UserLoginPassword, password)) {
    passwordValid = true;
  } else if (isAdminPasswordHash(admin.UserLoginPasswordHash)) {
    passwordHashWorkDone = true;
    passwordValid = verifyAdminPasswordHash(password, admin.UserLoginPasswordHash);
    if (passwordValid) verifiedHash = admin.UserLoginPasswordHash;
  }

  if (!passwordValid) {
    // Keep the failure timing comparable to a real hash verification.
    if (!passwordHashWorkDone) spendPasswordHashWork(password);
    throw new Error(INVALID_ADMIN_CREDENTIALS);
  }

  // Store the hash in the original UserLoginPassword column and clear the
  // transitional column so the plaintext password is no longer retained.
  const passwordHash = verifiedHash ?? hashAdminPassword(password);
  if (
    admin.UserLoginPassword !== passwordHash ||
    admin.UserLoginPasswordHash !== null
  ) {
    await prisma.userInfo.update({
      where: { RowID: admin.RowID },
      data: {
        UserLoginPassword: passwordHash,
        UserLoginPasswordHash: null,
      },
    });
  }

  // Keep the in-memory user object consistent with the persisted credential.
  admin.UserLoginPassword = passwordHash;
  admin.UserLoginPasswordHash = null;

  await redis.del(usernameRateKey);

  return createAuthSession("admin", admin, ip, userAgent);
}

/* -------------------------------------------------------------------------- */
/* Verify OTP                                                                 */
/* -------------------------------------------------------------------------- */

export async function verifyOtp(
  kind: AuthKind,
  phone: string,
  otp: string,
  ip?: string,
  userAgent?: string,
) {
  const normalizedPhone =
    normalizePhone(phone);

  if (!normalizedPhone) {
    throw new Error(
      "شماره موبایل الزامی است.",
    );
  }

  if (!/^\d{6}$/.test(otp)) {
    throw new Error(
      "کد تأیید نامعتبر است.",
    );
  }

  const key =
    otpKey(
      kind,
      normalizedPhone,
    );

  const raw =
    await redis.get(key);

  if (!raw) {
    throw new Error(
      "کد تأیید منقضی شده یا وجود ندارد.",
    );
  }

  let data: {
    hash: string;
    attempts: number;
    createdAt: number;
  };

  try {
    data =
      JSON.parse(raw);
  } catch {
    await redis.del(key);

    throw new Error(
      "اطلاعات کد تأیید نامعتبر است.",
    );
  }

  if (
    data.attempts >=
    OTP_MAX_ATTEMPTS
  ) {
    await redis.del(key);

    throw new Error(
      "تعداد تلاش‌های مجاز برای این کد به پایان رسیده است.",
    );
  }

  const incomingHash =
    hashOtp(
      kind,
      normalizedPhone,
      otp,
    );

  const valid =
    safeEqual(
      data.hash,
      incomingHash,
    );

  if (!valid) {
    data.attempts += 1;

    const ttl =
      await redis.ttl(key);

    if (ttl > 0) {
      await redis.set(
        key,
        JSON.stringify(data),
        {
          EX: ttl,
        },
      );
    }

    if (
      data.attempts >=
      OTP_MAX_ATTEMPTS
    ) {
      await redis.del(key);

      throw new Error(
        "تعداد تلاش‌های مجاز برای این کد به پایان رسیده است.",
      );
    }

    throw new Error(
      "کد تأیید اشتباه است.",
    );
  }

  /**
   * OTP is one-time.
   */
  await redis.del(key);

  const user =
    kind === "customer"
      ? await findCustomer(
          normalizedPhone,
        )
      : await findAdmin(
          normalizedPhone,
        );

  if (!user) {
    throw new Error(
      "کاربر فعال پیدا نشد.",
    );
  }

  return createAuthSession(kind, user, ip, userAgent);
}

/* -------------------------------------------------------------------------- */
/* Get Session                                                                */
/* -------------------------------------------------------------------------- */

export async function getSession(
  token: string,
): Promise<SessionRecord | null> {
  if (!token) {
    return null;
  }

  const tokenHash =
    hashToken(token);

  const raw =
    await redis.get(
      sessionKey(tokenHash),
    );

  if (!raw) {
    return null;
  }

  let session: SessionRecord;

  try {
    session =
      JSON.parse(raw);
  } catch {
    await redis.del(
      sessionKey(tokenHash),
    );

    return null;
  }

  const now =
    Date.now();

  if (
    now >=
    session.absoluteExpiresAt
  ) {
    await revokeSession(
      token,
    );

    return null;
  }

  if (
    now >=
    session.idleExpiresAt
  ) {
    await revokeSession(
      token,
    );

    return null;
  }

  /**
   * Compatibility:
   * old controller expects expiresAt.
   */
  session.expiresAt =
    session.absoluteExpiresAt;

  return session;
}

/* -------------------------------------------------------------------------- */
/* Refresh Session                                                            */
/* -------------------------------------------------------------------------- */

export async function refreshSession(
  token: string,
): Promise<SessionRecord | null> {
  const session =
    await getSession(token);

  if (!session) {
    return null;
  }

  const now =
    Date.now();

  const config =
    getSessionConfig(
      session.kind,
    );

  const newIdleExpiresAt =
    Math.min(
      now +
        config.idleSeconds *
          1000,
      session.absoluteExpiresAt,
    );

  session.lastActivityAt =
    now;

  session.idleExpiresAt =
    newIdleExpiresAt;

  session.expiresAt =
    session.absoluteExpiresAt;

  const remainingAbsolute =
    Math.max(
      1,
      Math.ceil(
        (session.absoluteExpiresAt -
          now) /
          1000,
      ),
    );

  const remainingIdle =
    Math.max(
      1,
      Math.ceil(
        (session.idleExpiresAt -
          now) /
          1000,
      ),
    );

  const ttlSeconds =
    Math.min(
      remainingAbsolute,
      remainingIdle,
    );

  const tokenHash =
    hashToken(token);

  await redis.set(
    sessionKey(tokenHash),
    JSON.stringify(session),
    {
      EX: ttlSeconds,
    },
  );

  return session;
}

/* -------------------------------------------------------------------------- */
/* Logout                                                                     */
/* -------------------------------------------------------------------------- */

export async function logout(
  token: string,
): Promise<void> {
  await revokeSession(
    token,
  );
}

/* -------------------------------------------------------------------------- */
/* Revoke Session                                                             */
/* -------------------------------------------------------------------------- */

export async function revokeSession(
  tokenOrSession:
    | string
    | SessionRecord,
): Promise<void> {
  let tokenHash: string;
  let session:
    | SessionRecord
    | null = null;

  if (
    typeof tokenOrSession ===
    "string"
  ) {
    tokenHash =
      hashToken(
        tokenOrSession,
      );

    const raw =
      await redis.get(
        sessionKey(
          tokenHash,
        ),
      );

    if (raw) {
      try {
        session =
          JSON.parse(raw);
      } catch {
        session = null;
      }
    }
  } else {
    session =
      tokenOrSession;

    /**
     * revokeSession normally receives
     * a token, but accepting a session
     * object makes the function safer
     * for internal usage.
     *
     * The session object itself does not
     * contain the token hash, so there is
     * nothing to delete from Redis here.
     */
    return;
  }

  if (session) {
    await redis.zRem(
      sessionOwnerKey(
        session.kind,
        session.userId,
      ),
      tokenHash,
    );
  }

  await redis.del(
    sessionKey(tokenHash),
  );
}

/* -------------------------------------------------------------------------- */
/* Revoke All Sessions                                                        */
/* -------------------------------------------------------------------------- */

export async function revokeAllSessions(
  kind: AuthKind,
  userId: number,
): Promise<void> {
  const ownerKey =
    sessionOwnerKey(
      kind,
      userId,
    );

  const tokenHashes =
    await redis.zRange(
      ownerKey,
      0,
      -1,
    );

  if (
    tokenHashes.length === 0
  ) {
    await redis.del(
      ownerKey,
    );

    return;
  }

  const multi =
    redis.multi();

  for (
    const tokenHash of
      tokenHashes
  ) {
    multi.del(
      sessionKey(
        tokenHash,
      ),
    );
  }

  multi.del(ownerKey);

  await multi.exec();
}

/* -------------------------------------------------------------------------- */
/* List Sessions                                                              */
/* -------------------------------------------------------------------------- */

export async function listSessions(
  kind: AuthKind,
  userId: number,
): Promise<SessionRecord[]> {
  const ownerKey =
    sessionOwnerKey(
      kind,
      userId,
    );

  const tokenHashes =
    await redis.zRange(
      ownerKey,
      0,
      -1,
    );

  if (
    tokenHashes.length === 0
  ) {
    return [];
  }

  const multi =
    redis.multi();

  for (
    const tokenHash of
      tokenHashes
  ) {
    multi.get(
      sessionKey(
        tokenHash,
      ),
    );
  }

  const results =
    await multi.exec();

  const sessions:
    SessionRecord[] = [];

  const expiredHashes:
    string[] = [];

  const now =
    Date.now();

  for (
    let i = 0;
    i < results.length;
    i++
  ) {
    const raw =
      results[i];

    const tokenHash =
      tokenHashes[i];

    if (
      typeof raw !==
        "string" ||
      !raw
    ) {
      expiredHashes.push(
        tokenHash,
      );

      continue;
    }

    try {
      const session:
        SessionRecord =
        JSON.parse(raw);

      if (
        now >=
          session.absoluteExpiresAt ||
        now >=
          session.idleExpiresAt
      ) {
        expiredHashes.push(
          tokenHash,
        );

        continue;
      }

      session.expiresAt =
        session.absoluteExpiresAt;

      sessions.push(
        session,
      );
    } catch {
      expiredHashes.push(
        tokenHash,
      );
    }
  }

  if (
    expiredHashes.length > 0
  ) {
    const cleanup =
      redis.multi();

    for (
      const hash of
        expiredHashes
    ) {
      cleanup.del(
        sessionKey(hash),
      );

      cleanup.zRem(
        ownerKey,
        hash,
      );
    }

    await cleanup.exec();
  }

  return sessions;
}

/* -------------------------------------------------------------------------- */
/* Current User                                                               */
/* -------------------------------------------------------------------------- */

export async function getCurrentUser(
  session: SessionRecord,
) {
  if (
    session.kind ===
    "customer"
  ) {
    const customer =
      await prisma.person.findUnique(
        {
          where: {
            RowID:
              session.userId,
          },
        },
      );

    if (
      !customer ||
      !customer.IsActive
    ) {
      return null;
    }

    return {
      kind:
        "customer" as const,

      user:
        customer,
    };
  }

  const admin =
    await prisma.userInfo.findUnique(
      {
        where: {
          RowID:
            session.userId,
        },
      },
    );

  if (
    !admin ||
    !admin.IsActive ||
    !admin.IsAdmin
  ) {
    return null;
  }

  return {
    kind:
      "admin" as const,

    user:
      admin,
  };
}


export {
  hashToken,
};
