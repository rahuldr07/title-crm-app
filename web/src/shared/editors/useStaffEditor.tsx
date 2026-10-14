import { useUi } from '@/shared/ui/UiProvider'
import { useStaff, findPerson } from '@/domain/people/roster'
import { StaffForm, type StaffSave } from './StaffForm'
import { StaffDelete } from './StaffDelete'
import { RoleForm } from './RoleForm'
import { ServerStaffForm } from './ServerStaffForm'
import { currentStaffBook } from '@/domain/people/staffBook'
import type { Person } from '@/data/types'

export function useStaffEditor() {
  const { openModal, closeModal, toast } = useUi()
  const staff = useStaff()

  const nameOf = (id: string) => findPerson(staff, id)?.n ?? ''

  const editStaff = (id?: string, draft?: Partial<Person> | null, save?: StaffSave) =>
    currentStaffBook().server
      ? openModal({
          title: id ? `Edit ${nameOf(id)}` : 'Add staff',
          body: (
            <ServerStaffForm
              id={id}
              onCancel={closeModal}
              onDone={(m) => {
                closeModal()
                toast(m)
              }}
            />
          ),
        })
      : openModal({
      title: id ? `Edit ${nameOf(id)}` : 'Add staff',
      body: (
        <StaffForm
          id={id}
          draft={draft}
          save={save}
          onCancel={closeModal}
          onDone={(m) => {
            closeModal()
            toast(m)
          }}
          onRemove={(rid) => confirmRemove(rid)}
          onNewRole={(typed) => newRoleFor(id, typed, save)}
        />
      ),
    })

  const confirmRemove = (id: string) =>
    openModal({
      title: `Remove ${nameOf(id)}?`,
      body: (
        <StaffDelete
          id={id}
          onCancel={() => editStaff(id)}
          onDone={(m) => {
            closeModal()
            toast(m)
          }}
        />
      ),
    })

  const newRoleFor = (id: string | undefined, typed: Partial<Person>, save: StaffSave | undefined) =>
    openModal({
      title: 'Add a role',
      body: (
        <RoleForm
          isAdmin
          onCancel={() => editStaff(id, typed, save)}
          onManagePerms={() => editStaff(id, typed, save)}
          onRemove={() => editStaff(id, typed, save)}
          onDone={(m, roleId) => {
            toast(m)
            editStaff(id, { ...typed, r: roleId }, save)
          }}
        />
      ),
    })

  return { editStaff, confirmRemove }
}
