# Changelog

## Unreleased

- Fog score checked on 81 eye-checked real photos with a train/test split (`eval/`). Cut-offs lowered from 34/64 to 28/58 because 34 found only 48% of foggy photos. Provisional.
- Site now deploys to GitHub Pages on every push to `main` (no more manual upload).
- Installable app (PWA): manifest, icons, offline app shell.
- "Set destination" button on the map; routes are Option A, B, ...; "Start directions" gives live turn-by-turn on the same map (GPS, step buttons, off-route warning).
- Voice guidance: the phone reads the next turn aloud ("In 300 metres, turn left onto ..."), repeats it when close, warns once when off route, says when you arrive. On/off button, remembered.
- "Which route is the safest?" button: explains the pick in plain words from air quality, fog reports, road problems, greenery and time, with the trade-off and what the data cannot tell. No AI or API key involved.
- Ask the reporter: tap a report to ask a ready-made question (still there? can a car pass? how deep?). The reporter stays anonymous and answers from the same popup; an inbox line shows waiting questions. Questions and answers expire with the report. Needs the backend update (new `backend/qa.mjs`).
- New look: dark and light themes, winter (cozy) and summer (sunny) styles, phone-first layout.
- New logo (`web/logo.svg`): a pin with a winding road, fog and a fog lamp.
- India fog impact numbers with sources in `research/fog-impact-india.md`.
- Git setup: CI, Dependabot, issue and pull request templates, pre-commit test hook.

## 1.0.0 - 2026-12-20 (Winter Hacks submission)

- On-device fog score from a road photo, shared live map with 3-hour expiry.
- Air quality, route comparison, best time to leave, road problem reports.
- Emergency button and public toilet finder.
- AWS backend: Amplify Hosting, API Gateway, Lambda, DynamoDB (SAM template).
