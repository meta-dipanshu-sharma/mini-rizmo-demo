<script setup lang="ts">
import type { AgentResponse } from '~~/shared/types'

const props = defineProps<{ plan: AgentResponse }>()

const refusal = computed(() => (props.plan.result?.feasible === false ? props.plan.result : null))
const chosen = computed(() => (props.plan.result?.feasible ? props.plan.result : props.plan.alternative))

const euro = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' })
const time = (iso: string) => iso.slice(11, 16)
// An end at midnight belongs to the day that is finishing.
const endTime = computed(() => {
  if (!chosen.value) return ''
  const { start, end } = chosen.value
  return time(end) === '00:00' && end.slice(0, 10) > start.slice(0, 10) ? '24:00' : time(end)
})
</script>

<template>
  <section class="card" aria-live="polite">
    <div v-if="refusal" class="refusal">
      <h2>Not possible as asked</h2>
      <p>{{ refusal.reason }}</p>
    </div>

    <template v-if="chosen">
      <h2>{{ refusal ? 'Nearest feasible option' : 'Your plan' }}</h2>
      <p class="window">{{ time(chosen.start) }} – {{ endTime }}</p>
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

<style scoped>
h2 { font-size: 1rem; font-weight: 600; }
.refusal { margin-bottom: 20px; padding-bottom: 20px; border-bottom: 1px solid var(--grid); }
.refusal h2 { color: var(--bad); }
.window { font-size: 2.25rem; font-weight: 600; line-height: 1.3; }
dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin: 16px 0 20px; }
dt { color: var(--ink-2); font-size: 0.875rem; }
dd { font-size: 1.25rem; font-weight: 600; }
.saved { color: var(--good); }
.explanation { max-width: 65ch; }
@media (max-width: 560px) {
  dl { grid-template-columns: 1fr; gap: 8px; }
  dl div { display: flex; justify-content: space-between; align-items: baseline; }
}
</style>
