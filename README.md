# Raahi

A road companion for Indian travellers, starting with winter fog. Point your phone camera at the road, the app estimates how dense the fog is, and your report shows up on a shared map so others can check a route before they leave.

**Live app:** https://main.dxgt72pjwntdg.amplifyapp.com

Built for **Winter Hacks** (WeMakeDevs × AWS Builder Center), Dec 17–20, 2026.

## How it works

1. **Fog estimate on the device** (`web/fog.js`): the photo is shrunk to 320 px wide and scored 0–100 from three signals fog creates:
   - *haze*: the dark channel (darkest pixel in each 8×8 patch) rises as fog adds light,
   - *flatness*: overall contrast drops,
   - *blur*: even the strongest edges get softer.
   The top quarter (usually sky) is skipped, and dark photos are refused. The photo never leaves the phone.
2. **Report**: only the score and a location rounded to about 100 m are sent.
3. **Live map**: reports from the last 3 hours are shown, older ones fade out, and DynamoDB TTL deletes them.
4. **Near you**: reports within 10 km of your spot are summarised, with a safety tip for the worst one.

## Year-round route check

Set a start and a destination to compare driving routes on air quality (Open-Meteo model), fog reports within 1 km, and greenery mapped in OpenStreetMap near the road. Winter mode favours less fog and smog; summer mode favours more greenery. Greenery depends on how well an area is mapped, and routes come from the public OSRM demo server, which often returns only one.

## More all-year tools

- **Emergency button:** 112, plus the nearest hospitals, police stations, pharmacies and blood banks within 5 km, with directions.
- **Public toilets:** the nearest ones, marked when tagged wheelchair accessible. Both use OpenStreetMap, so coverage varies.
- **When should I leave?** Picks the most comfortable of the next 12 hours from forecast heat, rain, sun, visibility and air quality.
- **Road problems:** report waterlogging, potholes or a blocked road. These stay for 24 hours and count against a route in the comparison.

## AWS architecture

```
Browser (Amplify Hosting)
   │  GET/POST /reports
   ▼
API Gateway HTTP API (CORS, throttling 10 req/s)
   ▼
Lambda (Node.js 22, arm64)  ── backend/handler.mjs
   ▼
DynamoDB (on-demand, TTL: fog 3 h, road problems 24 h)
```

Everything is defined in `template.yaml` (AWS SAM) and fits in the AWS Free Tier.

## Run locally (no AWS account)

```
node dev-server.mjs
```

Open http://localhost:5173. The dev server runs the same Lambda handler with in-memory storage.

Tests: `node --test test.mjs`

## Deploy to AWS

```
# The Lambda Node.js runtime already includes the AWS SDK; nothing to install.
sam build
sam deploy --guided
```

Put the `ApiUrl` output into `web/config.js`, then host the `web/` folder on AWS Amplify Hosting (drag and drop the folder, or connect the repo).

## Limits

- It is an estimate, not a visibility reading in metres.
- Works best on daytime photos; night photos are refused or less reliable.
- Do not take photos while driving.
- Route check uses free public services and is a guide, not a guarantee.

## Credits

- Map: [Leaflet](https://leafletjs.com) (BSD-2) and © OpenStreetMap contributors (ODbL).
- AI coding tool used: Claude Code.

## License

MIT
