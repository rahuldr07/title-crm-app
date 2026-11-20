export interface ChargeWho {
  pricing: boolean
  moves: boolean
  holds: boolean
}

export const mayAddCharge = (who: ChargeWho): boolean => who.pricing || who.moves || who.holds

export const chargeRefusal = (who: ChargeWho): string | null =>
  mayAddCharge(who) ? null : 'A charge is added by whoever holds the stage the order is on now, or by a lead.'

export const mayRemoveCharge = (pricing: boolean, recordedBy: string | null, me: string | null): boolean => pricing || (!!me && recordedBy === me)
