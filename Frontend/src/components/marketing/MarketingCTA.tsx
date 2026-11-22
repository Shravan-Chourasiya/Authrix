import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen } from 'lucide-react';
import { FadeIn } from '@/components/motion/FadeIn';

export function MarketingCTA() {
    return (
        <section className="relative px-6 py-24">
            <div className="mx-auto max-w-5xl">
                <FadeIn>
                    <div
                        className="gradient-ring relative overflow-hidden rounded-3xl border border-border glass-panel px-6 py-16 text-center shadow-ambient md:px-16"
                        data-ring="strong"
                    >
                        {/* Blooms clipped by the panel give the block its own light source. */}
                        <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -top-32 left-1/2 h-80 w-[620px] -translate-x-1/2 animate-aurora rounded-full blur-[110px]"
                            style={{ background: 'var(--color-halo-primary)' }}
                        />
                        <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 animate-aurora rounded-full blur-[90px] [animation-delay:-8s]"
                            style={{ background: 'var(--color-halo-secondary)' }}
                        />
                        <div className="mask-fade-bottom pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--color-grid-line)_1px,transparent_1px),linear-gradient(to_bottom,var(--color-grid-line)_1px,transparent_1px)] bg-[size:56px_56px] opacity-60" />

                        <h2 className="relative mx-auto max-w-2xl text-3xl font-display font-bold tracking-tight text-gradient md:text-5xl">
                            Ship authentication that feels engineered, not improvised.
                        </h2>

                        <p className="relative mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground md:text-lg">
                            Authrix gives your product a structured authentication and API access layer
                            without adding unnecessary complexity.
                        </p>

                        <div className="relative mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
                            <Link
                                to="/register"
                                className="btn-primary shine group inline-flex items-center justify-center gap-2 rounded-xl px-8 py-3 font-semibold transition-all duration-300 hover:-translate-y-0.5"
                            >
                                <span className="relative z-10 inline-flex items-center gap-2">
                                    Start building
                                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                                </span>
                            </Link>

                            <Link
                                to="/docs"
                                className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface-elevated/70 px-8 py-3 font-semibold text-foreground backdrop-blur transition-all duration-300 hover:-translate-y-0.5 hover:border-border-hover hover:shadow-ambient"
                            >
                                <BookOpen className="h-4 w-4 text-primary" />
                                Explore documentation
                            </Link>
                        </div>
                    </div>
                </FadeIn>
            </div>
        </section>
    );
}
