import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { emailDomain } from "../logger.js";
import { composeEmail } from "../services/gmail.js";
import { runTool, successResult, type ToolDeps } from "./common.js";
import { normalizeEmailInput } from "./gmailSendEmail.js";

export const GMAIL_CREATE_DRAFT = "gmail_create_draft";

export const gmailCreateDraftInput = {
  to: z
    .union([z.array(z.string()), z.string()])
    .describe("Recipient email addresses (1-50), e.g. [\"alice@example.com\"], or a single address. Bare addresses only."),
  subject: z.string().describe("Subject line, 1-998 characters, single line (no line breaks)."),
  body: z.string().describe("Message body, up to 500 KB. Plain text, or HTML when body_format is \"html\"."),
  body_format: z
    .enum(["text", "html"])
    .default("text")
    .describe("\"text\" (default) or \"html\". For HTML a plain-text alternative is generated automatically."),
};

export const gmailCreateDraftOutput = {
  status: z.literal("drafted"),
  draft_id: z.string().describe("Gmail draft ID."),
  message_id: z.string().describe("Gmail message ID of the draft."),
  from: z.string().optional().describe("Account the draft belongs to, when known."),
  to: z.array(z.string()),
  subject: z.string(),
};

type Input = z.infer<z.ZodObject<typeof gmailCreateDraftInput>>;

export async function handleGmailCreateDraft(deps: ToolDeps, args: Input) {
  return runTool(GMAIL_CREATE_DRAFT, deps.logger, async (log) => {
    const to = typeof args.to === "string" ? [args.to] : args.to;
    const email = normalizeEmailInput({ ...args, to, dry_run: false }, deps.config.policy.maxAttachmentBytes);
    log.recipient_domains = [...new Set(email.to.map(emailDomain))];
    deps.policy.checkRecipients(email);
    const from = await deps.email.getFromAddress();
    const composed = composeEmail({ ...email, from }, { date: deps.now?.() });
    const draft = await deps.email.createDraftRaw(composed.raw);
    const structured = {
      status: "drafted" as const,
      draft_id: draft.draftId,
      message_id: draft.messageId,
      ...(from ? { from } : {}),
      to: email.to,
      subject: email.subject,
    };
    const text = `Draft "${email.subject}" saved for ${email.to.join(", ")} (draft id ${draft.draftId}). Nothing was sent.`;
    return { result: successResult(text, structured), googleRequestId: draft.requestId };
  });
}

export function registerGmailCreateDraft(server: McpServer, deps: ToolDeps) {
  server.registerTool(
    GMAIL_CREATE_DRAFT,
    {
      title: "Create Gmail draft",
      description:
        "Save an email as a draft in the user's Gmail account. Nothing is sent: the user reviews and sends the draft themselves.",
      inputSchema: gmailCreateDraftInput,
      outputSchema: gmailCreateDraftOutput,
      annotations: {
        title: "Create Gmail draft",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    (args) => handleGmailCreateDraft(deps, args),
  );
}
