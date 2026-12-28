---
"@usevibejs/form": minor
---

Add `form.error` and `form.messages`: what stops the form and no mounted field shows, such as the answer of a server, a schema issue of the whole value, or an issue of a field that is not mounted. In development a message that nothing on the page shows causes a warning. `formErrorMessages(form.errors)` now also finds the schema issues of the whole value on a real form.
