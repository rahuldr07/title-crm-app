export class NeedsConfirm extends Error {
  confirm: string[]

  constructor(message: string, confirm: string[]) {
    super(message)
    this.confirm = confirm
  }
}
