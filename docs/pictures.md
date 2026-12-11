# Profile and room pictures

Shiba stores normalized pictures in an S3-compatible bucket. The database keeps the HTTPS URL in the existing profile `avatar_url` or room `icon_url` column. Each successful upload produces a content-addressed WebP, so uploading the same picture twice reuses the same key. Original uploads are discarded. Profiles and rooms can still use their existing image URLs.

Set these keys in the optional `shiba-image-storage` Secret in the `shiba-backend` namespace.

| Key | Value |
| --- | --- |
| `SHIBA_IMAGE_ENDPOINT` | Regional S3 API origin, excluding the bucket path |
| `SHIBA_IMAGE_REGION` | Provider's S3 signing region |
| `SHIBA_IMAGE_BUCKET` | Bucket name |
| `SHIBA_IMAGE_ACCESS_KEY`, `SHIBA_IMAGE_SECRET_KEY` | Server credentials permitted to write the bucket's `pictures/` prefix |
| `SHIBA_IMAGE_BASE_URL` | Public HTTPS URL serving the bucket root, such as a CDN domain or a path-style bucket URL |
| `SHIBA_IMAGE_ACL` | Set to `public-read` for stores requiring a per-object ACL. Omit when read access is provided by the bucket policy or CDN. |

Civo Object Store uses regional S3 credentials and supports path-style requests. Use the region and endpoint from your bucket details. Allow anonymous reads of the resulting pictures or configure a CDN with origin access. Keep writes authenticated. [Civo object stores](https://www.civo.com/docs/object-stores) · [Civo upload example](https://www.civo.com/learn/uploading-files-to-object-store-with-nodejs)

After preparing a local credentials file with the keys above, configure the deployment:

```sh
kubectl --context shiba -n shiba-backend create secret generic shiba-image-storage \
  --from-env-file=/path/to/image-storage.env --dry-run=client -o yaml | kubectl --context shiba apply -f -
kubectl --context shiba -n shiba-backend rollout restart deployment/shiba-frontend
```

The frontend Deployment must include the optional Secret reference in `k8s/civo-web.yml`. Verify by saving a file in **Settings → Account** and reopening the picture. The server enforces 5 MiB of input, JPEG/PNG/WebP, 20 megapixels, and 8192 px per side. Output preserves aspect ratio, auto-orients, removes metadata, and fits inside 512 × 512 px. A future storage cleanup should reference both profile and room URLs before removing older objects.
