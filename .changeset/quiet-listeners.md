---
"@usevibejs/form": patch
---

Do not subscribe an effect that changes the form. An effect that wrote to a field ran again after every keystroke and replaced what the user had typed.
