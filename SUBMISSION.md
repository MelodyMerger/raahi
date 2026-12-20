# Writeup (paste into the form)

**Raahi: know your road before you go.**

**The problem.** Every winter, dense fog across North India causes road accidents and stranded commuters. Weather apps give one number for a whole city, but fog changes from one stretch of road to the next. A student riding to college at 7 AM has no way to know if the highway is clear or a white wall.

**What we built.** A web app anyone can open on their phone. Take a photo of the road and the app scores the fog from 0 to 100 right on the device, using three signals fog creates: the dark channel rises, contrast drops and edges soften. The report goes onto a shared live map, coloured green, orange or red. Reports fade over 3 hours and then delete themselves, so the map only shows current fog. Pick your spot and the app sums up reports within 10 km and gives a safety tip. The photo never leaves the phone; only the score and a location rounded to about 100 m are saved.

**Beyond winter.** You can also check air quality at your spot and compare routes by air, fog reports and mapped greenery, so the app stays useful in summer. These use OpenStreetMap-based services and Open-Meteo.

You can also see the best time to leave in the next 12 hours, and report waterlogging, potholes or a blocked road, which stay for 24 hours.

An emergency button lists 112 and the nearest hospital, police station, pharmacy and blood bank, and another finds public toilets.

**Where AWS fits.** The site is hosted on AWS Amplify. Reports go through an API Gateway HTTP API (with CORS and throttling) to a Lambda function (Node.js 22 on arm64), which validates them and stores them in DynamoDB. DynamoDB's TTL removes reports after 3 hours with no cleanup job. The whole backend is one AWS SAM template and runs inside the Free Tier.

**Limits.** It is an estimate, not a visibility reading in metres, and it works best on daytime photos. The app tells people never to take photos while driving.

**AI tools used:** Claude Code.

---

# Demo video narration (under 3 minutes)

1. Winter in North India means fog. It causes road accidents and stranded commuters. Weather apps give one number for a whole city, but fog changes from one road to the next.
2. This is Raahi. Take a photo of the road, and everyone can see where the fog is.
3. A clear road scores low and shows green.
4. The same road in thick fog scores high and shows red, with a safety tip. The photo is never uploaded.
5. Pick the spot, send the report, and it appears on the map with a 10 km summary.
6. The site is hosted on AWS Amplify. API Gateway, Lambda and DynamoDB handle the reports, and TTL removes old ones.
7. Raahi. Check the fog before you leave.
