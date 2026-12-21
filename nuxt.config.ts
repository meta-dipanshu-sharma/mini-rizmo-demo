export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  css: ['~/assets/main.css'],
  runtimeConfig: {
    // Server-only: never exposed to the browser. Set NUXT_ANTHROPIC_API_KEY in .env.
    anthropicApiKey: '',
  },
  app: {
    head: {
      title: 'Mini-RIZMO',
      htmlAttrs: { lang: 'en' },
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
    },
  },
  typescript: { strict: true },
})
