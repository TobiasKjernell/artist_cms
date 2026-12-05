import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useForm } from 'react-hook-form'
import { createTrack, deleteTrack, saveRelease, updateTrack, uploadReleaseFile, checkUpload } from '../../api/release'
import { useRelease, useReleaseAction } from '../../hooks/useRelease'
import type { Release, ReleaseInfo, Track } from '../../schemas/release'
import { errorMessage } from '../../lib/errors'
import { Spinner } from '../ui/Spinner'
import { ErrorState } from '../ui/ErrorState'
import { EmptyState } from '../ui/EmptyState'
import { Card } from '../ui/Card'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Icon } from '../ui/Icon'
import { Field, Input } from '../ui/Field'

const formatDuration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

const readDuration = (file: File) =>
  new Promise<number | null>((resolve) => {
    const audio = new Audio()
    const url = URL.createObjectURL(file)
    const done = (value: number | null) => {
      URL.revokeObjectURL(url)
      resolve(value)
    }
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? Math.round(audio.duration) : null)
    audio.onerror = () => done(null)
    audio.src = url
  })

function Cover({ url, slug }: { url: string | null; slug?: string }) {
  const action = useReleaseAction(slug)
  const input = useRef<HTMLInputElement>(null)

  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    action.mutate(async () => saveRelease({ cover_key: await uploadReleaseFile('cover', file, slug) }, slug))
  }

  return (
    <div className="flex w-full flex-col gap-2 sm:w-48 sm:shrink-0">
      <div className="flex aspect-square items-center justify-center overflow-hidden rounded-ctl border border-hairline bg-surface">
        {url ? (
          <img src={url} alt="Cover art" className="size-full object-cover" />
        ) : (
          <span className="text-sm text-fog">No cover yet</span>
        )}
      </div>
      <input ref={input} type="file" accept=".jpg,.jpeg,.png" onChange={upload} className="hidden" />
      <Button variant={url ? 'ghost' : 'primary'} loading={action.isPending} onClick={() => input.current?.click()}>
        {!action.isPending && <Icon name="plus" />}
        {url ? 'Replace cover photo' : 'Upload cover photo'}
      </Button>
      <p className="text-xs text-fog">Square JPG or PNG, max 15 MB.</p>
      {action.isError && <p className="text-sm text-danger">{errorMessage(action.error)}</p>}
      {url && (
        <Button
          variant="danger"
          disabled={action.isPending}
          onClick={() => {
            if (confirm('Remove the cover art?')) action.mutate(() => saveRelease({ cover_key: null }, slug))
          }}
        >
          Remove cover
        </Button>
      )}
    </div>
  )
}

const INFO_FIELDS: { name: keyof ReleaseInfo; label: string; max: number; placeholder: string; type?: string }[] = [
  { name: 'title', label: 'Record title', max: 200, placeholder: 'e.g. Midnight Drive' },
  { name: 'format', label: 'Format', max: 100, placeholder: 'e.g. Debut EP' },
  { name: 'release_date', label: 'Release date', max: 100, placeholder: 'e.g. Spring 2027' },
  { name: 'label', label: 'Record label', max: 100, placeholder: 'e.g. Unsigned' },
  { name: 'press_email', label: 'Press email', max: 255, placeholder: 'press@example.com', type: 'email' },
  { name: 'labels_email', label: 'Labels email', max: 255, placeholder: 'labels@example.com', type: 'email' },
]

function InfoForm({ release, slug }: { release: Release; slug?: string }) {
  const action = useReleaseAction(slug)
  const { cover_url: _cover, tracks: _tracks, ...info } = release
  const {
    register,
    handleSubmit,
    reset,
    formState: { isDirty },
  } = useForm<ReleaseInfo>({ values: info, resetOptions: { keepDirtyValues: true } })

  return (
    <form
      onSubmit={handleSubmit((data) =>
        action.mutate(() => saveRelease(data, slug), { onSuccess: () => reset(data) }),
      )}
      className="grid min-w-0 flex-1 content-start gap-4 sm:grid-cols-2"
    >
      {INFO_FIELDS.map((field) => (
        <Field key={field.name} label={field.label}>
          <Input
            type={field.type ?? 'text'}
            maxLength={field.max}
            placeholder={field.placeholder}
            {...register(field.name)}
          />
        </Field>
      ))}
      <div className="sm:col-span-2">
        <Field label="About the record">
          <textarea
            rows={5}
            maxLength={4000}
            className="rounded-ctl border border-edge bg-surface px-3 py-2 text-sm text-bone outline-none transition-colors focus:border-accent"
            {...register('description')}
          />
        </Field>
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={!isDirty} loading={action.isPending}>
          Save record info
        </Button>
        {action.isSuccess && !isDirty && <span className="text-sm text-success">Saved</span>}
        {action.isError && <span className="text-sm text-danger">{errorMessage(action.error)}</span>}
      </div>
    </form>
  )
}

function TrackForm({
  track,
  slug,
  onDone,
  onBusyChange,
}: {
  track?: Track
  slug?: string
  onDone: () => void
  onBusyChange: (busy: boolean) => void
}) {
  const action = useReleaseAction(slug)
  const [progress, setProgress] = useState('')

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title')).trim()
    const picked = (name: string) => {
      const value = form.get(name)
      return value instanceof File && value.name ? value : null
    }
    const audio = picked('audio')
    const master = picked('master')
    const removeMaster = form.get('remove_master') === 'on'

    const upload = (kind: 'audio' | 'master', file: File) =>
      uploadReleaseFile(kind, file, slug, (percent) => setProgress(`Uploading ${file.name}: ${percent}%`))

    onBusyChange(true)
    action.mutate(
      async () => {
        // Check both before uploading either.
        if (audio) checkUpload('audio', audio)
        if (master) checkUpload('master', master)
        const data = {
          title,
          ...(audio && { audio_key: await upload('audio', audio), duration_seconds: await readDuration(audio) }),
          ...(master ? { master_key: await upload('master', master) } : removeMaster && { master_key: null }),
        }
        return track ? updateTrack(track.id, data, slug) : createTrack(data, slug)
      },
      {
        onSuccess: onDone,
        onSettled: () => {
          onBusyChange(false)
          setProgress('')
        },
      },
    )
  }

  const fileClass = 'w-full text-xs text-fog'

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Song title">
        <Input name="title" required maxLength={200} defaultValue={track?.title} />
      </Field>
      <Field label={track ? 'Replace MP3 (optional)' : 'MP3 file (max 30 MB)'}>
        <input type="file" name="audio" accept=".mp3" required={!track} className={fileClass} />
      </Field>
      <Field label={track?.master_url ? 'Replace master (optional)' : 'Master, WAV or FLAC (optional, max 200 MB)'}>
        <input type="file" name="master" accept=".wav,.flac" className={fileClass} />
      </Field>
      {track?.master_url && (
        <label className="flex items-center gap-2 text-sm text-bone-dim">
          <input type="checkbox" name="remove_master" className="accent-accent" />
          Remove the current {track.master_format} master
        </label>
      )}
      {progress && (
        <p role="status" className="text-sm text-fog">
          {progress}
        </p>
      )}
      {action.isError && <p className="text-sm text-danger">{errorMessage(action.error)}</p>}
      <Button type="submit" loading={action.isPending} className="mt-1 w-full">
        {track ? 'Save changes' : 'Add track'}
      </Button>
    </form>
  )
}

function Tracks({ tracks, slug }: { tracks: Track[]; slug?: string }) {
  const remove = useReleaseAction(slug)
  const reorder = useReleaseAction(slug)
  const [dialog, setDialog] = useState<{ track?: Track } | null>(null)
  const [uploading, setUploading] = useState(false)

  // Local order as ids until "Save order", so refetched links still show up.
  const [localOrder, setLocalOrder] = useState<number[] | null>(null)
  const rank = (track: Track) => {
    const index = localOrder?.indexOf(track.id) ?? -1
    return index === -1 ? tracks.length : index
  }
  const order = localOrder ? [...tracks].sort((a, b) => rank(a) - rank(b)) : tracks
  const hasPendingChanges = order.some((track, index) => track.id !== tracks[index]?.id)

  const move = (index: number, direction: -1 | 1) => {
    const ids = order.map((track) => track.id)
    ;[ids[index], ids[index + direction]] = [ids[index + direction], ids[index]]
    setLocalOrder(ids)
  }

  const saveOrder = () =>
    reorder.mutate(
      async () => {
        for (const [position, track] of order.entries()) {
          if (track.position !== position) await updateTrack(track.id, { position }, slug)
        }
      },
      { onSuccess: () => setLocalOrder(null) },
    )

  const moveButton =
    'flex size-6 cursor-pointer items-center justify-center rounded-ctl border border-hairline text-fog transition-colors hover:border-hairline-strong hover:text-bone disabled:cursor-not-allowed disabled:opacity-30'

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-medium text-bone">Tracks</h3>
        <div className="flex items-center gap-2">
          {hasPendingChanges && <span className="text-sm text-warn">Unsaved order</span>}
          <Button variant="ghost" disabled={!hasPendingChanges} loading={reorder.isPending} onClick={saveOrder}>
            Save order
          </Button>
          <Button onClick={() => setDialog({})}>
            <Icon name="plus" />
            Add track
          </Button>
        </div>
      </div>

      {(remove.isError || reorder.isError) && (
        <p className="mb-4 text-sm text-danger">{errorMessage(remove.error ?? reorder.error)}</p>
      )}

      {tracks.length === 0 && (
        <EmptyState title="No tracks yet" description="Add your songs so labels can play and download them." />
      )}

      <div className="flex flex-col gap-3">
        {order.map((track, index) => (
          <Card key={track.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  className={moveButton}
                  disabled={index === 0 || reorder.isPending}
                  onClick={() => move(index, -1)}
                  aria-label={`Move ${track.title} up`}
                >
                  <Icon name="up" size={14} />
                </button>
                <button
                  type="button"
                  className={moveButton}
                  disabled={index === order.length - 1 || reorder.isPending}
                  onClick={() => move(index, 1)}
                  aria-label={`Move ${track.title} down`}
                >
                  <Icon name="down" size={14} />
                </button>
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm text-bone">
                  {index + 1}. {track.title}
                </p>
                <p className="text-xs text-fog">
                  {track.duration_seconds !== null && `${formatDuration(track.duration_seconds)}, `}
                  {track.master_format ? `MP3 and ${track.master_format} master` : 'MP3 only'}
                </p>
              </div>
            </div>
            <audio controls preload="none" src={track.stream_url} className="h-9 w-full lg:w-64" />
            <div className="ml-auto flex gap-2">
              <Button variant="ghost" onClick={() => setDialog({ track })}>
                Edit
              </Button>
              <Button
                variant="danger"
                disabled={remove.isPending}
                onClick={() => {
                  if (confirm(`Delete "${track.title}"? Its files are removed too.`)) {
                    remove.mutate(() => deleteTrack(track.id, slug))
                  }
                }}
              >
                Delete
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Dialog
        open={dialog !== null}
        // Closing mid-upload would hide the progress while the upload keeps going.
        onClose={() => !uploading && setDialog(null)}
        title={dialog?.track ? 'Edit track' : 'Add track'}
      >
        <TrackForm track={dialog?.track} slug={slug} onDone={() => setDialog(null)} onBusyChange={setUploading} />
      </Dialog>
    </div>
  )
}

export function ReleaseManager({ slug }: { slug?: string }) {
  const { data, isLoading, error, refetch } = useRelease(slug)

  if (isLoading) return <Spinner label="Loading your record…" />
  // Keep the form on screen if only a background refresh failed.
  if (!data) return <ErrorState error={error} onRetry={() => refetch()} />

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-medium text-bone">Your record</h2>
        <p className="mt-1 text-sm text-fog">
          This is what labels see on your press page after they enter their password.
        </p>
      </div>
      <Card className="flex flex-col gap-5 p-4 sm:flex-row">
        <Cover url={data.cover_url} slug={slug} />
        <InfoForm release={data} slug={slug} />
      </Card>
      <Tracks tracks={data.tracks} slug={slug} />
    </section>
  )
}
