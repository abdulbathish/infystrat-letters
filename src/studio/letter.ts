import { z } from "zod";

/** Department names in the Studio, and the code that starts their reference numbers. */
export const STUDIO_DEPTS: Record<string, string> = {
  "Human Resources": "HR",
  "Office of the Managing Director": "OMD",
  "Office of the Chief Technology Officer": "CTO",
  Finance: "FIN",
  "Information Security Office": "ISO",
};
export const OTHER_DEPT_CODE = "GEN";

const s = (max = 600) => z.string().max(max, "A field is too long").default("");
const date = z.union([z.iso.date(), z.literal("")]).default("");

/** The Studio's letter (its `state`), as far as the server uses it. Anything else is dropped. */
export const studioLetter = z.object({
  tpl: s(60),
  dept: s(120),
  deptCustom: s(120),
  email: s(120),
  office: s(60),
  oCompany: s(160),
  oOffice: s(400),
  oPhone: s(60),
  oEmail: s(120),
  oWeb: s(120),
  type: s(120),
  cls: z.enum(["none", "confidential", "personal", "internal"]).default("none"),
  clsText: s(200),
  ref: s(60),
  date,
  due: date,
  yourRef: s(120),
  rName: s(200),
  rEmail: z.union([z.literal(""), z.string().trim().toLowerCase().pipe(z.email("Enter a valid recipient email").max(200))]).default(""),
  /** People who get the signed letter from Sign, picked in the Studio. */
  copyTo: z
    .array(z.object({ email: z.string().trim().toLowerCase().pipe(z.email("Check the email addresses under Send the signed letter to").max(200)), name: z.string().trim().max(200).default("") }))
    .max(10, "Send the signed letter to at most 10 people")
    .default([]),
  rTitle: s(200),
  rOrg: s(200),
  rAddr: s(600),
  subject: s(200),
  salutation: s(200),
  body: s(20000),
  closing: s(120),
  encl: s(400),
  cc: s(400),
  accept: z.boolean().default(false),
  acceptText: s(400),
  sName: s(200),
  sTitle: s(200),
  sOrg: s(200),
  sContact: s(200),
});

export type StudioLetter = z.infer<typeof studioLetter>;

export const submission = z.object({ role: z.string().trim().min(1, "Choose who signs"), letter: studioLetter });

const PH_RE = /\[([^\[\]]+)\](?!\()/g;
const LABELS: [keyof StudioLetter, string][] = [
  ["deptCustom", "Department name"],
  ["rName", "Recipient name"],
  ["rTitle", "Recipient title"],
  ["rOrg", "Recipient organisation"],
  ["rAddr", "Recipient address"],
  ["subject", "Subject"],
  ["salutation", "Greeting"],
  ["body", "Letter text"],
  ["closing", "Closing"],
  ["acceptText", "Recipient's statement"],
  ["encl", "Enclosures"],
  ["cc", "Copy to"],
  ["sOrg", "Department or company line"],
];

/** Fields in use that still hold a [placeholder]. A letter with any of them is not ready to sign. */
export function openFields(l: StudioLetter): { label: string; n: number }[] {
  return LABELS.filter(([k]) => (k !== "acceptText" || l.accept) && (k !== "deptCustom" || l.dept === "Other"))
    .map(([k, label]) => ({ label, n: String(l[k] ?? "").match(PH_RE)?.length ?? 0 }))
    .filter((f) => f.n > 0);
}

export const deptOf = (l: StudioLetter) =>
  STUDIO_DEPTS[l.dept] ? { code: STUDIO_DEPTS[l.dept]!, name: l.dept } : { code: OTHER_DEPT_CODE, name: l.deptCustom.trim() || "InfyStrat" };
