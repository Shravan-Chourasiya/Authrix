import { ShieldCheck, Layers, KeyRound, Activity } from 'lucide-react';
import { FadeIn } from '@/components/motion/FadeIn';
import { Aurora } from '@/components/marketing/Aurora';
import { SectionHeading } from '@/components/marketing/SectionHeading';
import { MarketingCTA } from '@/components/marketing/MarketingCTA';

const principles = [
  {
    icon: ShieldCheck,
    title: 'Clarity over cleverness',
    description:
      'Authentication and API access should be understandable. Authrix presents flows in a way developers can reason about.',
  },
  {
    icon: Layers,
    title: 'Structured infrastructure',
    description:
      'Sessions, verification, and access should follow a structured lifecycle instead of scattered custom logic.',
  },
  {
    icon: KeyRound,
    title: 'Controlled access',
    description:
      'API keys and permissions should be manageable with clear actions: create, update, revoke, and delete.',
  },
  {
    icon: Activity,
    title: 'Visible activity',
    description:
      'Dashboards should help users understand what is happening in their authentication and API layer.',
  },
];

export default function About() {
  return (
    <div className="relative min-h-screen overflow-hidden px-6 pb-24 pt-8 md:pt-10">
      <Aurora />

      <div className="relative mx-auto max-w-7xl">
        <SectionHeading
          as="h1"
          eyebrow="About"
          title="Authrix is built for developer confidence"
          description="Authrix is an authentication and API infrastructure product focused on giving developers a cleaner way to manage identity, sessions, and API access."
        />

        <div className="mx-auto mt-16 max-w-4xl">
          <FadeIn>
            <div className="gradient-ring relative overflow-hidden rounded-3xl border border-border glass-panel p-8 shadow-ambient md:p-10">
              <h2 className="font-display text-2xl font-bold text-foreground">
                What Authrix is
              </h2>

              <div className="mt-5 space-y-4 text-sm leading-relaxed text-muted-foreground md:text-base">
                <p>
                  Authrix is a developer-facing platform for authentication and API
                  access management. It provides flows for registration, login,
                  verification, session handling, API key management, subscription
                  checkout, and dashboard visibility.
                </p>

                <p>
                  The product is designed to feel like infrastructure: precise,
                  restrained, and focused on the details developers care about.
                  It avoids unnecessary visual noise and instead emphasizes structure,
                  state, and clarity.
                </p>

                <p>
                  This redesign keeps the existing application architecture in mind
                  while elevating the visual and interaction quality to a professional
                  SaaS standard.
                </p>
              </div>
            </div>
          </FadeIn>
        </div>

        <div className="mt-20">
          <SectionHeading
            eyebrow="Principles"
            title="Design and product principles"
            description="The Authrix experience is guided by a small set of non-negotiable product values."
          />

          <div className="mt-14 grid gap-6 md:grid-cols-2">
            {principles.map((principle, index) => (
              <FadeIn key={principle.title} delay={index * 0.06}>
                <div className="card-lift gradient-ring spotlight-top relative h-full overflow-hidden rounded-2xl border border-border glass-panel p-6 shadow-ambient transition-colors hover:border-primary/30 md:p-8">
                  <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary/25 via-primary/10 to-tertiary/25 text-primary ring-1 ring-inset ring-primary/20 shadow-[0_8px_20px_var(--color-halo-primary)]">
                    <principle.icon className="h-5 w-5" />
                  </div>

                  <h3 className="text-lg font-semibold text-foreground">
                    {principle.title}
                  </h3>

                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                    {principle.description}
                  </p>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </div>

      <div className="relative mt-24">
        <MarketingCTA />
      </div>
    </div>
  );
}