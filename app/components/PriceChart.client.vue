<script setup lang="ts">
import {
  Chart, LinearScale, LineController, LineElement, PointElement, Tooltip, type Plugin,
} from 'chart.js'
import type { PriceSlot } from '~~/shared/types'

Chart.register(LineController, LineElement, PointElement, LinearScale, Tooltip)

const props = defineProps<{
  prices: PriceSlot[]
  highlight: { start: string, end: string } | null
}>()

const canvas = ref<HTMLCanvasElement>()
let chart: Chart<'line'> | undefined
let darkMode: MediaQueryList | undefined

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
// Timestamps already carry Berlin local time, so labels don't depend on the viewer's time zone.
const time = (iso: string) => iso.slice(11, 16)

const windowPlugin: Plugin<'line'> = {
  id: 'window',
  beforeDatasetsDraw({ ctx, chartArea, scales }) {
    if (!props.highlight) return
    const left = scales.x!.getPixelForValue(Date.parse(props.highlight.start))
    const right = scales.x!.getPixelForValue(Date.parse(props.highlight.end))
    ctx.save()
    ctx.fillStyle = css('--window')
    ctx.fillRect(left, chartArea.top, right - left, chartArea.height)
    ctx.fillStyle = css('--ink')
    ctx.font = '600 12px system-ui, sans-serif'
    const label = 'Chosen window'
    const half = ctx.measureText(label).width / 2
    const middle = Math.min(Math.max((left + right) / 2, chartArea.left + half), chartArea.right - half)
    ctx.textAlign = 'center'
    ctx.fillText(label, middle, chartArea.top - 8)
    ctx.restore()
  },
}

const crosshairPlugin: Plugin<'line'> = {
  id: 'crosshair',
  beforeDatasetsDraw({ ctx, chartArea, tooltip }) {
    if (!tooltip?.getActiveElements().length) return
    ctx.save()
    ctx.strokeStyle = css('--axis')
    ctx.beginPath()
    ctx.moveTo(tooltip.caretX, chartArea.top)
    ctx.lineTo(tooltip.caretX, chartArea.bottom)
    ctx.stroke()
    ctx.restore()
  },
}

function draw() {
  chart?.destroy()
  const slots = props.prices
  const last = slots.at(-1)
  if (!canvas.value || !last) return

  const points = slots.map(s => ({ x: Date.parse(s.start), y: s.eurPerMWh }))
  const endOfDay = Date.parse(last.end)
  points.push({ x: endOfDay, y: last.eurPerMWh }) // carry the last step to the end of the day
  const ticks = slots
    .filter(s => time(s.start).endsWith(':00') && Number(time(s.start).slice(0, 2)) % 3 === 0)
    .map(s => ({ value: Date.parse(s.start), label: time(s.start) }))
  ticks.push({ value: endOfDay, label: '24:00' })

  chart = new Chart(canvas.value, {
    type: 'line',
    data: {
      datasets: [{
        data: points,
        stepped: 'before',
        borderColor: css('--accent'),
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHoverBackgroundColor: css('--accent'),
        pointHoverBorderColor: css('--surface'),
        pointHoverBorderWidth: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { top: 24, right: 16 } },
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          type: 'linear',
          min: points[0]!.x,
          max: endOfDay,
          afterBuildTicks: (axis) => { axis.ticks = ticks },
          ticks: {
            color: css('--ink-2'),
            maxRotation: 0,
            callback: value => ticks.find(t => t.value === value)?.label,
          },
          grid: { display: false },
          border: { color: css('--axis') },
        },
        y: {
          title: { display: true, text: '€/MWh', color: css('--ink-2') },
          ticks: { color: css('--ink-2'), maxTicksLimit: 6 },
          grid: { color: css('--grid') },
          border: { display: false },
        },
      },
      plugins: {
        tooltip: {
          displayColors: false,
          callbacks: {
            title: (items) => {
              const slot = slots[Math.min(items[0]?.dataIndex ?? 0, slots.length - 1)]!
              return `${time(slot.start)}–${time(slot.end)}`
            },
            label: item => `${item.parsed.y!.toFixed(2)} €/MWh`,
          },
        },
      },
    },
    plugins: [windowPlugin, crosshairPlugin],
  })
}

onMounted(() => {
  draw()
  darkMode = window.matchMedia('(prefers-color-scheme: dark)')
  darkMode.addEventListener('change', draw)
})
onBeforeUnmount(() => {
  darkMode?.removeEventListener('change', draw)
  chart?.destroy()
})
watch(() => props.prices, draw)
watch(() => props.highlight, () => chart?.update())
</script>

<template>
  <div class="chart">
    <canvas ref="canvas" role="img" aria-label="Line chart of day-ahead prices. The same values are in the table below." />
  </div>
</template>

<style scoped>
.chart { position: relative; height: 320px; }
</style>
