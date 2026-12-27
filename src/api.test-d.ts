import { createClient, defineContract, patch, post } from "@usevibejs/contract";
import { expectTypeOf } from "vitest";
import * as z from "zod";
import { useContractForm } from "./contract.ts";
import { useField, useFieldArray, useForm } from "./index.ts";

const form = useForm({
  defaultValues: {
    email: "",
    age: 1,
    address: { city: "" },
    items: [] as { sku: string }[],
  },
});
const email = useField(form, "email");
const age = useField(form, "age");
const city = useField(form, "address.city");
const items = useFieldArray(form, "items");
const sku = useField(form, () => `items[${items.items.length}].sku`);

expectTypeOf(email.value).toEqualTypeOf<string>();
expectTypeOf(age.value).toEqualTypeOf<number>();
expectTypeOf(city.value).toEqualTypeOf<string>();
expectTypeOf(sku.value).toEqualTypeOf<string>();
expectTypeOf(items.items).toEqualTypeOf<readonly { sku: string }[]>();
expectTypeOf(form.values.email).toEqualTypeOf<string>();

// @ts-expect-error Unknown field paths are rejected.
useField(form, "missing");
// @ts-expect-error A getter gives a known path too.
useField(form, () => "missing");
// @ts-expect-error A string field is not an array field.
useFieldArray(form, "email");

const body = z.object({ title: z.string(), due: z.string().optional() });
const write = { access: "public", invalidates: [] } as const;
const todos = defineContract("/todos", {
  create: post("/", { ...write, body, response: body }),
  update: patch("/:id", { ...write, body, response: body }),
  finish: post("/:id/finish", write),
});
const api = createClient({ todos }, { baseUrl: "/api" });
const todo = useContractForm(todos.create, api.todos.create, { defaultValues: { title: "" } });

expectTypeOf(todo.values).toEqualTypeOf<{ title: string; due?: string | undefined }>();
expectTypeOf(useField(todo, "title").value).toEqualTypeOf<string>();
// @ts-expect-error The route has no such field.
useField(todo, "done");
// @ts-expect-error The values must fit the body of the route.
useContractForm(todos.create, api.todos.create, { defaultValues: { title: 1 } });
// @ts-expect-error A route with params needs a function that adds them.
useContractForm(todos.update, api.todos.update, { defaultValues: { title: "" } });
// @ts-expect-error The route takes no body.
useContractForm(todos.finish, () => api.todos.finish({ params: { id: 1 } }), { defaultValues: {} });
