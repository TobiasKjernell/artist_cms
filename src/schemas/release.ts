import { z } from 'zod'

export const trackSchema = z.object({
  id: z.number(),
  title: z.string(),
  position: z.number(),
  duration_seconds: z.number().nullable(),
  stream_url: z.string(),
  download_url: z.string(),
  master_url: z.string().nullable(),
  master_format: z.string().nullable(),
})
export type Track = z.infer<typeof trackSchema>

export const releaseSchema = z.object({
  title: z.string(),
  format: z.string(),
  release_date: z.string(),
  label: z.string(),
  description: z.string(),
  press_email: z.string(),
  labels_email: z.string(),
  cover_url: z.string().nullable(),
  tracks: z.array(trackSchema),
})
export type Release = z.infer<typeof releaseSchema>
export type ReleaseInfo = Omit<Release, 'cover_url' | 'tracks'>

export const releaseUploadSchema = z.object({
  upload_url: z.string(),
  fields: z.record(z.string(), z.string()),
  key: z.string(),
})
