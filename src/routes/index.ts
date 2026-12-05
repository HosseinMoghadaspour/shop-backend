import { Hono } from "hono";
import { cors } from "hono/cors";
import {
  requireAuth,
} from "../middleware/auth.middleware.js";
import { productRoutes } from "../modules/products/product.routes.js";
import { sliderRoutes } from "../modules/slider/slider.routes.js";
import { footerRoutes } from "../modules/footer/footer.routes.js";
import { siteModuleRoutes } from "../modules/site-modules/site-module.routes.js";
import { homepageRoutes } from "../modules/homepage/homepage.routes.js";
import { categoryRoutes } from "../modules/category/category.routes.js";
import { personRoutes } from "../modules/persons/person.routes.js";
import { userInfoRoutes } from "../modules/userInfo/userInfo.routes.js";
import { authRoutes } from "../modules/auth/auth.routes.js";
import { cartRoutes } from "../modules/cart/cart.routes.js";
import { ordersRoutes } from "../modules/orders/orders.routes.js";
import { adminOrdersRoutes } from "../modules/orders/admin-orders.routes.js";
import { adminOrderRequestRoutes } from "../modules/orders/order-requests.routes.js";
import { locationsRoutes } from "../modules/locations/locations.routes.js";
import { profileRoutes } from "../modules/profile/profile.routes.js";
import { branchRoutes } from "../modules/branches/branches.routes.js";
import paymentRoutes from "../modules/payment/payment.routes.js";
import { adminProductRoutes } from "../modules/products/admin/admin-product.routes.js";
import { adminCategoryRoutes } from "../modules/category/admin-category.routes.js";
import { adminDashboardRoutes } from "../modules/admin/admin-dashboard.routes.js";
import { adminSliderRoutes } from "../modules/slider/admin-slider.routes.js";
import { adminFooterRoutes } from "../modules/footer/admin-footer.routes.js";
import { adminBankAccountsRoutes } from "../modules/admin/bank-accounts/bank-accounts.routes.js";
import { adminPaymentReceiptsRoutes } from "../modules/admin/payment-receipts/payment-receipts.routes.js";
import { adminPaymentMethodsRoutes } from "../modules/admin/payment-methods/payment-methods.routes.js";
import { adminOrderWorkflowRoutes } from "../modules/orders/order-workflow.admin-routes.js";

type RouteEnv = {
  Variables: {
    session: unknown;
  };
};

export const routes = new Hono<RouteEnv>();

routes.use(
  "*",
  cors({
    origin: [
      "http://localhost:5173",
      "http://localhost:3000",
      "http://45.149.79.25",
    ],
    allowHeaders: [
      "Content-Type",
      "Authorization",
      "Idempotency-Key",
    ],
    allowMethods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],
    exposeHeaders: [
      "Content-Length",
    ],
    maxAge: 600,
    credentials: true,
  })
);
routes.route("/api/auth", authRoutes);
routes.get("/", (c) => {
  return c.text("Server is running!");
});
routes.get("/api/me", requireAuth, (c) => {
  const session = c.get("session");

  return c.json({
    success: true,
    session,
  });
});
routes.route("/products", productRoutes);
routes.route("/sliders", sliderRoutes);
routes.route("/footer", footerRoutes);
routes.route("/site-modules", siteModuleRoutes);
routes.route("/home", homepageRoutes);
routes.route("/categories", categoryRoutes);
routes.route("/persons", personRoutes);
routes.route("/users", userInfoRoutes);
routes.route("/cart", cartRoutes);
routes.route("/orders", ordersRoutes);
routes.route("/order", ordersRoutes);
routes.route("/locations", locationsRoutes);
routes.route("/api/profile", profileRoutes);
routes.route("/branches", branchRoutes);
routes.route("/payment", paymentRoutes);
routes.route("/admin/products", adminProductRoutes);
routes.route("/admin/orders", adminOrdersRoutes);
routes.route("/admin/orders", adminOrderWorkflowRoutes);
routes.route("/admin/order-requests", adminOrderRequestRoutes);
routes.route("/admin/categories", adminCategoryRoutes)
routes.route("/admin/dashboard", adminDashboardRoutes);
routes.route("/admin/sliders", adminSliderRoutes);
routes.route("/admin/footer", adminFooterRoutes);
routes.route("/admin/bank-accounts", adminBankAccountsRoutes);
routes.route("/admin/payment-receipts", adminPaymentReceiptsRoutes);
routes.route("/admin/payment-methods", adminPaymentMethodsRoutes);
