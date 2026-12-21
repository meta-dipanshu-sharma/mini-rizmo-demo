import Anthropic from '@anthropic-ai/sdk'
import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema'
import type { AgentResponse, WindowResult } from '../../shared/types'

const MODEL = 'claude-opus-5-5'
const MAX_MESSAGE_LENGTH = 500
const ISO_WITH_OFFSET = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/

const SYSTEM_PROMPT = `You are RIZMO, an energy planning agent for industrial sites.
Never calculate costs yourself, always call the tool.
If the tool says infeasible, explain why and suggest the nearest feasible option.
Answer in 3 short sentences.`

export default defineEventHandler(async (event): Promise<AgentResponse> => {
  const body = await readBody<{ message?: unknown } | undefined>(event)
  const message = typeof body?.message === 'string' ? body.message.trim() : ''
  if (!message) throw createError({ statusCode: 400, message: 'Describe a load and a deadline first.' })
  if (message.length > MAX_MESSAGE_LENGTH)
    throw createError({ statusCode: 400, message: `Keep the request under ${MAX_MESSAGE_LENGTH} characters.` })

  const { anthropicApiKey } = useRuntimeConfig(event)
  if (!anthropicApiKey)
    throw createError({ statusCode: 503, message: 'No API key is set. Add NUXT_ANTHROPIC_API_KEY to .env and restart the server.' })

  const pricing = await getTomorrowPrices()
  // Without live prices a plan would be meaningless, so stop before spending any tokens.
  if (pricing.source === 'sample') throw createError({ statusCode: 503, message: pricing.problem })

  const horizonStart = pricing.prices[0]!.start
  const horizonEnd = pricing.prices.at(-1)!.end
  const results: WindowResult[] = []

  const findWindow = betaTool({
    name: 'find_cheapest_window',
    description:
      'Finds the cheapest contiguous time window to run a constant load against tomorrow\'s German day-ahead prices, '
      + 'and returns its cost, the cost of starting at the earliest start instead, and the saving. '
      + 'Returns feasible: false with a reason when the constraints cannot be met. This is the only source of costs.',
    inputSchema: {
      type: 'object',
      properties: {
        loadKw: { type: 'number', description: 'Constant electrical load in kW (1 MW = 1000 kW).' },
        durationHours: { type: 'number', description: 'Uninterrupted run time in hours.' },
        earliestStart: { type: 'string', description: 'Earliest allowed start, ISO 8601 with UTC offset.' },
        deadline: { type: 'string', description: 'Time the run must be finished by, ISO 8601 with UTC offset.' },
      },
      required: ['loadKw', 'durationHours', 'earliestStart', 'deadline'],
      additionalProperties: false,
    },
    run: (input) => {
      // A thrown error goes back to the model as an is_error tool result, so it can correct the call.
      if (![input.earliestStart, input.deadline].every(t => ISO_WITH_OFFSET.test(t)))
        throw new Error('earliestStart and deadline must be ISO 8601 with a UTC offset.')
      const result = findCheapestWindow(input, pricing.prices)
      results.push(result)
      return JSON.stringify(result)
    },
  })

  const system = `${SYSTEM_PROMPT}

Planning context:
- All times are Europe/Berlin. The planning day is tomorrow, ${pricing.date}, and prices cover ${horizonStart} to ${horizonEnd}.
- Read times without a date as times on the planning day. If no earliest start is given, use ${horizonStart}; if no deadline is given, use ${horizonEnd}.
- First call the tool with the constraints exactly as the user gave them. Never relax one silently.
- If that is infeasible, call the tool again with the smallest change that makes it work, and say which constraint you changed.
- If the load or duration is missing, ask for it instead of guessing.
- Write plain text without markdown, and give times as HH:mm.`

  try {
    const client = new Anthropic({ apiKey: anthropicApiKey, timeout: 60_000, maxRetries: 1 })
    const final = await client.beta.messages.toolRunner({
      model: MODEL,
      max_tokens: 16000,
      max_iterations: 6,
      output_config: { effort: 'low' },
      // If a safety classifier declines the request, the API retries it on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      tools: [{ ...findWindow, strict: true }],
      messages: [{ role: 'user', content: message }],
    })

    const explanation = final.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('').trim()
    if (final.stop_reason !== 'end_turn' || !explanation)
      throw createError({ statusCode: 502, message: 'The agent could not finish this plan. Try rephrasing the request.' })

    // The first call holds the user's own constraints; later ones are relaxed alternatives.
    const result = results[0] ?? null
    const alternative = result?.feasible === false ? results.find(r => r.feasible) ?? null : null
    return { result, alternative, explanation, pricing }
  }
  catch (error) {
    if (error instanceof Anthropic.AuthenticationError)
      throw createError({ statusCode: 502, message: 'The Anthropic API key was rejected. Check NUXT_ANTHROPIC_API_KEY.' })
    if (error instanceof Anthropic.RateLimitError)
      throw createError({ statusCode: 429, message: 'The agent is busy. Try again in a moment.' })
    if (error instanceof Anthropic.APIError) {
      console.error('[agent]', error.status, error.message)
      throw createError({ statusCode: 502, message: 'The agent is unavailable right now. Try again shortly.' })
    }
    throw error
  }
})
