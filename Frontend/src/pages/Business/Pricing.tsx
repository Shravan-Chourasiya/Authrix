import { Link } from 'react-router-dom';
import { Check, Key, RefreshCw, Zap, type LucideIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { PRICING_PLANS } from '@/constants';
import { FadeIn } from '@/components/motion/FadeIn';
import { Aurora } from '@/components/marketing/Aurora';
import { SectionHeading } from '@/components/marketing/SectionHeading';
import { MarketingCTA } from '@/components/marketing/MarketingCTA';

const iconMap: Record<string, LucideIcon> = {
  Key,
  RefreshCw,
  Zap,
};

export default function Pricing() {
  return (
    <div className="relative min-h-screen overflow-hidden px-6 pb-24 pt-8 md:pt-10">
      <Aurora />

      <div className="relative mx-auto max-w-7xl">
        <SectionHeading
          as="h1"
          eyebrow="Pricing"
          title="Simple plans for product growth"
          description="Use the existing Authrix plan structure without unnecessary complexity. Start free, then move to paid plans when your usage needs more."
        />

        <div className="mx-auto mt-16 grid max-w-6xl gap-6 lg:grid-cols-3">
          {PRICING_PLANS.map((plan, index) => {
            const Icon = iconMap[plan.icon] ?? Key;
            const isFeatured = Boolean(plan.isFeatured);

            return (
              <FadeIn key={plan.title} delay={index * 0.07} className="h-full">
                <motion.div
                  whileHover={{ y: -6 }}
                  transition={{ duration: 0.18 }}
                  className={`card-lift relative flex h-full flex-col rounded-3xl border p-8 ${isFeatured
                      ? 'gradient-ring border-primary/40 bg-gradient-to-br from-primary/15 via-surface-elevated/90 to-tertiary/15 shadow-[0_0_45px_var(--color-halo-primary)]'
                      : 'glass-panel border-border shadow-ambient hover:border-border-hover hover:shadow-ambient-hover'
                    }`}
                  data-ring={isFeatured ? 'strong' : undefined}
                >
                  {isFeatured ? (
                    <>
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 -top-16 mx-auto h-40 w-2/3 animate-aurora rounded-full blur-[70px]"
                        style={{ background: 'var(--color-halo-primary)' }}
                      />
                      <div className="absolute -top-4 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-primary via-info to-tertiary px-4 py-1 text-xs font-bold uppercase tracking-[0.14em] text-on-primary shadow-[0_6px_18px_var(--color-halo-primary)]">
                        Featured
                      </div>
                    </>
                  ) : null}

                  <div className="relative mb-6">
                    <div
                      className={`mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl ring-1 ring-inset ${isFeatured
                          ? 'bg-gradient-to-br from-primary/30 to-tertiary/25 text-primary ring-primary/25'
                          : 'bg-surface-elevated/80 text-muted-foreground ring-border'
                        }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>

                    <h3 className="text-2xl font-display font-bold text-foreground">
                      {plan.title}
                    </h3>

                    <div className="mt-4 flex items-end gap-2">
                      <span className="font-display text-5xl font-bold text-foreground">
                        ${plan.price}
                      </span>
                      <span className="pb-1.5 text-sm text-muted-foreground">
                        / month
                      </span>
                    </div>

                    <p className="mt-2 text-sm text-muted-foreground">
                      {plan.price === 0
                        ? 'Free plan for getting started.'
                        : 'Annual billing structure based on current plan configuration.'}
                    </p>
                  </div>

                  <div className="relative mb-8 grid flex-grow gap-3">
                    {plan.features.map((feature) => (
                      <div
                        key={feature}
                        className="flex items-start gap-3 rounded-xl border border-border bg-background/50 p-3"
                      >
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <span className="text-sm leading-relaxed text-muted-foreground">
                          {feature}
                        </span>
                      </div>
                    ))}
                  </div>

                  <Link
                    to={
                      plan.price === 0
                        ? '/register'
                        : `/checkout?plan=${encodeURIComponent(plan.title)}`
                    }
                    className={`relative block rounded-xl px-6 py-3.5 text-center font-semibold transition-all ${isFeatured
                        ? 'btn-primary shine hover:-translate-y-0.5'
                        : 'border border-border bg-surface-elevated/70 text-foreground hover:-translate-y-0.5 hover:border-border-hover hover:shadow-ambient'
                      }`}
                  >
                    <span className="relative z-10">{plan.buttonText}</span>
                  </Link>
                </motion.div>
              </FadeIn>
            );
          })}
        </div>
      </div>

      <div className="relative mt-24">
        <MarketingCTA />
      </div>
    </div>
  );
}
