// X post IDs are "snowflakes": the top bits encode creation time in ms.
// That lets us check a post's age without trusting anything the model says.
const X_EPOCH = 1288834974657n;
const POST_RE = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w{1,15}|i(?:\/web)?)\/status\/(\d{15,20})(?:[/?#].*)?$/i;

export function parsePostUrl(url) {
  const m = POST_RE.exec(String(url ?? "").trim());
  if (!m) return null;
  const author = m[1].toLowerCase().startsWith("i") && m[1].length <= 5 ? null : m[1];
  return { id: m[2], author, createdAt: Number((BigInt(m[2]) >> 22n) + X_EPOCH) };
}

/** Returns a normalised lead, or null if the link cannot be a real post from the window. */
export function verifyLead(raw, { days, citedIds = new Set(), now = Date.now() }) {
  const post = parsePostUrl(raw?.postUrl);
  if (!post) return null;
  // one extra day of slack because the search window is date-based
  if (post.createdAt > now + 300_000 || post.createdAt < now - (days + 1) * 86_400_000) return null;
  const handle = post.author || String(raw.handle ?? "").replace(/^@/, "");
  if (!/^\w{1,15}$/.test(handle)) return null;
  const text = (v, max) => String(v ?? "").trim().slice(0, max);
  return {
    postId: post.id,
    postedAt: post.createdAt,
    url: `https://x.com/${handle}/status/${post.id}`,
    handle,
    name: text(raw.name, 80) || handle,
    summary: text(raw.summary, 500),
    whyFit: text(raw.whyFit, 300),
    draft: text(raw.draftReply, 280),
    score: Math.round(Math.min(100, Math.max(0, Number(raw.score) || 0))),
    cited: citedIds.has(post.id),
  };
}
