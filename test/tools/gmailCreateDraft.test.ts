import { describe, expect, it } from "vitest";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { connectClient, makeDeps } from "../helpers/fakes.js";

async function call(args: Record<string, unknown>, deps = makeDeps()) {
  const { client, close } = await connectClient(deps);
  try {
    const result = (await client.callTool({ name: "gmail_create_draft", arguments: args })) as CallToolResult;
    return { result, deps, text: (result.content[0] as { text: string }).text, structured: result.structuredContent as any };
  } finally {
    await close();
  }
}

const basic = { to: "a@example.com", subject: "Weekly pulse", body: "This week's pulse." };

describe("gmail_create_draft", () => {
  it("saves a draft and sends nothing", async () => {
    const { result, deps, text, structured } = await call(basic);
    expect(result.isError).toBeFalsy();
    expect(text).toBe('Draft "Weekly pulse" saved for a@example.com (draft id r-123draft). Nothing was sent.');
    expect(structured).toEqual({
      status: "drafted",
      draft_id: "r-123draft",
      message_id: "18f3d0beef",
      from: "me@example.com",
      to: ["a@example.com"],
      subject: "Weekly pulse",
    });
    expect(deps.email.drafts).toHaveLength(1);
    expect(deps.email.sent).toHaveLength(0);
    expect(deps.email.drafts[0]?.toString()).toContain("Subject: Weekly pulse");
  });

  it("accepts several addresses separated by commas", async () => {
    const { result, structured } = await call({ ...basic, to: "a@example.com, b@example.com" });
    expect(result.isError).toBeFalsy();
    expect(structured.to).toEqual(["a@example.com", "b@example.com"]);
  });

  it("rejects a bad address without creating a draft", async () => {
    const { result, deps } = await call({ ...basic, to: "not an address" });
    expect(result.isError).toBe(true);
    expect(deps.email.drafts).toHaveLength(0);
  });
});
