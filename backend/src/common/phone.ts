/** 06 12 34 56 78, 00212612345678 and +212 612-345-678 are the same phone. */
export function phoneKey(phone: string): string {
  return phone
    .replace(/\D/g, '')
    .replace(/^00/, '')
    .replace(/^2120?(?=[5-8]\d{8}$)/, '')
    .replace(/^0(?=[5-8]\d{8}$)/, '');
}
