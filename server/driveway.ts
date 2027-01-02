import type Anthropic from "@anthropic-ai/sdk";
import type { DrivewayPhoto, Seen } from "@shared/driveway";
import { isMeasured, type LotPicture, type MeasuredLot, type Point } from "@shared/lotLayout";
import { getLotLayout, getLotPhoto } from "./lotLayout";
import { addCost, noCost, readJson, usageCost, words } from "./newsSearch";
import { remember } from "./sharedCache";

const READER = () => process.env.PLAN_MODEL || process.env.REPORT_MODEL || "claude-sonnet-5";
type Client = Pick<Anthropic, "messages">;
/** A car needs about this much. Without it beside or in front of the building there is nothing to look for. */
const CAR_WIDE = 7.5, CAR_LONG = 18;
/** The photo only changes when the County flies again, and that changes the key. */
const KEEP_DAYS = 365;

export const roomForCar = (l: MeasuredLot) => !l.building || l.sides.some((s) => (s.exact ?? s.feet) >= CAR_WIDE) || (l.front ?? 0) >= CAR_LONG || (l.over ?? 0) >= 3;

/** A close crop of the lot and the street in front of it, north up, with the lot's corners in pixels. */
export function lotCrop(picture: LotPicture, depth: number): { box: number[]; corners: Point[]; street: string } {
  const [a, b, c, d, e, f] = picture.place, det = a * d - b * c, [w, s, east, n] = picture.box;
  // Feet in the drawing, back to a place in the photo one unit wide and tall.
  const unit = ([x, y]: Point): Point => [(d * (x - e) - c * (y - f)) / det, (a * (y - f) - b * (x - e)) / det];
  const xs = picture.lot.map((p) => p[0]), left = Math.min(...xs) - 14, right = Math.max(...xs) + 14, top = -((picture.curb ?? 16) + 14), bottom = depth + 14;
  const around = [[left, top], [right, top], [right, bottom], [left, bottom]].map((p) => unit(p as Point));
  const u = around.map((p) => p[0]), v = around.map((p) => p[1]), [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
  const box = [w + (east - w) * u0, n - (n - s) * v1, w + (east - w) * u1, n - (n - s) * v0].map((x) => Number(x.toFixed(7)));
  const corners = picture.lot.slice(0, -1).map((p) => { const [x, y] = unit(p); return [Math.round((100 * (x - u0)) / (u1 - u0)), Math.round((100 * (y - v0)) / (v1 - v0))] as Point; });
  const [nx, ny] = picture.north, up = -ny, over = nx;
  // The street is straight up in the drawing. North in the drawing says which way that is on the ground.
  const street = Math.abs(ny) >= Math.abs(nx) ? (up > 0 ? "north (top)" : "south (bottom)") : over > 0 ? "west (left)" : "east (right)";
  return { box, corners, street };
}

/** How wide the open strip on each side is, by the maps, so the reader knows where to look. It says nothing about what is there. */
export const stripsOn = (l: MeasuredLot) => l.building ? `Measured from maps, which can be a foot or two off, ${l.sides.map((s) => `about ${s.feet} ft is open between the building and the ${s.side.toLowerCase()} lot line`).join(" and ")}.` : "";

const SCENE = (corners: Point[], street: string, strips: string) => `This is a straight-down aerial photo of one Chicago lot and the edges of the lots beside it. North is up. The lot's corners, in percent across from the left and down from the top, are ${corners.map(([x, y]) => `(${x}, ${y})`).join(", ")}. The street is at the ${street} end; an alley, if there is one, is at the other end. ${strips}`;
const RULES = `Judge only what lies inside those corners and the strip between them and the street. Grass, a narrow front walk to the door, and a parking pad reached only from the alley are not a driveway. Pavement is usually pale gray or tan, and part of it can sit in a building's shadow. If trees, shadow or a leaning roof hide the part that matters, answer "unclear". Do not guess.
Reply with one JSON object and nothing else: {"seen":"one sentence on what is there","driveway":"yes"|"no"|"unclear","garage":"yes"|"no"|"unclear"}`;
/** Two different questions, so the second is not just the first one again. */
const LOOKS = [
  `Is there a driveway on this lot: a paved or gravel strip at least as wide as a car that runs from the street, across the sidewalk, onto the lot? Is there a separate garage or carport on the lot?`,
  `Start at the street and work toward the back of this lot. Describe each surface you cross on the left side, in the middle and on the right side: grass, walkway, pavement, roof, parked car. Then decide whether a car could drive in from the street and stand on this lot, which is a driveway, and whether any separate small building stands there that looks like a garage.`,
];

const seen = (x: unknown): Seen => (x === "yes" || x === "no" ? x : "unclear");
/** What both readings say. One doubt, or one disagreement, and the answer is that it is not clear. */
export const agreedLook = (a: any, b: any) => {
  const both = (k: "driveway" | "garage"): Seen => (seen(a?.[k]) === seen(b?.[k]) ? seen(a?.[k]) : "unclear");
  const maybe = [a, b].some((x) => seen(x?.driveway) === "yes") && [a, b].some((x) => x?.driveway === "unclear");
  return { driveway: both("driveway"), garage: both("garage"), ...(maybe && { maybe }) };
};

export async function readLotPhoto(client: Client, photo: string, corners: Point[], street: string, strips = "") {
  let cost = noCost();
  const answers = await Promise.all(LOOKS.map(async (question) => {
    const answer = await client.messages.create({
      model: READER(), max_tokens: 4000,
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: photo } },
        { type: "text", text: `${SCENE(corners, street, strips)}\n\n${question}\n\n${RULES}` },
      ] }],
      ...({ thinking: { type: "adaptive" }, output_config: { effort: "low" } } as any),
    });
    cost = addCost(cost, usageCost(answer.usage, 0));
    if (answer.stop_reason !== "end_turn") throw new Error(`the reader stopped early (${answer.stop_reason})`);
    return readJson(words(answer.content));
  }));
  return { ...agreedLook(answers[0], answers[1]), cost };
}

let client: Anthropic | null = null;
/** `claimed` is a listing that says there is one, which is worth a look even where the maps show no room. */
export async function getDriveway(address: string, pin: string, claimed = false): Promise<DrivewayPhoto> {
  const layout = await getLotLayout(address, pin);
  if (!isMeasured(layout) || !layout.picture?.year) return { status: "unmeasured" };
  if (!claimed && !roomForCar(layout)) return { status: "no-room" };
  if (!process.env.ANTHROPIC_API_KEY) return { status: "unavailable" };
  const year = layout.picture.year, { box, corners, street } = lotCrop(layout.picture, layout.lotDepth);
  return remember("driveway-1", [pin.replace(/\D/g, "").slice(0, 10), year], KEEP_DAYS, async (): Promise<DrivewayPhoto> => {
    client ??= new (await import("@anthropic-ai/sdk")).default({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 60_000 });
    const { cost, ...found } = await readLotPhoto(client, await getLotPhoto(year, box, true), corners, street, stripsOn(layout));
    const { dollarsFor } = await import("./newsReport");
    console.log(`[driveway] ${found.driveway}, garage ${found.garage}, about $${dollarsFor(READER(), cost).toFixed(3)}`);
    return { status: "read", year, ...found };
  });
}
