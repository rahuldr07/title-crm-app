export interface PayParts {
  afterDed: number
  claims: number
  paid: number
}

export const PAY_WORDS = { afterDed: 'Salary after deductions', claims: 'Claims repaid', paid: 'Paid to account' } as const

export const payParts = (x: { net: number; claims: number }): PayParts => ({ afterDed: x.net - x.claims, claims: x.claims, paid: x.net })
