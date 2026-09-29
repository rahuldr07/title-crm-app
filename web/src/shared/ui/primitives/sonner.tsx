import type { CSSProperties } from 'react'
import { Toaster as Sonner } from 'sonner'

const LIFTED = 'calc(78px + env(safe-area-inset-bottom))'

export function Toaster({ lift }: { lift: boolean }) {
  return (
    <Sonner
      position="bottom-center"
      offset={lift ? { bottom: LIFTED } : 26}
      mobileOffset={{ bottom: lift ? LIFTED : 26, left: 0, right: 0 }}
      duration={2600}
      visibleToasts={1}
      style={{ '--width': '100%' } as CSSProperties}
      toastOptions={{
        unstyled: true,
        className:
          '!left-1/2 !right-auto !w-auto -translate-x-1/2 rounded-md bg-nav px-4.5 py-3 font-sans text-body font-[550] text-white shadow-sh2 dark:border dark:border-hair print:hidden',
      }}
    />
  )
}
