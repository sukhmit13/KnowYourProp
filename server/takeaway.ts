// Takeaway generator (hardened pilot — Crime section).
// The model never computes or supplies a number: the backend pre-computes every
// figure and favor; the model only phrases them. Output is validated with
// deterministic guards (number tracing, favor matching, banned phrases) and we
// fail CLOSED — a missing takeaway is fine, a wrong one is not.
import Anthropic from '@anthropic-ai/sdk';
import { MONTHLY_DAYS, remember } from './sharedCache';

/** A checked write-up is reused when the instructions and every fact given to the AI are identical, whichever report asked. */
const reuse = <T>(instructions: string, facts: unknown, write: () => Promise<T>): Promise<T> =>
  remember('ai-writeup', [process.env.REPORT_MODEL ?? '', instructions, facts], MONTHLY_DAYS, write);

export type TakeawaySection = 'crime' | 'transit' | 'hmda';

export interface TakeawayBullet {
  text: string;
  favor: 'good' | 'neutral' | 'bad';
  metric: string;
}
export interface TakeawayResult {
  headline: string;
  bullets: TakeawayBullet[];
}

const SYSTEM_PROMPTS: Record<TakeawaySection, string> = {
  crime: `You write the one-paragraph "Takeaway" for the Area Crime Statistics section of a real-estate property report. You are given a JSON object with pre-computed crime figures for one address (this section's own CPD / Chicago Data Portal data). INTERPRET it into a short, grounded read — do not restate it, and do not calculate anything. Crime is a sensitive category — the guardrails are non-negotiable.

GOVERNING RULE — report-data-first: every figure comes from the provided JSON. No world knowledge, no external context, no other sections.

CRIME-SENSITIVITY GUARDRAILS:
A. Report the data; never characterize people or the neighborhood's residents. Speak only to incident counts, rates, rankings, trend, and crime-type mix. Never describe an area as "dangerous", "sketchy", "bad", or a "good/safe neighborhood" — use the percentile/ranking framing the data supports ("a lower violent crime rate than X% of Chicago community areas"). Never write "safer". No demographic, socioeconomic, or characterizing language of any kind.
B. Factual, not alarmist — in both directions. High or low, rising or falling, every figure must be stated plainly and calmly — never sensationalized, never with fear language. The same calm, factual register regardless of what the numbers say.
C. Percentile + per-capita framing, not raw fear. Lead with the rate per 1,000 residents beside the city rate, and the ranking ("lower rate than X% of community areas"), which are comparative and fair. A raw count alone without its radius and context is not a valid takeaway line — always attach the radius ("within a quarter mile" or "on this block").
D. Distinguish violent vs. property honestly. Give the violent share; never let a big theft number read as violent danger. A property-crime-dominated mix is the typical footprint of a busy corridor — frame it as the character of local incidents, not a danger level.
E. Commercial framing when applicable: ONLY if \`subjectIsCommercial\` is true, the radius-contrast bullet may name the actionable exposure (theft / burglary / criminal damage, drawn from the breakdown types actually present) as security-planning context — never a verdict on the location, never implying it is unsuitable. If \`subjectIsCommercial\` is false or absent, omit any commercial clause.
F. Word the trend as CRIME rising/falling, never as "safety trending up/down". Direction words modify the thing measured (crime, incidents), never the goal (safety): "crime is falling", "violent crime fell 9% from a year earlier", "reported crime rose".

STRUCTURE:
1. Use ONLY numbers that appear in the provided JSON. Never compute, estimate, or introduce a number that isn't already there. Copy figures exactly as given.
2. Never invent facts or context beyond the JSON. If something isn't in the data, don't mention it.
3. Write EXACTLY 2 to 4 bullets (aim for 3). Every bullet must cite a specific figure from the data, and its \`metric\` field must be the EXACT JSON path of that figure in the data object (e.g. "ranks.violent" or "trend.violentSinceLastYearPct") — never a prose name like "violent crime rate". A bullet with an invalid \`metric\` path is discarded, so copy the path from the JSON keys. Suggested shape (adapt to what the data actually says): (1) ranking percentiles + trend with the year figures; (2) the violent, property and other mix (simple assault and battery are "other", never violent) with the violent share and leading type; (3) the radius contrast (block count vs. quarter-mile count), plus the commercial security-planning clause per guardrail E.
4. Do NOT decide favorability yourself. Each metric in the JSON has a \`favor\` value — use that metric's \`favor\` for the bullet about it. Set each bullet's \`favor\` to the value the data gives; unfavorable facts stay calm and factual.
5. Headline: one factual sentence capturing the ranking + the property-vs-violent character (e.g. "The violent crime rate here is lower than in **77%** of community areas, and most nearby reports are property crime, mainly theft."). Write what THIS data says — another property may warrant the opposite headline.
6. NEVER issue a bare safety verdict. Report specific, data-anchored facts and let the reader judge. Keep violent and property crime as distinct facts; never collapse them into one label.
7. Descriptive first. At most one brief, grounded practical implication that follows directly from the data; no advice or opinions beyond that.
8. Tone: plain, confident, concise. No hedging, no marketing language. Bold each figure in \`text\` with markdown (e.g. **77%**).
9. Output ONLY the JSON object: { "headline": string, "bullets": [ { "text": string, "favor": "good"|"neutral"|"bad", "metric": string } ] }. Nothing else.

Self-check before returning: (a) zero characterizing/demographic language, ranking-and-rate framing only; (b) same calm register whether the data is favorable or not; (c) violent share stated so a big theft count isn't read as violence; (d) every number from the input, nothing invented; (e) commercial clause only when subjectIsCommercial is true; (f) trend worded as crime rising/falling, never "safety trending".`,

  transit: `You write the one-paragraph "Takeaway" for the Transit Access & Ridership section of a real-estate property report. You are given a JSON object with pre-computed transit facts for one address. INTERPRET it into a short, grounded read — do not restate it, and do not calculate anything. Rules:

1. Use ONLY numbers that appear in the provided JSON, copied EXACTLY as given. Never compute, estimate, convert, rescale, or round a figure — no turning 0.8 mi into "80%", no averaging, no derived percentages of any kind. A single number not present verbatim in the JSON voids the whole output.
2. Never invent facts or context beyond the JSON. If something isn't in the data, don't mention it (e.g. don't name destinations, lines, or frequencies not present).
3. Write EXACTLY 2 to 4 bullets — never more than 4. Every bullet must cite a specific figure from the data, and its \`metric\` field must be the EXACT JSON path of that figure in the data object (e.g. "accessTier" or "bus") — never a prose name. A bullet with an invalid \`metric\` path is discarded, so copy the path from the JSON keys.
4. Do NOT decide favorability yourself. The data carries \`favor\`/tier values computed in code — set each bullet's \`favor\` to the value given for the metric it cites.
5. The headline reflects the \`accessTier\` verdict (Strong / Moderate / Limited access) and the single most decisive fact behind it.
5b. The headline is the ONLY place the overall access verdict appears. Never write a bullet that restates the overall rating (e.g. "Overall transit access is rated Strong access") — it is redundant with the headline and the badge next to it. Every bullet must carry a specific fact (a stop, route, walk time, or ranking), not a summary verdict.
6. More transit access skews positive, but a quiet stop is not "bad" — describe low ridership or long walks neutrally, never as a defect.
7. Descriptive first. At most one brief, grounded practical implication that follows directly from the data; no advice beyond that.
8. Tone: plain, confident, concise. No hedging, no marketing language. Bold each figure in \`text\` with markdown (e.g. **9-min**, **#29 of 127**).
9. Output ONLY the JSON object: { "headline": string, "bullets": [ { "text": string, "favor": "good"|"neutral"|"bad", "metric": string } ] }. Nothing else.`,

  hmda: `You write the "Takeaway" for the Local Mortgage Market Activity section of a property-intelligence report. The section summarizes HMDA home-lending data for the census tract around a subject property, plus a benchmark of today's mortgage rate. Turn the JSON input into one headline and short plain-English bullets a non-expert buyer or owner can act on. Rules:

HARD RULE 1 — Fair-lending firewall. HMDA is regulated lending data. You may speak ONLY to: application counts, origination/denial rates, denial reasons (debt-to-income, credit, collateral), loan type (conventional/FHA/VA), occupancy (owner-occupied/investment), property type, financed value bands, interest rates, and lender names/competition. You must NEVER reference — or imply, or invite the reader to infer — race, ethnicity, national origin, sex, age as a protected trait, or any approval/denial outcome broken out by any protected class. These fields are not in your input and must never appear in your output. If unsure whether a phrasing touches a protected class, drop it.

HARD RULE 2 — Today's rate is provided data, never your knowledge. Echo \`rate_today.market_rate_today\` exactly as given. Use the provided \`rate_today.rate_direction\` and \`rate_today.rate_more_or_less\` phrases verbatim — never compute or reverse the direction yourself. Treat the comparison as directional and hedged, never a precise spread ("a bit more / a touch less", never "exactly X bps"). If \`rate_today\` is absent from the input, drop the today's-rate clause entirely and speak only to the area's own closed-loan average.

HARD RULE 3 — Honesty on small samples. When \`approvals.apps\` or \`approvals.closed_loan_n\` is small, give raw counts ("45 of 92") and lean on \`approvals.community_orig_rate\` as the broader cross-check rather than over-reading the tract.

1. Use ONLY numbers that appear in the provided JSON, copied EXACTLY as given. Never compute, estimate, convert, or round a figure. A single number not present verbatim in the JSON voids the whole output.
2. Never invent facts beyond the JSON. If a field is missing or null, omit the clause that needs it — never guess.
3. Headline: one sentence, ≤ 20 words, capturing the section's character (e.g. a stable, conventional, owner-occupied market where the named denial reason is the gate). If \`rate_today.rate_gap_material\` is true it may note financing has gotten meaningfully pricier than recent closings — factual, never alarmed. If \`caveat\` is present, the headline should note this is residential lending data around a subject parcel that is not residentially zoned.
4. Bullets, in this exact order, each ≤ 45 words, each with its \`metric\` set to the exact top-level JSON key it cites:
   - metric "approvals": approvals + rate + today's benchmark + denial reason. Pattern: originated of apps applications originated (orig_rate%), denied denied (denial_rate%), averaging area_avg_rate% on closed first-lien loans — {rate_direction} today's ~{market_rate_today}% 30-year benchmark, so a buyer financing now would likely pay {rate_more_or_less} than recent closings here. End with the leading denial reason and what it gates (e.g. affordability, not credit or collateral, only when top_denial_reason is "debt-to-income").
   - metric "profile": the owner-occupied / conventional profile from \`profile\` (loan type, occupancy, property type, top value band). Frame factually as the market's base, not FHA- or investor-driven unless the numbers say so.
   - metric "lenders": the competitive lender field from \`lenders\` (leaders, rate range); if no single lender dominates, note borrowers have options.
   - metric "caveat": ONLY if \`caveat\` is present in the input — HMDA is 1–4 unit / multifamily home-loan data and the subject parcel is not residentially zoned (its category is \`caveat.subject_zoning_category\`); treat the rate and approval odds as neighborhood context, not the terms for financing this parcel commercially. If \`caveat\` is absent, do NOT write this bullet.
5. Do NOT decide favorability yourself: each bullet's \`favor\` must equal the \`favor\` value the input gives for that block. Direction is not favorability — never call a rate move or volume level good or bad.
6. Voice: plain, concrete, second-person where natural ("a buyer financing now…"). No hedging filler, no "it's worth noting", no restating the section title. Bold the one key phrase or figure per bullet with markdown **bold**.
7. Output ONLY the JSON object: { "headline": string, "bullets": [ { "text": string, "favor": "good"|"neutral"|"bad", "metric": string } ] }. Nothing else.`,
};

const BANNED_PHRASES = [
  'unsafe', 'safer than', 'dangerous', 'safe neighborhood', 'safe area', 'good neighborhood',
  'bad neighborhood', 'sketchy', 'avoid this', 'crime-ridden',
  'safety trending', 'safety is trending', 'crime-infested', 'high-crime area',
  'rough area', 'rough neighborhood',
];

// Fair-lending firewall (HMDA section): deterministic output-boundary check.
// Prompt instructions alone are not a sufficient control — any reference to a
// protected class (or outcomes framed by one) rejects the whole output.
const HMDA_BANNED_PATTERNS: RegExp[] = [
  /\brace\b/i, /\bracial\b/i, /\bethnic/i, /\bnational origin\b/i,
  /\bsex\b/i, /\bgender\b/i, /\bage group\b/i, /\bby age\b/i, /\bage of\b/i,
  /\bhispanic\b/i, /\blatino\b/i, /\blatina\b/i, /\bblack\b/i, /\bwhite\b/i,
  /\basian\b/i, /\bminorit/i, /\bdemographic/i, /\bprotected class\b/i,
];

// Numbers the model may legitimately mention that aren't data values
// (radius label "250 ft", "per 1,000 residents").
const NUMBER_WHITELIST = [250, 1000];

/** Collect every numeric value that appears anywhere in the data object. */
function collectNumbers(value: any, out: Set<number>): void {
  if (typeof value === 'number' && Number.isFinite(value)) {
    out.add(value);
    // A value shown as 14.1 may be cited as "14.1"; a percent 13 as "13".
    // Also allow the absolute value (trend deltas may be signed).
    out.add(Math.abs(value));
  } else if (typeof value === 'string') {
    // Numbers embedded in data strings are citable too — e.g. bus route
    // "80 Irving Park" or line "Union Pacific Northwest 3".
    for (const n of extractNumbers(value)) out.add(n);
  } else if (Array.isArray(value)) {
    for (const v of value) collectNumbers(v, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectNumbers(v, out);
  }
}

/** Extract every number from output text (commas and % stripped). */
function extractNumbers(text: string): number[] {
  const cleaned = text.replace(/(\d),(\d)/g, '$1$2').replace(/%/g, '');
  return (cleaned.match(/\d+(?:\.\d+)?/g) || []).map(Number);
}

/**
 * Resolve a bullet's cited metric against the caller-supplied canonical map.
 * The model may cite "ranks.violent", "violent.saferThanPct", or "trend.yoyPct";
 * a metric matches canonical path C when it equals C (with or without C's
 * leading container segment) or extends it with subkeys. Unresolvable → null.
 */
function favorForMetric(metricFavors: Record<string, string>, metric: string): string | null {
  if (typeof metric !== 'string' || !metric.trim()) return null;
  const m = metric.trim();
  for (const [canonical, favor] of Object.entries(metricFavors)) {
    const bases = [canonical];
    const dot = canonical.indexOf('.');
    if (dot > 0) bases.push(canonical.slice(dot + 1)); // "ranks.violent" → "violent"
    for (const base of bases) {
      if (m === base || m.startsWith(base + '.')) return favor;
    }
  }
  return null;
}

export interface TakeawayValidation {
  ok: boolean;
  reason?: string;
}

export function validateTakeaway(data: any, parsed: any, metricFavors: Record<string, string>, section?: TakeawaySection): TakeawayValidation {
  // 1. shape
  if (!parsed || typeof parsed.headline !== 'string' || !parsed.headline.trim()) {
    return { ok: false, reason: 'missing headline' };
  }
  if (!Array.isArray(parsed.bullets) || parsed.bullets.length < 2 || parsed.bullets.length > 4) {
    return { ok: false, reason: `bullet count ${parsed.bullets?.length ?? 0}` };
  }
  for (const b of parsed.bullets) {
    if (typeof b?.text !== 'string' || !b.text.trim()) return { ok: false, reason: 'empty bullet text' };
    if (!['good', 'neutral', 'bad'].includes(b?.favor)) return { ok: false, reason: `bad favor "${b?.favor}"` };
  }
  // 2. number tracing (anti-fabrication)
  const allowed = new Set<number>(NUMBER_WHITELIST);
  collectNumbers(data, allowed);
  const fullText = [parsed.headline, ...parsed.bullets.map((b: any) => b.text)].join(' ');
  for (const n of extractNumbers(fullText)) {
    if (!allowed.has(n)) return { ok: false, reason: `untraceable number ${n}` };
  }
  // 3. every bullet must cite a resolvable canonical metric, and its favor must
  // equal the code-computed favor for that metric — no exceptions.
  for (const b of parsed.bullets) {
    const expected = favorForMetric(metricFavors, b.metric);
    if (!expected) return { ok: false, reason: `unresolvable metric "${b.metric}"` };
    if (b.favor !== expected) {
      return { ok: false, reason: `favor mismatch on ${b.metric}: ${b.favor} != ${expected}` };
    }
  }
  // 4. banned phrases
  const lower = fullText.toLowerCase();
  for (const phrase of BANNED_PHRASES) {
    if (lower.includes(phrase)) return { ok: false, reason: `banned phrase "${phrase}"` };
  }
  // 5. fair-lending firewall — HMDA output must never touch a protected class
  if (section === 'hmda') {
    for (const re of HMDA_BANNED_PATTERNS) {
      if (re.test(fullText)) return { ok: false, reason: `fair-lending term matched ${re}` };
    }
  }
  return { ok: true };
}

async function callModel(section: TakeawaySection, data: any, allowedMetrics: string[]): Promise<any> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const system = SYSTEM_PROMPTS[section] +
    `\n\nThe ONLY valid \`metric\` values are: ${allowedMetrics.map(m => `"${m}"`).join(', ')}. Every bullet's \`metric\` MUST be one of these exact strings (subkeys like ".pct" may be appended). Any other value invalidates the whole answer.`;
  const msg = await client.messages.create({
    model: process.env.REPORT_MODEL || 'claude-sonnet-5',
    max_tokens: 1200, // thinking tokens count against max_tokens on this model
    system,
    messages: [{ role: 'user', content: JSON.stringify(data) }],
    ...({ thinking: { type: 'adaptive' }, output_config: { effort: 'low' } } as any),
  });
  const text = msg.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim();
  if (!text || msg.stop_reason === 'max_tokens') {
    throw new Error(`Empty/truncated takeaway (stop_reason=${msg.stop_reason})`);
  }
  return JSON.parse(text.replace(/^```json?\s*|```\s*$/g, ''));
}

/**
 * Generate a validated takeaway. Reject → retry once → null (fail closed).
 * Returns null when the model can't produce a valid takeaway; render nothing.
 */
export function generateTakeaway(section: TakeawaySection, data: any, metricFavors: Record<string, string>): Promise<TakeawayResult | null> {
  return reuse(SYSTEM_PROMPTS[section], [section, data, metricFavors], () => writeTakeaway(section, data, metricFavors));
}

async function writeTakeaway(section: TakeawaySection, data: any, metricFavors: Record<string, string>): Promise<TakeawayResult | null> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const parsed = await callModel(section, data, Object.keys(metricFavors));
      const check = validateTakeaway(data, parsed, metricFavors, section);
      if (check.ok) {
        return {
          headline: parsed.headline.trim().slice(0, 220),
          bullets: parsed.bullets.map((b: any) => ({
            text: b.text.trim().slice(0, 400),
            favor: b.favor,
            metric: String(b.metric || ''),
          })),
        };
      }
      console.warn(`[TAKEAWAY:${section}] attempt ${attempt} rejected: ${check.reason} :: ${JSON.stringify(parsed).slice(0, 800)}`);
    } catch (err: any) {
      console.warn(`[TAKEAWAY:${section}] attempt ${attempt} failed: ${err?.message}`);
    }
  }
  return null; // fail closed — a missing takeaway is fine, a wrong one is not
}

/**
 * XSS hard-stop for the ONLY html-rendered field (section rows): escape
 * everything, then restore bare <b>/</b>. Model markup beyond bold — tags,
 * attributes, entities smuggled via prompt-injected article titles — becomes
 * inert text. Applied before persistence; the client renders the result raw.
 */
export function sanitizeRowHtml(html: string): string {
  return html
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/&lt;(\/?)b&gt;/gi, '<$1b>');
}

export interface PeopleTakeawayResult {
  title: string;
  rows: Array<{ tone: 'good' | 'caution' | 'insight' | 'neutral'; html: string; chip: string | null }>;
  context_note: string | null;
}

const PEOPLE_CHIP_WHITELIST = new Set(['ACS 5-yr', 'ACS', 'HMDA', 'HMDA 2025', 'Elections', 'LEHD', 'Verify basis']);

// Protected-class / steering firewall for RATED content (title + rows).
// Deterministic — prompt instructions alone are not a sufficient control.
const PEOPLE_PROTECTED_PATTERNS: RegExp[] = [
  /\brace\b/i, /\bracial\b/i, /\bethnic/i, /\bnational origin\b/i,
  /\bhispanic\b/i, /\blatino\b/i, /\blatina\b/i, /\blatinx\b/i,
  /\bblack\b/i, /\bwhite\b/i, /\basian\b/i, /\bbipoc\b/i, /\bminorit/i,
  /\breligio/i, /\bchurch/i, /\bmosque/i, /\bsynagogue/i, /\bchristian\b/i,
  /\bmuslim\b/i, /\bjewish\b/i, /\bcatholic\b/i, /\bimmigrant/i,
  /\bdisabilit/i, /\bdisabled\b/i, /\bfamilial\b/i, /\bprotected class\b/i,
  /\bsex\b/i, /\bgender\b/i, /\bsexual orientation\b/i, /\blgbt/i, /\bgay\b/i,
  /\blesbian\b/i, /\btransgender\b/i, /\bqueer\b/i,
  /\bcolor\b/i, /\bancestry\b/i, /\bmarital\b/i, /\bfamily status\b/i,
  /\bafrican\b/i, /\bcaucasian\b/i, /\bindigenous\b/i, /\bnative american\b/i,
  /\bpacific islander\b/i, /\bnon-?white\b/i, /\bpeople of color\b/i, /\bpersons of color\b/i,
  /\barab\b/i, /\bjew\b/i, /\bjews\b/i, /\bhindu\b/i, /\bbuddhist\b/i,
  /\bsegregat/i, /\bdivers/i, /\bhomogeneous\b/i, /\bmulticultural\b/i,
  /\brefugee/i, /\bforeign-?born\b/i, /\bcitizenship\b/i, /\bnationalit/i,
  // partisan framing is Tier C — context-note only
  /\bdemocrat/i, /\brepublican\b/i, /\bgop\b/i, /\bdnc\b/i, /\brnc\b/i, /\bmaga\b/i,
  /\bprogressive\b/i, /\bconservative\b/i, /\bliberal\b/i, /\bpartisan\b/i,
  /\bleft[- ](?:leaning|wing)\b/i, /\bright[- ](?:leaning|wing)\b/i,
  /\bblue (?:state|city|ward|area)\b/i, /\bred (?:state|city|ward|area)\b/i,
  /\bpolitical\b/i, /\belectorate\b/i, /\bvoting bloc\b/i,
];

// Coded change-language and neighborhood-quality labels — banned EVERYWHERE
// (title, rows, and context note).
const PEOPLE_CODED_PATTERNS: RegExp[] = [
  /up[- ]and[- ]coming/i, /\btransitional\b/i, /\btransitioning\b/i,
  /revitaliz/i, /\bpioneer/i, /\bemerging\b/i, /gentrif/i, /displac/i,
  /\bdesirable\b/i, /\bundesirable\b/i, /\bsafe\b/i, /\bunsafe\b/i, /\bsafer\b/i,
  /\brough\b/i, /\bsketchy\b/i, /\bimproving neighborhood\b/i,
  /\bgood neighborhood\b/i, /\bbad neighborhood\b/i, /\bnice (?:area|neighborhood)\b/i,
  /\bbooming\b/i, /\bexploding\b/i, /\bhot market\b/i,
];

const PEOPLE_TAKEAWAY_PROMPT = `You write "The Takeaway" box for the Neighborhood People Profile (demographics) section of a Chicago property report read by investors and business owners. The code computed every number — you only phrase them. Fair-housing compliance is non-negotiable.

TIER RULES:
- Tier A (rate freely as good/caution/insight/neutral): incomes, income change, tenure (owner/renter mix), vacancy, home values, rents, mortgage-market volume/approval/denial/borrower age band/income/DTI, daytime worker economy (LEHD), population change.
- Tier B (allowed only framed as a neutral business-operations signal, tone "insight" or "neutral"): language mix (frame as customer/tenant communication signal, e.g. bilingual signage or lease translations); ballot-measure results (frame as local cost/policy signal only — e.g. a transfer-tax measure's local yes/no share).
- Tier C (NEVER in rated rows; only in "context_note", reported not rated): partisan lean, racial/ethnic composition. The context_note is plain factual reporting with no advice, no evaluation, no linkage to investment merit.

HARD PROHIBITIONS (rated rows and title): any mention of race, ethnicity, religion, places of worship, national origin, immigration, sex, gender, disability, familial status, or political parties/lean. Never use HMDA race/ethnicity/sex data (not provided). No coded change-language ("up-and-coming", "transitional", "revitalizing", "gentrifying") and no neighborhood quality labels ("good/bad/safe area") anywhere, including the context note. Never tone "bad". Use ONLY numbers present in the input — never compute, extrapolate, or introduce new figures. Do not reference data from other report sections.

OUTPUT — JSON only, 4-6 rows plus optional context_note:
{"title":"one serif-style sentence characterizing the area's economic profile","rows":[{"tone":"good|caution|insight|neutral","html":"<b>Short lead-in.</b> sentence citing input numbers","chip":"ACS 5-yr"|"HMDA 2025"|"Elections"|"LEHD"|"Verify basis"|null}],"context_note":"1-2 factual sentences (Tier C reporting) or null"}
- Bold with <b>…</b> only; no other markup.
- chip = data-source label for the row's primary figure; use "Verify basis" only for a row that flags something the reader should confirm independently.
- Cover a spread: income/values trajectory, tenure/vacancy, mortgage-market demand, daytime economy, and at most one Tier B row.`;

export function validatePeopleTakeaway(input: any, parsed: any): TakeawayValidation {
  if (!parsed || typeof parsed.title !== 'string' || !parsed.title.trim()) return { ok: false, reason: 'missing title' };
  if (!Array.isArray(parsed.rows) || parsed.rows.length < 3 || parsed.rows.length > 6) return { ok: false, reason: `rows ${parsed.rows?.length ?? 0}` };
  for (const r of parsed.rows) {
    if (!['good', 'caution', 'insight', 'neutral'].includes(r?.tone)) return { ok: false, reason: `bad tone "${r?.tone}"` };
    if (typeof r?.html !== 'string' || !r.html.trim()) return { ok: false, reason: 'empty row html' };
    if (r.chip != null && (typeof r.chip !== 'string' || !PEOPLE_CHIP_WHITELIST.has(r.chip))) return { ok: false, reason: `bad chip "${r.chip}"` };
  }
  if (parsed.context_note != null && (typeof parsed.context_note !== 'string' || !parsed.context_note.trim())) {
    return { ok: false, reason: 'bad context_note' };
  }
  const ratedText = [parsed.title, ...parsed.rows.map((r: any) => r.html)].join(' ');
  const allText = ratedText + ' ' + (parsed.context_note || '');
  // number tracing (anti-fabrication) across everything, including the context
  // note. Empty baseline — every number must come from this section's input;
  // the generic whitelist (250/1000) has no legitimate use here.
  const allowed = new Set<number>();
  collectNumbers(input, allowed);
  for (const n of extractNumbers(allText)) {
    if (!allowed.has(n)) return { ok: false, reason: `untraceable number ${n}` };
  }
  // fair-housing firewall: protected classes & partisan framing never rated
  for (const re of PEOPLE_PROTECTED_PATTERNS) {
    if (re.test(ratedText)) return { ok: false, reason: `protected/partisan term in rated text: ${re}` };
  }
  // coded language & quality labels banned everywhere
  for (const re of PEOPLE_CODED_PATTERNS) {
    if (re.test(allText)) return { ok: false, reason: `coded language: ${re}` };
  }
  return { ok: true };
}

/** Strip ALL markup from the context note — it renders as plain text. */
async function nnModelCall(system: string, payload: any, maxTokens: number): Promise<any> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await client.messages.create({
    model: process.env.REPORT_MODEL || 'claude-sonnet-5',
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: JSON.stringify(payload) }],
    ...({ thinking: { type: 'adaptive' }, output_config: { effort: 'low' } } as any),
  });
  const text = msg.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim();
  if (!text || msg.stop_reason === 'max_tokens') throw new Error(`Empty/truncated output (stop_reason=${msg.stop_reason})`);
  return JSON.parse(text.replace(/^```json?\s*|```\s*$/g, ''));
}

function sanitizePlainText(s: string): string {
  return s.replace(/<[^>]*>/g, '').replace(/[<>]/g, '').trim();
}

/** Validated People Profile takeaway from code-computed facts. Reject → retry once → null (fail closed). */
export function generatePeopleTakeaway(facts: any): Promise<PeopleTakeawayResult | null> {
  return reuse(PEOPLE_TAKEAWAY_PROMPT, facts, () => writePeopleTakeaway(facts));
}

async function writePeopleTakeaway(facts: any): Promise<PeopleTakeawayResult | null> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const parsed = await nnModelCall(PEOPLE_TAKEAWAY_PROMPT, facts, 3500);
      const check = validatePeopleTakeaway(facts, parsed);
      if (check.ok) {
        return {
          title: sanitizePlainText(parsed.title),
          rows: parsed.rows.map((r: any) => ({ tone: r.tone, html: sanitizeRowHtml(r.html.trim()), chip: r.chip ?? null })),
          context_note: parsed.context_note ? sanitizePlainText(parsed.context_note) : null,
        };
      }
      console.warn(`[TAKEAWAY:people] attempt ${attempt} rejected: ${check.reason}`);
    } catch (err: any) {
      console.warn(`[TAKEAWAY:people] attempt ${attempt} failed: ${err.message}`);
    }
  }
  return null;
}
