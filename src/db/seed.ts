import "dotenv/config";
import path from "node:path";
import type { Pool } from "pg";
import { closePool, getPool } from "./index";
import {
  addRequestNote,
  createReturnRequest,
  softDeleteReturnRequest,
  transitionReturnRequestStatus,
} from "@/lib/services/requests";
import type {
  ReturnReason,
  ReturnResolution,
  ReturnStatus,
} from "@/lib/validation/requests";

interface SeedSpec {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  orderNumber: string;
  itemName: string;
  quantity: number;
  reason: ReturnReason;
  targetStatus: ReturnStatus;
  resolution?: ReturnResolution;
  refundAmount?: number;
  daysAgo: number;
  notes?: string[];
  softDelete?: boolean;
}

const SEED_REQUESTS: SeedSpec[] = [
  // COMPLETED (12 requests)
  {
    customerName: "Aarav Mehta",
    customerEmail: "aarav.mehta@example.com",
    customerPhone: "+1 (415) 891-2204",
    orderNumber: "ORD-2026-4101",
    itemName: "Merino Wool Crewneck Sweater (Navy, M)",
    quantity: 1,
    reason: "SIZE_ISSUE",
    targetStatus: "COMPLETED",
    resolution: "REPLACEMENT",
    daysAgo: 84,
    notes: [
      "Customer requested exchange from Medium to Large.",
      "Replacement shipment dispatched via UPS Ground; original item received at warehouse.",
    ],
  },
  {
    customerName: "Elena Rostova",
    customerEmail: "elena.rostova@example.com",
    customerPhone: "+1 (312) 555-0192",
    orderNumber: "ORD-2026-4118",
    itemName: "Ceramic Pour-Over Kettle 800ml",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "COMPLETED",
    resolution: "REFUND",
    refundAmount: 78.5,
    daysAgo: 79,
    notes: [
      "Photo verified: spout chipped during transit.",
      "Full refund issued to original Visa ending in 4421.",
    ],
  },
  {
    customerName: "Marcus Vance",
    customerEmail: "marcus.vance@example.com",
    customerPhone: "+1 (646) 442-8910",
    orderNumber: "ORD-2026-4155",
    itemName: "Noise-Canceling Wireless Headphones",
    quantity: 1,
    reason: "NOT_AS_DESCRIBED",
    targetStatus: "COMPLETED",
    resolution: "STORE_CREDIT",
    daysAgo: 73,
    notes: [
      "Customer noted multipoint pairing spec differed from listing.",
      "Issued $189.00 store credit voucher; customer confirmed receipt.",
    ],
  },
  {
    customerName: "Priya Nair",
    customerEmail: "priya.nair@example.com",
    customerPhone: "+1 (206) 712-3349",
    orderNumber: "ORD-2026-4202",
    itemName: "Linen Relaxed Blazer (Sand, S)",
    quantity: 1,
    reason: "CHANGED_MIND",
    targetStatus: "COMPLETED",
    resolution: "REFUND",
    refundAmount: 142.0,
    daysAgo: 68,
    notes: ["Tags intact; passed QC inspection at return depot."],
  },
  {
    customerName: "Daniel Brooks",
    customerEmail: "daniel.brooks@example.com",
    customerPhone: "+1 (512) 904-1182",
    orderNumber: "ORD-2026-4240",
    itemName: "Cast Iron Skillet 12-inch",
    quantity: 1,
    reason: "WRONG_ITEM",
    targetStatus: "COMPLETED",
    resolution: "REPLACEMENT",
    daysAgo: 61,
    notes: [
      "Warehouse shipped 10-inch skillet instead of 12-inch.",
      "12-inch replacement delivered and confirmed.",
    ],
  },
  {
    customerName: "Hannah Kim",
    customerEmail: "hannah.kim@example.com",
    customerPhone: "+1 (404) 683-7721",
    orderNumber: "ORD-2026-4299",
    itemName: "Organic Cotton Sheet Set (Queen)",
    quantity: 2,
    reason: "NOT_AS_DESCRIBED",
    targetStatus: "COMPLETED",
    resolution: "REFUND",
    refundAmount: 218.0,
    daysAgo: 55,
    notes: ["Color tone looked warmer in studio photos; refund processed."],
  },
  {
    customerName: "Lucas Silva",
    customerEmail: "lucas.silva@example.com",
    customerPhone: "+1 (305) 774-9023",
    orderNumber: "ORD-2026-4351",
    itemName: "Trail Running Shoes (Slate, 10.5)",
    quantity: 1,
    reason: "SIZE_ISSUE",
    targetStatus: "COMPLETED",
    resolution: "REPLACEMENT",
    daysAgo: 48,
    notes: ["Swapped for size 11; carrier tracking marked delivered."],
  },
  {
    customerName: "Sophia Patel",
    customerEmail: "sophia.patel@example.com",
    customerPhone: "+1 (617) 338-4510",
    orderNumber: "ORD-2026-4410",
    itemName: "Minimalist Desk Lamp (Matte Black)",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "COMPLETED",
    resolution: "REFUND",
    refundAmount: 64.99,
    daysAgo: 42,
    notes: ["Dimmer switch arrived loose; refunded without requiring return."],
  },
  {
    customerName: "Owen Gallagher",
    customerEmail: "owen.gallagher@example.com",
    customerPhone: "+1 (720) 519-0041",
    orderNumber: "ORD-2026-4488",
    itemName: "Insulated Travel Tumbler 20oz",
    quantity: 3,
    reason: "WRONG_ITEM",
    targetStatus: "COMPLETED",
    resolution: "STORE_CREDIT",
    daysAgo: 35,
    notes: ["Received 12oz tumblers instead of 20oz; customer opted for credit."],
  },
  {
    customerName: "Nadia Al-Mansoor",
    customerEmail: "nadia.almansoor@example.com",
    customerPhone: "+1 (917) 882-6412",
    orderNumber: "ORD-2026-4520",
    itemName: "Cashmere Scarf (Oatmeal)",
    quantity: 1,
    reason: "CHANGED_MIND",
    targetStatus: "COMPLETED",
    resolution: "REFUND",
    refundAmount: 95.0,
    daysAgo: 28,
    notes: ["Returned within 14-day window in original gift box."],
  },
  {
    customerName: "Ethan Wright",
    customerEmail: "ethan.wright@example.com",
    customerPhone: "+1 (303) 412-9981",
    orderNumber: "ORD-2026-4590",
    itemName: "Mechanical Keycap Set (PBT Charcoal)",
    quantity: 1,
    reason: "NOT_AS_DESCRIBED",
    targetStatus: "COMPLETED",
    resolution: "REFUND",
    refundAmount: 54.0,
    daysAgo: 21,
  },
  {
    customerName: "Chloe Bennett",
    customerEmail: "chloe.bennett@example.com",
    customerPhone: "+1 (415) 602-7745",
    orderNumber: "ORD-2026-4642",
    itemName: "Leather Crossbody Tote (Cognac)",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "COMPLETED",
    resolution: "REPLACEMENT",
    daysAgo: 15,
    notes: [
      "Stitching frayed along shoulder strap.",
      "QC-inspected replacement shipped and signed for.",
    ],
  },

  // REJECTED (7 requests)
  {
    customerName: "Victor Alvarez",
    customerEmail: "victor.alvarez@example.com",
    customerPhone: "+1 (213) 409-3318",
    orderNumber: "ORD-2026-4129",
    itemName: "Waterproof Hiking Boots (Brown, 9)",
    quantity: 1,
    reason: "CHANGED_MIND",
    targetStatus: "REJECTED",
    daysAgo: 76,
    notes: [
      "Inspected returned photos: heavy mud wear on soles after 45 days.",
      "Outside 30-day unworn return policy; rejection notice sent with care voucher.",
    ],
  },
  {
    customerName: "Grace Chen",
    customerEmail: "grace.chen@example.com",
    customerPhone: "+1 (408) 771-2904",
    orderNumber: "ORD-2026-4265",
    itemName: "Custom Monogrammed Leather Wallet",
    quantity: 1,
    reason: "SIZE_ISSUE",
    targetStatus: "REJECTED",
    daysAgo: 58,
    notes: [
      "Personalized monogrammed items are final sale per store policy.",
    ],
  },
  {
    customerName: "Ryan O'Connor",
    customerEmail: "ryan.oconnor@example.com",
    customerPhone: "+1 (617) 924-5512",
    orderNumber: "ORD-2026-4388",
    itemName: "Espresso Grinder Pro",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "REJECTED",
    daysAgo: 44,
    notes: [
      "Burr damage caused by non-coffee foreign object; voided warranty claim.",
    ],
  },
  {
    customerName: "Mei-Ling Zhou",
    customerEmail: "meiling.zhou@example.com",
    customerPhone: "+1 (650) 318-8820",
    orderNumber: "ORD-2026-4471",
    itemName: "Silk Pillowcase Set (Pearl)",
    quantity: 2,
    reason: "NOT_AS_DESCRIBED",
    targetStatus: "REJECTED",
    daysAgo: 31,
    notes: ["Opened hygiene seal; ineligible for return."],
  },
  {
    customerName: "Noah Goldstein",
    customerEmail: "noah.goldstein@example.com",
    customerPhone: "+1 (212) 609-1455",
    orderNumber: "ORD-2026-4559",
    itemName: "Smart Fitness Watch Band (44mm)",
    quantity: 1,
    reason: "WRONG_ITEM",
    targetStatus: "REJECTED",
    daysAgo: 24,
    notes: [
      "Order confirmation matched 44mm band delivered; customer selected wrong size at checkout.",
    ],
  },
  {
    customerName: "Isabella Rossi",
    customerEmail: "isabella.rossi@example.com",
    customerPhone: "+1 (305) 918-2214",
    orderNumber: "ORD-2026-4610",
    itemName: "Stainless Chef Knife 8-inch",
    quantity: 1,
    reason: "CHANGED_MIND",
    targetStatus: "REJECTED",
    daysAgo: 18,
    notes: ["Return window expired 12 days prior to submission."],
  },
  {
    customerName: "Tariq Hassan",
    customerEmail: "tariq.hassan@example.com",
    customerPhone: "+1 (713) 442-0938",
    orderNumber: "ORD-2026-4702",
    itemName: "USB-C Thunderbolt Dock",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "REJECTED",
    daysAgo: 11,
    notes: [
      "Initial claim lacked order proof; closed out so customer can re-submit with corrected item info.",
    ],
  },

  // APPROVED (7 requests - awaiting warehouse completion / payout)
  {
    customerName: "Tariq Hassan",
    customerEmail: "tariq.hassan@example.com",
    customerPhone: "+1 (713) 442-0938",
    orderNumber: "ORD-2026-4702",
    itemName: "USB-C Thunderbolt Dock",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "APPROVED",
    resolution: "REFUND",
    refundAmount: 199.0,
    daysAgo: 9,
    notes: [
      "Re-submitted after earlier rejected claim with carrier damage photos attached.",
      "Approved for full refund once carrier scan confirms return pickup.",
    ],
  },
  {
    customerName: "Clara Lindqvist",
    customerEmail: "clara.lindqvist@example.com",
    customerPhone: "+1 (206) 890-4411",
    orderNumber: "ORD-2026-4733",
    itemName: "Wool Felt Slippers (Charcoal, 8)",
    quantity: 1,
    reason: "SIZE_ISSUE",
    targetStatus: "APPROVED",
    resolution: "REPLACEMENT",
    daysAgo: 8,
    notes: ["Prepaid return label emailed; size 9 reserved in fulfillment."],
  },
  {
    customerName: "Jordan Taylor",
    customerEmail: "jordan.taylor@example.com",
    customerPhone: "+1 (512) 334-7821",
    orderNumber: "ORD-2026-4755",
    itemName: "Standing Desk Cable Tray",
    quantity: 2,
    reason: "WRONG_ITEM",
    targetStatus: "APPROVED",
    resolution: "STORE_CREDIT",
    daysAgo: 7,
    notes: ["Customer preferred store credit to apply toward monitor arm."],
  },
  {
    customerName: "Amara Okafor",
    customerEmail: "amara.okafor@example.com",
    customerPhone: "+1 (404) 912-6630",
    orderNumber: "ORD-2026-4791",
    itemName: "Weighted Linen Throw Blanket",
    quantity: 1,
    reason: "NOT_AS_DESCRIBED",
    targetStatus: "APPROVED",
    resolution: "REFUND",
    refundAmount: 128.75,
    daysAgo: 6,
    notes: ["Approved refund pending return parcel arrival."],
  },
  {
    customerName: "Sebastian Weber",
    customerEmail: "sebastian.weber@example.com",
    customerPhone: "+1 (312) 845-2190",
    orderNumber: "ORD-2026-4812",
    itemName: "Polarized Aviator Sunglasses",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "APPROVED",
    resolution: "REPLACEMENT",
    daysAgo: 5,
  },
  {
    customerName: "Nora Fitzsimmons",
    customerEmail: "nora.fitzsimmons@example.com",
    customerPhone: "+1 (646) 719-3302",
    orderNumber: "ORD-2026-4834",
    itemName: "Bamboo Bath Caddy",
    quantity: 1,
    reason: "CHANGED_MIND",
    targetStatus: "APPROVED",
    resolution: "REFUND",
    refundAmount: 46.0,
    daysAgo: 4,
    notes: ["Return tracking active; awaiting delivery scan."],
  },
  {
    customerName: "Dev Patel",
    customerEmail: "dev.patel@example.com",
    customerPhone: "+1 (415) 990-1823",
    orderNumber: "ORD-2026-4850",
    itemName: "Ergonomic Vertical Mouse",
    quantity: 1,
    reason: "NOT_AS_DESCRIBED",
    targetStatus: "APPROVED",
    resolution: "STORE_CREDIT",
    daysAgo: 3,
  },

  // IN_REVIEW (8 requests)
  {
    customerName: "Camille Laurent",
    customerEmail: "camille.laurent@example.com",
    customerPhone: "+1 (917) 340-8812",
    orderNumber: "ORD-2026-4861",
    itemName: "French Press Coffee Maker 1L",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "IN_REVIEW",
    daysAgo: 5,
    notes: ["Requested photo of shattered carafe and outer shipping box."],
  },
  {
    customerName: "Liam Murphy",
    customerEmail: "liam.murphy@example.com",
    customerPhone: "+1 (617) 502-1944",
    orderNumber: "ORD-2026-4874",
    itemName: "Selvedge Denim Jacket (Indigo, L)",
    quantity: 1,
    reason: "SIZE_ISSUE",
    targetStatus: "IN_REVIEW",
    daysAgo: 4,
    notes: ["Checking XL inventory availability before approving replacement."],
  },
  {
    customerName: "Zoe Kravitz-Cole",
    customerEmail: "zoe.cole@example.com",
    customerPhone: "+1 (323) 781-0094",
    orderNumber: "ORD-2026-4889",
    itemName: "Studio Monitor Stand Pair",
    quantity: 2,
    reason: "WRONG_ITEM",
    targetStatus: "IN_REVIEW",
    daysAgo: 4,
    notes: ["Verifying warehouse pick log for SKU mismatch."],
  },
  {
    customerName: "Kieran Walsh",
    customerEmail: "kieran.walsh@example.com",
    customerPhone: "+1 (503) 619-4402",
    orderNumber: "ORD-2026-4903",
    itemName: "Waterproof Weekender Duffel",
    quantity: 1,
    reason: "NOT_AS_DESCRIBED",
    targetStatus: "IN_REVIEW",
    daysAgo: 3,
  },
  {
    customerName: "Sana Takahashi",
    customerEmail: "sana.takahashi@example.com",
    customerPhone: "+1 (206) 441-7753",
    orderNumber: "ORD-2026-4918",
    itemName: "Matcha Whisk & Ceramic Bowl Set",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "IN_REVIEW",
    daysAgo: 3,
    notes: ["Customer confirmed bamboo whisk tines arrived bent."],
  },
  {
    customerName: "Mateo Morales",
    customerEmail: "mateo.morales@example.com",
    customerPhone: "+1 (305) 662-1190",
    orderNumber: "ORD-2026-4929",
    itemName: "Canvas Low-Top Sneakers (White, 10)",
    quantity: 1,
    reason: "CHANGED_MIND",
    targetStatus: "IN_REVIEW",
    daysAgo: 2,
  },
  {
    customerName: "Freya Lindholm",
    customerEmail: "freya.lindholm@example.com",
    customerPhone: "+1 (612) 884-3019",
    orderNumber: "ORD-2026-4940",
    itemName: "Smart Air Quality Monitor",
    quantity: 1,
    reason: "NOT_AS_DESCRIBED",
    targetStatus: "IN_REVIEW",
    daysAgo: 2,
    notes: ["Escalated to hardware specialist to verify CO2 calibration reading."],
  },
  {
    customerName: "Benjamin Adler",
    customerEmail: "benjamin.adler@example.com",
    customerPhone: "+1 (415) 733-9021",
    orderNumber: "ORD-2026-4952",
    itemName: "Stainless Insulated Carafe",
    quantity: 1,
    reason: "WRONG_ITEM",
    targetStatus: "IN_REVIEW",
    daysAgo: 1,
  },

  // OPEN (8 requests)
  {
    customerName: "Olivia Harper",
    customerEmail: "olivia.harper@example.com",
    customerPhone: "+1 (212) 784-9901",
    orderNumber: "ORD-2026-4965",
    itemName: "Pleated Midi Skirt (Espresso, M)",
    quantity: 1,
    reason: "SIZE_ISSUE",
    targetStatus: "OPEN",
    daysAgo: 2,
    notes: ["Submitted via customer support email; awaiting initial agent triage."],
  },
  {
    customerName: "Gabriel Santos",
    customerEmail: "gabriel.santos@example.com",
    customerPhone: "+1 (415) 809-1234",
    orderNumber: "ORD-2026-4971",
    itemName: "Mechanical Espresso Scale",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "OPEN",
    daysAgo: 1,
  },
  {
    customerName: "Ananya Iyer",
    customerEmail: "ananya.iyer@example.com",
    customerPhone: "+1 (408) 992-4410",
    orderNumber: "ORD-2026-4978",
    itemName: "Linen Button-Down Shirt (Sky, S)",
    quantity: 2,
    reason: "WRONG_ITEM",
    targetStatus: "OPEN",
    daysAgo: 1,
  },
  {
    customerName: "Samuel Boateng",
    customerEmail: "samuel.boateng@example.com",
    customerPhone: "+1 (646) 318-5509",
    orderNumber: "ORD-2026-4982",
    itemName: "Aluminum Laptop Riser",
    quantity: 1,
    reason: "CHANGED_MIND",
    targetStatus: "OPEN",
    daysAgo: 1,
  },
  {
    customerName: "Maya Kowalski",
    customerEmail: "maya.kowalski@example.com",
    customerPhone: "+1 (312) 449-8823",
    orderNumber: "ORD-2026-4989",
    itemName: "Ceramic Dinnerware 4-Piece Set",
    quantity: 1,
    reason: "DAMAGED",
    targetStatus: "OPEN",
    daysAgo: 0,
    notes: ["Customer reports hairline crack on one dinner plate."],
  },
  {
    customerName: "Julian Vance",
    customerEmail: "julian.vance@example.com",
    customerPhone: "+1 (512) 640-7718",
    orderNumber: "ORD-2026-4994",
    itemName: "Compact Travel Tripod",
    quantity: 1,
    reason: "NOT_AS_DESCRIBED",
    targetStatus: "OPEN",
    daysAgo: 0,
  },
  {
    customerName: "Elena Novak",
    customerEmail: "elena.novak@example.com",
    customerPhone: "+1 (206) 512-3390",
    orderNumber: "ORD-2026-4997",
    itemName: "Merino Beanie (Forest Green)",
    quantity: 1,
    reason: "CHANGED_MIND",
    targetStatus: "OPEN",
    daysAgo: 0,
  },
  {
    customerName: "Caleb Foster",
    customerEmail: "caleb.foster@example.com",
    customerPhone: "+1 (720) 991-4052",
    orderNumber: "ORD-2026-5001",
    itemName: "Corduroy Overshirt (Rust, L)",
    quantity: 1,
    reason: "SIZE_ISSUE",
    targetStatus: "OPEN",
    daysAgo: 0,
  },

  // SOFT-DELETED RECORDS (3 records: 2 OPEN, 1 REJECTED, demonstrating Rule 5)
  {
    customerName: "Test Duplicate Cleanup",
    customerEmail: "olivia.harper@example.com",
    customerPhone: "+1 (212) 784-9901",
    orderNumber: "ORD-2026-4965",
    itemName: "Pleated Midi Skirt (Espresso, M)",
    quantity: 1,
    reason: "SIZE_ISSUE",
    targetStatus: "OPEN",
    daysAgo: 3,
    notes: ["Removed from desk due to agent entry typo; re-entered properly."],
    softDelete: true,
  },
  {
    customerName: "Harper Quinn",
    customerEmail: "harper.quinn@example.com",
    customerPhone: "+1 (415) 310-8842",
    orderNumber: "ORD-2026-4190",
    itemName: "Canvas Apron (Olive)",
    quantity: 1,
    reason: "CHANGED_MIND",
    targetStatus: "REJECTED",
    daysAgo: 64,
    notes: ["Archived off active desk after customer confirmed keeping item."],
    softDelete: true,
  },
  {
    customerName: "Dylan Park",
    customerEmail: "dylan.park@example.com",
    customerPhone: "+1 (310) 492-1177",
    orderNumber: "ORD-2026-4805",
    itemName: "Glass Food Storage Containers",
    quantity: 1,
    reason: "WRONG_ITEM",
    targetStatus: "OPEN",
    daysAgo: 10,
    notes: ["Customer cancelled return request before review started."],
    softDelete: true,
  },
];

function daysAgoDate(daysAgo: number, offsetHours = 0): Date {
  const now = new Date();
  const d = new Date(
    now.getTime() - daysAgo * 24 * 60 * 60 * 1000 + offsetHours * 60 * 60 * 1000
  );
  return d;
}

export async function seedDatabase(options?: {
  pool?: Pool;
  reset?: boolean;
}): Promise<{ createdCount: number; skipped: boolean }> {
  const pool = options?.pool ?? getPool();
  const reset = options?.reset ?? false;

  if (reset) {
    await pool.query(`
      TRUNCATE TABLE request_events, request_notes, return_requests, agents RESTART IDENTITY CASCADE;
      ALTER SEQUENCE return_reference_seq RESTART WITH 1;
    `);
  } else {
    const { rows } = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM return_requests"
    );
    if ((rows[0]?.count ?? 0) > 0) {
      return { createdCount: 0, skipped: true };
    }
  }

  // Ensure default agent exists first
  const agentCheck = await pool.query<{ id: string }>(
    "SELECT id FROM agents ORDER BY created_at ASC LIMIT 1"
  );
  if (agentCheck.rows.length === 0) {
    await pool.query(
      `INSERT INTO agents (name, email, role)
       VALUES ($1, $2, $3)`,
      ["Maya Lin", "maya.lin@returndesk.io", "Returns Desk Lead"]
    );
  }

  // Insert in chronological order (oldest first) so RD-2026-00001..N align naturally with time
  const chronological = [...SEED_REQUESTS].sort(
    (a, b) => b.daysAgo - a.daysAgo
  );

  let createdCount = 0;

  for (const spec of chronological) {
    const createdAt = daysAgoDate(spec.daysAgo, 0);
    const created = await createReturnRequest(
      {
        customerName: spec.customerName,
        customerEmail: spec.customerEmail,
        customerPhone: spec.customerPhone,
        orderNumber: spec.orderNumber,
        itemName: spec.itemName,
        quantity: spec.quantity,
        reason: spec.reason,
      },
      { pool, createdAt }
    );

    let stepOffsetHours = 4;

    if (spec.targetStatus !== "OPEN") {
      await transitionReturnRequestStatus(
        created.id,
        { to: "IN_REVIEW" },
        { pool, timestamp: daysAgoDate(spec.daysAgo, stepOffsetHours) }
      );
      stepOffsetHours += 8;
    }

    if (spec.targetStatus === "REJECTED") {
      await transitionReturnRequestStatus(
        created.id,
        { to: "REJECTED" },
        { pool, timestamp: daysAgoDate(spec.daysAgo, stepOffsetHours) }
      );
      stepOffsetHours += 4;
    } else if (
      spec.targetStatus === "APPROVED" ||
      spec.targetStatus === "COMPLETED"
    ) {
      await transitionReturnRequestStatus(
        created.id,
        {
          to: "APPROVED",
          resolution: spec.resolution,
          ...(spec.resolution === "REFUND"
            ? { refundAmount: spec.refundAmount }
            : {}),
        },
        { pool, timestamp: daysAgoDate(spec.daysAgo, stepOffsetHours) }
      );
      stepOffsetHours += 12;

      if (spec.targetStatus === "COMPLETED") {
        await transitionReturnRequestStatus(
          created.id,
          { to: "COMPLETED" },
          { pool, timestamp: daysAgoDate(spec.daysAgo, stepOffsetHours) }
        );
        stepOffsetHours += 6;
      }
    }

    if (spec.notes) {
      for (let i = 0; i < spec.notes.length; i++) {
        await addRequestNote(
          created.id,
          { body: spec.notes[i] },
          {
            pool,
            createdAt: daysAgoDate(spec.daysAgo, stepOffsetHours + i * 2),
          }
        );
      }
    }

    if (spec.softDelete) {
      await softDeleteReturnRequest(created.id, {
        pool,
        timestamp: daysAgoDate(spec.daysAgo, stepOffsetHours + 5),
      });
    }

    createdCount += 1;
  }

  return { createdCount, skipped: false };
}

const isCli =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isCli) {
  const shouldReset =
    process.argv.includes("--reset") || process.env.SEED_RESET === "true";

  seedDatabase({ reset: shouldReset })
    .then(async (res) => {
      if (res.skipped) {
        console.log(
          "Database already contains return requests. Skipping seed (pass --reset to wipe and re-seed)."
        );
      } else {
        console.log(
          `Seeded ${res.createdCount} return requests through the service layer.`
        );
      }
      await closePool();
    })
    .catch(async (err) => {
      console.error("Seed failed:", err);
      await closePool();
      process.exit(1);
    });
}
