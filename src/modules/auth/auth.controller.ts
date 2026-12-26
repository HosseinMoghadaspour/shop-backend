import type { Context } from "hono";

import { getClientIp } from "../../shared/utils/client-ip.js";
import { isSecureRequest } from "../../shared/utils/request.js";
import {
  requestOtp,
  verifyOtp,
  loginAdminWithPassword,
  getCurrentUser,
  logout,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  type AuthKind,
  type SessionRecord,
} from "./auth.service.js";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function serializeSession(session: SessionRecord) {
  return {
    sessionId: session.sessionId,
    kind: session.kind,
    createdAt: session.createdAt,
    lastActivityAt: session.lastActivityAt,
    absoluteExpiresAt: session.absoluteExpiresAt,
    idleExpiresAt: session.idleExpiresAt,
    expiresAt: session.expiresAt,
  };
}

function getUserAgent(c: Context): string | undefined {
  return c.req.header("user-agent") ?? undefined;
}

function serializeAuthUser(kind: AuthKind, user: unknown) {
  if (!user || typeof user !== "object") {
    return user;
  }

  if (kind === "admin") {
    const admin = user as {
      RowID?: number;
      RowName?: string;
      UserLoginName?: string;
      Mobile?: string | null;
    };

    // Never send the legacy plain password or the password hash to the browser.
    return {
      RowID: admin.RowID,
      RowName: admin.RowName,
      UserLoginName: admin.UserLoginName,
      Mobile: admin.Mobile,
    };
  }

  // Customer records in the legacy database contain sensitive accounting and
  // credential columns (OnlinePassword, balances, bank info, ...). Only expose
  // the fields the storefront actually uses.
  const customer = user as {
    RowID?: number;
    RowName?: string;
    RowCode?: string;
    MobileNumber?: string | null;
    MobileForSMS?: string | null;
    IsRegisteredOnline?: boolean | null;
  };

  return {
    RowID: customer.RowID,
    RowName: customer.RowName,
    RowCode: customer.RowCode,
    MobileNumber: customer.MobileNumber,
    MobileForSMS: customer.MobileForSMS,
    IsRegisteredOnline: customer.IsRegisteredOnline ?? null,
  };
}

function setSessionCookie(c: Context, token: string) {
  // Secure cookies are required for HTTPS, not plain HTTP.
  // This also supports production deployments behind IIS/ARR.
  const useSecureCookie = isSecureRequest(c);

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${SESSION_TTL_SECONDS}`,
    "HttpOnly",
    "SameSite=Lax",
  ];

  if (useSecureCookie) {
    parts.push("Secure");
  }

  c.header("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(c: Context) {
  const useSecureCookie = isSecureRequest(c);

  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    "SameSite=Lax",
  ];

  if (useSecureCookie) {
    parts.push("Secure");
  }

  c.header("Set-Cookie", parts.join("; "));
}

/* -------------------------------------------------------------------------- */
/* Request OTP                                                                */
/* -------------------------------------------------------------------------- */

async function requestOtpController(c: Context, kind: AuthKind) {
  try {
    const body: { mobile?: unknown; phone?: unknown } = await c.req
      .json<{
        mobile?: unknown;
        phone?: unknown;
      }>()
      .catch(() => ({}));

    const phone =
      typeof body?.phone === "string"
        ? body.phone
        : typeof body?.mobile === "string"
          ? body.mobile
          : "";

    const result = await requestOtp(kind, phone, getClientIp(c));

    return c.json({
      success: true,
      message: result.message ?? "کد تأیید ارسال شد.",
      data: result,
    });
  } catch (error) {
    return c.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "خطا در ارسال کد تأیید.",
      },
      400,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Verify OTP                                                                 */
/* -------------------------------------------------------------------------- */

async function verifyOtpController(c: Context, kind: AuthKind) {
  try {
    const body: {
      mobile?: unknown;
      phone?: unknown;
      code?: unknown;
      otp?: unknown;
    } = await c.req
      .json<{
        mobile?: unknown;
        phone?: unknown;
        code?: unknown;
        otp?: unknown;
      }>()
      .catch(() => ({}));

    const phone =
      typeof body?.phone === "string"
        ? body.phone
        : typeof body?.mobile === "string"
          ? body.mobile
          : "";

    const code =
      typeof body?.code === "string"
        ? body.code
        : typeof body?.otp === "string"
          ? body.otp
          : "";

    const result = await verifyOtp(
      kind,
      phone,
      code,
      getClientIp(c),
      getUserAgent(c),
    );

    setSessionCookie(c, result.token);

    return c.json({
      success: true,
      message:
        kind === "admin"
          ? "ورود مدیر با موفقیت انجام شد."
          : "ورود با موفقیت انجام شد.",

      data: {
        user: serializeAuthUser(kind, result.user),
        session: serializeSession(result.session),
      },
    });
  } catch (error) {
    return c.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "خطا در تأیید کد.",
      },
      400,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Customer                                                                    */
/* -------------------------------------------------------------------------- */

export async function requestCustomerOtp(c: Context) {
  return requestOtpController(c, "customer");
}

export async function verifyCustomerOtp(c: Context) {
  return verifyOtpController(c, "customer");
}

/* -------------------------------------------------------------------------- */
/* Admin                                                                       */
/* -------------------------------------------------------------------------- */

export async function requestAdminOtp(c: Context) {
  return requestOtpController(c, "admin");
}

export async function verifyAdminOtp(c: Context) {
  return verifyOtpController(c, "admin");
}

export async function adminPasswordLoginController(c: Context) {
  try {
    const body: { userLoginName?: unknown; password?: unknown } = await c.req
      .json<{
        userLoginName?: unknown;
        password?: unknown;
      }>()
      .catch(() => ({}));

    const userLoginName =
      typeof body?.userLoginName === "string" ? body.userLoginName : "";
    const password = typeof body?.password === "string" ? body.password : "";

    const result = await loginAdminWithPassword(
      userLoginName,
      password,
      getClientIp(c),
      getUserAgent(c),
    );

    setSessionCookie(c, result.token);

    return c.json({
      success: true,
      message: "ورود مدیر با موفقیت انجام شد.",
      data: {
        user: serializeAuthUser("admin", result.user),
        session: serializeSession(result.session),
      },
    });
  } catch (error) {
    const isRateLimited =
      error instanceof Error && error.name === "AuthRateLimitError";
    const isInvalidCredentials =
      error instanceof Error &&
      error.message === "نام کاربری یا رمز عبور صحیح نیست.";

    if (!isRateLimited && !isInvalidCredentials) {
      console.error("Admin password login failed:", error);
    }

    return c.json(
      {
        success: false,
        message: isRateLimited
          ? error instanceof Error
            ? error.message
            : "تعداد تلاش‌های ورود بیش از حد مجاز است."
          : isInvalidCredentials
            ? "نام کاربری یا رمز عبور صحیح نیست."
            : "ورود مدیر در حال حاضر امکان‌پذیر نیست.",
      },
      isRateLimited ? 429 : isInvalidCredentials ? 401 : 500,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Logout                                                                      */
/* -------------------------------------------------------------------------- */

export async function logoutController(c: Context) {
  try {
    const auth = c.get("auth") as
      | {
          sessionId: string;
        }
      | undefined;

    if (auth?.sessionId) {
      await logout(auth.sessionId);
    }

    clearSessionCookie(c);

    return c.json({
      success: true,
      message: "با موفقیت از حساب خارج شدید.",
    });
  } catch (error) {
    console.error("Logout error:", error);

    return c.json(
      {
        success: false,
        message: "خطا در خروج از حساب.",
      },
      500,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Me                                                                          */
/* -------------------------------------------------------------------------- */

export async function meController(c: Context) {
  try {
    const auth = c.get("auth") as
      | {
          sessionId: string;
          kind: AuthKind;
        }
      | undefined;

    if (!auth?.sessionId) {
      return c.json(
        {
          success: false,
          message: "احراز هویت انجام نشده است.",
        },
        401,
      );
    }

    /*
     * Middleware session را قبلاً
     * validate کرده است.
     *
     * اما برای جلوگیری از اطلاعات stale،
     * دوباره session را از middleware
     * می‌گیریم.
     */
    const session = c.get("session") as
      | import("./auth.service.js").SessionRecord
      | undefined;

    if (!session) {
      return c.json(
        {
          success: false,
          message: "نشست معتبر نیست.",
        },
        401,
      );
    }

    const result = await getCurrentUser(session);

    if (!result) {
      return c.json(
        {
          success: false,
          message: "کاربر فعال پیدا نشد.",
        },
        401,
      );
    }

    return c.json({
      success: true,
      data: {
        kind: result.kind,

        user: serializeAuthUser(result.kind, result.user),

        session: {
          sessionId: session.sessionId,

          kind: session.kind,

          createdAt: session.createdAt,

          lastActivityAt: session.lastActivityAt,

          absoluteExpiresAt: session.absoluteExpiresAt,

          idleExpiresAt: session.idleExpiresAt,
        },
      },
    });
  } catch (error) {
    console.error("Me controller error:", error);

    return c.json(
      {
        success: false,
        message: "خطا در دریافت اطلاعات کاربر.",
      },
      500,
    );
  }
}
