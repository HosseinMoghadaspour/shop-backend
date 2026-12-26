import type { Context } from "hono";
import { isRecord } from "../../shared/utils/validation.js";
import { isCategoryIcon } from "./category.icons.js";
import {
  findAdminCategories,
  findAdminCategoryParents,
  updateCategoryDisplayOrder,
  updateCategoryIcon,
  updateCategoryParent,
  updateCategoryVisibility,
  type AdminCategoryVisibility,
} from "./admin-category.repository.js";

function positiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export async function listAdminCategories(c: Context) {
  const search = c.req.query("search")?.trim().slice(0, 100) || undefined;
  const rawVisibility = c.req.query("visibility") ?? "all";
  const visibility: AdminCategoryVisibility =
    rawVisibility === "visible" || rawVisibility === "hidden"
      ? rawVisibility
      : "all";
  const page = positiveInt(c.req.query("page"), 1);
  const limit = Math.min(positiveInt(c.req.query("limit"), 20), 100);

  const [result, parents] = await Promise.all([
    findAdminCategories({ search, visibility, page, limit }),
    findAdminCategoryParents(),
  ]);
  return c.json({
    success: true,
    data: result.items,
    parents: parents.map((item) => ({ id: item.RowID, name: item.RowName })),
    pagination: result.pagination,
  });
}

export async function changeCategoryVisibility(c: Context) {
  const id = positiveInt(c.req.param("id"), 0);
  if (!id) {
    return c.json(
      { success: false, message: "شناسه دسته‌بندی نامعتبر است." },
      400,
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, message: "بدنه درخواست معتبر نیست." }, 400);
  }

  if (!isRecord(body) || typeof body.isVisible !== "boolean") {
    return c.json(
      { success: false, message: "وضعیت نمایش باید مشخص باشد." },
      400,
    );
  }

  const result = await updateCategoryVisibility(id, body.isVisible);
  if (result.kind === "not-found") {
    return c.json({ success: false, message: "دسته‌بندی پیدا نشد." }, 404);
  }
  if (result.kind === "inactive") {
    return c.json(
      {
        success: false,
        message:
          "دسته‌بندی در حسابداری غیرفعال است و نمی‌تواند در سایت نمایش داده شود.",
      },
      409,
    );
  }

  return c.json({ success: true, data: result.category });
}

export async function changeCategoryDisplayOrder(c: Context) {
  const id = positiveInt(c.req.param("id"), 0);
  if (!id) {
    return c.json(
      { success: false, message: "شناسه دسته‌بندی نامعتبر است." },
      400,
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, message: "بدنه درخواست معتبر نیست." }, 400);
  }

  if (
    !isRecord(body) ||
    typeof body.sortOrder !== "number" ||
    !Number.isInteger(body.sortOrder) ||
    body.sortOrder < 0 ||
    body.sortOrder > 999999
  ) {
    return c.json(
      {
        success: false,
        message: "ترتیب نمایش باید عدد صحیح بین صفر تا ۹۹۹۹۹۹ باشد.",
      },
      400,
    );
  }

  const category = await updateCategoryDisplayOrder(id, body.sortOrder);
  if (!category) {
    return c.json({ success: false, message: "دسته‌بندی پیدا نشد." }, 404);
  }

  return c.json({ success: true, data: category });
}

export async function changeCategoryIcon(c: Context) {
  const id = positiveInt(c.req.param("id"), 0);
  if (!id) {
    return c.json(
      { success: false, message: "شناسه دسته‌بندی نامعتبر است." },
      400,
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, message: "بدنه درخواست معتبر نیست." }, 400);
  }

  if (!isRecord(body)) {
    return c.json({ success: false, message: "بدنه درخواست معتبر نیست." }, 400);
  }

  const iconName = body.iconName;
  if (
    iconName !== null &&
    (typeof iconName !== "string" || !isCategoryIcon(iconName))
  ) {
    return c.json(
      { success: false, message: "آیکون انتخاب‌شده معتبر نیست." },
      400,
    );
  }

  const category = await updateCategoryIcon(id, iconName as string | null);
  if (!category) {
    return c.json({ success: false, message: "دسته‌بندی پیدا نشد." }, 404);
  }

  return c.json({ success: true, data: category });
}

export async function changeCategoryParent(c: Context) {
  const id = positiveInt(c.req.param("id"), 0);
  if (!id) {
    return c.json(
      { success: false, message: "شناسه دسته‌بندی نامعتبر است." },
      400,
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, message: "بدنه درخواست معتبر نیست." }, 400);
  }

  if (!isRecord(body)) {
    return c.json({ success: false, message: "بدنه درخواست معتبر نیست." }, 400);
  }

  const parentId =
    body.parentId === null
      ? null
      : typeof body.parentId === "number" &&
          Number.isSafeInteger(body.parentId) &&
          body.parentId > 0
        ? body.parentId
        : undefined;

  if (parentId === undefined) {
    return c.json(
      { success: false, message: "شناسه دسته والد معتبر نیست." },
      400,
    );
  }

  const result = await updateCategoryParent(id, parentId);
  if (result.kind === "category-not-found") {
    return c.json(
      { success: false, message: "دسته‌بندی موردنظر پیدا نشد یا فعال نیست." },
      404,
    );
  }
  if (result.kind === "parent-not-found") {
    return c.json(
      { success: false, message: "دسته والد پیدا نشد یا فعال نیست." },
      404,
    );
  }
  if (result.kind === "self-parent") {
    return c.json(
      { success: false, message: "یک دسته نمی‌تواند والد خودش باشد." },
      400,
    );
  }
  if (result.kind === "cycle" || result.kind === "existing-cycle") {
    return c.json(
      {
        success: false,
        message: "این تغییر باعث ایجاد حلقه در ساختار دسته‌بندی‌ها می‌شود.",
      },
      409,
    );
  }

  return c.json({ success: true, data: result.category });
}
