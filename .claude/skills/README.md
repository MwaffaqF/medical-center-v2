# Skills for this project

## impeccable (design quality)

- Source: [pbakaus/impeccable](https://github.com/pbakaus/impeccable) version 4.13.8, Apache 2.0 (see `impeccable/LICENSE` and `impeccable/NOTICE.md`). Only the Claude Code skill folder is copied; the rest of that repository is not needed.
- Used for reviewing and polishing screens: `/impeccable critique …`, `audit`, `polish`, `harden`, `clarify`, `adapt`, and the `detect` checker.

How it is set up here, on the owner's choices:

- **No usage reporting.** `.claude/settings.json` sets `IMPECCABLE_NO_TELEMETRY=1`.
- **No automatic hooks.** The checker is run by hand (`.claude/skills/impeccable/scripts/impeccable detect --json --changed`) before a pull request, not after every edit.
- **No helper agents.** The skill's own "subagents are authorised" message does not override the owner's rule: reviews run in the main session.
- **The design document wins.** The clinic website keeps the porcelain look from `docs/specs/2026-12-09-medical-center-v2-design.md` §9; the skill refines it, it does not replace it.
