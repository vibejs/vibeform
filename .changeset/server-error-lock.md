---
"@usevibejs/form": patch
---

Let a form be submitted again after a server error. The error of a field without a validator stayed forever and stopped every later submit. Now a server error leaves its field when that value changes, and a new submit clears all of them. The error of a schema for a field that is not mounted, or for the whole value, no longer stops the next submit either.
