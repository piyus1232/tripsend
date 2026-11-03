import { Elysia, ValidationError } from "elysia";
import { AppError } from "@/utils/errors";
import { logger } from "@/utils/logger";
import { fail } from "@/utils/response";

export const errorHandler = new Elysia({ name: "error-handler" }).onError(
  { as: "global" },
  ({ code, error, set }) => {
    const message = error instanceof Error ? error.message : String(error);

    if (error instanceof AppError) {
      set.status = error.status;
      return fail(error.message, error.code);
    }

    if (code === "VALIDATION") {
      set.status = 422;
      // error.message is a verbose JSON dump of the invalid value in dev mode —
      // error.valueError.message is the actual short human-readable reason.
      const validationMessage =
        error instanceof ValidationError ? (error.valueError?.message ?? "Invalid request") : message;
      return fail(validationMessage, "VALIDATION");
    }

    if (code === "NOT_FOUND") {
      set.status = 404;
      return fail("Not found", "NOT_FOUND");
    }

    logger.error("Unhandled error", {
      code,
      message,
      stack: error instanceof Error ? error.stack : undefined,
    });
    set.status = 500;
    return fail("Internal server error", "INTERNAL");
  },
);
