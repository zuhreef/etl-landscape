# ETL/ELT landscape

An offline, interactive briefing on ETL and ELT tools, compared with Microsoft Fabric as the organization considers moving to Microsoft. Talend, the tool in use today, is shown for reference. It uses public vendor information only.

## Use it

Run `npm install` and `npm run build`, then open `dist/etl-landscape.html` in a browser. That one file is the whole app: it needs no server or network and can be shared as is. Only the source links go online.

## Update the data

1. Edit `data/tools.json`, `data/market.json` and `data/sources.json`. Set `checked` to the date you verified the sources.
2. Published prices also appear as formulas in `src/model.mjs`. Update both.
   Each criterion needs a label in `criteria` and a definition of `yes`, `partial` and `no` in `definitions`, plus a default weight and a group in `src/model.mjs`.
3. Run `npm test` and `npm run build`. The build checks that every price and rating has a source, then rewrites `docs/data-review.md`.

Every tool, Fabric included, is rated against fixed definitions for each criterion: `yes`, `partial`, `no`, or `unknown` (shown as `?`), which means "not verified", not "no": no public evidence was found. A criterion missing from a tool counts as `unknown`. Ratings are not legal or compliance advice.

## Scores

Each criterion has a weight from 0 to 5 (`WEIGHTS` in `src/model.mjs`, agreed with the team; the app lets readers change them). Supported earns full points, Partial half, Absent and Not verified none, giving a score out of 100. "Up to" is the score if every unverified rating turned out to be supported. A tool is "Consider" when it scores at least the cutoff (60 by default) and reaches at least Partial on every must-have (`MUST`: Fabric / OneLake). An unverified must-have shows "Verify first". Scores are not a recommendation, and cost is kept out of them.

Never add patient data, contract prices, or internal system details.
