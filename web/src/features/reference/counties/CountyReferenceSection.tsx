import { useSession } from '@/domain/auth/SessionProvider'
import { COUNTY_EDITOR, LINK_TYPE_EDITOR, linkTypeRefusal, useCoverage } from '@/domain/counties/counties'
import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Btn } from '@/shared/ui/Button'
import { RequireCap } from '@/shared/ui/RequireCap'
import { Card } from '@/shared/ui/Card'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { useUi } from '@/shared/ui/UiProvider'
import { CheckSchedule } from './CheckSchedule'
import { EditType, LinkTypeList } from './LinkTypes'

export default function CountyReferenceSection() {
  const { me, can } = useSession()
  const { openModal, closeModal } = useUi()
  const notBuilt = useNotBuilt()
  const { linkTypes, server, manage } = useCoverage()
  const locked = linkTypeRefusal(me)
  const mayImport = server ? manage : can(COUNTY_EDITOR)
  const allowed = server ? manage : can(COUNTY_EDITOR) || can(LINK_TYPE_EDITOR)
  const edit = (k?: string) =>
    openModal({ title: k ? `Edit ${linkTypes.find((t) => t.k === k)?.n ?? 'kind of link'}` : 'Add a kind of link', body: <EditType k={k} onDone={closeModal} /> })

  if (!allowed) return <RequireCap cap={server ? 'counties.manage' : LINK_TYPE_EDITOR}>{null}</RequireCap>
  return (
    <>
      <SettingsSection
        title="Kinds of link"
        sub="Every county keeps one address for each kind."
        actions={
          can(LINK_TYPE_EDITOR) || server ? (
            <Btn size="sm" variant="outline" onClick={() => edit()} {...blockedBy(locked)}>
              Add a kind
            </Btn>
          ) : undefined
        }
      >
        <LinkTypeList onEdit={edit} locked={locked} />
      </SettingsSection>
      <SettingsSection title="Link check" sub="Every link is opened on a schedule, and a broken one is reported.">
        <Card padded>
          <CheckSchedule />
        </Card>
      </SettingsSection>
      <SettingsSection
        title="Import"
        sub="Add counties from a CSV file. Columns: state, county, kind of link, address."
        actions={
          <Btn size="sm" variant="outline" onClick={() => notBuilt('Importing a CSV', 'a file picker and a column mapper')} {...blockedBy(!mayImport && 'Adding counties needs permission to change county records.')}>
            Import
          </Btn>
        }
      />
    </>
  )
}
