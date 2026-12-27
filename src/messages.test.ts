import { effectScope, nextTick, ref, watchEffect } from "@usevibejs/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { applyServerErrors } from "./contract.ts";
import { useField } from "./field.ts";
import { useForm } from "./form.ts";
import { formErrorMessages } from "./messages.ts";

const warn = vi.spyOn(console, "warn");
beforeEach(() => void warn.mockReset());

let scope = effectScope();
afterEach(() => scope.stop());

const schema = z
  .object({ name: z.string().min(2, "Too short"), nickname: z.string().min(1, "Required") })
  .refine(({ name, nickname }) => name !== nickname, "Choose another nickname");

function setup(defaultValues: { name: string; nickname: string }) {
  scope = effectScope();
  return scope.run(() => {
    const form = useForm({ defaultValues, validators: { onSubmit: schema } });
    return { form, name: useField(form, "name") };
  })!;
}

const nextTask = () => new Promise((resolve) => setTimeout(resolve));

describe("the messages of a form", () => {
  it("name an unmounted field and leave a mounted one to itself", async () => {
    const { form, name } = setup({ name: "A", nickname: "" });
    expect(form.error).toBeUndefined();
    await form.submit();
    expect(name.error).toBe("Too short");
    expect(form.messages).toEqual(["nickname: Required"]);
    expect(formErrorMessages(form.errors)).toEqual([]);
  });

  it("include an issue of the whole value", async () => {
    const { form } = setup({ name: "Ada", nickname: "Ada" });
    await form.submit();
    expect(form.error).toBe("Choose another nickname");
    expect(formErrorMessages(form.errors)).toEqual(["Choose another nickname"]);
  });

  it("include the answer of a server", () => {
    const { form } = setup({ name: "Ada", nickname: "" });
    applyServerErrors(form, { form: "Try again", fields: {} });
    expect(form.messages).toEqual(["Try again"]);
  });
});

describe("a message that nothing shows", () => {
  const refuse = (form: unknown) => applyServerErrors(form, { form: "Try again", fields: {} });

  it("causes a warning", async () => {
    refuse(setup({ name: "Ada", nickname: "" }).form);
    await nextTask();
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.lastCall![0]).toContain('"Try again"');
  });

  it("causes a warning when it was shown before and is hidden now", async () => {
    const { form } = setup({ name: "Ada", nickname: "" });
    const open = ref(true);
    scope.run(() => watchEffect(() => void (open.value && form.error)));
    refuse(form);
    await nextTask();
    expect(warn).not.toHaveBeenCalled();
    open.value = false;
    await nextTick();
    applyServerErrors(form, { form: "Still down", fields: {} });
    await nextTask();
    expect(warn).toHaveBeenCalledOnce();
  });

  it.each(["error", "messages", "errors", "errorMap"] as const)(
    "is not reported when a template reads form.%s",
    async (key) => {
      const { form } = setup({ name: "Ada", nickname: "" });
      scope.run(() => watchEffect(() => void form[key]));
      refuse(form);
      await nextTask();
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it("is not reported when the form is read with a selector", async () => {
    const { form } = setup({ name: "Ada", nickname: "" });
    scope.run(() => form.useStore((state) => state.errors));
    refuse(form);
    await nextTask();
    expect(warn).not.toHaveBeenCalled();
  });

  it("is not reported when a mounted field has it, or when it is gone", async () => {
    const { form } = setup({ name: "A", nickname: "Countess" });
    await form.submit();
    refuse(form);
    applyServerErrors(form, { fields: { name: ["Taken"] } });
    form.setErrorMap({ onServer: undefined });
    await nextTask();
    expect(warn).not.toHaveBeenCalled();
  });

  it("is not reported in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    refuse(setup({ name: "Ada", nickname: "" }).form);
    vi.unstubAllEnvs();
    await nextTask();
    expect(warn).not.toHaveBeenCalled();
  });
});
