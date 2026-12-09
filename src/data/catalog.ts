import { Listing, Trade, slugify } from "./types.js";

/**
 * Fixed catalogue of what trusted-services.co.uk offers, checked against the
 * live site on 9 Dec 2026. Update it when the /join-us/ trade dropdown or the
 * published service pages change.
 *
 * Live availability is NOT stored here: it comes from GET /wp-json/ts/v1/spot.
 */

const T = (label: string, aliases: string[] = [], hubPath?: string): Trade => ({
  label,
  slug: slugify(label),
  aliases,
  ...(hubPath ? { hubPath } : {}),
});

/** The 30 trades in the /join-us/ dropdown ("Something else" is left out: it can't be checked). */
export const TRADES: Trade[] = [
  T("Bathroom fitter", ["bathroom", "bathrooms", "bathroom fitting", "bathroom installer"]),
  T("Bricklayer", ["brickwork", "bricklaying"]),
  T("Builder", ["builders", "building", "extension", "extensions"], "/builder-services/"),
  T("Carpenter / Joiner", ["carpenter", "joiner", "carpentry", "joinery"]),
  T("Carpet & upholstery cleaner", ["carpet cleaner", "carpet cleaning", "upholstery cleaning", "upholstery cleaner"]),
  T("Cleaner", ["cleaning", "cleaners", "house cleaner", "domestic cleaner", "professional cleaning"], "/professional-cleaning-services/"),
  T("Damp proofing", ["damp", "damp proof", "damp specialist"]),
  T("Drainage specialist", ["drainage", "drain", "drains", "drain specialist", "blocked drain", "blocked drains", "drain unblocking"], "/drain-specialist-services/"),
  T("Driveways & paving", ["driveway", "driveways", "paving", "patio"], "/driveways-paving-services/"),
  T("Electrician", ["electrical", "electricians", "sparky", "sparkie"], "/electrician-services/"),
  T("Fencing", ["fence", "fences", "fencer", "fence installer"]),
  T("Flooring fitter", ["flooring", "floor fitter", "laminate", "carpet fitter"]),
  T("Fly Screen Installation", ["fly screen", "fly screens", "insect screen", "insect screens"], "/fly-screen-installation-services/"),
  T("Gardener / Landscaper", ["gardener", "landscaper", "gardening", "landscaping"]),
  T("Gas engineer / Boiler", ["gas engineer", "gas", "boiler", "boilers", "boiler repair", "boiler service", "heating engineer", "gas safe"], "/gas-engineer-boiler-services/"),
  T("Glazier / Windows & doors", ["glazier", "glazing", "windows", "doors", "double glazing", "windows and doors"], "/glazier-windows-doors-services/"),
  T("Guttering", ["gutter", "gutters", "gutter cleaning", "gutter repair"]),
  T("Handyman", ["handymen", "odd jobs", "handy man"], "/handyman-services/"),
  T("Kitchen fitter", ["kitchen", "kitchens", "kitchen fitting", "kitchen installer"]),
  T("Locksmith", ["locksmiths", "locks", "lock change", "locked out"], "/locksmith-services/"),
  T("Painter & decorator", ["painter", "decorator", "painting", "decorating", "painters"], "/painter-decorator-services/"),
  T("Pest control", ["pests", "exterminator", "mice", "rats", "wasps"]),
  T("Plasterer", ["plastering", "plaster", "skimming"]),
  T("Plumber", ["plumbing", "plumbers", "plumbing services", "leak", "leaks"], "/plumbing-services/"),
  T("Removals", ["removal", "removal company", "man and van", "movers", "house move"], "/removals-services/"),
  T("Roofer", ["roofing", "roof", "roofers", "roof repair"], "/roofing-services/"),
  T("Rubbish clearance", ["rubbish removal", "waste removal", "junk removal", "clearance", "house clearance"]),
  T("Tiler", ["tiling", "tiles"]),
  T("Tree surgeon", ["tree surgery", "tree removal", "arborist", "tree felling"]),
  T("Window cleaner", ["window cleaning", "windows cleaner"]),
];

const SITE = "https://trusted-services.co.uk";

/**
 * Traders shown on published service pages, as of 9 Dec 2026. Only names that
 * appear on the public page are included; contact details stay on the page.
 */
export const LISTINGS: Listing[] = [
  {
    businessName: "BEYDILLI BRIGHT LTD",
    trade: "electrician",
    district: "Enfield",
    pageUrl: `${SITE}/electrician-services/enfield/`,
    status: "active",
    approved: true,
  },
  {
    businessName: "TURNA DECORATIONS LTD",
    trade: "fly-screen-installation",
    district: "Enfield",
    pageUrl: `${SITE}/fly-screen-installation-services/enfield/`,
    status: "active",
    approved: true,
  },
  {
    businessName: "YM Plumbing",
    trade: "gas-engineer-boiler",
    district: "Redbridge",
    pageUrl: `${SITE}/gas-engineer-boiler-services/redbridge/`,
    status: "active",
    approved: true,
  },
  {
    businessName: "YM Plumbing",
    trade: "plumber",
    district: "Redbridge",
    pageUrl: `${SITE}/plumbing-services/redbridge/`,
    status: "active",
    approved: true,
  },
  {
    businessName: "Mss Home Improvement Ltd",
    trade: "handyman",
    district: "Merton",
    pageUrl: `${SITE}/handyman-services/merton/`,
    status: "active",
    approved: true,
  },
  {
    businessName: "Mss Home Improvement Ltd",
    trade: "painter-and-decorator",
    district: "Merton",
    pageUrl: `${SITE}/painter-decorator-services/merton/`,
    status: "active",
    approved: true,
  },
  {
    businessName: "555 Drains LTD",
    trade: "drainage-specialist",
    district: "Sutton",
    areaName: "Wallington",
    pageUrl: `${SITE}/drain-specialist-services/wallington/`,
    status: "active",
    approved: true,
  },
];

/** Council districts with at least one published service page (with or without a trader yet). */
export const PAGE_DISTRICTS = [
  "Enfield",
  "Haringey",
  "Harrogate",
  "Kingston upon Thames",
  "Medway",
  "Merton",
  "Redbridge",
  "Sutton",
  "York",
];

/** The 32 London boroughs plus the City, as postcodes.io names them. */
export const LONDON_BOROUGHS = [
  "Barking and Dagenham", "Barnet", "Bexley", "Brent", "Bromley", "Camden", "City of London", "Croydon",
  "Ealing", "Enfield", "Greenwich", "Hackney", "Hammersmith and Fulham", "Haringey", "Harrow", "Havering",
  "Hillingdon", "Hounslow", "Islington", "Kensington and Chelsea", "Kingston upon Thames", "Lambeth",
  "Lewisham", "Merton", "Newham", "Redbridge", "Richmond upon Thames", "Southwark", "Sutton",
  "Tower Hamlets", "Waltham Forest", "Wandsworth", "Westminster",
];

/**
 * Place names that sit unambiguously in one council district. Used before (or
 * instead of) a postcodes.io lookup. Keep this small and certain.
 */
export const PLACE_ALIASES: Record<string, string> = {
  wallington: "Sutton",
  carshalton: "Sutton",
  cheam: "Sutton",
  wimbledon: "Merton",
  morden: "Merton",
  mitcham: "Merton",
  ilford: "Redbridge",
  wanstead: "Redbridge",
  "woodford green": "Redbridge",
  kingston: "Kingston upon Thames",
  "kingston-upon-thames": "Kingston upon Thames",
  surbiton: "Kingston upon Thames",
  "enfield town": "Enfield",
  edmonton: "Enfield",
  tottenham: "Haringey",
  "wood green": "Haringey",
};

export const URLS = {
  site: SITE,
  joinUs: `${SITE}/join-us/`,
  findALocalPro: `${SITE}/find-a-local-pro/`,
};
