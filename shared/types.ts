/** One price slot. Timestamps are ISO 8601 in Europe/Berlin local time, with offset. */
export interface PriceSlot {
  start: string
  end: string
  eurPerMWh: number
}

export interface PriceData {
  /** 'sample' means the live API failed or tomorrow's prices are not published yet. */
  source: 'live' | 'sample'
  /** Delivery day, YYYY-MM-DD in Europe/Berlin. */
  date: string
  prices: PriceSlot[]
}

export interface WindowRequest {
  loadKw: number
  durationHours: number
  earliestStart: string
  deadline: string
}

export interface FeasibleWindow {
  feasible: true
  start: string
  end: string
  costEur: number
  /** Cost of the first window that can start at or after earliestStart. */
  costIfStartNowEur: number
  savingsEur: number
}

export interface InfeasibleWindow {
  feasible: false
  reason: string
}

export type WindowResult = FeasibleWindow | InfeasibleWindow

export interface AgentResponse {
  /** Result for the constraints as asked; null if the agent needed more information. */
  result: WindowResult | null
  /** Only set when `result` is infeasible and the agent found a relaxed plan that works. */
  alternative: FeasibleWindow | null
  explanation: string
  /** The exact prices the plan was computed from. */
  pricing: PriceData
}
