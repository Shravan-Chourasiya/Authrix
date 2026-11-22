import type { ReactNode } from 'react';
import { FadeIn } from '@/components/motion/FadeIn';

interface SectionHeadingProps {
    eyebrow?: string;
    title: string;
    description?: string;
    align?: 'left' | 'center';
    /**
     * Heading level to render. Use `h1` for the primary heading of a page so
     * every route exposes exactly one top-level heading; inner sections keep
     * the default `h2`.
     */
    as?: 'h1' | 'h2';
    children?: ReactNode;
}

export function SectionHeading({
    eyebrow,
    title,
    description,
    align = 'center',
    as: Heading = 'h2',
    children,
}: SectionHeadingProps) {
    const alignment =
        align === 'center'
            ? 'text-center mx-auto'
            : 'text-left';

    return (
        <FadeIn className={`max-w-3xl ${alignment}`}>
            {eyebrow ? (
                <div className="gradient-ring mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface-elevated/70 px-3 py-1 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground backdrop-blur">
                    <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-gradient-to-br from-primary to-tertiary shadow-[0_0_10px_var(--color-halo-primary)]"
                    />
                    {eyebrow}
                </div>
            ) : null}

            <Heading className="text-3xl font-display font-bold tracking-tight text-gradient md:text-4xl">
                {title}
            </Heading>

            {description ? (
                <p className="mt-4 text-base leading-relaxed text-muted-foreground md:text-lg">
                    {description}
                </p>
            ) : null}

            {children}
        </FadeIn>
    );
}