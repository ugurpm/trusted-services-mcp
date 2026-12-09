import { PAGE_DISTRICTS, TRADES } from "./catalog.js";
import { DataSource, Listing, Trade, slugify } from "./types.js";

/**
 * SAMPLE DATA ONLY, for local development and tests. Trades are the real
 * catalogue; spot states and listings below are made up and do not reflect
 * the live site.
 */
const TAKEN = new Set(["electrician|enfield", "handyman|merton", "drainage-specialist|sutton"]);

const SAMPLE_LISTINGS: Listing[] = [
  {
    businessName: "Example Electrical Ltd (sample)",
    trade: "electrician",
    district: "Enfield",
    pageUrl: "https://trusted-services.co.uk/electrician-services/enfield/",
    status: "active",
    approved: true,
  },
  {
    businessName: "Example Drains (sample)",
    trade: "drainage-specialist",
    district: "Sutton",
    areaName: "Wallington",
    pageUrl: "https://trusted-services.co.uk/drain-specialist-services/wallington/",
    status: "active",
    approved: true,
  },
  {
    businessName: "Example Handyman (sample)",
    trade: "handyman",
    district: "Merton",
    pageUrl: "https://trusted-services.co.uk/handyman-services/merton/",
    status: "active",
    approved: true,
  },
  // Never listed: waiting for review.
  {
    businessName: "Pending Sparks (sample)",
    trade: "electrician",
    district: "Merton",
    pageUrl: "https://trusted-services.co.uk/electrician-services/merton/",
    status: "pending",
    approved: false,
  },
  // Never listed: active flag but not approved.
  {
    businessName: "Unapproved Handyman (sample)",
    trade: "handyman",
    district: "Enfield",
    pageUrl: "https://trusted-services.co.uk/handyman-services/enfield/",
    status: "active",
    approved: false,
  },
  // Never listed: approved but suspended.
  {
    businessName: "Suspended Drains (sample)",
    trade: "drainage-specialist",
    district: "Sutton",
    pageUrl: "https://trusted-services.co.uk/drain-specialist-services/sutton/",
    status: "suspended",
    approved: true,
  },
];

export class FixtureDataSource implements DataSource {
  async listTrades() {
    return TRADES;
  }

  async listAreas() {
    return PAGE_DISTRICTS;
  }

  async isSpotTaken(trade: Trade, district: string) {
    return TAKEN.has(`${trade.slug}|${slugify(district)}`);
  }

  async listListings() {
    return SAMPLE_LISTINGS;
  }
}
