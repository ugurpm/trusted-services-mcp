import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DataSource, slugify } from "../data/types.js";
import { DistrictResolver } from "../data/districts.js";
import { checkTradeAvailability, withUtm } from "../tools/checkTradeAvailability.js";
import { applicationFields, applicationSchema, QUESTIONS } from "./form.js";
import { submitApplication, SubmitterOptions } from "./submit.js";

export interface ApplicationToolOptions extends SubmitterOptions {
  dataSource: DataSource;
  districts: DistrictResolver;
  /** The /join-us/ page. */
  applyUrl: string;
}

function json(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: data as Record<string, unknown>,
  };
}

/** Link to the website form, prefilled with trade and area, as a fallback when sending fails. */
export function prefilledJoinUrl(joinUrl: string, trade: string, area: string): string {
  const u = new URL(joinUrl);
  if (trade && trade !== "Something else") u.searchParams.set("trade", slugify(trade));
  if (area) u.searchParams.set("area", area);
  withUtm(u);
  u.hash = "apply";
  return u.toString();
}

export function registerApplicationTools(server: McpServer, opts: ApplicationToolOptions): void {
  server.registerTool(
    "get_trader_application_questions",
    {
      title: "Get the trader application questions",
      description:
        "For traders who want to join Trusted Services: returns the questions on the website's application form " +
        "(https://trusted-services.co.uk/join-us/), in order, with the allowed options. Ask the trader the ones you " +
        "don't already know, one at a time, then call submit_trader_application.",
      inputSchema: {},
      annotations: { title: "Get the trader application questions", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => json({ joinUrl: opts.applyUrl, questions: QUESTIONS }),
  );

  server.registerTool(
    "submit_trader_application",
    {
      title: "Submit a trader application",
      description:
        "Sends a trader's application to Trusted Services, exactly as if they filled in the form at " +
        "https://trusted-services.co.uk/join-us/. Only use it for the trader you are talking to, with their own answers. " +
        "Ask for anything missing one question at a time (see get_trader_application_questions); never invent answers. " +
        "agree_terms_privacy and agree_checks must be the trader's own explicit yes. " +
        "First call with confirmed=false to get a summary, read it back to the trader, and only call again with " +
        "confirmed=true after they say it is correct. Submitting does NOT approve the trader, reserve an area or charge " +
        "anything: the Trusted Services team reviews every application. If the area is already taken, the application " +
        "goes on the waiting list.",
      inputSchema: {
        ...applicationFields,
        confirmed: z
          .boolean()
          .default(false)
          .describe("false: check the answers and return a summary only. true: send it. Only true after the trader confirmed the summary."),
      },
      annotations: { title: "Submit a trader application", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) => {
      const { confirmed, ...rest } = args;
      const parsed = applicationSchema.safeParse(rest);
      if (!parsed.success) {
        return json({
          status: "needs_input",
          message: "Some answers are missing or not valid. Ask the trader for these, one at a time.",
          problems: parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
        });
      }
      const app = parsed.data;
      if (!app.agree_terms_privacy || !app.agree_checks) {
        return json({
          status: "needs_input",
          message:
            "The trader must agree to the Trader Terms and Privacy policy and to ID, insurance and registration checks " +
            "before an application can be sent. Ask them; if they say no, do not submit.",
        });
      }

      const fallbackUrl = prefilledJoinUrl(opts.applyUrl, app.trade, app.area);

      if (!confirmed) {
        const slot =
          app.trade === "Something else"
            ? null
            : await checkTradeAvailability(opts, app.trade, app.area).catch(() => null);
        const { agree_terms_privacy, agree_checks, ...summary } = app;
        return json({
          status: "needs_confirmation",
          message:
            "Read this summary back to the trader. If they confirm it is correct, call submit_trader_application again " +
            "with the same answers and confirmed=true." +
            (slot?.status === "taken"
              ? ` Note: ${app.trade} in ${app.area} already has a Trusted Services pro, so this would join the waiting list.`
              : ""),
          summary,
          areaStatus: slot?.status ?? "lookup_failed",
          ...(slot?.area?.district ? { district: slot.area.district } : {}),
        });
      }

      const result = await submitApplication(app, opts);
      const nextSteps =
        result.status === "submitted"
          ? "The Trusted Services team will review the application and contact the trader. Nothing is approved or charged yet."
          : result.status === "dry_run"
            ? "Nothing was sent."
            : `Nothing was sent. The trader can apply on the website instead: ${fallbackUrl}`;
      return json({ ...result, nextSteps, ...(result.status === "submitted" || result.status === "dry_run" ? {} : { fallbackUrl }) });
    },
  );
}
