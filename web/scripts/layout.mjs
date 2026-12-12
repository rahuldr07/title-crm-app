export const original = () => {
  const read = Storage.prototype.getItem
  Storage.prototype.getItem = function (key) {
    const value = read.call(this, key)
    return value === null && typeof key === 'string' && key.startsWith('titlecrm.theme') ? '{"ui":"main"}' : value
  }
}
