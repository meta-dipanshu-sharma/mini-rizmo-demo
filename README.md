# Mini-RIZMO

Give it a flexible load and a deadline. It finds the cheapest window in tomorrow's German
day-ahead prices and explains the plan.

Claude only turns the request into a call to a deterministic optimiser and explains the result.
Every number in the plan card comes straight from the optimiser, and a request that breaks a
constraint is refused with a reason.

## Run it

Needs Node 22 or newer.

```bash
npm install
cp .env.example .env   # then add your Anthropic API key
npm run dev
```

`npm test` runs the unit tests and `npm run typecheck` checks the types.

## How a request flows

```mermaid
flowchart TD
    ask["You type a request<br/>500 kW, 4 h, 07:00–18:00"] --> saved{"Prices saved in<br/>the last hour?"}
    saved -- Yes --> read["Claude reads the request<br/>load, duration, start, deadline"]
    saved -- No --> fetch["Fetch tomorrow's prices<br/>from energy-charts.info"]
    fetch -- Worked --> read
    fetch -- Failed --> stop["Stop and say why<br/>Claude is not called"]
    read --> optimise["Optimiser does the maths<br/>finds the cheapest window"]
    optimise -- "Doesn't fit,<br/>try nearest" --> read
    optimise -- Result --> explain["Claude explains the result"]
    explain --> page["Page shows plan and chart<br/>with the optimiser's numbers"]

    classDef ai fill:#EEEDFE,stroke:#534AB7,color:#26215C
    classDef code fill:#E1F5EE,stroke:#0F6E56,color:#04342C
    classDef user fill:#EFEFEF,stroke:#5E5E5E,color:#2C2C2C
    class read,explain ai
    class saved,fetch,stop,optimise,page code
    class ask user
```

Purple steps are Claude, green steps are ordinary code. Claude handles the language and the code
handles the numbers, so costs are never guessed.

## What each part does

| File | Role |
| --- | --- |
| `server/api/prices.get.ts` | Tomorrow's DE-LU prices, or the sample day if the fetch fails |
| `server/utils/optimiser.ts` | Pure `findCheapestWindow()` |
| `server/api/agent.post.ts` | Claude with one tool, `find_cheapest_window` |
| `app/app.vue` | The page |
| `app/components/` | The plan card and the price chart |
| `app/assets/css/` | One stylesheet per component, plus shared colours and base styles in `main.css` |

- Tomorrow's prices are normally published around 13:00 Berlin time. Until then the chart shows
  `data/sample-prices.json`, labelled as sample data, and requests are turned away before Claude is
  called, so they cost nothing.
- Live prices are cached for 1 hour and failed fetches for 1 minute, because the price API allows
  about 2 requests a minute.
- "Start as early as allowed" is the first window at or after the earliest start, or 00:00
  tomorrow if none is given.
- The API key is read from `NUXT_ANTHROPIC_API_KEY` through `runtimeConfig` and stays on the server.

Price data: Bundesnetzagentur | SMARD.de via [energy-charts.info](https://energy-charts.info), CC BY 4.0.
