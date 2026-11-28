# Outpost — rules for coding agents

- Source of truth: `SPEC.md`. Read it fully before coding. Implement only the phase you are asked for.
- Stack is fixed (SPEC §2). Do not add UI kits (no MUI, Chakra, shadcn themes), no CSS frameworks;
  plain CSS modules or plain CSS files using the tokens in `src/styles/tokens.css`.
- Never hardcode colours, fonts or radii in components; use CSS variables.
- All user-visible strings go through `src/i18n` (AZ + EN, same keys). Chess terms stay English.
- **File ownership.** These paths are written by another engineer; do not create, edit, move or
  delete them. Import and use them through their exported API:
  - `src/engine/winprob.ts`, `src/engine/classify.ts`, `src/engine/accuracy.ts`, `src/engine/types.ts`
  - `src/engine/__tests__/**`, `src/engine/bot.ts`, `src/engine/resources.ts`
  - `src/coach/**`, `src/data/courses/schema.ts`, `src/data/lessons/schema.ts`
  - `scripts/build-puzzles.py`, `scripts/validate-courses.mjs`, `scripts/validate-lessons.mjs`
  If you need something from them that is missing, write it down in `NOTES-FOR-LEAD.md` instead.
- No neon, glow, glassmorphism, gradient backgrounds, emoji in UI, decorative icon chips.
- Before finishing a phase: `npm run build`, `npm run lint`, `npx tsc -b` must pass. Add an entry
  to `CHANGELOG.md` (what was built, what is known to be missing). Do not commit; the lead commits.
- Windows machine, PowerShell/Git Bash. Node is installed. Use npm.
