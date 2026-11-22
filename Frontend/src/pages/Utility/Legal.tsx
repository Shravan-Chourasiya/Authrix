import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export type LegalSection = 'privacy' | 'terms' | 'cookies';

// ---------------------------------------------------------------------------
// Legal copy.
//
// This text describes what the platform actually does today: which fields are
// stored, how credentials are hashed, and which cookies are set. It makes no
// compliance certification claim and no security guarantee, because neither is
// established by the codebase.
// ---------------------------------------------------------------------------

const Page = ({
  title,
  lastUpdated,
  children,
}: {
  title: string;
  lastUpdated: string;
  children: ReactNode;
}) => (
  <div className="mx-auto max-w-3xl px-6 pt-16 pb-32">
    <div className="mb-12 space-y-3">
      <div className="text-xs font-semibold uppercase tracking-widest text-primary">
        Legal
      </div>
      <h1 className="text-h2 font-bold tracking-tight text-on-surface">{title}</h1>
      <p className="text-sm text-secondary">Last updated: {lastUpdated}</p>
    </div>
    <div className="space-y-8 text-secondary [&_h2]:text-h4 [&_h2]:font-semibold [&_h2]:text-on-surface [&_li]:mb-2 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6">
      {children}
    </div>
    <div className="mt-16 flex flex-wrap gap-4 border-t border-outline-variant pt-8 text-sm">
      <Link className="text-primary hover:underline" to="/privacy">
        Privacy Policy
      </Link>
      <Link className="text-primary hover:underline" to="/terms">
        Terms of Service
      </Link>
      <Link className="text-primary hover:underline" to="/cookies">
        Cookie Policy
      </Link>
    </div>
  </div>
);

const Privacy = () => (
  <Page title="Privacy Policy" lastUpdated="October 9, 2026">
    <h2>1. Information we store</h2>
    <p>Authrix stores the minimum needed to operate an account and secure it:</p>
    <ul>
      <li>Account details you supply: email address, username, and optional profile fields such as name, bio, city and country.</li>
      <li>Authentication data: a hashed password, hashed one-time passcodes with a short expiry, and session records identifying the device that signed in.</li>
      <li>API keys: the key name, environment, scopes, IP allow-list and last-used timestamp. The key itself is stored only as a hash.</li>
      <li>Security and audit records: sign-in activity, failed attempts and administrative actions, used to detect abuse and to keep an audit trail.</li>
      <li>Billing records for paid plans: plan, amount, status and the payment provider&apos;s order and payment identifiers.</li>
    </ul>

    <h2>2. What we do not store</h2>
    <p>
      Passwords and API keys are never stored in readable form — they are hashed with bcrypt before
      being written. Passwords and API keys are not written to application logs.
    </p>

    <h2>3. Payment processing</h2>
    <p>
      Card and bank details are handled by our payment provider. Authrix receives the outcome of a
      payment and the provider&apos;s identifiers, not your full payment credentials.
    </p>

    <h2>4. Retention</h2>
    <p>
      Session records are retained while a session is active and for a short period afterwards. API
      keys and audit records are retained for as long as your account exists. Deleting your account
      removes your account, keys and associated records, subject to any record we are required to keep.
    </p>

    <h2>5. Your controls</h2>
    <p>
      You can update your profile, change your password, revoke API keys and delete your account from
      the dashboard at any time.
    </p>

    <h2>6. Contact</h2>
    <p>
      Questions about this policy? <Link className="text-primary hover:underline" to="/contact">Contact us</Link>.
    </p>
  </Page>
);

const Terms = () => (
  <Page title="Terms of Service" lastUpdated="October 9, 2026">
    <h2>1. Agreement</h2>
    <p>
      By creating an account or calling the Authrix API you agree to these terms. If you are using
      Authrix on behalf of an organisation, you confirm you are authorised to accept them for it.
    </p>

    <h2>2. Your account</h2>
    <p>
      You are responsible for keeping your credentials and API keys confidential and for all activity
      carried out with them. Keys are shown once at creation; store them securely and revoke any key
      you believe has been exposed.
    </p>

    <h2>3. Acceptable use</h2>
    <p>
      You must not use Authrix to break the law, to gain unauthorised access to systems you do not
      own or control, or to interfere with the availability of the service for others.
    </p>

    <h2>4. Plans and billing</h2>
    <p>
      Paid plans are billed for the term shown at checkout. Plans marked as auto-renewing renew at the
      end of each term until cancelled. Prices are shown inclusive of the amounts configured for the
      plan; taxes are your responsibility unless stated otherwise at checkout.
    </p>

    <h2>5. Limits</h2>
    <p>
      Each plan sets a maximum number of API keys, and each key is subject to request rate limits.
      Requests above those limits may be rejected.
    </p>

    <h2>6. Availability and changes</h2>
    <p>
      The service is offered as-is. We may change or discontinue features, and will describe significant
      changes in the product. No uptime or latency guarantee is offered unless separately agreed in writing.
    </p>

    <h2>7. Termination</h2>
    <p>
      You may stop using the service and delete your account at any time. We may suspend an account that
      breaches these terms or puts the service or other customers at risk.
    </p>

    <h2>8. Contact</h2>
    <p>
      Questions about these terms? <Link className="text-primary hover:underline" to="/contact">Contact us</Link>.
    </p>
  </Page>
);

const Cookies = () => (
  <Page title="Cookie Policy" lastUpdated="October 9, 2026">
    <h2>1. Cookies we set</h2>
    <p>Authrix uses a small number of cookies, all required for authentication to work:</p>
    <ul>
      <li><strong>Session cookies</strong> — identify your signed-in session. They are HTTP-only, so scripts on the page cannot read them.</li>
      <li><strong>Device cookie</strong> — ties a session to the device that created it, so a session can be revoked independently of your other devices.</li>
      <li><strong>One-time-passcode cookies</strong> — short-lived cookies used only while a login or recovery step is in progress.</li>
    </ul>

    <h2>2. Why they cannot be disabled</h2>
    <p>
      These cookies carry the session itself rather than tracking you. Without them the dashboard cannot
      keep you signed in or protect requests against cross-site request forgery, so there is no option to
      turn them off while remaining signed in.
    </p>

    <h2>3. What we do not use</h2>
    <p>
      Authrix does not set advertising or third-party analytics cookies in the dashboard, and does not
      sell cookie-derived data.
    </p>

    <h2>4. Managing cookies</h2>
    <p>
      Clearing cookies in your browser signs you out. Because the session cookie is HTTP-only, it can only
      be cleared there or by signing out.
    </p>
  </Page>
);

const Index = () => (
  <div className="mx-auto max-w-3xl px-6 pt-16 pb-32">
    <div className="mb-12 space-y-3">
      <div className="text-xs font-semibold uppercase tracking-widest text-primary">Legal</div>
      <h1 className="text-h2 font-bold tracking-tight text-on-surface">
        Policies and terms
      </h1>
      <p className="text-secondary">
        How Authrix handles your data, the terms you agree to, and the cookies the product sets.
      </p>
    </div>
    <div className="grid gap-4 sm:grid-cols-3">
      {[
        { to: '/privacy', title: 'Privacy Policy', body: 'What we store, why, and for how long.' },
        { to: '/terms', title: 'Terms of Service', body: 'The rules for using Authrix.' },
        { to: '/cookies', title: 'Cookie Policy', body: 'The cookies the dashboard sets.' },
      ].map((item) => (
        <Link
          key={item.to}
          to={item.to}
          className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6 transition-colors hover:border-primary/50"
        >
          <h2 className="text-h5 font-semibold text-on-surface">{item.title}</h2>
          <p className="mt-2 text-sm text-secondary">{item.body}</p>
        </Link>
      ))}
    </div>
  </div>
);

/**
 * Single entry point for the legal routes. Pass `section` to render one policy,
 * or omit it for the index.
 */
const Legal = ({ section }: { section?: LegalSection }) => {
  switch (section) {
    case 'privacy':
      return <Privacy />;
    case 'terms':
      return <Terms />;
    case 'cookies':
      return <Cookies />;
    default:
      return <Index />;
  }
};

export default Legal;
export { Legal, Privacy, Terms, Cookies };
