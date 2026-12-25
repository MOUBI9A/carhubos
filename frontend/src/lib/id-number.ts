/** A client who came from the website has no ID number yet; the agency writes it when the car leaves. */
export const hasIdNumber = (c: { identityNumber: string }) => !c.identityNumber.startsWith('WEB-');
