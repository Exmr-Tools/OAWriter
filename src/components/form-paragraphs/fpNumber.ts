/** "7.21.aia" → "07-21-aia", as the sidebar shows form paragraph numbers. */
export function toDisplayNum(num: string): string {
  const parts = num.split('.')
  if (parts[0].length === 1) parts[0] = '0' + parts[0]
  return parts.join('-')
}
