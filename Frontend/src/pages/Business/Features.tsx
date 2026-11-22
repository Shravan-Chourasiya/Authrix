import { useState } from 'react';
import {
  Lock,
  KeyRound,
  Layers,
  ShieldCheck,
  Activity,
  CreditCard,
  Copy,
  Check,
} from 'lucide-react';
import { API_ENDPOINTS } from '@/constants';
import { FadeIn } from '@/components/motion/FadeIn';
import { Aurora } from '@/components/marketing/Aurora';
import { SectionHeading } from '@/components/marketing/SectionHeading';
import { MarketingCTA } from '@/components/marketing/MarketingCTA';

const { AUTH, APIKEY, STATS, SUBSCRIPTION } = API_ENDPOINTS;

interface FeatureEndpoint {
  /** Distinguishes endpoints that share a path with a different HTTP method. */
  label: string;
  path: string;
}

interface FeatureGroup {
  id: string;
  icon: typeof Lock;
  title: string;
  description: string;
  endpoints: FeatureEndpoint[];
}

// NOTE: several constants in API_ENDPOINTS are intentionally identical strings
// (APIKEY.CREATE === APIKEY.LIST, and APIKEY.update === APIKEY.remove, since
// they differ only by HTTP method). Rendering them as bare path chips produced
// duplicate React keys and indistinguishable labels, so each entry carries an
// explicit label and the label is used as the list key.
const featureGroups: FeatureGroup[] = [
  {
    id: 'authentication',
    icon: Lock,
    title: 'API-first authentication',
    description:
      'Authentication flows are exposed through structured API endpoints for login, registration, verification, logout, and token refresh.',
    endpoints: [
      { label: 'Login', path: AUTH.LOGIN },
      { label: 'Register', path: AUTH.REGISTER },
      { label: 'Verify OTP', path: AUTH.VERIFY_OTP },
      { label: 'Logout', path: AUTH.LOGOUT },
      { label: 'Refresh token', path: AUTH.TOKEN_REFRESH },
    ],
  },
  {
    id: 'api-keys',
    icon: KeyRound,
    title: 'API key management',
    description:
      'Manage API credentials with support for creating, listing, updating scopes and IP allow-lists, and deleting keys.',
    endpoints: [
      { label: 'Create key', path: APIKEY.CREATE },
      { label: 'List keys', path: APIKEY.LIST },
      { label: 'Update key', path: APIKEY.update(':keyId') },
      { label: 'Delete key', path: APIKEY.remove(':keyId') },
    ],
  },
  {
    id: 'sessions',
    icon: Layers,
    title: 'Session lifecycle',
    description:
      'Session handling is built around verification and refresh flows, giving your application a clear path from login to authenticated access.',
    endpoints: [
      { label: 'Account', path: AUTH.ACCOUNT },
      { label: 'Refresh token', path: AUTH.TOKEN_REFRESH },
    ],
  },
  {
    id: 'otp',
    icon: ShieldCheck,
    title: 'OTP verification',
    description:
      'OTP-based verification flows are supported through dedicated verification and resend endpoints.',
    endpoints: [
      { label: 'Verify OTP', path: AUTH.VERIFY_OTP },
      { label: 'Resend OTP', path: AUTH.RESEND_OTP },
    ],
  },
  {
    id: 'metrics',
    icon: Activity,
    title: 'Dashboard metrics',
    description:
      'Dashboard surfaces are backed by API activity endpoints, helping users understand usage without leaving the product.',
    endpoints: [
      { label: 'All keys', path: STATS.ALL_KEYS },
      { label: 'Single key', path: STATS.forKey(':keyId') },
    ],
  },
  {
    id: 'subscriptions',
    icon: CreditCard,
    title: 'Subscription flows',
    description:
      'Subscription and payment verification flows are connected to the existing billing-oriented backend endpoints.',
    endpoints: [
      { label: 'Create order', path: SUBSCRIPTION.BUY },
      { label: 'Verify payment', path: SUBSCRIPTION.VERIFY_PAYMENT },
    ],
  },
];

function CopyChip({ label, path }: { label: string; path: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(path);
      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 1400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      onClick={copy}
      className="group inline-flex items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 font-mono text-xs text-muted-foreground transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:text-foreground hover:shadow-ambient"
      type="button"
      aria-label={`Copy ${label} endpoint path ${path}`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
      ) : (
        <Copy
          className="h-3.5 w-3.5 text-muted-foreground transition-colors group-hover:text-primary"
          aria-hidden="true"
        />
      )}
      <span className="text-foreground/70">{label}</span>
      <span aria-hidden="true">·</span>
      {path}
    </button>
  );
}

export default function Features() {
  return (
    <div className="relative min-h-screen overflow-hidden px-6 pb-24 pt-8 md:pt-10">
      <Aurora />

      <div className="relative mx-auto max-w-7xl">
        <SectionHeading
          as="h1"
          eyebrow="Features"
          title="Infrastructure capabilities, clearly presented"
          description="Authrix focuses on the core building blocks of authentication and API access: identity, sessions, API keys, verification, metrics, and subscription flows."
        />

        <div className="mt-16 grid gap-6 lg:grid-cols-2">
          {featureGroups.map((feature, index) => (
            <FadeIn key={feature.id} delay={index * 0.05} className="h-full">
              <div className="card-lift gradient-ring spotlight-top relative h-full overflow-hidden rounded-2xl border border-border glass-panel p-6 shadow-ambient transition-colors hover:border-primary/30 md:p-8">
                <div className="relative mb-6 flex items-start gap-4">
                  <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/25 via-primary/10 to-tertiary/25 text-primary ring-1 ring-inset ring-primary/20 shadow-[0_8px_20px_var(--color-halo-primary)]">
                    <feature.icon className="h-5 w-5" />
                  </div>

                  <div>
                    <h3 className="text-xl font-semibold text-foreground">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {feature.description}
                    </p>
                  </div>
                </div>

                <div className="relative flex flex-wrap gap-2">
                  {feature.endpoints.map((endpoint) => (
                    <CopyChip
                      key={endpoint.label}
                      label={endpoint.label}
                      path={endpoint.path}
                    />
                  ))}
                </div>
              </div>
            </FadeIn>
          ))}
        </div>
      </div>

      <div className="relative mt-24">
        <MarketingCTA />
      </div>
    </div>
  );
}
