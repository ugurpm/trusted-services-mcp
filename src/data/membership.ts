/**
 * Membership facts, copied from public pages on trusted-services.co.uk.
 * Only what the site itself says: no extra claims, no guarantees.
 * Re-check against the pages below whenever pricing or terms change, and update CHECKED_ON.
 */
export const CHECKED_ON = "2026-12-09";

export const SOURCES = {
  joinUs: "https://trusted-services.co.uk/join-us/",
  howWeCheck: "https://trusted-services.co.uk/how-we-check-tradespeople/",
  traderTerms: "https://trusted-services.co.uk/trader-terms/",
  termsAndConditions: "https://trusted-services.co.uk/terms-and-conditions/",
  privacy: "https://trusted-services.co.uk/privacy-policy/",
  contact: "https://trusted-services.co.uk/contact/",
} as const;

export const MEMBERSHIP = {
  price: {
    summary: "First calendar month free, then £60 + VAT a month (£72 including VAT).",
    monthlyExVat: 60,
    monthlyIncVat: 72,
    currency: "GBP",
    freePeriod: "First calendar month",
    commission: "None, and no fee per enquiry.",
    card: "No card is needed to apply. A card is added before the page goes live, and nothing is charged during the free month.",
  },
  term: {
    minimumTerm: "None.",
    cancellation:
      "Cancelling before the free month ends costs nothing. After the free month, cancel at any time with 30 days' notice.",
  },
  includes: [
    "Your own page for your trade and area, with your name, photos and qualifications.",
    "Enquiries from your page go only to you, and customers call you directly.",
    "A monthly report of calls and enquiries.",
  ],
  exclusivity:
    "Only one trader per trade in each area. Once a trader takes an area and trade, it stays theirs while they are a member. " +
    "If the spot is taken, applications go on a waiting list.",
  coverage: "Traders can apply for any area in the UK.",
  eligibility: {
    required: [
      "Photo ID",
      "Proof of address",
      "Public liability insurance",
      "Any trade registrations the work requires (for example Gas Safe, NICEIC, NAPIT)",
    ],
    optional: ["5 to 10 photos of your work"],
    websiteNeeded: false,
  },
  checks: [
    "Identity: photo ID such as a passport or driving licence, matched to the application.",
    "Business registration: for a limited company, Companies House shows the company is active and the applicant is a director.",
    "Public liability insurance: name, cover of at least £1 million, and expiry date.",
    "Address: a recent bill or bank letter, and the trader is based near the area they cover.",
    "References: two customers from the last 12 months are phoned.",
    "Extra checks for some trades, such as Gas Safe registration for gas work and competent person scheme membership for electricians.",
  ],
  steps: [
    "Choose your trade and area and apply (about 2 minutes). Trusted Services calls within 1 working day.",
    "Trusted Services confirms your details, insurance and registrations.",
    "Your page goes live, usually a few days after checks are complete.",
    "Customers contact you directly.",
  ],
  notGuaranteed: [
    "The number of enquiries depends on the area and trade. Trusted Services shares visitor and enquiry numbers monthly.",
    "Applying does not approve a trader or reserve an area: every application is reviewed.",
    "Trusted Services does not inspect work, set prices or guarantee a job.",
  ],
} as const;
