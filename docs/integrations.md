# Integrations

## Vibecn

Vibecn keeps the visual field primitives. VibeForm does not depend on them. In an app that has copied the registry:

```bash
pnpm dlx @usevibejs/vibecn@latest add form
```

That copies `FormField`, `FormErrorSummary` and `lib/form.ts`, and reuses Field, Label and the input components you already have. Bind `v-model` to `field.value`. The installed helper returns ids and error items for those components.

`@usevibejs/form` is an npm dependency of that registry item. The installer does not edit `package.json`.

## VibeQuery

`@usevibejs/form/query` has no dependency on VibeQuery. `syncFormValues(form, query.data)` calls `reset` only when the form is pristine. A dirty form keeps the user's edits when a query refetches. After a successful mutation, invalidate the query yourself and then `form.reset(saved)` if the response should become the new baseline.

## Contract

`useContractForm(route, call, { defaultValues })` creates the form for the body of a contract route. The schema that the server validates checks the values first, on submit. A refused call puts its problems on the fields and on `form.error`, and counts as a failed submit. The names and types of the fields come from the route.

```vibe
<script setup lang="ts">
import { createClient, defineContract, post } from '@usevibejs/contract';
import { useField } from '@usevibejs/form';
import { useContractForm } from '@usevibejs/form/contract';
import * as z from 'zod';

// In an app the contract is shared with the server, and the client has its own file.
const Account = z.object({ email: z.email('Enter an email') });
const accounts = defineContract('/accounts', {
  create: post('/', { access: 'public', invalidates: [], body: Account, response: Account }),
});
const api = createClient({ accounts }, { baseUrl: '/api' });

const form = useContractForm(accounts.create, api.accounts.create, { defaultValues: { email: '' } });
const email = useField(form, 'email');
</script>

<template>
  <form @submit="form.submit">
    <label for="email">Email</label>
    <input id="email" name="email" v-model="email.value" @blur="email.handleBlur" :aria-invalid="email.invalid || undefined" aria-describedby="email-error" />
    <p id="email-error" role="alert">{{ email.error }}</p>
    <p role="alert">{{ form.error }}</p>
    <button type="submit" :disabled="form.isSubmitting">Create account</button>
  </form>
</template>
```

Pass a function instead of the call when the route has params, or to do something after a success. Pass the options as a getter when the values arrive later:

```ts
import { createClient, defineContract, patch } from "@usevibejs/contract";
import { useContractForm } from "@usevibejs/form/contract";
import { useRouter } from "@usevibejs/ui/router";
import * as z from "zod";

const Todo = z.object({ title: z.string().min(1) });
const todos = defineContract("/todos", {
  update: patch("/:id", { access: "public", invalidates: [], body: Todo, response: Todo }),
});
const api = createClient({ todos }, { baseUrl: "/api" });

export function useTodoForm(id: number, saved: () => { title: string } | undefined) {
  const router = useRouter();
  return useContractForm(
    todos.update,
    async ({ body }) => {
      const result = await api.todos.update({ params: { id }, body });
      if (result.ok) await router.push("/todos");
      return result;
    },
    () => ({ defaultValues: { title: saved()?.title ?? "" } }),
  );
}
```

For any other form, `@usevibejs/form/contract` accepts the structural shape of an `@usevibejs/contract` `ApiResult`. It does not import that package. `applyServerErrors(form, problem)` writes a `problem+json` body onto TanStack fields. The message of a field that is not mounted is appended to the form message. `applyApiResult` writes field pointers and a form message, then returns the same result. It does not throw. Return that result from `onSubmit`, so that the form knows whether the submit has failed. Unknown error codes still produce a form message from `detail` or `title` when they carry no issues.
