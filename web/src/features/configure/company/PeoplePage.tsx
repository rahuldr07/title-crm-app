import { useEffect, useRef } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useStaffEditor } from '@/shared/editors/useStaffEditor'
import { log } from '@/shared/lib/log'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { StaffTab } from '@/features/configure/company/tabs/StaffTab'

function People() {
  const { add } = useSearch({ from: '/people' })
  const navigate = useNavigate()
  const { editStaff } = useStaffEditor()
  const adding = useRef(false)
  useEffect(() => {
    if (add !== 'staff' || adding.current) return
    adding.current = true
    navigate({ to: '/people', search: {}, replace: true })
      .then(() => editStaff())
      .catch((error: unknown) => log.error('Navigation failed', error))
      .finally(() => {
        adding.current = false
      })
  }, [add, navigate, editStaff])
  return (
    <>
      <PageHead title="People" />
      <StaffTab />
    </>
  )
}

export default function PeoplePage() {
  return (
    <RequireCap cap="people">
      <People />
    </RequireCap>
  )
}
