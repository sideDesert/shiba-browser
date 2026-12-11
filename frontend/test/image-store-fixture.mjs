export function configureImageStore(t, overrides = {}) {
  const config = { SHIBA_IMAGE_ENDPOINT: 'https://store.example.test', SHIBA_IMAGE_REGION: 'test-1',
    SHIBA_IMAGE_BUCKET: 'portraits', SHIBA_IMAGE_ACCESS_KEY: 'test-key', SHIBA_IMAGE_SECRET_KEY: 'test-secret',
    SHIBA_IMAGE_BASE_URL: 'https://images.example.test', ...overrides }
  for (const [key, value] of Object.entries(config)) {
    const previous = process.env[key]
    process.env[key] = value
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous })
  }
}
