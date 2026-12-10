import React from 'react'
import { Ic, I } from './icons'
import Btn from './Button'
import { toast } from '../../lib/notify'
import { invalidateCache } from '../../lib/dataCache'

/**
 * Per-table refresh.
 *
 * The grids are served from the SWR cache in dataCache, so bumping a revision
 * counter alone would re-render the same cached rows. `cacheKey` drops that
 * cache first; screens holding their data some other way pass only `onRefresh`.
 * Screens that know when the reload finishes pass `busy`: the button then says
 * spins its arrows until the reload lands, and the screen reports the result itself.
 */
const RefreshButton = ({
  cacheKey,
  onRefresh,
  label = 'Data',
  busy,
}: {
  cacheKey?: string
  onRefresh: () => void
  label?: string
  busy?: boolean
}) => (
  <Btn
    variant="ghost"
    sm
    title={busy ? "Refreshing…" : "Refresh table data"}
    disabled={busy}
    onClick={() => {
      if (cacheKey) invalidateCache(cacheKey)
      onRefresh()
      if (busy === undefined) toast(`${label} refreshed`, 'success')
    }}
  >
    <Ic n={I.sync} size={13} className={busy ? 'icon-spin' : undefined} /> {busy ? 'Refreshing…' : 'Refresh'}
  </Btn>
)

export default RefreshButton
