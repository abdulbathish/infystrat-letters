/**
 * Search the company's Microsoft 365 directory through Microsoft Graph, as the app itself (client credentials).
 * Needs the application permission User.Read.All, with admin consent, on the Entra app registration.
 * Until that is granted Graph answers 403 and search returns nothing, so the picker falls back to people Letters knows.
 */
export interface DirectoryPerson {
  email: string;
  name: string;
  note: string;
}

export interface Directory {
  search(q: string): Promise<DirectoryPerson[]>;
}

interface GraphUser {
  displayName?: string | null;
  mail?: string | null;
  userPrincipalName?: string | null;
  jobTitle?: string | null;
  department?: string | null;
}

export function graphDirectory(opts: { tenantId: string; clientId: string; clientSecret: string; fetch?: typeof fetch }): Directory {
  const f = opts.fetch ?? fetch;
  let token: { value: string; until: number } | null = null;
  let warned = false;

  const getToken = async (): Promise<string> => {
    if (token && token.until > Date.now()) return token.value;
    const res = await f(`https://login.microsoftonline.com/${encodeURIComponent(opts.tenantId)}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: opts.clientId,
        client_secret: opts.clientSecret,
        scope: "https://graph.microsoft.com/.default",
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Graph token: HTTP ${res.status}`);
    const out = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: out.access_token, until: Date.now() + (out.expires_in - 120) * 1000 };
    return token.value;
  };

  return {
    async search(raw) {
      // Graph $search takes "field:words"; quotes and backslashes would break the clause.
      const q = raw.replace(/["\\]/g, " ").trim();
      if (q.length < 2) return [];
      // Encoded with %20, not "+": OData query options are not form-encoded.
      const qs = {
        $search: `"displayName:${q}" OR "mail:${q}" OR "userPrincipalName:${q}"`,
        $filter: "accountEnabled eq true",
        $count: "true",
        $select: "displayName,mail,userPrincipalName,jobTitle,department",
        $top: "8",
      };
      const url = "https://graph.microsoft.com/v1.0/users?" + Object.entries(qs).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
      try {
        const res = await f(url, {
          headers: { authorization: `Bearer ${await getToken()}`, ConsistencyLevel: "eventual" },
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) {
          if (res.status === 401) token = null;
          if (!warned) {
            warned = true;
            console.warn(`Directory search: Graph answered ${res.status}. Grant User.Read.All (application) with admin consent to turn it on.`);
          }
          return [];
        }
        warned = false;
        const out = (await res.json()) as { value?: GraphUser[] };
        return (out.value ?? [])
          .map((u) => ({
            email: (u.mail || u.userPrincipalName || "").toLowerCase(),
            name: u.displayName ?? "",
            note: [u.jobTitle, u.department].filter(Boolean).join(", ") || "Microsoft 365",
          }))
          .filter((p) => p.email.includes("@") && !p.email.includes("#ext#"));
      } catch (e) {
        if (!warned) {
          warned = true;
          console.warn("Directory search failed:", e instanceof Error ? e.message : e);
        }
        return [];
      }
    },
  };
}
