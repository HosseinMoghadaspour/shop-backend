import { Hono } from "hono";
import { requireAdminAuth } from "../../middleware/auth.middleware.js";
import {
  listAdminOrderRequestsController,
  updateAdminOrderRequestController,
} from "./order-requests.controller.js";

export const adminOrderRequestRoutes = new Hono();
adminOrderRequestRoutes.get(
  "/",
  requireAdminAuth,
  listAdminOrderRequestsController,
);
adminOrderRequestRoutes.patch(
  "/:id",
  requireAdminAuth,
  updateAdminOrderRequestController,
);
