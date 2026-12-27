import { createApp, hydrate, nextTick } from "@usevibejs/ui";
import { renderToStringAsync } from "@usevibejs/ui/server";
import { mount } from "@usevibejs/ui/testing";
import { expect, it } from "vitest";
import ServerForm from "../examples/gallery/src/ServerForm.vibe";
import { focusField, focusFirstInvalid } from "../src/focus.ts";
import ServerPage from "./fixtures/ServerPage.vibe";
import Rows from "./fixtures/Rows.vibe";
import Shell from "./fixtures/Shell.vibe";
import VibecnFields from "./fixtures/VibecnFields.vibe";

it("binds native controls, nested fields and context inside components", async () => {
  const view = mount(Shell);
  const root = view.element;
  const email = root.querySelector<HTMLInputElement>("#email")!;
  email.value = "ada";
  email.dispatchEvent(new Event("input"));
  email.dispatchEvent(new Event("blur"));
  await nextTick();
  expect(email.getAttribute("aria-invalid")).toBe("true");
  expect(root.querySelector("#email-error")!.textContent).toBe("Enter an email");
  expect(focusFirstInvalid(root)).toBe(true);
  expect(focusFirstInvalid()).toBe(true);
  expect(document.activeElement).toBe(email);
  email.value = "ada@example.com";
  email.dispatchEvent(new Event("input"));
  await nextTick();
  const city = root.querySelector<HTMLInputElement>("#city")!;
  city.value = "Paris";
  city.dispatchEvent(new Event("input"));
  await nextTick();
  const agree = root.querySelector<HTMLInputElement>("#agree")!;
  agree.click();
  await nextTick();
  expect(root.querySelector("[data-agree]")!.textContent).toBe("true");
  const plan = root.querySelector<HTMLSelectElement>("#plan")!;
  plan.value = "team";
  plan.dispatchEvent(new Event("change"));
  await nextTick();
  expect(root.querySelector("[data-plan]")!.textContent).toBe("team");
  (root.querySelector("#toggle") as HTMLButtonElement).click();
  await nextTick();
  const nickname = root.querySelector<HTMLInputElement>("#nickname")!;
  nickname.value = "Ada";
  nickname.dispatchEvent(new Event("input"));
  (root.querySelector("#toggle") as HTMLButtonElement).click();
  await nextTick();
  expect(root.querySelector("#nickname")).toBeNull();
  (root.querySelector("#toggle") as HTMLButtonElement).click();
  await nextTick();
  expect(root.querySelector<HTMLInputElement>("#nickname")!.value).toBe("Ada");
  expect(root.querySelector("[data-seen]")!.textContent).toBe("7");
  expect(root.querySelector("[data-field]")!.textContent).toBe("plan");
  expect(root.querySelector("[data-field-error]")!.textContent).toMatch(/useField/);
  expect(root.querySelector("[data-group-error]")!.textContent).toMatch(/useFormGroup/);
  expect(root.querySelector("[data-group]")!.textContent).toBe("Paris");
  expect(focusField("address.city", root)).toBe(true);
  (root.querySelector("#save") as HTMLButtonElement).click();
  await nextTick();
  view.unmount();
  expect(email.isConnected).toBe(false);
});

it("keeps each row on its own item when a row above it goes away", async () => {
  const wrapper = mount(Rows);
  const shown = () =>
    wrapper.findAll("li").map((row) => [row.get("input").element.value, row.get("button").text()]);
  await wrapper.get("#remove").trigger("click");
  await nextTick();
  expect(shown()).toEqual([
    ["B", "b"],
    ["C", "c"],
  ]);
  await wrapper.get("input").setValue("B2");
  await wrapper.get("button").trigger("click");
  expect(JSON.parse(wrapper.get("pre").text())).toEqual([
    { id: "b", sku: "B2", tags: ["b", "new"] },
    { id: "c", sku: "C", tags: ["c"] },
  ]);
  wrapper.unmount();
});

it("binds Vibecn input, textarea, checkbox and switch models", async () => {
  const view = mount(VibecnFields);
  const root = view.element;
  const email = root.querySelector<HTMLInputElement>("#vibe-email")!;
  email.value = "ada@example.com";
  email.dispatchEvent(new Event("input"));
  const bio = root.querySelector<HTMLTextAreaElement>("#vibe-bio")!;
  bio.value = "Hello";
  bio.dispatchEvent(new Event("input"));
  root.querySelector<HTMLInputElement>("#vibe-agree")!.click();
  root.querySelector<HTMLInputElement>("#vibe-notify")!.click();
  await nextTick();
  expect(root.querySelector("[data-email]")!.textContent).toBe("ada@example.com");
  expect(root.querySelector("[data-bio]")!.textContent).toBe("Hello");
  expect(root.querySelector("[data-agree]")!.textContent).toBe("true");
  expect(root.querySelector("[data-notify]")!.textContent).toBe("false");
  view.unmount();
});

it("submits the server example again after the correction", async () => {
  const view = mount(ServerForm);
  const form = view.element;
  const text = (role: string) => form.querySelector(`[role=${role}]`)!.textContent;
  form.dispatchEvent(new Event("submit"));
  await expect.poll(() => text("alert")).toBe("This email is already registered");
  expect(text("status")).toBe("");
  const email = form.querySelector("input")!;
  email.value = "grace@example.com";
  email.dispatchEvent(new Event("input"));
  await nextTick();
  expect(text("alert")).toBe("");
  form.dispatchEvent(new Event("submit"));
  await expect.poll(() => text("status")).toBe("Account created");
  view.unmount();
});

it("continues in the browser with a form that the server rendered", async () => {
  const template = '<html><head></head><body><div id="app"></div></body></html>';
  const html = await renderToStringAsync(createApp(ServerPage), { template });
  const page = new DOMParser().parseFromString(html, "text/html");
  document.body.innerHTML = page.body.innerHTML;
  const input = document.querySelector("input")!;
  const app = createApp(ServerPage);
  hydrate(app, "#app");
  input.value = "ada";
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new Event("blur"));
  await nextTick();
  // The browser gives the form another id than the server. All references follow it.
  expect(document.querySelector("label")!.control).toBe(input);
  const described = input.getAttribute("aria-describedby")!.split(" ");
  expect(described.map((id) => document.getElementById(id)?.textContent)).toEqual([
    "We never share it.",
    "Enter an email",
  ]);
  app.unmount();
  document.body.innerHTML = "";
});
