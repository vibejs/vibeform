import {
  isRef,
  onScopeDispose,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type ShallowRef,
} from "@usevibejs/ui";
import {
  defaultValidationLogic,
  FormApi,
  type AnyFormApi,
  type FormAsyncValidateOrFn,
  type FormOptions,
  type FormState,
  type FormValidateOrFn,
  type ValidationLogicFn,
} from "@tanstack/form-core";
import { formKey, provideIfCurrent, type VibeFormContext } from "./context.ts";
import { unseenMessages } from "./messages.ts";
import { assertScope, createFormId } from "./scope.ts";
import { useStore, useStoreSlices } from "./store.ts";

/** The Core form, plus Vibe reads that track only the slice a template touches. */
export type VibeForm<
  TFormData,
  TOnMount extends undefined | FormValidateOrFn<TFormData>,
  TOnChange extends undefined | FormValidateOrFn<TFormData>,
  TOnChangeAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnBlur extends undefined | FormValidateOrFn<TFormData>,
  TOnBlurAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnSubmit extends undefined | FormValidateOrFn<TFormData>,
  TOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnDynamic extends undefined | FormValidateOrFn<TFormData>,
  TOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnServer extends undefined | FormAsyncValidateOrFn<TFormData>,
  TSubmitMeta,
> = FormApi<
  TFormData,
  TOnMount,
  TOnChange,
  TOnChangeAsync,
  TOnBlur,
  TOnBlurAsync,
  TOnSubmit,
  TOnSubmitAsync,
  TOnDynamic,
  TOnDynamicAsync,
  TOnServer,
  TSubmitMeta
> & {
  useStore<
    TSelected = FormStateOf<
      TFormData,
      TOnMount,
      TOnChange,
      TOnChangeAsync,
      TOnBlur,
      TOnBlurAsync,
      TOnSubmit,
      TOnSubmitAsync,
      TOnDynamic,
      TOnDynamicAsync,
      TOnServer
    >,
  >(
    selector?: (
      state: FormStateOf<
        TFormData,
        TOnMount,
        TOnChange,
        TOnChangeAsync,
        TOnBlur,
        TOnBlurAsync,
        TOnSubmit,
        TOnSubmitAsync,
        TOnDynamic,
        TOnDynamicAsync,
        TOnServer
      >,
    ) => TSelected,
  ): Readonly<ShallowRef<TSelected>>;
  /** TanStack's name for {@link VibeForm.useStore}. */
  useSelector: VibeForm<
    TFormData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TOnServer,
    TSubmitMeta
  >["useStore"];
  readonly values: TFormData;
  readonly errors: ReadonlyArray<unknown>;
  /** What stops the form and no mounted field shows, such as the answer of a server. */
  readonly messages: readonly string[];
  /** The first of `messages`. Every form shows it, because nothing else tells the user. */
  readonly error: string | undefined;
  readonly errorMap: FormStateOf<
    TFormData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TOnServer
  >["errorMap"];
  readonly isSubmitting: boolean;
  readonly isSubmitted: boolean;
  readonly isSubmitSuccessful: boolean;
  readonly isValidating: boolean;
  readonly isValid: boolean;
  readonly isDirty: boolean;
  readonly isPristine: boolean;
  readonly isTouched: boolean;
  readonly isBlurred: boolean;
  readonly canSubmit: boolean;
  readonly submissionAttempts: number;
  readonly isFieldsValid: boolean;
  readonly isFormValid: boolean;
  readonly isDefaultValue: boolean;
  /** Prevents the native submit and ignores a second call while one is in flight. */
  submit(event?: { preventDefault(): void }): Promise<void>;
};

type FormStateOf<
  TFormData,
  TOnMount extends undefined | FormValidateOrFn<TFormData>,
  TOnChange extends undefined | FormValidateOrFn<TFormData>,
  TOnChangeAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnBlur extends undefined | FormValidateOrFn<TFormData>,
  TOnBlurAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnSubmit extends undefined | FormValidateOrFn<TFormData>,
  TOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnDynamic extends undefined | FormValidateOrFn<TFormData>,
  TOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnServer extends undefined | FormAsyncValidateOrFn<TFormData>,
> = FormState<
  TFormData,
  TOnMount,
  TOnChange,
  TOnChangeAsync,
  TOnBlur,
  TOnBlurAsync,
  TOnSubmit,
  TOnSubmitAsync,
  TOnDynamic,
  TOnDynamicAsync,
  TOnServer
>;

const slices = {
  values: (state: { values: unknown }) => state.values,
  errors: (state: { errors: readonly unknown[] }) => state.errors,
  errorMap: (state: { errorMap: unknown }) => state.errorMap,
  isSubmitting: (state: { isSubmitting: boolean }) => state.isSubmitting,
  isSubmitted: (state: { isSubmitted: boolean }) => state.isSubmitted,
  isSubmitSuccessful: (state: { isSubmitSuccessful: boolean }) => state.isSubmitSuccessful,
  isValidating: (state: { isValidating: boolean }) => state.isValidating,
  isValid: (state: { isValid: boolean }) => state.isValid,
  isDirty: (state: { isDirty: boolean }) => state.isDirty,
  isPristine: (state: { isPristine: boolean }) => state.isPristine,
  isTouched: (state: { isTouched: boolean }) => state.isTouched,
  isBlurred: (state: { isBlurred: boolean }) => state.isBlurred,
  canSubmit: (state: { canSubmit: boolean }) => state.canSubmit,
  submissionAttempts: (state: { submissionAttempts: number }) => state.submissionAttempts,
  isFieldsValid: (state: { isFieldsValid: boolean }) => state.isFieldsValid,
  isFormValid: (state: { isFormValid: boolean }) => state.isFormValid,
  isDefaultValue: (state: { isDefaultValue: boolean }) => state.isDefaultValue,
};

/** Core counts a submit as failed only when `onSubmit` throws. `handleSubmit` catches this again. */
const refused = new Error("onSubmit returned { ok: false }.");

/**
 * Creates one form for the active scope, mounts it, and removes its subscriptions on dispose.
 * Pass a getter or a ref when `defaultValues` or validators should update later.
 * Untouched forms accept new defaults. A dirty form keeps what the user typed.
 * A submit has failed when `onSubmit` throws or returns `{ ok: false }`, as a contract call does.
 */
export function useForm<
  TFormData,
  TOnMount extends undefined | FormValidateOrFn<TFormData>,
  TOnChange extends undefined | FormValidateOrFn<TFormData>,
  TOnChangeAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnBlur extends undefined | FormValidateOrFn<TFormData>,
  TOnBlurAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnSubmit extends undefined | FormValidateOrFn<TFormData>,
  TOnSubmitAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnDynamic extends undefined | FormValidateOrFn<TFormData>,
  TOnDynamicAsync extends undefined | FormAsyncValidateOrFn<TFormData>,
  TOnServer extends undefined | FormAsyncValidateOrFn<TFormData>,
  TSubmitMeta = never,
>(
  options?: MaybeRefOrGetter<
    FormOptions<
      TFormData,
      TOnMount,
      TOnChange,
      TOnChangeAsync,
      TOnBlur,
      TOnBlurAsync,
      TOnSubmit,
      TOnSubmitAsync,
      TOnDynamic,
      TOnDynamicAsync,
      TOnServer,
      TSubmitMeta
    >
  >,
): VibeForm<
  TFormData,
  TOnMount,
  TOnChange,
  TOnChangeAsync,
  TOnBlur,
  TOnBlurAsync,
  TOnSubmit,
  TOnSubmitAsync,
  TOnDynamic,
  TOnDynamicAsync,
  TOnServer,
  TSubmitMeta
> {
  assertScope("useForm");
  const formId = readOptions(options).formId ?? createFormId();
  const api = new FormApi(resolveOptions(options, formId));
  const stopMount = api.mount();
  onScopeDispose(() => {
    abortFieldValidations(api);
    stopMount();
  });
  watch(
    () => resolveOptions(options, formId),
    (next) => api.update(next),
    { flush: "sync" },
  );
  const selected = useStoreSlices(api.store, slices);
  const form = api as VibeForm<
    TFormData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TOnServer,
    TSubmitMeta
  >;
  let shown = false;
  let selects = false;
  const useFormStore: VibeForm<
    TFormData,
    TOnMount,
    TOnChange,
    TOnChangeAsync,
    TOnBlur,
    TOnBlurAsync,
    TOnSubmit,
    TOnSubmitAsync,
    TOnDynamic,
    TOnDynamicAsync,
    TOnServer,
    TSubmitMeta
  >["useStore"] = (selector) => {
    selects = true;
    return useStore(api.store, selector);
  };
  form.useStore = useFormStore;
  form.useSelector = useFormStore;
  form.submit = (event) => {
    event?.preventDefault();
    if (api.state.isSubmitting) return Promise.resolve();
    return api.handleSubmit();
  };
  const handleSubmit = api.handleSubmit;
  form.handleSubmit = async (meta?: TSubmitMeta) => {
    dropOldErrors(api);
    try {
      await handleSubmit(meta as TSubmitMeta);
    } catch (error) {
      if (error !== refused) throw error;
    }
  };
  const reset = api.reset.bind(api);
  form.reset = ((values, opts) => {
    abortFieldValidations(api);
    return reset(values, opts);
  }) as typeof api.reset;
  for (const key of Object.keys(slices) as (keyof typeof slices)[]) {
    Object.defineProperty(form, key, {
      enumerable: false,
      configurable: true,
      get: () => {
        if (key === "errors" || key === "errorMap") shown = true;
        return selected[key].value;
      },
    });
  }
  Object.defineProperties(form, {
    messages: { configurable: true, get: () => messagesOf(api, form.errors) },
    error: { configurable: true, get: () => form.messages[0] },
  });
  if (process.env.NODE_ENV !== "production") {
    const warnUnlessShown = () => {
      const [message] = messagesOf(api, selected.errors.value);
      if (!message || shown || selects) return;
      console.warn(
        `[@usevibejs/form] Nothing on the page shows this message of the form: "${message}". ` +
          `Add <p role="alert">{{ form.error }}</p> to the template.`,
      );
    };
    watch(
      selected.errors,
      () => {
        // A template that shows the message reads it again before the next task.
        shown = false;
        setTimeout(warnUnlessShown);
      },
      { flush: "sync" },
    );
  }
  provideIfCurrent(formKey, form as unknown as VibeFormContext);
  return form;
}

/** What stops the form and no mounted field shows. */
function messagesOf(form: Pick<AnyFormApi, "fieldInfo">, errors: readonly unknown[]): string[] {
  return unseenMessages(errors, (field) => !!form.fieldInfo[field]?.instance);
}

function readOptions(options: MaybeRefOrGetter<unknown> | undefined): {
  formId?: string;
  defaultValues?: unknown;
} {
  const resolved = toValue(options);
  if (!resolved || typeof resolved !== "object") return {};
  return resolved as { formId?: string; defaultValues?: unknown };
}

function resolveOptions<
  TOptions extends {
    formId?: string;
    defaultValues?: unknown;
    validationLogic?: ValidationLogicFn;
    onSubmit?: (props: never) => unknown;
  },
>(options: MaybeRefOrGetter<TOptions> | undefined, formId: string): TOptions {
  const resolved = toValue(options);
  const source = (resolved && typeof resolved === "object" ? resolved : {}) as TOptions;
  const defaultValues = isRef(source.defaultValues)
    ? source.defaultValues.value
    : source.defaultValues;
  const { onSubmit } = source;
  return {
    ...source,
    defaultValues,
    formId: source.formId ?? formId,
    validationLogic: withServerErrors(source.validationLogic),
    onSubmit:
      onSubmit &&
      (async (props: never) => {
        const result = (await onSubmit(props)) as { ok?: unknown } | null | undefined;
        if (result?.ok === false) throw refused;
      }),
  };
}

/**
 * Core drops a server error only from a field that has validators, and there already on blur.
 * Every field keeps it until its value changes or the form, or its form group, is submitted again.
 */
function withServerErrors(logic: ValidationLogicFn = defaultValidationLogic): ValidationLogicFn {
  return (props) =>
    logic({
      ...props,
      runValidation({ form, validators }) {
        const { async, type } = props.event;
        const others = validators.filter((validator) => validator?.cause !== "server");
        if (!async && (type === "change" || type === "submit"))
          others.push({ cause: "server", fn: () => undefined });
        return props.runValidation({ form, validators: others });
      },
    });
}

/** Aborts Core's in-flight field validations. Reset and disposal use the controllers Core already owns. */
export function abortFieldValidations(form: Pick<AnyFormApi, "fieldInfo">): void {
  for (const info of Object.values(form.fieldInfo)) {
    if (!info) continue;
    for (const meta of Object.values(info.validationMetaMap)) meta?.lastAbortController.abort();
  }
}

/**
 * Core stops a submit at an old error, also at one that only a new submit can clear: the error of
 * a server, and any error of a field that is not mounted.
 */
function dropOldErrors(
  form: Pick<AnyFormApi, "fieldInfo" | "setErrorMap" | "setFieldMeta" | "state">,
): void {
  form.setErrorMap({ onServer: undefined });
  for (const [name, meta] of Object.entries(form.state.fieldMeta)) {
    if (meta?.isValid) continue;
    const mounted = form.fieldInfo[name]?.instance;
    form.setFieldMeta(name, (previous) => ({
      ...previous,
      errorMap: mounted ? { ...previous.errorMap, onServer: undefined } : {},
    }));
  }
}
