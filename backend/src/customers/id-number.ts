/** A client who asked from a website has no ID number yet. The agency writes it when it meets the client. */
export const NO_ID_YET = 'WEB-';
export const hasIdNumber = (number?: string | null): boolean => !!number && !number.startsWith(NO_ID_YET);

/** What a contract prints when the number is not known: a line to fill in by hand. */
export const idForPaper = (number?: string | null): string => (hasIdNumber(number) ? (number as string) : '____________________');
