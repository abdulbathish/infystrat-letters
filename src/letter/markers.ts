/** Invisible text the print page puts at the top-left of the signing space and the date line, so the PDF can be searched for them. */
export const MARKERS = { signature: "IXSIGNATUREBOXIX", date: "IXDATEBOXIX" } as const;

/** Size of Sign's fields, in mm. The signature fills the Studio's 62 × 16 mm signing space above the line. */
export const BOXES = { signature: { w: 62, h: 16 }, date: { w: 40, h: 7 } } as const;
