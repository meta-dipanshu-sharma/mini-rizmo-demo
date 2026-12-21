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
  if (loading.value) return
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
          id="request" v-model="message" name="message" type="text" autocomplete="off" enterkeyhint="go"
          required maxlength="500" pattern=".*\S.*" title="Describe a load and a deadline"
          :placeholder="`e.g. ${EXAMPLE}`" :aria-describedby="errorMessage ? 'request-error' : undefined"
        >
        <button type="submit" :disabled="loading">{{ loading ? 'Planning…' : 'Find window' }}</button>
      </div>
      <p v-if="errorMessage" id="request-error" class="error" role="alert">{{ errorMessage }}</p>
    </form>

    <div class="results" aria-live="polite">
      <PlanCard v-if="plan" :plan="plan" :class="{ stale: loading }" />
    </div>

    <section class="card">
      <template v-if="pricing">
        <h2>German day-ahead prices, {{ day }}</h2>
        <p v-if="pricing.source === 'sample'" class="note">
          {{ errorMessage === pricing.problem ? '' : pricing.problem }} The chart shows sample data.
        </p>
        <ClientOnly>
          <PriceChart :prices="pricing.prices" :highlight="chosen" />
          <template #fallback><div class="chart-space" /></template>
        </ClientOnly>
        <details>
          <summary>Show prices as a table</summary>
          <div class="table-scroll" tabindex="0" role="region" aria-labelledby="price-table-caption">
            <table>
              <caption id="price-table-caption">Price for each time slot</caption>
              <thead><tr><th scope="col">Time</th><th scope="col">€/MWh</th></tr></thead>
              <tbody>
                <tr v-for="slot in pricing.prices" :key="slot.start">
                  <th scope="row">{{ clockTime(slot.start) }}–{{ clockTime(slot.end) }}</th>
                  <td>{{ slot.eurPerMWh.toFixed(2) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
        <p v-if="pricing.source === 'live'" class="note credit">
          Prices: Bundesnetzagentur | SMARD.de via energy-charts.info, CC BY 4.0. Energy price only, without grid fees or taxes.
        </p>
      </template>
      <p v-else-if="pricesError" class="error">Prices could not be loaded. Reload the page to try again.</p>
    </section>
  </main>
</template>

<style scoped src="~/assets/css/app.css"></style>
