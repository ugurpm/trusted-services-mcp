/**
 * The trader application form at https://trusted-services.co.uk/join-us/
 * (Contact Form 7, form id 28073). Field names, options and limits mirror the
 * live form and its server-side rules (GET /wp-json/contact-form-7/v1/contact-forms/28073/feedback/schema),
 * checked 2026-12-09. If the form on the site changes, update this file.
 */
import { z } from "zod";

export const CF7_FORM = {
  id: 28073,
  containerPost: 28074,
  unitTag: "wpcf7-f28073-p28074-o1",
  version: "6.2.6",
  locale: "en",
} as const;

export const TRADES = [
  "Bathroom fitter",
  "Bricklayer",
  "Builder",
  "Carpenter / Joiner",
  "Carpet & upholstery cleaner",
  "Cleaner",
  "Damp proofing",
  "Drainage specialist",
  "Driveways & paving",
  "Electrician",
  "Fencing",
  "Flooring fitter",
  "Fly Screen Installation",
  "Gardener / Landscaper",
  "Gas engineer / Boiler",
  "Glazier / Windows & doors",
  "Guttering",
  "Handyman",
  "Kitchen fitter",
  "Locksmith",
  "Painter & decorator",
  "Pest control",
  "Plasterer",
  "Plumber",
  "Removals",
  "Roofer",
  "Rubbish clearance",
  "Tiler",
  "Tree surgeon",
  "Window cleaner",
  "Something else",
] as const;

export const YEARS_TRADING = ["Less than 1 year", "1–3 years", "3–10 years", "More than 10 years"] as const;
export const BUSINESS_TYPES = ["Sole trader", "Limited company"] as const;
export const BUSINESS_SIZES = ["Just me", "2–5", "6–10", "11–50", "50+"] as const;
export const INSURANCE = ["Yes", "Not yet"] as const;
export const EMERGENCY = ["Yes", "No"] as const;
export const HEARD = [
  "Google search",
  "Facebook / Instagram",
  "Our page in my area",
  "Phone call / WhatsApp from us",
  "A friend or another trader",
  "Other",
] as const;

export const TERMS_URL = "https://trusted-services.co.uk/join-us/";

/** Same check the site runs in the browser: UK numbers starting 0 or 44. */
export function isUkMobile(v: string): boolean {
  return /^(44|0)\d{9,10}$/.test(v.replace(/[\s()+\-]/g, ""));
}

export const applicationFields = {
  trade: z.enum(TRADES).describe("Trade, exactly one of the listed options. Use 'Something else' plus other_trade if none fits."),
  other_trade: z.string().trim().max(80).optional().describe("Only when trade is 'Something else', e.g. 'Chimney sweep'."),
  area: z.string().trim().min(1).max(80).describe("Where they want to work: town, city or postcode, e.g. 'Enfield' or 'EN1'."),
  full_name: z.string().trim().min(1).max(400).describe("Applicant's full name."),
  mobile: z
    .string()
    .trim()
    .max(400)
    .refine(isUkMobile, "Please enter a UK number, like 07700 900123.")
    .describe("UK mobile number, e.g. 07700 900123."),
  email: z.email().max(400).describe("Applicant's email address."),
  business_name: z.string().trim().max(400).optional().describe("Optional business name."),
  business_type: z.enum(BUSINESS_TYPES),
  company_number: z.string().trim().max(10).optional().describe("Optional Companies House number (limited companies)."),
  business_size: z.enum(BUSINESS_SIZES).describe("How many people work in the business."),
  years_trading: z.enum(YEARS_TRADING),
  insurance: z.enum(INSURANCE).describe("Do they have public liability insurance?"),
  emergency: z.enum(EMERGENCY).describe("Do they take emergency / out-of-hours jobs?"),
  registrations: z.string().trim().max(400).optional().describe("Optional trade registrations, e.g. 'Gas Safe 123456, NICEIC'."),
  website: z
    .string()
    .trim()
    .max(400)
    .regex(/^https?:\/\/[^\s.]+\.[^\s]+$/i, "Please enter a full web address starting with https://")
    .optional()
    .describe("Optional website or Google profile, starting with https://"),
  heard: z.enum(HEARD).optional().describe("Optional: how they heard about Trusted Services."),
  marketing_updates: z.boolean().default(false).describe("Opt in to occasional updates about new areas. Only true if the applicant says yes."),
  agree_terms_privacy: z
    .boolean()
    .describe("Applicant agrees to the Trader Terms and Privacy policy. Must be the applicant's own explicit yes."),
  agree_checks: z
    .boolean()
    .describe("Applicant agrees Trusted Services may check their ID, insurance and trade registrations before their page goes live. Must be the applicant's own explicit yes."),
};

export const applicationSchema = z
  .object(applicationFields)
  .refine((a) => a.trade !== "Something else" || !!a.other_trade, {
    path: ["other_trade"],
    message: "Please tell us what your trade is.",
  });

export type TraderApplication = z.infer<typeof applicationSchema>;

/** The questions in the order the website asks them, for asking one at a time. */
export const QUESTIONS: Array<{ field: string; question: string; required: boolean; options?: readonly string[]; hint?: string }> = [
  { field: "trade", question: "What's your trade?", required: true, options: TRADES },
  { field: "other_trade", question: "What trade or service do you offer?", required: false, hint: "Only if trade is 'Something else'." },
  { field: "area", question: "Where do you want to work?", required: true, hint: "Town, city or postcode, e.g. Leeds or LS1." },
  { field: "full_name", question: "What's your full name?", required: true },
  { field: "mobile", question: "What's your mobile number?", required: true, hint: "UK number, e.g. 07700 900123." },
  { field: "email", question: "What's your email address?", required: true },
  { field: "business_name", question: "What's your business name?", required: false },
  { field: "business_type", question: "Are you a sole trader or a limited company?", required: true, options: BUSINESS_TYPES },
  { field: "company_number", question: "What's your Companies House number?", required: false, hint: "Limited companies only." },
  { field: "business_size", question: "How many people are in your business?", required: true, options: BUSINESS_SIZES },
  { field: "years_trading", question: "How long have you been trading?", required: true, options: YEARS_TRADING },
  { field: "insurance", question: "Do you have public liability insurance?", required: true, options: INSURANCE },
  { field: "emergency", question: "Do you take emergency jobs?", required: true, options: EMERGENCY },
  { field: "registrations", question: "Any trade registrations?", required: false, hint: "e.g. Gas Safe 123456, NICEIC." },
  { field: "website", question: "Do you have a website or Google profile?", required: false, hint: "Full link starting with https://" },
  { field: "heard", question: "How did you hear about us?", required: false, options: HEARD },
  { field: "marketing_updates", question: "Would you like occasional updates about new areas?", required: false, options: ["Yes", "No"] },
  {
    field: "agree_terms_privacy",
    question: "Do you agree to the Trader Terms and Privacy policy?",
    required: true,
    hint: `Must be yes to apply. Terms are linked on ${TERMS_URL}`,
  },
  {
    field: "agree_checks",
    question: "Do you agree that Trusted Services may check your ID, insurance and trade registrations before your page goes live?",
    required: true,
    hint: "Must be yes to apply.",
  },
];
