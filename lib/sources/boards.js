// Official public job boards: listings come straight from the employer's own hiring system.
import { getJson, job } from "./util.js";

export const COMPANIES = {
  greenhouse: { stripe: "Stripe", cloudflare: "Cloudflare", gitlab: "GitLab", coinbase: "Coinbase", anthropic: "Anthropic", datadog: "Datadog", mongodb: "MongoDB", elastic: "Elastic", canonical: "Canonical", figma: "Figma", vercel: "Vercel", discord: "Discord", reddit: "Reddit", dropbox: "Dropbox", twilio: "Twilio", rubrik: "Rubrik", druva: "Druva", groww: "Groww", hackerrank: "HackerRank", fireblocks: "Fireblocks", consensys: "Consensys", zscaler: "Zscaler", okta: "Okta", netskope: "Netskope", sigmoid: "Sigmoid", gleanwork: "Glean", highradius: "HighRadius", smartsheet: "Smartsheet", inmobi: "InMobi" },
  ashby: { supabase: "Supabase", linear: "Linear", posthog: "PostHog", sentry: "Sentry", replit: "Replit", render: "Render", resend: "Resend", helius: "Helius", magiceden: "Magic Eden", phantom: "Phantom", notion: "Notion", ramp: "Ramp", sarvam: "Sarvam", tekion: "Tekion" },
  lever: { palantir: "Palantir", meesho: "Meesho", cred: "CRED", ethena: "Ethena", offchainlabs: "Offchain Labs", zeta: "Zeta", mindtickle: "Mindtickle", hevodata: "Hevo Data", fampay: "FamPay" },
};

const ATS = {
  greenhouse: {
    url: (s) => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`,
    rows: (d) => d.jobs,
    map: (j) => ({ id: j.id, title: j.title, location: j.location?.name, url: j.absolute_url, postedAt: Date.parse(j.first_published || j.updated_at) }),
  },
  ashby: {
    url: (s) => `https://api.ashbyhq.com/posting-api/job-board/${s}`,
    rows: (d) => d.jobs.filter((j) => j.isListed !== false),
    map: (j) => ({ id: j.id, title: j.title, location: [j.location, ...(j.secondaryLocations || []).map((x) => x.location)].filter(Boolean).join(", "), url: j.jobUrl, applyUrl: j.applyUrl, postedAt: Date.parse(j.publishedAt), summary: j.descriptionPlain?.slice(0, 600), tags: [j.department, j.team], remote: j.isRemote === true }),
  },
  lever: {
    url: (s) => `https://api.lever.co/v0/postings/${s}?mode=json`,
    rows: (d) => d,
    map: (j) => ({ id: j.id, title: j.text, location: (j.categories?.allLocations || [j.categories?.location]).filter(Boolean).join(", "), url: j.hostedUrl, applyUrl: j.applyUrl, postedAt: j.createdAt, summary: j.descriptionPlain?.slice(0, 600), tags: [j.categories?.team, j.categories?.commitment], remote: j.workplaceType === "remote" }),
  },
};

const PER_COMPANY = 120;

/** One slow or renamed board must not take down the rest. */
export async function fetchBoards(ats, fetchImpl) {
  const { url, rows, map } = ATS[ats];
  const results = await Promise.allSettled(Object.entries(COMPANIES[ats]).map(async ([slug, company]) => {
    const jobs = rows(await getJson(url(slug), fetchImpl, 20_000))
      .map((r) => job({ ...map(r), source: ats, company })).filter(Boolean);
    // keep every early-career and India role, then the newest of the rest
    const keep = (j) => (j.level === "early" ? 2 : 0) + (j.region === "india" || j.region === "global" ? 1 : 0);
    return jobs.sort((a, b) => keep(b) - keep(a) || b.postedAt - a.postedAt).slice(0, PER_COMPANY);
  }));
  const ok = results.filter((r) => r.status === "fulfilled");
  if (!ok.length) throw new Error("all boards failed");
  return ok.flatMap((r) => r.value);
}
