# Mini-RIZMO

**Live demo:** https://mini-rizmo-demo.vercel.app

Mini-RIZMO is a small demo of an energy planning agent for industrial sites. Electricity prices in
Germany change every 15 minutes, so running a furnace or a pump at the right time of day can cost
noticeably less. Describe the job in plain words, such as "Run a 500 kW furnace for 4 hours between
07:00 and 18:00", and it finds the cheapest time to run it tomorrow, shows what you save and
explains the plan.

The idea behind it is to let AI handle the language and ordinary code handle the numbers. A
small language model turns the request into a call to a deterministic optimiser and explains the result. Every number in
the plan card comes straight from the optimiser, and a request that breaks a constraint is refused
with a reason.

## Tech stack

| Area | Technology |
| --- | --- |
| Framework | Nuxt 4 (Vue 3) |
| Language | TypeScript, strict mode |
| Server | Nitro API routes, part of Nuxt |
| AI agent | Groq API with `openai/gpt-oss-20b`, using tool calling |
| Optimiser | Plain TypeScript, no AI |
| Price data | Energy-Charts API (German day-ahead prices) |
| Chart | Chart.js |
| Styling | Plain CSS with light and dark mode, no UI library |
| Testing | Vitest |
| Hosting | Vercel, with Vercel Web Analytics |
| Built with | Claude Code |

## How it was built

The first working version was built quickly with [Claude Code](https://claude.com/claude-code) from a
single prompt: live prices, the optimiser with tests, the agent and one page. It was then refactored
in small steps:

- Upgraded from Nuxt 3 to Nuxt 4, which cleared the known dependency vulnerabilities at the time.
- Moved styles into one CSS file per component and improved accessibility.
- Cached prices, and stopped calling the model when live prices are missing, to save tokens.
- Moved the agent from Claude to `openai/gpt-oss-20b` on Groq, the smallest chat model there that fits.
- 

## Run it

Needs Node 22 or newer.

```bash
npm install
cp .env.example .env   # then add your Groq API key
npm run dev
```

`npm test` runs the unit tests and `npm run typecheck` checks the types.


## How a request flows

```mermaid
flowchart TD
    ask["You type a request<br/>500 kW, 4 h, 07:00–18:00"] --> saved{"Prices saved in<br/>the last hour?"}
    saved -- Yes --> read["AI reads the request<br/>load, duration, start, deadline"]
    saved -- No --> fetch["Fetch tomorrow's prices<br/>from energy-charts.info"]
    fetch -- Worked --> read
    fetch -- Failed --> stop["Stop and say why<br/>AI is not called"]
    read --> optimise["Optimiser does the maths<br/>finds the cheapest window"]
    optimise -- "Doesn't fit,<br/>try nearest" --> read
    optimise -- Result --> explain["AI explains the result"]
    explain --> page["Page shows plan and chart<br/>with the optimiser's numbers"]

    classDef ai fill:#EEEDFE,stroke:#534AB7,color:#26215C
    classDef code fill:#E1F5EE,stroke:#0F6E56,color:#04342C
    classDef user fill:#EFEFEF,stroke:#5E5E5E,color:#2C2C2C
    class read,explain ai
    class saved,fetch,stop,optimise,page code
    class ask user
```

Purple steps are the AI model, green steps are ordinary code. The model handles the language and the code
handles the numbers, so costs are never guessed.

## What each part does

| File | Role |
| --- | --- |
| `server/api/prices.get.ts` | Tomorrow's DE-LU prices, or the sample day if the fetch fails |
| `server/utils/optimiser.ts` | Pure `findCheapestWindow()` |
| `server/api/agent.post.ts` | The agent: `openai/gpt-oss-20b` on Groq with one tool, `find_cheapest_window` |
| `app/app.vue` | The page |
| `app/components/` | The plan card and the price chart |
| `app/assets/css/` | One stylesheet per component, plus shared colours and base styles in `main.css` |

- Tomorrow's prices are normally published around 13:00 Berlin time. Until then the chart shows
  `data/sample-prices.json`, labelled as sample data, and requests are turned away before the model is
  called, so they cost nothing.
- Live prices are cached for 1 hour and failed fetches for 1 minute, because the price API allows
  about 2 requests a minute.
- Each visitor can ask 5 questions an hour, to protect the free Groq quota. The count is kept in memory,
  so it resets when the server restarts and each server instance counts separately. The limit is off
  in `npm run dev`.
- "Start as early as allowed" is the first window at or after the earliest start, or 00:00
  tomorrow if none is given.
- The API key is read from `NUXT_GROQ_API_KEY` through `runtimeConfig` and stays on the server.

Price data: Bundesnetzagentur | SMARD.de via [energy-charts.info](https://energy-charts.info), CC BY 4.0.
