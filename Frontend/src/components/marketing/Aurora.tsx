import { cn } from '@/lib/utils';

interface AuroraProps {
    /** `hero` is taller and brighter; `page` is the quieter header wash. */
    variant?: 'hero' | 'page';
    className?: string;
}

/**
 * Decorative background for marketing surfaces: three drifting colour blooms
 * over a faded technical grid. Every colour comes from a theme token, so light
 * mode gets a tinted wash instead of a dark smear.
 *
 * Purely presentational — it is hidden from the accessibility tree and never
 * intercepts pointer events. CSS stops the drift when motion is reduced.
 */
export function Aurora({ variant = 'page', className }: AuroraProps) {
    const isHero = variant === 'hero';

    return (
        <div
            aria-hidden="true"
            className={cn(
                'pointer-events-none absolute inset-x-0 top-0 overflow-hidden',
                isHero ? 'h-[680px]' : 'h-[460px]',
                className
            )}
        >
            <div
                className={cn(
                    'absolute left-1/2 -translate-x-1/2 animate-aurora rounded-full blur-[130px]',
                    isHero
                        ? '-top-48 h-[540px] w-[min(1040px,112vw)]'
                        : '-top-56 h-[420px] w-[min(820px,100vw)]'
                )}
                style={{ background: 'var(--color-halo-primary)' }}
            />

            <div
                className="absolute -top-16 right-[4%] h-[340px] w-[340px] animate-aurora rounded-full blur-[110px] [animation-delay:-7s]"
                style={{ background: 'var(--color-halo-secondary)' }}
            />

            <div
                className="absolute left-[3%] top-24 h-[280px] w-[280px] animate-aurora rounded-full blur-[100px] [animation-delay:-14s]"
                style={{ background: 'var(--color-halo-warm)' }}
            />

            <div className="mask-fade-bottom absolute inset-0 bg-[linear-gradient(to_right,var(--color-grid-line)_1px,transparent_1px),linear-gradient(to_bottom,var(--color-grid-line)_1px,transparent_1px)] bg-[size:64px_64px] opacity-70" />
        </div>
    );
}
