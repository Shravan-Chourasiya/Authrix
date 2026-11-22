import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Lock,
  KeyRound,
  Activity,
  ShieldCheck,
  Layers,
  Zap,
} from 'lucide-react';
import { FadeIn } from '@/components/motion/FadeIn';
import { Aurora } from '@/components/marketing/Aurora';
import { LiveRequestTerminal } from '@/components/marketing/LiveRequestTerminal';
import { RequestFlowVisual } from '@/components/marketing/RequestFlowVisual';
import { MarketingCTA } from '@/components/marketing/MarketingCTA';
import { SectionHeading } from '@/components/marketing/SectionHeading';

const capabilities = [
  {
    icon: Lock,
    label: 'Authentication',
    value: 'Login, register, verify',
  },
  {
    icon: KeyRound,
    label: 'API Keys',
    value: 'Scoped access control',
  },
  {
    icon: Layers,
    label: 'Sessions',
    value: 'Structured session flow',
  },
  {
    icon: ShieldCheck,
    label: 'Security',
    value: 'Validation-first access',
  },
  {
    icon: Activity,
    label: 'Metrics',
    value: 'Dashboard visibility',
  },
  {
    icon: Zap,
    label: 'Developer API',
    value: 'Integration-ready',
  },
];

const trustPoints = [
  {
    title: 'Authentication',
    description: 'Structured login, registration, verification, and session handling.',
  },
  {
    title: 'API Keys',
    description: 'Credential management designed for controlled API access.',
  },
  {
    title: 'Sessions',
    description: 'Session lifecycle flows built around verification and refresh.',
  },
  {
    title: 'Metrics',
    description: 'Dashboard surfaces for understanding API activity.',
  },
];

const lifecycleNotes = [
  { label: 'Validation', value: 'Request checks' },
  { label: 'Session', value: 'Access lifecycle' },
  { label: 'Visibility', value: 'Activity surface' },
];

export default function Home() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <section className="relative px-6 pb-20 pt-8 md:pt-10">
        <Aurora variant="hero" />

        <div className="relative mx-auto max-w-7xl">
          <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
            <div className="text-center lg:text-left">
              <FadeIn>
                <div className="gradient-ring inline-flex items-center gap-2 rounded-full border border-border bg-surface-elevated/70 px-4 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
                  </span>
                  Authentication infrastructure for serious products
                </div>
              </FadeIn>

              <FadeIn delay={0.08}>
                <h1 className="mt-6 font-display text-4xl font-bold leading-[1.08] tracking-tight text-gradient md:text-5xl lg:text-[3.25rem]">
                  Authentication infrastructure for{' '}
                  <span className="text-gradient-accent">
                    developers who build serious products.
                  </span>
                </h1>
              </FadeIn>

              <FadeIn delay={0.16}>
                <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg lg:mx-0">
                  Authrix gives your application a secure, API-first authentication and
                  access layer with clear developer controls, session management, and
                  infrastructure-grade presentation.
                </p>
              </FadeIn>

              <FadeIn delay={0.24}>
                <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row lg:justify-start">
                  <Link
                    to="/register"
                    className="btn-primary shine group inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 font-semibold transition-all duration-300 hover:-translate-y-0.5"
                  >
                    <span className="relative z-10 inline-flex items-center gap-2">
                      Start building
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </span>
                  </Link>

                  <Link
                    to="/docs"
                    className="group inline-flex items-center gap-2 rounded-xl border border-border bg-surface-elevated/70 px-6 py-3 font-semibold text-foreground backdrop-blur transition-all duration-300 hover:-translate-y-0.5 hover:border-border-hover hover:shadow-ambient"
                  >
                    <BookOpen className="h-4 w-4 text-primary" />
                    Explore documentation
                  </Link>
                </div>
              </FadeIn>

              <FadeIn delay={0.32}>
                <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground lg:justify-start">
                  {['Cookie sessions', 'Scoped API keys', 'Per-key metrics'].map((item) => (
                    <span key={item} className="inline-flex items-center gap-2 font-mono uppercase tracking-[0.14em]">
                      <span className="h-1 w-1 rounded-full bg-gradient-to-r from-primary to-tertiary" aria-hidden="true" />
                      {item}
                    </span>
                  ))}
                </div>
              </FadeIn>
            </div>

            <FadeIn delay={0.3} className="w-full">
              <LiveRequestTerminal />
            </FadeIn>
          </div>
        </div>
      </section>

      <div className="mx-auto h-px max-w-7xl bg-gradient-to-r from-transparent via-primary/30 to-transparent" />

      <section className="relative bg-gradient-to-b from-surface/50 to-transparent px-6 py-24">
        <div className="mx-auto max-w-7xl">
          <SectionHeading
            eyebrow="Platform"
            title="A structured authentication layer"
            description="Authrix is designed around the parts developers actually need: authentication, sessions, API access, and visibility."
          />

          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {capabilities.map((capability, index) => (
              <FadeIn key={capability.label} delay={index * 0.05} className="h-full">
                <div className="card-lift gradient-ring spotlight-top group relative h-full overflow-hidden rounded-2xl border border-border glass-panel p-6 shadow-ambient transition-colors hover:border-primary/30">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-5 top-3 font-display text-5xl font-bold leading-none text-on-surface/5"
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>

                  <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary/25 via-primary/10 to-tertiary/25 text-primary ring-1 ring-inset ring-primary/20 shadow-[0_8px_20px_var(--color-halo-primary)]">
                    <capability.icon className="h-5 w-5" />
                  </div>

                  <h3 className="text-lg font-semibold text-foreground">
                    {capability.label}
                  </h3>

                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {capability.value}
                  </p>

                  <span
                    aria-hidden="true"
                    className="mt-5 block h-px w-10 bg-gradient-to-r from-primary to-transparent transition-all duration-500 group-hover:w-full"
                  />
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      <section className="relative px-6 py-24">
        <div className="mx-auto max-w-7xl">
          <div className="grid gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
            <div>
              <SectionHeading
                align="left"
                eyebrow="Trust"
                title="Designed for confidence"
                description="The product experience is built around clarity: what is being requested, what is being verified, and what is being logged."
              />

              <div className="mt-8 grid gap-4">
                {trustPoints.map((point, index) => (
                  <FadeIn key={point.title} delay={index * 0.06}>
                    <div className="card-lift group relative overflow-hidden rounded-xl border border-border bg-surface-elevated/60 p-5 backdrop-blur transition-colors hover:border-primary/30">
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-[2px] bg-gradient-to-b from-primary via-primary/40 to-transparent"
                      />

                      <div className="flex items-center justify-between gap-4">
                        <h3 className="font-semibold text-foreground">{point.title}</h3>

                        <span className="relative flex h-2 w-2">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-50" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
                        </span>
                      </div>

                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {point.description}
                      </p>
                    </div>
                  </FadeIn>
                ))}
              </div>
            </div>

            <FadeIn delay={0.18}>
              <div className="gradient-ring relative overflow-hidden rounded-3xl border border-border glass-panel p-6 shadow-ambient md:p-8" data-ring="strong">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full blur-[90px]"
                  style={{ background: 'var(--color-halo-secondary)' }}
                />

                <div className="relative mb-6 flex items-center justify-between">
                  <div>
                    <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
                      Infrastructure View
                    </p>
                    <h3 className="mt-2 font-display text-2xl font-bold text-foreground">
                      Request lifecycle
                    </h3>
                  </div>

                  <span className="inline-flex items-center gap-2 rounded-full border border-success/30 bg-success-container px-3 py-1 text-xs font-medium text-success">
                    <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                    Structured
                  </span>
                </div>

                <RequestFlowVisual />

                <div className="relative mt-6 grid gap-3 sm:grid-cols-3">
                  {lifecycleNotes.map((item) => (
                    <div
                      key={item.label}
                      className="relative overflow-hidden rounded-xl border border-border bg-background/50 p-4"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent"
                      />
                      <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
                        {item.label}
                      </p>
                      <p className="mt-2 text-sm font-medium text-foreground">
                        {item.value}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </FadeIn>
          </div>
        </div>
      </section>

      <MarketingCTA />
    </div>
  );
}
