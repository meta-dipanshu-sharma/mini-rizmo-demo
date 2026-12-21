<script setup lang="ts">
import type { AgentResponse } from '~~/shared/types'

const props = defineProps<{ plan: AgentResponse }>()

const refusal = computed(() => (props.plan.result?.feasible === false ? props.plan.result : null))
const chosen = computed(() => (props.plan.result?.feasible ? props.plan.result : props.plan.alternative))

const euro = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' })
// An end at midnight belongs to the day that is finishing.
const endTime = computed(() => {
  if (!chosen.value) return ''
  const { start, end } = chosen.value
  return clockTime(end) === '00:00' && end.slice(0, 10) > start.slice(0, 10) ? '24:00' : clockTime(end)
})
</script>

<template>
  <section class="card">
    <div v-if="refusal" class="refusal">
      <h2>Not possible as asked</h2>
      <p>{{ refusal.reason }}</p>
    </div>

    <template v-if="chosen">
      <h2>{{ refusal ? 'Nearest feasible option' : 'Your plan' }}</h2>
      <p class="window">{{ clockTime(chosen.start) }} – {{ endTime }}</p>
      <dl>
        <div>
          <dt>Start as early as allowed</dt>
          <dd>{{ euro.format(chosen.costIfStartNowEur) }}</dd>
        </div>
        <div>
          <dt>Cheapest window</dt>
          <dd>{{ euro.format(chosen.costEur) }}</dd>
        </div>
        <div>
          <dt>Saved</dt>
          <dd class="saved">{{ euro.format(chosen.savingsEur) }}</dd>
        </div>
      </dl>
    </template>

    <p class="explanation">{{ plan.explanation }}</p>
  </section>
</template>

<style scoped src="~/assets/css/plan-card.css"></style>
