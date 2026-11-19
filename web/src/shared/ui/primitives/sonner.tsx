import type { CSSProperties } from 'react'
import { toast, Toaster as Sonner, useSonner } from 'sonner'

const BASE = '26px'
const LIFTED = 'var(--bar-h) + 22px + env(safe-area-inset-bottom)'
const ROOM = '2.25rem'
const VISIBLE = 3

export default function Toaster({ lift }: { lift: boolean }) {
  const more = useSonner().toasts.length - VISIBLE
  const floor = `calc(${lift ? LIFTED : BASE} + var(--dock-h, 0px))`
  const bottom = more > 0 ? `calc(${floor} + ${ROOM})` : floor
  return (
    <>
      <Sonner
        className="tf-toaster print:hidden"
        position="bottom-right"
        visibleToasts={VISIBLE}
        expand={false}
        gap={12}
        offset={{ bottom, right: 'var(--toast-edge)' }}
        mobileOffset={{ bottom, left: 16, right: 16 }}
        hotkey={['altKey', 'KeyT']}
        style={{ '--width': 'var(--toast-w)' } as CSSProperties}
        toastOptions={{ unstyled: true }}
      />
      {more > 0 ? (
        <div className="tf-toaster__more print:hidden" style={{ bottom: floor }}>
          +{more} more ·{' '}
          <button type="button" onClick={() => toast.dismiss()}>
            Clear all
          </button>
        </div>
      ) : null}
    </>
  )
}
