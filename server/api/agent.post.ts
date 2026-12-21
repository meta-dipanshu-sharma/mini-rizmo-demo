import Groq from 'groq-sdk'
import type { AgentResponse, PriceSlot, WindowRequest, WindowResult } from '../../shared/types'

// The smallest and cheapest chat model Groq offers. It only reads the request and words the answer.
const MODEL = 'openai/gpt-oss-20b'
const MAX_TURNS = 4
const MAX_MESSAGE_LENGTH = 500
const ISO_WITH_OFFSET = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/

const SYSTEM_PROMPT = `You are RIZMO, an energy planning agent for industrial sites.
Never calculate costs yourself, always call the tool.
If the tool says infeasible, explain why and suggest the nearest feasible option.
Answer in 3 short sentences.`

const RETRY_HINT = 'Call this tool again now with the smallest change that makes it work, then answer.'

const TOOL_NAME = 'find_cheapest_window'
const FIND_WINDOW: Groq.Chat.ChatCompletionTool = {
  type: 'function',
  function: {
    name: TOOL_NAME,
    description:
      'Finds the cheapest uninterrupted window for a constant load tomorrow. Returns its cost, the cost of starting '
      + 'as early as allowed, and the saving, or feasible: false with a reason. This is the only source of costs.',
    parameters: {
      type: 'object',
      properties: {
        loadKw: { type: 'number', description: 'Load in kW (1 MW = 1000 kW).' },
        durationHours: { type: 'number', description: 'Run time in hours.' },
        earliestStart: { type: 'string', description: 'Earliest start, ISO 8601 with UTC offset.' },
        deadline: { type: 'string', description: 'Must be finished by, ISO 8601 with UTC offset.' },
      },
      required: ['loadKw', 'durationHours', 'earliestStart', 'deadline'],
      additionalProperties: false,
    },
  },
}

/** Runs one tool call. Bad arguments go back to the model as an error so it can correct them. */
function runTool(name: string, json: string, prices: PriceSlot[]): WindowResult | { error: string } {
  if (name !== TOOL_NAME) return { error: `Unknown tool ${name}.` }
  let input: Partial<WindowRequest> | null
  try {
    input = JSON.parse(json)
  }
  catch {
    return { error: 'The arguments must be valid JSON.' }
  }
  const { loadKw, durationHours, earliestStart, deadline } = input ?? {}
  if (typeof loadKw !== 'number' || typeof durationHours !== 'number')
    return { error: 'loadKw and durationHours must be numbers.' }
  if (typeof earliestStart !== 'string' || typeof deadline !== 'string'
    || !ISO_WITH_OFFSET.test(earliestStart) || !ISO_WITH_OFFSET.test(deadline))
    return { error: 'earliestStart and deadline must be ISO 8601 with a UTC offset.' }
  return findCheapestWindow({ loadKw, durationHours, earliestStart, deadline }, prices)
}

export default defineEventHandler(async (event): Promise<AgentResponse> => {
  const body = await readBody<{ message?: unknown } | undefined>(event)
  const message = typeof body?.message === 'string' ? body.message.trim() : ''
  if (!message) throw createError({ statusCode: 400, message: 'Describe a load and a deadline first.' })
  if (message.length > MAX_MESSAGE_LENGTH)
    throw createError({ statusCode: 400, message: `Keep the request under ${MAX_MESSAGE_LENGTH} characters.` })

  const { groqApiKey } = useRuntimeConfig(event)
  if (!groqApiKey)
    throw createError({ statusCode: 503, message: 'No API key is set. Add NUXT_GROQ_API_KEY to the server environment and restart.' })

  const pricing = await getTomorrowPrices()
  // Without live prices a plan would be meaningless, so stop before spending any tokens.
  if (pricing.source === 'sample') throw createError({ statusCode: 503, message: pricing.problem })

  // Share the free Groq quota fairly. Vercel sets x-forwarded-for itself, so visitors can't fake it there.
  if (!import.meta.dev) {
    const waitSeconds = useQuestion(getRequestIP(event, { xForwardedFor: !!process.env.VERCEL }) ?? 'unknown')
    if (waitSeconds) {
      setResponseHeader(event, 'Retry-After', waitSeconds)
      const minutes = Math.ceil(waitSeconds / 60)
      throw createError({
        statusCode: 429,
        message: `You can ask ${MAX_QUESTIONS} questions an hour. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      })
    }
  }

  const horizonStart = pricing.prices[0]!.start
  const horizonEnd = pricing.prices.at(-1)!.end
  const results: WindowResult[] = []

  const system = `${SYSTEM_PROMPT}

Planning context:
- All times are Europe/Berlin. The planning day is tomorrow, ${pricing.date}, and prices cover ${horizonStart} to ${horizonEnd}.
- Read times without a date as times on the planning day. If no earliest start is given, use ${horizonStart}; if no deadline is given, use ${horizonEnd}.
- First call the tool with the constraints exactly as the user gave them. Never relax one silently.
- If that is infeasible, call the tool again with the smallest change that makes it work, and say which constraint you changed.
- If the load or duration is missing, ask for it instead of guessing.
- Write plain text without markdown, give times as HH:mm and costs like €12.34.
- Describe costIfStartNowEur as the cost of starting as early as allowed, not "now".`

  try {
    const client = new Groq({ apiKey: groqApiKey, timeout: 20_000, maxRetries: 1 })
    const messages: Groq.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: system },
      { role: 'user', content: message },
    ]
    let explanation = ''

    for (let turn = 0; turn < MAX_TURNS && !explanation; turn++) {
      const { choices } = await client.chat.completions.create({
        model: MODEL,
        messages,
        tools: [FIND_WINDOW],
        reasoning_effort: 'low',
        max_completion_tokens: 1000,
      })
      const choice = choices[0]
      const calls = choice?.message.tool_calls
      if (!choice || !calls?.length) {
        if (choice?.finish_reason === 'stop') explanation = choice.message.content?.trim() ?? ''
        break
      }
      messages.push({ role: 'assistant', content: choice.message.content, tool_calls: calls })
      for (const call of calls) {
        const output = runTool(call.function.name, call.function.arguments, pricing.prices)
        if ('feasible' in output) results.push(output)
        // Small models tend to stop here, so remind them to get a real alternative from the tool.
        const next = 'feasible' in output && !output.feasible && results.length === 1 ? { next: RETRY_HINT } : {}
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify({ ...output, ...next }) })
      }
    }

    if (!explanation)
      throw createError({ statusCode: 502, message: 'The agent could not finish this plan. Try rephrasing the request.' })

    // The first call holds the user's own constraints; later ones are relaxed alternatives.
    const result = results[0] ?? null
    const alternative = result?.feasible === false ? results.find(r => r.feasible) ?? null : null
    return { result, alternative, explanation, pricing }
  }
  catch (error) {
    if (error instanceof Groq.AuthenticationError)
      throw createError({ statusCode: 502, message: 'The Groq API key was rejected. Check NUXT_GROQ_API_KEY.' })
    if (error instanceof Groq.RateLimitError)
      throw createError({ statusCode: 429, message: 'The free usage limit has been reached. Try again later.' })
    if (error instanceof Groq.APIError) {
      console.error('[agent]', error.status, error.message)
      throw createError({ statusCode: 502, message: 'The agent is unavailable right now. Try again shortly.' })
    }
    throw error
  }
})
