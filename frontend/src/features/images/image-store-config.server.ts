export function imageStore() {
  const { SHIBA_IMAGE_ENDPOINT: endpoint, SHIBA_IMAGE_REGION: region, SHIBA_IMAGE_BUCKET: bucket,
    SHIBA_IMAGE_ACCESS_KEY: accessKeyId, SHIBA_IMAGE_SECRET_KEY: secretAccessKey, SHIBA_IMAGE_BASE_URL: base } = process.env
  const baseUrl = base && URL.parse(base)
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey || !baseUrl ||
      baseUrl.protocol !== 'https:' || baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
    return undefined
  }
  return { endpoint, region, bucket, credentials: { accessKeyId, secretAccessKey }, base: baseUrl.href.endsWith('/') ? baseUrl.href.slice(0, -1) : baseUrl.href }
}
