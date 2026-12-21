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

## How it works

| File | Role |
| --- | --- |
| `server/api/prices.get.ts` | Tomorrow's DE-LU prices, or the sample day if the fetch fails |
| `server/utils/optimiser.ts` | Pure `findCheapestWindow()` |
| `server/api/agent.post.ts` | Claude with one tool, `find_cheapest_window` |
| `app/app.vue` | The page |
| `app/components/` | The plan card and the price chart |
| `app/assets/css/` | One stylesheet per component, plus shared colours and base styles in `main.css` |

- Tomorrow's prices are normally published around 13:00 Berlin time. Before that the app uses
  `data/sample-prices.json` and says so on the page.
- "Start as early as allowed" is the first window at or after the earliest start, or 00:00
  tomorrow if none is given.
- The API key is read from `NUXT_ANTHROPIC_API_KEY` through `runtimeConfig` and stays on the server.

Price data: Bundesnetzagentur | SMARD.de via [energy-charts.info](https://energy-charts.info), CC BY 4.0.
