import { createClient, defineContract, patch, post } from "@usevibejs/contract";
import { effectScope, ref } from "@usevibejs/ui";
import { afterEach, describe, expect, it } from "vitest";
import * as z from "zod";
import { useContractForm } from "./contract.ts";
import { useField } from "./field.ts";

const User = z.object({ email: z.string().includes("@", "Enter an email"), name: z.string() });
const write = { access: "public", invalidates: [] } as const;
const contract = {
  users: defineContract("/users", {
    create: post("/", {
      ...write,
      body: User,
      response: User,
      status: 201,
      errors: { USER_EXISTS: 409 },
    }),
    update: patch("/:id", { ...write, body: User, response: User }),
  }),
};

let scope = effectScope();
afterEach(() => scope.stop());

/** The real client of the contract. The server refuses with each of `problems`, then accepts. */
function setup(...problems: { status: number; code: string; title: string; errors?: object[] }[]) {
  const requests: { path: string; body: unknown }[] = [];
  const api = createClient(contract, {
    baseUrl: "http://localhost",
    fetch: async (request) => {
      const body: unknown = await request.json();
      requests.push({ path: new URL(request.url).pathname, body });
      const problem = problems.shift();
      const type = problem ? "application/problem+json" : "application/json";
      return new Response(JSON.stringify(problem ?? body), {
        status: problem?.status ?? 200,
        headers: { "content-type": type },
      });
    },
  });
  scope = effectScope();
  return { api, requests };
}

const ada = { email: "ada@example.com", name: "Ada" };

describe("useContractForm", () => {
  it("checks the values with the schema of the route before it sends them", async () => {
    const { api, requests } = setup();
    const { form, email } = scope.run(() => {
      const created = useContractForm(contract.users.create, api.users.create, {
        defaultValues: { email: "ada", name: "Ada" },
      });
      return { form: created, email: useField(created, "email") };
    })!;
    await form.submit();
    expect(email.error).toBe("Enter an email");
    expect(requests).toEqual([]);
    email.value = "ada@example.com";
    await form.submit();
    expect(requests).toEqual([{ path: "/users", body: ada }]);
    expect(form.isSubmitSuccessful).toBe(true);
  });

  it("puts the problems of a refused call on the fields and on the form", async () => {
    const { api, requests } = setup(
      {
        status: 422,
        code: "VALIDATION_FAILED",
        title: "Invalid",
        errors: [
          { in: "body", pointer: "/email", message: "Taken" },
          { in: "body", pointer: "/name", message: "Too short" },
        ],
      },
      { status: 409, code: "USER_EXISTS", title: "This user exists" },
    );
    const { form, email } = scope.run(() => {
      const created = useContractForm(contract.users.create, api.users.create, {
        defaultValues: ada,
      });
      return { form: created, email: useField(created, "email") };
    })!;
    await form.submit();
    expect([email.error, form.error]).toEqual(["Taken", "name: Too short"]);
    expect(form.isSubmitSuccessful).toBe(false);
    await form.submit();
    expect([email.error, form.error]).toEqual([undefined, "This user exists"]);
    await form.submit();
    expect(form.isSubmitSuccessful).toBe(true);
    expect(requests).toHaveLength(3);
  });

  it("edits a record that arrives later, through a function for the params", async () => {
    const { api, requests } = setup();
    const user = ref({ email: "", name: "" });
    const form = scope.run(() =>
      useContractForm(
        contract.users.update,
        (input) => api.users.update({ params: { id: 7 }, ...input }),
        () => ({ defaultValues: user.value }),
      ),
    )!;
    user.value = ada;
    await form.submit();
    expect(requests).toEqual([{ path: "/users/7", body: ada }]);
  });
});
