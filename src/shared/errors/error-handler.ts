import type { ErrorHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";
import { AppError } from "./app-error.js";

export const errorHandler: ErrorHandler = (error, c) => {
  console.error(error);

  if (error instanceof AppError) {
    return c.json(
      {
        success: false,
        error: {
          code: error.code,
          message: error.message,
        },
      },
      error.statusCode as ContentfulStatusCode,
    );
  }

  if (error instanceof ZodError) {
    return c.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "پارامترهای ورودی نامعتبر هستند",
          details: error.flatten(),
        },
      },
      400,
    );
  }

  if (error instanceof SyntaxError) {
    return c.json(
      {
        success: false,
        error: {
          code: "INVALID_JSON",
          message: "بدنه درخواست JSON معتبر نیست",
        },
      },
      400,
    );
  }

  return c.json(
    {
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "خطای داخلی سرور",
      },
    },
    500,
  );
};
