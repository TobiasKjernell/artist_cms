import { z } from 'zod'
import { ApiError, apiFetch } from '../lib/apiClient'
import { releaseSchema, releaseUploadSchema, type ReleaseInfo } from '../schemas/release'
import { uploadFileToStorage } from './images'

// With `slug`, hits the admin-on-behalf-of-artist routes.
const basePath = (slug?: string) => (slug ? `/users/${encodeURIComponent(slug)}/release` : '/release')

export const getRelease = (slug?: string) => apiFetch(basePath(slug), releaseSchema, { auth: true })

export const saveRelease = (data: Partial<ReleaseInfo> & { cover_key?: string | null }, slug?: string) =>
  apiFetch(basePath(slug), releaseSchema, { method: 'PUT', body: data, auth: true })

type TrackData = {
  title?: string
  position?: number
  duration_seconds?: number | null
  audio_key?: string
  master_key?: string | null
}

export const createTrack = (data: TrackData, slug?: string) =>
  apiFetch(`${basePath(slug)}/tracks`, releaseSchema, { method: 'POST', body: data, auth: true })

export const updateTrack = (id: number, data: TrackData, slug?: string) =>
  apiFetch(`${basePath(slug)}/tracks/${id}`, releaseSchema, { method: 'PATCH', body: data, auth: true })

export const deleteTrack = (id: number, slug?: string) =>
  apiFetch(`${basePath(slug)}/tracks/${id}`, z.void(), { method: 'DELETE', auth: true })

// Mirrors the limits the backend signs into the upload, so the user hears about
// a bad file before waiting for it to upload.
export const UPLOAD_RULES = {
  cover: { types: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' }, maxMb: 15, name: 'JPG or PNG' },
  audio: { types: { mp3: 'audio/mpeg' }, maxMb: 30, name: 'MP3' },
  master: { types: { wav: 'audio/wav', flac: 'audio/flac' }, maxMb: 200, name: 'WAV or FLAC' },
} as const

export type UploadKind = keyof typeof UPLOAD_RULES

// Goes by extension: browsers disagree on the MIME type of WAV and FLAC files.
export function checkUpload(kind: UploadKind, file: File): string {
  const { types, maxMb, name } = UPLOAD_RULES[kind]
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  const type = (types as Record<string, string>)[extension]
  if (!type) throw new ApiError(0, `${file.name} can’t be used here. Allowed: ${name}.`)
  if (file.size > maxMb * 1024 * 1024) throw new ApiError(0, `${file.name} is larger than ${maxMb} MB.`)
  return type
}

/** Uploads straight to S3 and returns the key to save on the record. */
export async function uploadReleaseFile(
  kind: UploadKind,
  file: File,
  slug?: string,
  onProgress?: (percent: number) => void,
) {
  const contentType = checkUpload(kind, file)
  const target = await apiFetch(`${basePath(slug)}/upload-url`, releaseUploadSchema, {
    method: 'POST',
    body: { kind, content_type: contentType },
    auth: true,
  })
  await uploadFileToStorage(target.upload_url, target.fields, file, onProgress)
  return target.key
}
