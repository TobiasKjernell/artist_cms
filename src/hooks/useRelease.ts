import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRelease } from '../api/release'

const keyFor = (slug?: string) => ['release', slug ?? 'me']

// The file links expire after an hour. Refetching on every window focus would
// hand <audio> a new src and cut off playback, so only refresh well before expiry.
export const useRelease = (slug?: string) =>
  useQuery({
    queryKey: keyFor(slug),
    queryFn: () => getRelease(slug),
    staleTime: 30 * 60_000,
    refetchInterval: 50 * 60_000,
  })

// Every change is "call the API, then reload the record". Use one per button group
// so each has its own pending state.
export const useReleaseAction = (slug?: string) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keyFor(slug) }),
  })
}
