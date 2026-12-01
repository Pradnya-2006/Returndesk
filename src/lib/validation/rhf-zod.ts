import type { FieldError, FieldErrors, FieldValues, Resolver } from "react-hook-form";
import type { ZodType, ZodTypeDef } from "zod";

export function zodFormResolver<TFieldValues extends FieldValues>(
  schema: ZodType<TFieldValues, ZodTypeDef, unknown>
): Resolver<TFieldValues> {
  return async (values) => {
    const result = await schema.safeParseAsync(values);
    if (result.success) {
      return {
        values: result.data,
        errors: {},
      };
    }

    const errors: Record<string, FieldError> = {};
    for (const issue of result.error.issues) {
      const path = issue.path.join(".");
      if (path && !errors[path]) {
        errors[path] = {
          type: issue.code,
          message: issue.message,
        };
      }
    }

    return {
      values: {},
      errors: errors as FieldErrors<TFieldValues>,
    };
  };
}
