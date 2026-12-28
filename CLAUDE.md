---
type: REF
status: reference
---

# CLAUDE.md — ankommen-simulator

This is the coding repo for the ankommen-simulator capstone app. Anna Han (designer) directs; the coding agent writes code.

## Where the real instructions live

| What | Where |
|---|---|
| What to build | `~/Claude/context-directory/projects/ankommen-simulator/STATE-roadmap.md` (section Cleanup) |
| Build order and Verify steps | `~/Claude/context-directory/projects/ankommen-simulator/STATE-cleanup-build-plan.md` |
| Mission content (cities, NPCs, turns, vocab) | [Mission catalogue Google Sheet](https://docs.google.com/spreadsheets/d/1yv884-Ay3TRFv9rUBVuWSaOwOGsQct3Dy-XXiKN4SWE) |
| Background: original spec | `~/Claude/context-directory/projects/fired-up/capstone/REF-ankommen-simulator-spec.md` |
| Background: MVP build plan | `~/Claude/context-directory/projects/fired-up/capstone/STATE-mvp-build-plan.md` |

**Before starting any work in this repo, read the build plan's Handoff block.** It tells you what has been built, what is locked, and what to do next.

## Locked decisions

(See the full list in STATE-mvp-build-plan.md § "Locked decisions". Never remake these.)

- Learner taps Speak to start and taps again to send. Never hold-to-talk, never always-listening.
- NPC names are data only; the UI shows the NPC's role with its gendered article.
- The learner's voice is never stored or played back. Every "You said" is generated speech.
- The Gemini key lives only in Vercel's server-side settings, never in the app.
- Language and city come from `AppSettings`; nothing is fixed to German, English or Berlin in code.
- Bundle identifier: `com.annahan.capstone`. The visible name comes from `constants/app.ts`.

## Technical warnings

(See the full list in STATE-mvp-build-plan.md § "Technical warnings". These cost time last round.)

- Audio formats: Gemini Live takes 16 kHz 16-bit mono PCM in; outputs 24 kHz 16-bit mono PCM.
- Never put the Gemini key in the app. Never use the `EXPO_PUBLIC_` prefix for it.
- Wait for `setupComplete` before sending anything after the Live setup message.
- A fresh token is required for every connection (tokens are single-use).
- The SPA rewrite in `vercel.json` must send all non-`/api` paths to the app.
- Expo's `web.output` is set to `"single"` (SPA mode). This produces the same `dist/` output Vercel needs and avoids SSR issues that blocked client-side interactivity in dev.
