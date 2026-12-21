<script setup lang="ts">
import type { AgentResponse } from '~~/shared/types'

const EXAMPLE = 'Run a 500 kW furnace for 4 hours between 07:00 and 18:00'

const { data: pricing, error: pricesError } = await useFetch('/api/prices')

const message = ref('')
const plan = ref<AgentResponse | null>(null)
const errorMessage = ref('')
const loading = ref(false)

const chosen = computed(() => {
  const result = plan.value?.result
  return result?.feasible ? result : plan.value?.alternative ?? null
})
const day = computed(() => pricing.value && new Intl.DateTimeFormat('en-GB', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
}).format(new Date(pricing.value.date)))

async function submit() {
  if (loading.value || !message.value.trim()) return
  loading.value = true
  errorMessage.value = ''
  try {
    const response = await $fetch<AgentResponse>('/api/agent', { method: 'POST', body: { message: message.value } })
    plan.value = response
    pricing.value = response.pricing // keep the chart on the prices the plan was made from
  }
  catch (error) {
    plan.value = null
    errorMessage.value = (error as { data?: { message?: string } }).data?.message
      ?? 'The request failed. Check your connection and try again.'
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <main>
    <header>
      <h1>Mini-RIZMO</h1>
      <p>Describe a flexible load and a deadline to find the cheapest time to run it tomorrow.</p>
    </header>

    <form @submit.prevent="submit">
      <label for="request">Load and deadline</label>
      <div class="row">
        <input
          id="request" v-model="message" type="text" maxlength="500" autocomplete="off"
          :placeholder="`e.g. ${EXAMPLE}`"
        >
        <button type="submit" :disabled="loading || !message.trim()">{{ loading ? 'Planning…' : 'Find window' }}</button>
      </div>
      <p v-if="errorMessage" class="error" role="alert">{{ errorMessage }}</p>
    </form>

    <PlanCard v-if="plan" :plan="plan" :class="{ stale: loading }" />

    <section class="card">
      <template v-if="pricing">
        <div class="chart-head">
          <h2>German day-ahead prices, {{ day }}</h2>
          <p v-if="pricing.source === 'sample'" class="sample">
            Sample data. Tomorrow’s live prices are not available yet.
          </p>
        </div>
        <ClientOnly>
          <PriceChart :prices="pricing.prices" :highlight="chosen" />
          <template #fallback><div class="chart-space" /></template>
        </ClientOnly>
        <details>
          <summary>Show prices as a table</summary>
          <div class="table">
            <table>
              <thead><tr><th scope="col">Time</th><th scope="col">€/MWh</th></tr></thead>
              <tbody>
                <tr v-for="slot in pricing.prices" :key="slot.start">
                  <td>{{ slot.start.slice(11, 16) }}–{{ slot.end.slice(11, 16) }}</td>
                  <td>{{ slot.eurPerMWh.toFixed(2) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
        <p v-if="pricing.source === 'live'" class="credit">
          Prices: Bundesnetzagentur | SMARD.de via energy-charts.info, CC BY 4.0. Energy price only, without grid fees or taxes.
        </p>
      </template>
      <p v-else-if="pricesError" class="error">Prices could not be loaded. Reload the page to try again.</p>
    </section>
  </main>
</template>

<style>
main { max-width: 860px; margin: 0 auto; padding: 48px 20px; display: grid; gap: 24px; }
main > * { min-width: 0; }
h1 { font-size: 1.5rem; font-weight: 600; }
header p { color: var(--ink-2); }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 24px; }
.stale { opacity: 0.5; }

label { display: block; margin-bottom: 6px; font-size: 0.875rem; font-weight: 600; }
.row { display: flex; gap: 8px; }
input {
  flex: 1; min-width: 0; padding: 11px 14px; font: inherit; color: var(--ink);
  background: var(--surface); border: 1px solid var(--axis); border-radius: 8px;
}
input::placeholder { color: var(--ink-2); opacity: 1; }
button {
  padding: 11px 18px; font: inherit; font-weight: 600; color: #fff; white-space: nowrap;
  background: var(--button); border: 0; border-radius: 8px; cursor: pointer;
}
button:hover:not(:disabled) { background: #1b64be; }
button:disabled { opacity: 0.55; cursor: default; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.error { margin-top: 8px; color: var(--bad); }

.chart-head h2 { font-size: 1rem; font-weight: 600; }
.sample, .credit, summary { color: var(--ink-2); font-size: 0.875rem; }
.chart-space { height: 320px; }
details { margin-top: 12px; }
summary { cursor: pointer; width: fit-content; }
.table { max-height: 260px; overflow-y: auto; margin-top: 8px; }
table { border-collapse: collapse; font-size: 0.875rem; font-variant-numeric: tabular-nums; }
th, td { padding: 4px 32px 4px 0; text-align: left; border-bottom: 1px solid var(--grid); }
th:last-child, td:last-child { padding-right: 0; text-align: right; }
.credit { margin-top: 12px; }
@media (max-width: 560px) {
  main { padding-top: 28px; }
  .card { padding: 18px 16px; }
  .row { flex-direction: column; }
}
</style>
