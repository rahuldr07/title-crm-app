import type { CSSProperties } from 'react'
import { Toaster as Sonner } from 'sonner'

export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      offset={26}
      mobileOffset={{ bottom: 26, left: 0, right: 0 }}
      duration={2600}
      visibleToasts={1}
      style={{ '--width': '100%' } as CSSProperties}
      toastOptions={{
        unstyled: true,
        className:
          '!left-1/2 !right-auto !w-auto -translate-x-1/2 rounded-[9px] bg-nav px-[18px] py-[11px] font-sans text-body font-[550] text-white shadow-[0_8px_26px_rgba(15,23,42,0.28)] dark:border dark:border-hair print:hidden',
      }}
    />
  )
}
