import { z } from "zod";

const csv = (def = "") =>
  z
  .string()
  .default(def)
  .transform((s) =>
    s
      .split(",")
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean),
  );

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(3000),
    /** Public address, e.g. https://letters.infystrat.com. Used for the sign-in redirect. */
    APP_URL: z.url(),
    DATABASE_PATH: z.string().default("./data/letters.db"),
    /** Email domains whose people may be added as creators or admins. */
    ALLOWED_DOMAINS: csv("infystrat.com"),
    /** Emails that are always admins, so the first admin can sign in before the database has anyone. */
    BOOTSTRAP_ADMINS: csv(),
    ENTRA_TENANT_ID: z.string().default(""),
    ENTRA_CLIENT_ID: z.string().default(""),
    ENTRA_CLIENT_SECRET: z.string().default(""),
    /** Local testing only: adds /auth/dev-login. Refused in production. */
    DEV_LOGIN: z
      .enum(["0", "1", "true", "false", ""])
      .default("")
      .transform((v) => v === "1" || v === "true"),
    SESSION_HOURS: z.coerce.number().positive().default(12),
    /** InfyStrat Sign address and an API token from Settings > API tokens. Letters can't be sent without them. */
    SIGN_URL: z.url().default("https://sign.infystrat.com"),
    SIGN_API_TOKEN: z.string().default(""),
    // Shared secret InfyStrat Sign sends in X-Documenso-Secret with each webhook call.
    SIGN_WEBHOOK_SECRET: z.string().default(""),
    // "0" turns off the emailed one-time code signers must enter before signing.
    SIGN_SIGNER_OTP: z.enum(["0", "1"]).default("1"),
    // "0" turns off Microsoft 365 directory search in the people picker (needs Graph User.Read.All, application, admin consent).
    DIRECTORY_SEARCH: z.enum(["0", "1"]).default("1"),
    /** Chromium used to print letters to PDF. */
    CHROMIUM_PATH: z.string().default("/usr/bin/chromium"),
  })
  .superRefine((c, ctx) => {
    if (c.NODE_ENV === "production") {
      if (c.DEV_LOGIN) ctx.addIssue({ code: "custom", message: "DEV_LOGIN must be off in production" });
      for (const k of ["ENTRA_TENANT_ID", "ENTRA_CLIENT_ID", "ENTRA_CLIENT_SECRET"] as const) {
        if (!c[k]) ctx.addIssue({ code: "custom", path: [k], message: `${k} is required in production` });
      }
      if (!c.APP_URL.startsWith("https://")) ctx.addIssue({ code: "custom", path: ["APP_URL"], message: "APP_URL must be https in production" });
    }
  });

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".") || "config"}: ${i.message}`);
    throw new Error(`Invalid configuration:\n${lines.join("\n")}`);
  }
  return parsed.data;
}

export function entraConfigured(c: Config): boolean {
  return Boolean(c.ENTRA_TENANT_ID && c.ENTRA_CLIENT_ID && c.ENTRA_CLIENT_SECRET);
}
