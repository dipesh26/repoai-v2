---
trigger: always_on
description: Standing rule to keep FRONTEND_GUIDE.md synchronized with all code changes.
---

# Standing Rule: Keep `FRONTEND_GUIDE.md` Up to Date

Every time you change, add, remove, or rename anything in the code, update `FRONTEND_GUIDE.md` in the same task, before you say the task is done. This includes:

- **Part 0**: Dependencies, commands, folder structure.
- **Part 1**: Features, screens, buttons, settings (status, how it works, data source, why not working).
- **Part 2**: Auth, Supabase tables, policies, storage, sign-out and delete behavior.
- **Part 3**: Requests, responses, limits, AI providers, models, prompts.
- **Part 4**: Chat behavior.
- **Part 5**: Types and JSON examples (paste new or updated types exactly).
- **Part 6**: State and storage keys.
- **Part 7**: Known problems (add new ones, remove fixed ones).
- **Part 8**: Backend hand-off table, and any place now connected to the backend.

## How to Update It

1. Edit only the affected rows and sections. Do not rewrite the whole file.
2. Mark status honestly: `Working` only if you ran it. `Fake`, `Partly working`, or `Not working` otherwise, with the reason.
3. When a part is switched from browser logic to a backend call, record the endpoint, request, response fields, and what stayed in the browser.
4. Add an entry to the `Change log` section at the top of `FRONTEND_GUIDE.md`: date, what changed, files touched, which guide sections were updated. Newest first, one or two lines each.
5. Do not invent. If you are unsure how something works, write `"unclear"` and name the file.
6. At the end of each task, tell the user: `"Guide updated: sections X, Y"` or `"No guide change needed, because ..."`.
7. If the code and the guide ever disagree, fix the guide to match the code, and tell the user about the difference.

# Standing Rule: Keep `README.md` Up to Date

Every time you change, add, remove, or rename a feature, setting, command, environment variable, dependency, or limit, update `README.md` in the same task, together with `FRONTEND_GUIDE.md`.

- Write from the real code only. Never describe a feature that is not working; mark partly built or built-in logic plainly.
- Keep plain, short sentences without marketing language, fake metrics, badges for non-existent things, emojis, real keys, emails, or secrets.
- At the end of each task, tell the user: `"README updated: sections X, Y"` or `"No README change needed, because ..."`.
- If `README.md` and the code disagree, fix `README.md` and tell the user.
