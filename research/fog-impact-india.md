# How much does fog hurt in India? Numbers and sources

Collected 2026-12-24 for the Raahi paper and app listing. Each number says where it came from and how far it can be trusted.

- **A. Checked**: read in an official government page.
- **B. Reported**: from news coverage or a search summary. Not checked against the official table. Check before quoting.

## A. Checked (official)

| Number | Source |
|---|---|
| Road accidents in foggy or misty weather: **33,602** (2019), **26,541** (2020, Covid year), **28,934** (2021, Covid year), **34,262** (2022) | [PIB, Ministry of Road Transport and Highways, 11 Dec 2024, "Fog warning system at highway"](https://pib.gov.in/PressReleasePage.aspx?PRID=2083424) |
| All road accidents in 2022: **4,61,312**, with **1,68,491** killed and **4,43,366** injured | [PIB, 31 Oct 2023, "Road Accidents in India-2022"](https://pib.gov.in/PressReleasePage.aspx?PRID=1973295) |
| So fog and mist were about **7.4%** of all road accidents in 2022 (34,262 of 4,61,312) | worked out from the two rows above |
| The India Meteorological Department has **no plans for an advance fog warning system on roads** | [PIB, 11 Dec 2024](https://pib.gov.in/PressReleasePage.aspx?PRID=2083424) |

## B. Reported (check before quoting)

**Deaths in fog and mist.** Sources disagree by almost ten times, so none of these should be used until the official table is read.

- 2021 and 2022: about 1,872 and 1,871 deaths, per [a Deccan Herald summary of the 2022 report](https://deccanherald.com/india/fog-ahead-experts-say-refrain-from-speeding-use-blinkers-be-attentive-2834194). I could not find that number on the page I opened.
- 2024: 33,955 accidents and 15,115 deaths; 2025: 37,513 accidents and 17,015 deaths, as relayed by a news site ([Dynamite News](https://www.dynamitenews.com/national/india-road-accident-deaths-2025-21-deaths-every-hour)). These deaths per accident (about 45 per 100) are far above the 2022 figure (about 5 per 100), so one set is probably wrong or counts something else.
- Official place to settle it: the "accidents by weather condition" table in MoRTH's *Road Accidents in India* report ([2023 report](https://morth.nic.in/sites/default/files/Road-Accident-in-India-2023-Publications.pdf), [2024 report](https://data.opencity.in/dataset/33d29ab0-f9e8-4fc7-b404-c93c1ed8e1b8/resource/30af828c-3513-4c74-a919-8daa708f077d/download/road-accidents-in-india-2024.pdf)). My downloads of both were blocked, so open them in a browser.

**Poor weather in general (not only fog).** The National Crime Records Bureau counted poor weather in 2.4% of road accidents in 2020 and 2.8% in 2021 (ADSI reports, via news summaries). Fog and mist are not split out in what I found.

**Trains and flights.**

- Delhi airport, December 2025: 64 flights cancelled on 29 Dec and 118 on 30 Dec ([All India Radio](https://www.newsonair.gov.in/dense-fog-disrupts-train-and-flight-operations-in-northern-india), [29 Dec](https://www.newsonair.gov.in/dense-fog-engulfs-several-parts-of-northern-india-disrupts-flight-and-train-operations-64-flights-cancelled)).
- Delhi, January 2024: 168 departures delayed and 56 cancelled in one morning, per Flightradar24 ([Malay Mail](https://www.malaymail.com/news/world/2024/01/15/dense-fog-disrupts-flights-trains-in-indias-capital/112517)).
- Railways: in January 2025, as many as 49 Delhi-bound trains were delayed by up to four hours ([Tribune](https://www.tribuneindia.com/news/delhi/flights-cancelled-trains-delayed-due-to-fog-as-cold-wave-sweeps-north-india-583324)).

**Regional.** [The Sentinel (Assam)](https://www.sentinelassam.com/cities/guwahati-city/assam-fog-related-road-accidents-2476-deaths-in-5-years-as-visibility-crisis-grows) has a headline of 2,476 deaths in five years in Assam. I read the headline only. [The Tribune](https://www.tribuneindia.com/news/punjab/14-lives-lost-daily-in-fog-related-mishaps-467422) has Punjab figures from older reports.

## Not found yet

- **How many people are affected.** No source gives a count of people exposed to or delayed by fog. It could be estimated from the population of the North Indian plains and the number of fog days (IMD), but that has not been done.
- Money lost (delays, cancelled flights, damaged vehicles).
- A fog-only death count from an official table.

## Why this matters for Raahi

About 1 in 14 road accidents in India happens in fog or mist (2022), and the weather office told Parliament it has no plans for a road fog warning system. That leaves room for a tool like Raahi (photo scored on the phone, shared on a live map), though Raahi's own accuracy still has to be proven (see `eval/README.md`).
