---
"@usevibejs/form": minor
---

Take a ref or a getter as the name in `useField(form, name)` and `useFieldArray(form, name)`, so that a row keeps its own item when a row above it is removed. A field whose name changes now shows the value and the errors of the new name at once. It showed those of the old name until the next change in the form.
