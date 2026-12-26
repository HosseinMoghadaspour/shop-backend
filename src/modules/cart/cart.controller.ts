import type { Context } from "hono";

import { isRecord } from "../../shared/utils/validation.js";
import {
  addToCart,
  clearCart,
  getCart,
  removeFromCart,
  updateCartItem,
} from "./cart.service.js";

function getCustomerId(c: Context) {
  const customer = c.get("customer") as { RowID: number } | undefined;

  if (!customer?.RowID) {
    throw new Error("Customer authentication is required.");
  }

  return customer.RowID;
}

function getBranchId(c: Context) {
  const value = c.req.query("branchId");
  if (value === undefined) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parsePositiveNumber(value: unknown) {
  const number = Number(value);

  if (!Number.isFinite(number) || number <= 0) {
    return null;
  }

  return number;
}

export async function getMyCart(c: Context) {
  const personId = getCustomerId(c);

  const branchId = getBranchId(c);
  if (branchId === null)
    return c.json({ success: false, message: "شناسه شعبه نامعتبر است." }, 400);
  const cart = await getCart(personId, branchId);

  return c.json({
    success: true,
    cart,
  });
}

export async function addItem(c: Context) {
  const personId = getCustomerId(c);
  const branchId = getBranchId(c);
  if (branchId === null)
    return c.json({ success: false, message: "شناسه شعبه نامعتبر است." }, 400);

  const body = await c.req.json<unknown>().catch(() => null);
  const payload = isRecord(body) ? body : {};

  const goodId = Number(payload.goodId);
  const quantity = parsePositiveNumber(payload.quantity);

  if (!Number.isInteger(goodId) || goodId <= 0) {
    return c.json(
      {
        success: false,
        message: "شناسه محصول نامعتبر است.",
      },
      400,
    );
  }

  if (quantity === null) {
    return c.json(
      {
        success: false,
        message: "تعداد محصول نامعتبر است.",
      },
      400,
    );
  }

  try {
    const cart = await addToCart(personId, goodId, quantity, branchId);

    return c.json({
      success: true,
      message: "محصول به سبد خرید اضافه شد.",
      cart,
    });
  } catch (error) {
    return c.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "خطا در افزودن محصول.",
      },
      400,
    );
  }
}

export async function updateItem(c: Context) {
  const personId = getCustomerId(c);
  const branchId = getBranchId(c);
  if (branchId === null)
    return c.json({ success: false, message: "شناسه شعبه نامعتبر است." }, 400);

  const goodId = Number(c.req.param("goodId"));

  if (!Number.isInteger(goodId) || goodId <= 0) {
    return c.json(
      {
        success: false,
        message: "شناسه محصول نامعتبر است.",
      },
      400,
    );
  }

  const body = await c.req.json<unknown>().catch(() => null);
  const payload = isRecord(body) ? body : {};

  const quantity = parsePositiveNumber(payload.quantity);

  if (quantity === null) {
    return c.json(
      {
        success: false,
        message: "تعداد محصول نامعتبر است.",
      },
      400,
    );
  }

  try {
    const cart = await updateCartItem(personId, goodId, quantity, branchId);

    return c.json({
      success: true,
      message: "تعداد محصول بروزرسانی شد.",
      cart,
    });
  } catch (error) {
    return c.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "خطا در بروزرسانی سبد خرید.",
      },
      400,
    );
  }
}

export async function removeItem(c: Context) {
  const personId = getCustomerId(c);
  const branchId = getBranchId(c);
  if (branchId === null)
    return c.json({ success: false, message: "شناسه شعبه نامعتبر است." }, 400);

  const goodId = Number(c.req.param("goodId"));

  if (!Number.isInteger(goodId) || goodId <= 0) {
    return c.json(
      {
        success: false,
        message: "شناسه محصول نامعتبر است.",
      },
      400,
    );
  }

  const cart = await removeFromCart(personId, goodId, branchId);

  return c.json({
    success: true,
    message: "محصول از سبد خرید حذف شد.",
    cart,
  });
}

export async function clearMyCart(c: Context) {
  const personId = getCustomerId(c);

  const cart = await clearCart(personId);

  return c.json({
    success: true,
    message: "سبد خرید خالی شد.",
    cart,
  });
}
