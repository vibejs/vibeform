---
"@usevibejs/form": patch
---

Count a submit as failed when `onSubmit` returns `{ ok: false }`, as a contract call does. `isSubmitSuccessful` used to become true after a refused submit.
