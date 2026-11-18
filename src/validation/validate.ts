import type { Schema } from "joi";

/** Shared form boundary: validate once and return Joi's normalized payload. */
export function validateForm<T>(schema: Schema<T>, input: unknown): T {
  const { value, error } = schema.validate(input, { abortEarly: true });
  if (error) throw new Error(error.details[0].message);
  return value;
}
