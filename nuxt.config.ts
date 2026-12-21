export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  modules: ['@vercel/analytics'],
  css: ['~/assets/css/main.css'],
  // Serve all CSS as one stylesheet. Nuxt can't inline scoped styles that live in separate files.
  features: { inlineStyles: false },
  runtimeConfig: {
    // Server-only: never exposed to the browser. Set NUXT_GROQ_API_KEY in .env, or in Vercel's settings.
    groqApiKey: '',
  },
  app: {
    head: {
      title: 'Mini-RIZMO',
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'Find the cheapest time to run a flexible load on tomorrow\'s German day-ahead prices.' },
        { name: 'color-scheme', content: 'light dark' }, // avoids a white flash in dark mode
      ],
    },
  },
  typescript: { strict: true },
})
