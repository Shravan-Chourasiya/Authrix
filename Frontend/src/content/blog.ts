/**
 * Blog content.
 *
 * Posts are plain typed data rather than markdown or HTML strings. That keeps
 * rendering free of `dangerouslySetInnerHTML`, and it means every claim in a
 * post can be traced back to behaviour that actually exists in this codebase
 * (see the Backend sources referenced in each post).
 *
 * There is no CMS or blog API behind this: the content ships with the app.
 */

export type ContentBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; text: string }
  | { type: 'list'; items: string[]; ordered?: boolean }
  | { type: 'code'; language?: string; code: string }
  | {
      type: 'callout';
      tone: 'info' | 'warning';
      title: string;
      text: string;
    }
  | { type: 'table'; headers: string[]; rows: string[][] };

/** Post bodies and documentation sections share this one block schema. */
export type BlogBlock = ContentBlock;

export interface BlogPost {
  slug: string;
  title: string;
  excerpt: string;
  category: BlogCategory;
  tags: string[];
  /** ISO date, used for sorting and display. */
  publishedAt: string;
  readingMinutes: number;
  body: BlogBlock[];
}

export type BlogCategory = 'API Keys' | 'Sessions' | 'Security' | 'Platform';

export const BLOG_CATEGORIES: BlogCategory[] = [
  'API Keys',
  'Sessions',
  'Security',
  'Platform',
];

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: 'api-keys-that-survive-a-leak',
    title: 'Designing API keys that survive a leak',
    excerpt:
      'Plaintext is shown once, storage is a bcrypt hash, and a short prefix plus a four-character hint make a key identifiable without making it usable.',
    category: 'API Keys',
    tags: ['bcrypt', 'scopes', 'ip-allow-list'],
    publishedAt: '2026-10-06',
    readingMinutes: 7,
    body: [
      {
        type: 'paragraph',
        text: 'A leaked API key is not a hypothetical. Keys end up in shell history, CI logs, screenshots and support tickets. The design question is not "how do we stop leaks" — it is "how much damage can a leaked key do, and how quickly can the owner notice and shut it down".',
      },
      {
        type: 'paragraph',
        text: 'Authrix makes four choices that bound that damage: the plaintext is shown exactly once, only a hash is stored, the key carries a readable identifier that is not the secret, and a key can be constrained by scope and by network origin before it ever reaches a handler.',
      },
      { type: 'heading', text: 'Stored as a hash, never as the key' },
      {
        type: 'paragraph',
        text: 'When you create a key, the plaintext you receive is the only time it exists outside your own systems. The record written to the database stores `keyHash`, and the schema marks that field `select: false`, so it is not returned by an ordinary query even by accident.',
      },
      {
        type: 'code',
        language: 'ts',
        code: `keyHash: {\n  type: String,\n  required: true,\n  unique: true,\n  select: false, // never returned by an ordinary query\n},\n\n// hashed with bcrypt before it is persisted\nkeyHash = await bcrypt.hash(keyHash, BCRYPT_SALT_ROUNDS); // 12`,
      },
      {
        type: 'paragraph',
        text: 'Hashing is done with bcrypt at the same cost factor used for passwords. A hash is deliberately slow to verify, which is what makes an exfiltrated database expensive to reverse. The tradeoff is real: every key verification costs CPU. It is the right tradeoff for a credential, because the alternative — a fast hash — turns a stolen database into a list of working keys.',
      },
      {
        type: 'callout',
        tone: 'warning',
        title: 'Show once is a product decision, not an inconvenience',
        text: 'Because only the hash is stored, nobody — including an administrator — can recover a key after creation. If you lose it, you rotate: create a replacement, cut over, then delete the old key. Treat the one-time reveal as the intended workflow rather than a limitation.',
      },
      { type: 'heading', text: 'Identifiable without being usable' },
      {
        type: 'paragraph',
        text: 'Operationally you still need to answer "which key is this?" while looking at a log line. The schema keeps two non-secret fragments alongside the hash: a prefix taken from the key material and a four-character hint from the end.',
      },
      {
        type: 'table',
        headers: ['Field', 'What it holds', 'Why it is safe to keep'],
        rows: [
          [
            'keyPrefix',
            'First eight characters of the key material',
            'Identifies the key family, not the secret',
          ],
          [
            'keyHint',
            'Last four characters',
            'Lets a human match a key to a stored record',
          ],
          ['keyHash', 'Full bcrypt hash', 'Not returned by default queries'],
        ],
      },
      {
        type: 'paragraph',
        text: 'The prefix and hint together are enough to recognise a key in a support conversation without ever handling a value that could be used to authenticate.',
      },
      { type: 'heading', text: 'Constrain the blast radius' },
      {
        type: 'paragraph',
        text: 'A key that can only read cannot delete. Authrix maps four scopes onto HTTP methods, and the mapping is explicit rather than implied:',
      },
      {
        type: 'list',
        items: [
          '`read` — GET, HEAD, OPTIONS',
          '`write` — POST, PUT, PATCH',
          '`delete` — DELETE',
          '`admin` — every method',
        ],
      },
      {
        type: 'paragraph',
        text: 'A request is only accepted when the key holds at least one scope whose method set includes the incoming method. Composing scopes is how you get finer control: a key with `read` and `write` can create and list resources but cannot remove them.',
      },
      {
        type: 'paragraph',
        text: 'Scope is paired with an IP allow-list. A new key defaults to `0.0.0.0`, which is treated as "anywhere", and any non-empty list is matched against the resolved client address. Pinning a production key to your egress ranges means a copied key is close to useless from anywhere else.',
      },
      {
        type: 'code',
        language: 'json',
        code: `{\n  "name": "billing-worker-prod",\n  "description": "Reads plan data for the nightly billing job",\n  "env": "production",\n  "scopes": ["read"],\n  "allowedIPs": ["203.0.113.24", "203.0.113.25"]\n}`,
      },
      { type: 'heading', text: 'Every key has a lifecycle' },
      {
        type: 'paragraph',
        text: 'Keys are not simply present or absent. Each one carries a status, and revoked and expired keys are handled distinctly from blacklisted ones:',
      },
      {
        type: 'table',
        headers: ['Status', 'Set when', 'Reversible by the owner'],
        rows: [
          ['active', 'Default on creation', '—'],
          ['inactive', 'Owner disables the key', 'Yes'],
          ['revoked', 'Owner or administrator revokes it', 'No'],
          ['expired', 'The expiry timestamp passes', 'No'],
          ['blacklisted', 'Administrator blocks the key', 'No'],
        ],
      },
      {
        type: 'paragraph',
        text: 'Keys may be created with an expiry. Once that timestamp passes, the key is marked expired and a TTL index removes the expired records, so the collection does not grow without bound. Revoking is the deliberate equivalent for a key that should stop working now rather than later.',
      },
      { type: 'heading', text: 'Rate limits are part of the credential' },
      {
        type: 'paragraph',
        text: 'Each key also carries its own request ceilings — 60 requests per minute and 1,000 per hour by default. Because the limit belongs to the key rather than to the account, a runaway integration cannot exhaust the capacity of a well-behaved one, and the accounting in metrics stays attributable.',
      },
      {
        type: 'paragraph',
        text: 'Last-used time and a usage counter are tracked per key as well. That is the practical signal for finding credentials that are live but unused: if a key has not been used in weeks, deleting it removes risk at no cost.',
      },
      {
        type: 'callout',
        tone: 'info',
        title: 'The short version',
        text: 'Show the secret once, store only a hash, keep non-secret identifiers for recognition, bound every key by scope, origin and rate, and give it a status you can move through. Leaks still happen, but a leaked key becomes a small, revocable, attributable problem.',
      },
    ],
  },

  {
    slug: 'token-families-and-refresh-token-theft',
    title: 'Token families: detecting refresh-token theft',
    excerpt:
      'Rotating refresh tokens creates a signal. If an old token in a family is presented after rotation, something is wrong — and the safe response is to end the whole family.',
    category: 'Sessions',
    tags: ['refresh-tokens', 'rotation', 'reuse-detection'],
    publishedAt: '2026-09-29',
    readingMinutes: 6,
    body: [
      {
        type: 'paragraph',
        text: 'Access tokens are short-lived on purpose: ours last ten minutes. That limits how long a stolen access token is useful. The harder problem is the refresh token, which necessarily lives much longer — seven days — because its whole job is to outlive the access token.',
      },
      {
        type: 'paragraph',
        text: 'A long-lived credential that is presented repeatedly is also the easiest thing to copy. Authrix uses refresh-token rotation with a token family to turn that copy into something detectable.',
      },
      { type: 'heading', text: 'Rotation, and what it creates' },
      {
        type: 'paragraph',
        text: 'Every successful refresh issues a new refresh token and invalidates the previous one. A single refresh token is therefore used exactly once. Each rotation also stamps the session with a `tokenFamily` identifier, so all the tokens descended from one sign-in form a chain.',
      },
      {
        type: 'code',
        language: 'ts',
        code: `tokenFamily: {\n  type: String,\n  index: true,\n},\n\n// rotated on every successful refresh; the family records\n// which chain of tokens a session descends from`,
      },
      {
        type: 'paragraph',
        text: 'With rotation in place, an old token being presented is no longer a normal event. It means the token was used by someone who did not have the newer one — either a stolen copy being replayed by an attacker, or the legitimate client racing after its token was already taken. Either way the chain is compromised.',
      },
      { type: 'heading', text: 'Lose one, lose all' },
      {
        type: 'paragraph',
        text: 'The response is deliberately blunt: when reuse is detected, the entire family is revoked rather than just the token that was presented. Revoking a single token would leave the attacker holding a valid replacement, which is exactly the state you are trying to escape.',
      },
      {
        type: 'callout',
        tone: 'warning',
        title: 'The tradeoff is forced re-authentication',
        text: 'Revoking the family signs the honest user out of that chain as well. That is uncomfortable by design. A forced sign-in is a small, recoverable cost; an attacker with a silently valid refresh token is not.',
      },
      {
        type: 'paragraph',
        text: 'This mirrors the behaviour you already expect from a password manager: when the rotation chain breaks, you are asked to prove who you are again. The alternative — trusting whichever token arrives first — means the attacker gets a durable session and the user gets nothing.',
      },
      { type: 'heading', text: 'Sessions are per device, and capped' },
      {
        type: 'paragraph',
        text: 'Each session is tied to a `deviceId`, which is what makes "sign out everywhere except here" meaningful. A user may hold at most five concurrent devices. Because the cap is enforced on the session record, adding a sixth device cannot silently leave the other five live in the background.',
      },
      {
        type: 'table',
        headers: ['Value', 'Duration', 'Purpose'],
        rows: [
          ['Access token', '10 minutes', 'Authorises ordinary API calls'],
          ['Refresh token', '7 days', 'Obtains a new access token'],
          ['Max concurrent devices', '5', 'Bounds how far a compromised account spreads'],
        ],
      },
      { type: 'heading', text: 'Sessions record their own context' },
      {
        type: 'paragraph',
        text: 'A session is not just a token holder. Alongside the hashes it stores the user agent and the resolved IP address, and where available the country, region and city — plus a `lastActivityAt` timestamp and a status of `active`, `revoked` or `expired`.',
      },
      {
        type: 'paragraph',
        text: 'That context is what makes a session list trustworthy. "Signed in from a city you have never used, two hours ago" is actionable in a way that a bare session ID is not, and it gives the user a specific thing to revoke.',
      },
      {
        type: 'callout',
        tone: 'info',
        title: 'The short version',
        text: 'Short access tokens, single-use refresh tokens, and a family identifier per sign-in chain. Reuse of a retired token revokes the entire family. Detection only works because rotation makes reuse anomalous.',
      },
    ],
  },

  {
    slug: 'constant-time-csrf-comparison',
    title: 'Why CSRF tokens are compared in constant time',
    excerpt:
      'A CSRF check that returns early on the first mismatched byte leaks the token one byte at a time. Comparison is done with timingSafeEqual for a reason.',
    category: 'Security',
    tags: ['csrf', 'timing-attacks', 'cookies'],
    publishedAt: '2026-09-22',
    readingMinutes: 5,
    body: [
      {
        type: 'paragraph',
        text: 'A cross-site request forgery attack works because a browser attaches cookies to requests automatically. If your application trusts a cookie alone to prove intent, any page on the internet can cause the browser to make an authenticated request on the user\'s behalf.',
      },
      {
        type: 'paragraph',
        text: 'The standard defence is a token the attacker cannot read: a secret that lives in the session, is delivered to the application, and must be echoed back in a header on any request that changes state. Authrix applies this to POST, PUT, PATCH and DELETE.',
      },
      { type: 'heading', text: 'The subtle part is the comparison' },
      {
        type: 'paragraph',
        text: 'Comparing two strings with `===` is fast, and that is the problem. Most language runtimes stop comparing at the first differing byte. An attacker who can time the response learns something from every attempt: a mismatch at byte one is returned faster than a mismatch at byte thirty-two.',
      },
      {
        type: 'paragraph',
        text: 'Given enough measurements, that signal is enough to recover a secret one byte at a time, without ever needing to see it. It is slow and noisy, but it is real — and it costs an attacker nothing but requests.',
      },
      {
        type: 'code',
        language: 'ts',
        code: `// Constant-time comparison — prevents timing attacks\nconst expected = Buffer.from(session.csrfToken, "hex");\nconst received = Buffer.from(tokenFromHeader, "hex");\n\nconst isValid =\n  expected.length === received.length &&\n  crypto.timingSafeEqual(expected, received);`,
      },
      {
        type: 'paragraph',
        text: '`timingSafeEqual` takes the same amount of time regardless of where the bytes diverge, so the response time carries no information about how close an attempt was. The explicit length check is required because the function throws on mismatched buffer lengths — and length itself is not a secret worth protecting.',
      },
      { type: 'heading', text: 'How a request is judged' },
      {
        type: 'paragraph',
        text: 'The check runs before any handler sees a mutating request, and it distinguishes its failure modes rather than collapsing them into a generic error:',
      },
      {
        type: 'table',
        headers: ['Situation', 'Response'],
        rows: [
          ['No session and no token', 'Request continues; auth middleware decides'],
          ['Session exists, `x-csrf-token` absent', '403 CSRF token missing'],
          ['Token present, no session', '401 No active session'],
          ['Token does not match the session', '403 Invalid CSRF token'],
        ],
      },
      {
        type: 'paragraph',
        text: 'The first row matters as much as the others: unauthenticated endpoints such as sign-up and login do not require a CSRF token, because there is no session yet for an attacker to abuse. CSRF protection is about protecting an established session, so its scope follows the session.',
      },
      { type: 'heading', text: 'Tokens are random, and stored out of reach' },
      {
        type: 'paragraph',
        text: 'Each token is 32 random bytes rendered as 64 hex characters from a cryptographically secure source. The stored copy is marked `select: false` on the session record, so it is not loaded by routine queries and must be requested explicitly.',
      },
      {
        type: 'paragraph',
        text: 'Session cookies themselves are HTTP-only and cannot be read by page scripts, which is what keeps the session out of reach of injected script in the first place. A CSRF token is defence in depth on top of that, not a replacement for it.',
      },
      {
        type: 'callout',
        tone: 'info',
        title: 'The short version',
        text: 'A token in a header proves intent; comparing it byte by byte proves nothing if the comparison leaks timing. Use a constant-time comparison, scope the check to state-changing methods, and keep the token out of default query results.',
      },
    ],
  },

  {
    slug: 'progressive-lockouts-after-failed-logins',
    title: 'Progressive lockouts after failed sign-ins',
    excerpt:
      'Locking an account on the first bad password is a denial-of-service gift. Authrix escalates instead: fifteen minutes, then an hour, then a day plus suspension.',
    category: 'Security',
    tags: ['brute-force', 'lockouts', 'rate-limiting'],
    publishedAt: '2026-09-15',
    readingMinutes: 5,
    body: [
      {
        type: 'paragraph',
        text: 'Any public sign-in endpoint is attacked continuously. The goal is rarely to compromise one specific account; it is to try a long list of known email and password pairs against many accounts and see what works. Rate limiting has to stop that without handing an attacker an easy way to lock real users out.',
      },
      { type: 'heading', text: 'Why a hard threshold is a trap' },
      {
        type: 'paragraph',
        text: 'The naive control — lock the account after N failures — is trivially weaponised. If any stranger can lock any account by submitting wrong passwords, you have replaced a credential-stuffing problem with a free denial-of-service against every user you have. The fix is not to remove lockouts but to make them proportional and temporary.',
      },
      { type: 'heading', text: 'Escalating steps' },
      {
        type: 'paragraph',
        text: 'Failed attempts accumulate rather than resetting on the first mistake. Each threshold extends the lock for longer than the last:',
      },
      {
        type: 'table',
        headers: ['Failed attempts', 'Consequence'],
        rows: [
          ['5', 'Account locked for 15 minutes'],
          ['8', 'Lock extended to 1 hour'],
          ['12', 'Lock extended to 24 hours, account suspended'],
        ],
      },
      {
        type: 'paragraph',
        text: 'The progression means a genuine typo costs a short wait, while sustained guessing becomes progressively more expensive. An attacker grinding through a password list hits the wall long before it becomes worthwhile, and each escalation gives the legitimate owner far more time to notice and recover.',
      },
      {
        type: 'callout',
        tone: 'warning',
        title: 'Lockouts are not the only control',
        text: 'Escalating lockouts slow a single account down. Rate limiting at the network edge and on the API limits how quickly an attacker can move between accounts. The two controls address different halves of the same attack and are not substitutes for one another.',
      },
      { type: 'heading', text: 'One-time passcodes expire quickly' },
      {
        type: 'paragraph',
        text: 'Where a flow depends on a one-time passcode, the code is six digits and expires after ten minutes. Codes are stored as hashes rather than plaintext, so a database read does not yield usable codes. Verification is also purpose-scoped: a code issued to confirm a new email address is not interchangeable with one issued for a password reset.',
      },
      {
        type: 'paragraph',
        text: 'Short expiry is doing real work here. A six-digit code has a small enough space that it can be guessed given unlimited attempts and unlimited time. Making the code expire, and rate limiting the verification endpoint, is what shrinks that space to something impractical.',
      },
      { type: 'heading', text: 'Absence of a result is itself a signal' },
      {
        type: 'paragraph',
        text: 'Sign-in responses are deliberately uninformative. Returning "no such user" for an unknown address and "wrong password" for a known one lets an attacker enumerate which addresses have accounts before they attempt any password at all. The endpoint answers the same way for both cases, and the distinction lives in server-side records instead.',
      },
      {
        type: 'callout',
        tone: 'info',
        title: 'The short version',
        text: 'Escalate rather than lock outright, keep expiry short on one-time codes, hash whatever you store, and never let the response distinguish an unknown account from a wrong password.',
      },
    ],
  },

  {
    slug: 'what-the-dashboard-metrics-actually-measure',
    title: 'What the dashboard metrics actually measure',
    excerpt:
      'Requests are recorded as raw events, aggregated into rollups, and read back by the dashboard. Knowing which layer you are looking at tells you what a number can and cannot answer.',
    category: 'Platform',
    tags: ['metrics', 'rollups', 'observability'],
    publishedAt: '2026-09-08',
    readingMinutes: 6,
    body: [
      {
        type: 'paragraph',
        text: 'A number on a dashboard is only useful if you know what went into it. Authrix records request activity in layers, and each layer answers a different question — which is why the same traffic can legitimately produce slightly different totals depending on where you look.',
      },
      { type: 'heading', text: 'Raw events first' },
      {
        type: 'paragraph',
        text: 'Every request that reaches the API is recorded as a raw event. Each event carries the identity context the request resolved — such as the API key it used — along with the response outcome. Raw events are the ground truth: nothing is estimated, and nothing is discarded before it is written.',
      },
      {
        type: 'paragraph',
        text: 'The consequence is volume. Raw events grow with traffic, so queries against them are precise but bounded by how far back you need to look.',
      },
      { type: 'heading', text: 'Rollups for reading at speed' },
      {
        type: 'paragraph',
        text: 'Alongside the raw stream, activity is aggregated into rollups at three granularities, which is what makes longer time ranges practical to render:',
      },
      {
        type: 'table',
        headers: ['Rollup', 'Best suited to'],
        rows: [
          ['5-minute', 'Recent activity and short spikes'],
          ['1-hour', 'Day-scale trends'],
          ['1-day', 'Long-range history'],
        ],
      },
      {
        type: 'paragraph',
        text: 'Aggregation runs in a queue rather than inside the request path. That is deliberate: metrics collection must never be the reason an API call is slow, and it must never fail the request it is observing. If aggregation lags, the raw events are still there and the rollups catch up.',
      },
      {
        type: 'callout',
        tone: 'info',
        title: 'Why a rollup can disagree with a raw count',
        text: 'A rollup is a summary computed over a window. If you are looking at an hour that is still in progress, its rollup is incomplete by definition. Read short ranges from raw events and long ranges from rollups, and treat any difference near the current boundary as expected rather than as an error.',
      },
      { type: 'heading', text: 'Unauthenticated failures are recorded too' },
      {
        type: 'paragraph',
        text: 'A request that fails authentication never resolves an identity. It is rejected in middleware before any handler runs, so there is no key or account to attribute it to. That is exactly the traffic worth recording: a burst of 401s is what a credential-stuffing attempt looks like from the outside.',
      },
      {
        type: 'paragraph',
        text: 'For that reason anonymous authentication failures are recorded separately. They are attributed to the request rather than to an account, which is why they appear in the security view and not in per-key usage totals — the two numbers are measuring different populations on purpose.',
      },
      {
        type: 'callout',
        tone: 'warning',
        title: 'What metrics cannot tell you',
        text: 'Metrics describe what happened at the API boundary: which credential was used, how the request resolved, and when. They are not a substitute for application logs, and they do not reconstruct business context that the API never received.',
      },
      {
        type: 'callout',
        tone: 'info',
        title: 'The short version',
        text: 'Raw events are precise and short-range; rollups are fast and long-range; queue-based aggregation keeps metrics off the request path. Match the layer to the question, and expect the current window to look incomplete.',
      },
    ],
  },
];

export const getPostBySlug = (slug: string): BlogPost | undefined =>
  BLOG_POSTS.find((post) => post.slug === slug);

/** Newest first. */
export const getSortedPosts = (): BlogPost[] =>
  [...BLOG_POSTS].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );

export const formatPostDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
