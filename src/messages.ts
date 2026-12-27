/** Turns a Core validation error into the messages a control should announce. */
export function errorMessages(error: unknown): string[] {
  if (typeof error === "string") return error ? [error] : [];
  if (Array.isArray(error)) return dedupe(error.flatMap((item) => errorMessages(item)));
  if (isIssue(error)) return error.message ? [error.message] : [];
  return [];
}

/** Form-level errors, including the issues that a Standard Schema reports for the whole value. */
export function formErrorMessages(errors: readonly unknown[]): string[] {
  return unseenMessages(errors, () => true);
}

/** The messages that no mounted field shows. The issue of an unmounted field starts with its name. */
export function unseenMessages(
  errors: readonly unknown[],
  isMounted: (field: string) => boolean,
): string[] {
  return dedupe(
    errors.flatMap((error) => {
      if (!isRecord(error) || isIssue(error)) return errorMessages(error);
      // A schema result lists the issues by field path. The path of the whole value is empty.
      return Object.entries(isRecord(error.form) ? error.form : error).flatMap(
        ([field, issues]) => {
          const messages = errorMessages(issues);
          if (!field) return messages;
          return isMounted(field) ? [] : messages.map((message) => `${field}: ${message}`);
        },
      );
    }),
  );
}

function dedupe(messages: readonly string[]): string[] {
  return [...new Set(messages)];
}

function isIssue(error: unknown): error is { message: string } {
  return (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string" &&
    !("form" in error)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
