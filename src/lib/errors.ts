/** Preserve useful API/Joi messages while giving non-Error failures a fallback. */
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
