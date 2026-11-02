import { useEffect, type CSSProperties } from 'react'
import { toast, Toaster as Sonner, useSonner } from 'sonner'
import { markMounted } from '@/shared/ui/toastReady'

const BASE = 26
const LIFTED = 'calc(78px + env(safe-area-inset-bottom))'
const ROOM = '2.25rem'
const VISIBLE = 3

export default function Toaster({ lift }: { lift: boolean }) {
  useEffect(markMounted, [])
  const more = useSonner().toasts.length - VISIBLE
  const floor = lift ? LIFTED : `${BASE}px`
  const bottom = more > 0 ? `calc(${floor} + ${ROOM})` : floor
  return (
    <>
      <Sonner
        className="tf-toaster print:hidden"
        position="bottom-right"
        visibleToasts={VISIBLE}
        expand={false}
        gap={12}
        offset={{ bottom, right: 24 }}
        mobileOffset={{ bottom, left: 16, right: 16 }}
        hotkey={['altKey', 'KeyT']}
        style={{ '--width': '24.5rem' } as CSSProperties}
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
