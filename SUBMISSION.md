# Writeup (paste into the form)

**Kohra Map: check the fog on your route before you leave.**

**The problem.** Every winter, dense fog across North India causes road accidents and stranded commuters. Weather apps give one number for a whole city, but fog changes from one stretch of road to the next. A student riding to college at 7 AM has no way to know if the highway is clear or a white wall.

**What we built.** A web app anyone can open on their phone. Take a photo of the road and the app scores the fog from 0 to 100 right on the device, using three signals fog creates: the dark channel rises, contrast drops and edges soften. The report goes onto a shared live map, coloured green, orange or red. Reports fade over 3 hours and then delete themselves, so the map only shows current fog. Pick your spot and the app sums up reports within 10 km and gives a safety tip. The photo never leaves the phone; only the score and a location rounded to about 100 m are saved.

**Where AWS fits.** The site is hosted on AWS Amplify. Reports go through an API Gateway HTTP API (with CORS and throttling) to a Lambda function (Node.js 22 on arm64), which validates them and stores them in DynamoDB. DynamoDB's TTL removes reports after 3 hours with no cleanup job. The whole backend is one AWS SAM template and runs inside the Free Tier.

**Limits.** It is an estimate, not a visibility reading in metres, and it works best on daytime photos. The app tells people never to take photos while driving.

**AI tools used:** Claude Code.

---

# Demo video script (under 3 minutes)

| Time | On screen | Say |
|---|---|---|
| 0:00–0:20 | Foggy road photo or clip | "Winter mein North India ka kohra har saal accidents ka reason banta hai. Weather app poore sheher ka ek number deta hai, par kohra har sadak par alag hota hai." |
| 0:20–0:35 | App home screen | "Kohra Map ek shared live fog map hai. Photo lo, aur sabko pata chal jaata hai ki kahan kohra hai." |
| 0:35–1:10 | Upload a clear road photo, then a foggy one | "Saaf photo: score kam, green. Kohre wali photo: score upar, red. Ye score phone par hi banta hai: dhundh, contrast aur dhundhle kinare naap kar. Photo kahin upload nahi hoti." |
| 1:10–1:35 | Tap the map, send report, pin appears | "Jagah chuno, report bhejo, aur ye turant map par aa jaati hai. Purani reports fade hoti hain aur 3 ghante baad hat jaati hain." |
| 1:35–2:20 | AWS console: Lambda, API Gateway, DynamoDB items, Amplify app | "Website AWS Amplify par hai. Report API Gateway se Lambda tak jaati hai, Lambda check karke DynamoDB mein rakhta hai. DynamoDB ka TTL purani reports khud delete karta hai. Poora backend ek SAM template hai, Free Tier mein." |
| 2:20–2:45 | Phone view of the map | "College jaane wale students, delivery riders, aur subah nikalne wale log, sab nikalne se pehle raasta dekh sakte hain." |
| 2:45–2:55 | Title card with repo link | "Kohra Map. Pehle dekho, phir niklo." |
