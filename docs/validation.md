# Validation

Validators are Core validators. VibeForm does not schedule them again.

```ts
import { useField, useForm } from "@usevibejs/form";

const form = useForm({
  defaultValues: { password: "", confirm: "" },
  validators: {
    onChange: ({ value }) =>
      value.password === value.confirm ? undefined : "Passwords must match",
  },
});
const confirm = useField(form, "confirm", {
  validators: {
    onChangeListenTo: ["password"],
    onChangeAsyncDebounceMs: 300,
    onChangeAsync: async ({ value, signal }) => {
      await Promise.resolve();
      if (signal.aborted) return undefined;
      return value ? undefined : "Required";
    },
  },
});
void confirm;
```

`onChange`, `onBlur`, `onSubmit` and `onMount` run at those causes. Async twins accept `onChangeAsyncDebounceMs`. Core aborts the previous async attempt for that cause when a new one starts, and when the field unmounts. `form.reset()` aborts controllers Core has already stored on `fieldInfo`.

Standard Schema validators are passed where Core accepts them. Zod, Valibot and ArkType all expose that interface. The library does not depend on any of them.

```ts
import * as z from "zod";
import { useForm } from "@usevibejs/form";

const form = useForm({
  defaultValues: { email: "" },
  validators: { onChange: z.object({ email: z.email() }) },
});
void form;
```

A failed schema does not replace `form.values` with the parsed output. `onSubmit` receives the raw form value. Parse again there if the submit handler needs the schema output.

`email.messages` is the list of strings taken from string errors and Standard Schema issues. `email.error` is the first message. `form.messages` is the list for the form: what stops it and no mounted field shows. That is an error of a form validator, the message of a server, a schema issue of the whole value, and an issue of a field that is not mounted, with its name: `nickname: Required`. `form.error` is the first of them. Show it in every form. In development a message that nothing on the page shows causes a warning. `form.errors` holds the raw errors, and `formErrorMessages(errors)` turns them into messages when you have only the list.

Server errors use the `onServer` channel. `applyServerErrors(form, problem)` reads a contract `problem+json` body. A pointer that names a mounted field is written to that field. A field that is not mounted cannot show its message, so the form message gets it with the name of the field: `nickname: Unknown field`. A problem with no field list becomes one form message.

A server error stays on its field until that value changes, and the form message until the user leaves or changes any field. A new submit clears all of them first, so the server is asked again. You do not have to call `clearServerErrors` for that.

```ts
import { useForm } from "@usevibejs/form";
import { applyApiResult, applyServerErrors } from "@usevibejs/form/contract";

const form = useForm({ defaultValues: { email: "" } });
applyServerErrors(form, {
  code: "VALIDATION_FAILED",
  title: "Invalid",
  status: 400,
  errors: [
    { in: "body", pointer: "/email", message: "Taken" },
    { in: "body", pointer: "/nickname", message: "Unknown field" },
  ],
});
applyApiResult(form, {
  ok: false,
  error: {
    code: "VALIDATION_FAILED",
    title: "Invalid",
    status: 400,
    errors: [{ in: "body", pointer: "/email", message: "Taken" }],
  },
});
```

`pointerToField('/items/0/sku')` is `items[0].sku`. Issues outside the included request parts (`body` by default) stay on the form. `applyApiResult` accepts `include` when another request part should become a field error.
