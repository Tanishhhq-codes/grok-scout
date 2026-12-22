// Turns messy job text into the facts people filter on. Shared by server, browser and tests.
const EARLY = /\b(intern(ship)?s?|junior|jr\.?|new[- ]grads?|graduate|apprentice(ship)?|entry[- ]level|fresher|trainee|fellowship)\b/i;
const SENIOR = /\b(senior|sr\.?|staff|principal|lead|manager|director|head of|vp|architect|distinguished|III|IV)\b/i;
const INDIA = /\b(india|bengaluru|bangalore|delhi|ncr|gurgaon|gurugram|noida|mumbai|hyderabad|pune|chennai)\b/i;
const OPEN = /\b(worldwide|anywhere|global(ly)?|international|apac|asia)\b/i;
const REMOTE = /\b(remote|worldwide|anywhere|distributed|work from home)\b/i;

export const level = (title) => (EARLY.test(title) ? "early" : SENIOR.test(title) ? "senior" : "mid");
export const isRemote = (location, flag = false) => flag || REMOTE.test(location);

/** Can someone based in India plausibly apply? "check" means the listing does not say. */
export function region(location) {
  const l = String(location ?? "").trim();
  if (INDIA.test(l)) return "india";
  if (OPEN.test(l)) return "global";
  if (!l || /^(fully |100% )?remote$/i.test(l)) return "check";
  return "elsewhere";
}

const TECH = /\b(engineer(ing)?|developer|dev|software|programmer|full[- ]?stack|front[- ]?end|back[- ]?end|data|machine learning|ml|ai|security|devops|sre|cloud|infrastructure|platform|web3|blockchain|solana|smart contract|protocol|designer|design|product|research(er)?|qa|mobile|ios|android|game|devrel|developer relations|technical|intern|solutions|support engineer)\b/i;
export const isTech = (title) => TECH.test(title);
