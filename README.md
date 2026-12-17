# ETL/ELT landscape

An offline, interactive briefing on ETL and ELT tools, compared with Talend. It uses public vendor information only.

## Use it

Run `npm install` and `npm run build`, then open `dist/etl-landscape.html` in a browser. That one file is the whole app: it needs no server or network and can be shared as is. Only the source links go online.

## Update the data

1. Edit `data/tools.json`, `data/market.json` and `data/sources.json`. Set `checked` to the date you verified the sources.
2. Published prices also appear as formulas in `src/model.mjs`. Update both.
3. Run `npm test` and `npm run build`. The build checks that every price and rating has a source, then rewrites `docs/data-review.md`.

Ratings use Talend as the yardstick: `yes` is comparable or clearly stated by the vendor, `partial` is narrower, `no` is absent, and `unknown` (shown as `?`) means "not verified", not "no": no public evidence was found. A criterion missing from a tool counts as `unknown`. Ratings are not legal or compliance advice.

Never add patient data, contract prices, or internal system details.
