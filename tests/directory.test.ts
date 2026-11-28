import { describe, expect, it } from "vitest";
import { graphDirectory } from "../src/directory.js";

const fakeFetch = (users: unknown, status = 200) => {
  const calls: string[] = [];
  const f = (async (url: string | URL) => {
    calls.push(String(url));
    if (String(url).includes("/oauth2/")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }));
    return new Response(JSON.stringify({ value: users }), { status });
  }) as typeof fetch;
  return { f, calls };
};

describe("Microsoft 365 directory search", () => {
  it("maps Graph users and skips guests and accounts without email", async () => {
    const { f, calls } = fakeFetch([
      { displayName: "Abdul Bathish", mail: "Abdul.Bathish@infystrat.com", jobTitle: "CTO" },
      { displayName: "Guest", mail: null, userPrincipalName: "guest_x.com#EXT#@infystrat.onmicrosoft.com" },
      { displayName: "No mail", mail: null, userPrincipalName: null },
    ]);
    const d = graphDirectory({ tenantId: "t", clientId: "c", clientSecret: "s", fetch: f });
    expect(await d.search("abdul")).toEqual([{ email: "abdul.bathish@infystrat.com", name: "Abdul Bathish", note: "CTO" }]);
    await d.search("abd\"ul");
    expect(calls.filter((u) => u.includes("/oauth2/"))).toHaveLength(1);
    expect(decodeURIComponent(calls.at(-1)!)).toContain('"displayName:abd ul"');
  });

  it("returns nothing until the permission is granted", async () => {
    const { f } = fakeFetch({ error: {} }, 403);
    const d = graphDirectory({ tenantId: "t", clientId: "c", clientSecret: "s", fetch: f });
    expect(await d.search("abdul")).toEqual([]);
  });
});
