import { useQueryClient } from '@tanstack/react-query'
import { useStepUp } from '@/shared/editors/StepUp'
import {
  addAdjustment, approveRun, approveSettlement, bankFile, changeSettings, confirmRate, createRun, createSettlement, deleteRun, discardSettlement, ecrFile, esiFile, fetchRegisterCsv, form138, paySettlement, publishRun, removeAdjustment, setStructure,
  type AdjustmentBody, type SettingsBody, type SettlementBody, type StructureBody,
} from '@/domain/payroll/payroll.api'
import { PAYROLL_KEY_OF, payrollQueue, reason } from '@/domain/payroll/usePayrollServer'

export function usePayrollWrites() {
  const queryClient = useQueryClient()
  const { guard } = useStepUp()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T }> =>
    payrollQueue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: PAYROLL_KEY_OF })
      }
    })
  return {
    createRun: (month: string) => attempt(() => createRun(month)),
    deleteRun: (id: string) => attempt(() => deleteRun(id)),
    adjust: (runId: string, body: AdjustmentBody) => attempt(() => addAdjustment(runId, body)),
    unadjust: (runId: string, id: string) => attempt(() => removeAdjustment(runId, id)),
    approve: (id: string, action = 'Approve payroll') => attempt(() => guard('Approving a pay run freezes every figure in it.', () => approveRun(id), action)),
    publish: (id: string, action = 'Publish payslips') => attempt(() => guard('Publishing a pay run releases every payslip to its owner.', () => publishRun(id), action)),
    bank: (id: string) => attempt(() => guard('The bank file carries account numbers.', () => bankFile(id), 'Make the bank file')),
    ecr: (id: string) => attempt(() => guard('The provident fund file carries UAN numbers.', () => ecrFile(id), 'Make the PF file')),
    esi: (id: string) => attempt(() => guard('The ESI file carries insurance numbers.', () => esiFile(id), 'Make the ESI file')),
    form138: (year: number, quarter: number) => attempt(() => guard('The tax return carries PAN numbers.', () => form138(year, quarter), 'Make the tax return')),
    registerCsv: (id: string) => attempt(() => fetchRegisterCsv(id)),
    settings: (body: SettingsBody) => attempt(() => changeSettings(body)),
    structure: (body: StructureBody) => attempt(() => setStructure(body)),
    confirmRate: (id: string) => attempt(() => confirmRate(id)),
    settle: (body: SettlementBody) => attempt(() => createSettlement(body)),
    discard: (id: string) => attempt(() => discardSettlement(id)),
    approveSettlement: (id: string, action = 'Approve the settlement') =>
      attempt(() => guard('Approving a settlement commits money to a person.', () => approveSettlement(id), action)),
    paySettlement: (id: string, paidOn: string, action = 'Mark settlement paid') =>
      attempt(() => guard('Marking a settlement paid records money going to a person.', () => paySettlement(id, paidOn), action)),
  }
}

