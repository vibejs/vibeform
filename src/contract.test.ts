import { revalidateLogic } from "@tanstack/form-core";
import { effectScope } from "@usevibejs/ui";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyApiResult,
  applyServerErrors,
  clearServerErrors,
  mapContractProblem,
  pointerToField,
  type ApiFailure,
  type ApiSuccess,
  type ContractProblem,
} from "./contract.ts";
import { useFieldArray } from "./array.ts";
import { useField, type FieldBindings } from "./field.ts";
import { useForm } from "./form.ts";
import { useFormGroup } from "./group.ts";

let scope = effectScope();
afterEach(() => scope.stop());

function setup<T>(create: () => T): T {
  scope = effectScope();
  return scope.run(create)!;
}

function invalid(...errors: [pointer: string, message: string, part?: string][]): ContractProblem {
  return {
    code: "VALIDATION_FAILED",
    title: "Invalid",
    status: 422,
    errors: errors.map(([pointer, message, part = "body"]) => ({ in: part, pointer, message })),
  };
}

const taken = invalid(["/email", "Taken"]);
const unavailable: ContractProblem = { code: "UNAVAILABLE", title: "Try again", status: 503 };

/** A real form whose server refuses with each of `answers` and then accepts. */
function signUp(answers: ContractProblem[], bindings?: FieldBindings<string>) {
  const sent: string[] = [];
  const send = async (email: string): Promise<ApiSuccess<string> | ApiFailure> => {
    sent.push(email);
    const error = answers.shift();
    return error ? { ok: false, error } : { ok: true, data: email };
  };
  return setup(() => {
    const form = useForm({
      defaultValues: { email: "ada@example.com", name: "Ada", nickname: "" },
      onSubmit: async ({ value }) => applyApiResult(form, await send(value.email)),
    });
    return {
      form,
      email: useField(form, "email", bindings),
      name: useField(form, "name"),
      sent,
    };
  });
}

const withoutValidator: FieldBindings<string> = {};
const withValidator: FieldBindings<string> = {
  validators: { onBlur: ({ value }) => (value.includes("@") ? undefined : "Enter an email") },
};

describe("a server error on a form", () => {
  it.each([
    ["without", withoutValidator],
    ["with", withValidator],
  ])("does not lock a field %s a validator", async (_, bindings) => {
    const { form, email, sent } = signUp([taken], bindings);
    await form.submit();
    expect(email.error).toBe("Taken");
    email.value = "grace@example.com";
    expect(email.error).toBeUndefined();
    await form.submit();
    expect(sent).toEqual(["ada@example.com", "grace@example.com"]);
    expect(form.isSubmitSuccessful).toBe(true);
  });

  it.each([
    ["without", withoutValidator],
    ["with", withValidator],
  ])("stays on a field %s a validator until that value changes", async (_, bindings) => {
    const { form, email, name } = signUp([taken], bindings);
    await form.submit();
    email.handleBlur();
    name.value = "Grace";
    expect(email.error).toBe("Taken");
    email.value = "grace@example.com";
    expect(email.error).toBeUndefined();
  });

  it("asks the server again when nothing was changed", async () => {
    const { form, email, sent } = signUp([taken, unavailable]);
    await form.submit();
    await form.submit();
    expect(email.error).toBeUndefined();
    expect(form.errors).toEqual(["Try again"]);
    await form.submit();
    expect(form.errors).toEqual([]);
    expect(sent).toHaveLength(3);
  });

  it("does not swallow the first submit", async () => {
    const { form, sent } = signUp([]);
    applyServerErrors(form, invalid(["/email", "Taken"], ["/nickname", "Required"]));
    await form.submit();
    expect(sent).toHaveLength(1);
  });

  it("drops the form message with the next change", async () => {
    const { form, name } = signUp([unavailable]);
    await form.submit();
    expect(form.errors).toEqual(["Try again"]);
    name.value = "Grace";
    expect(form.errors).toEqual([]);
  });

  it("leaves with a change under the validation logic of the form", async () => {
    const { form, email } = setup(() => {
      const created = useForm({
        defaultValues: { email: "" },
        validationLogic: revalidateLogic(),
        validators: { onDynamic: ({ value }) => (value.email ? undefined : "Enter an email") },
        onSubmit: () => applyServerErrors(created, taken),
      });
      return { form: created, email: useField(created, "email") };
    });
    await form.submit();
    expect(form.errors).toEqual(["Enter an email"]);
    email.value = "ada@example.com";
    await form.submit();
    expect(email.error).toBe("Taken");
    email.value = "grace@example.com";
    expect(email.error).toBeUndefined();
  });

  it("does not lock a form group", async () => {
    let accepted = 0;
    const view = setup(() => {
      const form = useForm({ defaultValues: { address: { street: "Rue" } } });
      return {
        form,
        group: useFormGroup(() => ({
          form,
          name: "address" as const,
          onGroupSubmit: () => void accepted++,
        })),
        street: useField(form, "address.street"),
      };
    });
    applyServerErrors(view.form, invalid(["/address/street", "Unknown street"]));
    expect(view.street.error).toBe("Unknown street");
    await view.group.api.handleSubmit();
    expect(accepted).toBe(1);
  });

  it("writes only to mounted fields and names the others in the form message", async () => {
    const { form, email } = signUp([
      invalid(["/email", "Taken"], ["/email", "Too long"], ["/nickname", "Required"], ["/age", ""]),
    ]);
    await form.submit();
    expect(email.messages).toEqual(["Taken", "Too long"]);
    expect(form.errors).toEqual(["nickname: Required"]);
    await form.submit();
    expect(form.isSubmitSuccessful).toBe(true);
  });

  it("follows a pointer into an array", () => {
    const view = setup(() => {
      const form = useForm({ defaultValues: { lines: [{ sku: "a" }, { sku: "b" }] } });
      return { form, lines: useFieldArray(form, "lines"), sku: useField(form, "lines[1].sku") };
    });
    applyServerErrors(view.form, invalid(["/lines", "Too many"], ["/lines/1/sku", "Sold out"]));
    expect(view.lines.field.error).toBe("Too many");
    expect(view.sku.error).toBe("Sold out");
  });

  it("clears the given fields, or all of them, on request", () => {
    const { form, email, name } = signUp([]);
    const errors = { form: "Refused", fields: { email: ["Taken"], name: ["Too short"] } };
    applyServerErrors(form, errors);
    clearServerErrors(form, ["email"]);
    expect([form.errors, email.error, name.error]).toEqual([[], undefined, "Too short"]);
    applyServerErrors(form, errors);
    clearServerErrors(form);
    expect([form.errors, email.error, name.error]).toEqual([[], undefined, undefined]);
  });
});

describe("the end of a submit", () => {
  it("has failed when the contract call was refused", async () => {
    const { form } = signUp([taken]);
    await form.handleSubmit();
    expect(form.isSubmitSuccessful).toBe(false);
    expect(form.isSubmitted).toBe(false);
    expect(form.isSubmitting).toBe(false);
  });

  it("is never successful in between", async () => {
    const { form } = signUp([taken]);
    const seen: boolean[] = [];
    form.store.subscribe(() => seen.push(form.state.isSubmitSuccessful));
    await form.submit();
    expect(seen).not.toContain(true);
  });

  it("still rejects when onSubmit throws", async () => {
    const form = setup(() =>
      useForm({
        defaultValues: { email: "" },
        onSubmit: () => {
          throw new Error("offline");
        },
      }),
    );
    await expect(form.submit()).rejects.toThrow("offline");
    expect(form.isSubmitSuccessful).toBe(false);
  });
});

describe("contract problems", () => {
  it("turns JSON pointers into field paths", () => {
    expect(pointerToField("email")).toBeUndefined();
    expect(pointerToField("/")).toBeUndefined();
    expect(pointerToField("/items/0/sku")).toBe("items[0].sku");
    expect(pointerToField("/a~1b/~0c")).toBe("a/b.~c");
  });

  it("splits issues into field messages and one form message", () => {
    expect(mapContractProblem(taken)).toEqual({ form: undefined, fields: { email: ["Taken"] } });
    const problem = invalid(
      ["/email", "Taken"],
      ["/q", "Bad query", "query"],
      ["/auth", "", "headers"],
      ["/", "Empty"],
    );
    expect(mapContractProblem(problem)).toEqual({
      form: "Bad query\nEmpty",
      fields: { email: ["Taken"] },
    });
    expect(mapContractProblem(problem, { include: ["body", "query"] })).toEqual({
      form: "Empty",
      fields: { email: ["Taken"], q: ["Bad query"] },
    });
  });

  it("falls back to the detail or the title", () => {
    expect(mapContractProblem(unavailable).form).toBe("Try again");
    expect(mapContractProblem({ ...unavailable, detail: "Down until 9" }).form).toBe(
      "Down until 9",
    );
    expect(mapContractProblem(invalid(["/q", "", "query"])).form).toBe("Invalid");
  });

  it("returns the result it was given", () => {
    const { form } = signUp([]);
    const refused = { ok: false as const, error: taken };
    expect(applyApiResult(form, refused)).toBe(refused);
    const accepted = { ok: true as const, data: 1 };
    expect(applyApiResult(form, accepted)).toBe(accepted);
  });
});
