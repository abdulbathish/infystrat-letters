/** Issuing departments a letter can come from. The code prefixes the reference number. */
export const DEPARTMENTS = [
  { code: "HR", name: "Human Resources" },
  { code: "FIN", name: "Finance" },
  { code: "OPS", name: "Operations" },
  { code: "OCTO", name: "Office of the Chief Technology Officer" },
  { code: "OMD", name: "Office of the Managing Director" },
  { code: "ISO", name: "Information Security Office" },
] as const;

export type DepartmentCode = (typeof DEPARTMENTS)[number]["code"];

export const departmentName = (code: string) => DEPARTMENTS.find((d) => d.code === code)?.name ?? code;

export const CLASSIFICATIONS = {
  Confidential: "Confidential. For the addressee only.",
  Internal: "Internal. Not for distribution outside InfyStrat.",
  Public: "",
} as const;

export type Classification = keyof typeof CLASSIFICATIONS;
