import type { StandardSchemaV1 } from "@tanstack/form-core";
import { toValue, type MaybeRefOrGetter } from "@usevibejs/ui";
import { useForm } from "./form.ts";

/** One issue from an `@usevibejs/contract` problem body. The package is not imported. */
export interface ContractIssue {
  readonly in: string;
  readonly pointer: string;
  readonly message: string;
}

/** The fields VibeForm reads from a contract problem. Other problem fields are ignored. */
export interface ContractProblem {
  readonly code: string;
  readonly title: string;
  readonly status: number;
  readonly detail?: string;
  readonly errors?: readonly ContractIssue[];
}

export interface ServerFieldErrors {
  readonly form?: string;
  readonly fields: Readonly<Record<string, readonly string[]>>;
}

export interface ServerForm {
  setErrorMap(errorMap: { onServer?: string }): void;
  /** `never` keeps Core's invariant field-path method assignable. */
  setFieldMeta(field: never, updater: (previous: never) => unknown): void;
  readonly fieldInfo: Readonly<Record<string, { readonly instance: unknown } | undefined>>;
  state: { fieldMeta: object };
}

/** Converts an RFC 6901 pointer into a TanStack field path. `/items/0/sku` becomes `items[0].sku`. */
export function pointerToField(pointer: string): string | undefined {
  if (!pointer.startsWith("/")) return undefined;
  const parts = pointer
    .split("/")
    .slice(1)
    .filter((part) => part.length > 0);
  if (parts.length === 0) return undefined;
  let path = "";
  for (const part of parts) {
    const decoded = decodeURIComponent(part).replaceAll("~1", "/").replaceAll("~0", "~");
    if (/^(0|[1-9]\d*)$/.test(decoded)) path += `[${decoded}]`;
    else path = path ? `${path}.${decoded}` : decoded;
  }
  return path;
}

function asServerForm(form: unknown): ServerForm {
  return form as ServerForm;
}

/**
 * Maps a contract problem onto form and field messages.
 * Body issues with a pointer become field errors. Every other issue, and a problem with no
 * issues, becomes one form message. Pass `include` to read another request part.
 */
export function mapContractProblem(
  problem: ContractProblem,
  options?: { readonly include?: readonly string[] },
): ServerFieldErrors {
  const include = options?.include ?? ["body"];
  const fields: Record<string, string[]> = {};
  const formMessages: string[] = [];
  for (const issue of problem.errors ?? []) {
    const field = include.includes(issue.in) ? pointerToField(issue.pointer) : undefined;
    if (field) (fields[field] ??= []).push(issue.message);
    else if (issue.message) formMessages.push(issue.message);
  }
  if (formMessages.length === 0 && Object.keys(fields).length === 0) {
    formMessages.push(problem.detail ?? problem.title);
  }
  return { form: formMessages.length > 0 ? formMessages.join("\n") : undefined, fields };
}

function isContractProblem(value: ServerFieldErrors | ContractProblem): value is ContractProblem {
  return "code" in value && "title" in value && "status" in value && !("fields" in value);
}

/**
 * Writes server errors onto the form.
 * Pass a contract `problem+json` body or a prepared field map. A mounted field gets its messages in
 * its `onServer` channel. Nobody would see the message of another field, so it is appended to the
 * form message, together with the name of the field.
 */
export function applyServerErrors<TForm>(
  form: TForm,
  input: ServerFieldErrors | ContractProblem,
): void {
  const api = asServerForm(form);
  const errors = isContractProblem(input) ? mapContractProblem(input) : input;
  const unseen: string[] = [];
  for (const [field, messages] of Object.entries(errors.fields)) {
    if (!api.fieldInfo[field]?.instance) {
      for (const message of messages) if (message) unseen.push(`${field}: ${message}`);
      continue;
    }
    const value = messages.length === 1 ? messages[0] : messages;
    api.setFieldMeta(
      field as never,
      ((previous: { errorMap?: Record<string, unknown> } | undefined) => ({
        ...previous,
        errorMap: { ...previous?.errorMap, onServer: value },
      })) as never,
    );
  }
  const lines = [errors.form, ...unseen].filter((line): line is string => !!line);
  if (lines.length > 0) api.setErrorMap({ onServer: lines.join("\n") });
}

/** Clears `onServer` from the form and from the listed fields, or from every known field. */
export function clearServerErrors<TForm>(form: TForm, fields?: readonly string[]): void {
  const api = asServerForm(form);
  api.setErrorMap({ onServer: undefined });
  const names = fields ?? Object.keys(api.state.fieldMeta);
  for (const field of names) {
    api.setFieldMeta(
      field as never,
      ((previous: { errorMap?: Record<string, unknown> } | undefined) => ({
        ...previous,
        errorMap: { ...previous?.errorMap, onServer: undefined },
      })) as never,
    );
  }
}

export interface ApiSuccess<T> {
  readonly ok: true;
  readonly data: T;
}

export interface ApiFailure<E extends ContractProblem = ContractProblem> {
  readonly ok: false;
  readonly error: E;
}

/**
 * Applies a failed contract result to the form and returns the same result.
 * Successful results are not modified. The helper does not throw.
 */
export function applyApiResult<TForm, T, E extends ContractProblem>(
  form: TForm,
  result: ApiSuccess<T> | ApiFailure<E>,
  options?: { readonly include?: readonly string[] },
): ApiSuccess<T> | ApiFailure<E> {
  if (!result.ok) applyServerErrors(form, mapContractProblem(result.error, options));
  return result;
}

/**
 * Creates the form for the body of a contract route. The schema of the server checks the values
 * first, and a refused call puts its problems on the fields and on `form.error`.
 *
 * `call` is the call of an API client, or a function around it: for a route with params, or to do
 * something after a success.
 *
 * @example
 * const form = useContractForm(users.create, api.users.create, { defaultValues: { email: "" } });
 */
export function useContractForm<TBody extends object>(
  route: { readonly def: { readonly body: StandardSchemaV1<TBody, unknown> } },
  call: (input: { body: NoInfer<TBody> }) => Promise<ApiSuccess<unknown> | ApiFailure>,
  options: MaybeRefOrGetter<{ defaultValues: NoInfer<TBody> }>,
) {
  const form = useForm(() => ({
    ...toValue(options),
    validators: { onSubmit: route.def.body },
    onSubmit: async ({ value }: { value: TBody }) =>
      applyApiResult(form, await call({ body: value })),
  }));
  return form;
}
