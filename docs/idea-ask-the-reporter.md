# Idea: ask about a report (anonymous Q&A)

Someone about to use a road that has a report (waterlogging, potholes, fog) can ask what it is like now, without learning who reported it.

## Plan

1. Tap a report on the map, then "Ask about this road".
2. Pick a ready question: "Can a car pass?", "How deep is the water?", "Is it still there?". No free text, so no spam or abuse.
3. The reporter sees the question when they next open the app and answers yes / no / a short line. No names or numbers are shown to anyone.
4. The answer appears on the same report for everyone.
5. Questions and answers expire with the report (3 hours).

## Not in the first version

- Direct chat or sharing contact details (privacy, safety while driving, spam).
- Push notifications (add later through the PWA).
- Badges for helpful reporters (maybe later).

## Needs

Backend change: store questions and answers next to each report (Lambda + DynamoDB), with the same 3-hour expiry.
