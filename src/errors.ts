/** Thrown when a VibeForm composable is used outside its required scope or context. */
export class VibeFormError extends Error {
  override readonly name = "VibeFormError";

  /** `code` has its fix in `errors.json`, which `vibejs explain` reads. */
  constructor(code: string, message: string) {
    super(`[${code}] ${message}`);
  }
}
