import { motion } from 'motion/react';

const steps = [
    { id: 'client', label: 'Client' },
    { id: 'auth', label: 'Auth' },
    { id: 'session', label: 'Session' },
    { id: 'apikey', label: 'API Key' },
    { id: 'policy', label: 'Policy' },
    { id: 'metrics', label: 'Metrics' },
    { id: 'response', label: 'Response' },
];

export function RequestFlowVisual() {
    return (
        <div className="relative overflow-hidden rounded-2xl border border-border bg-background/40 p-6 md:p-8">
            {/* Token-driven grid, so the same overlay reads on dark and light. */}
            <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--color-grid-line)_1px,transparent_1px),linear-gradient(to_bottom,var(--color-grid-line)_1px,transparent_1px)] bg-[size:22px_22px]" />
            <div
                className="pointer-events-none absolute -right-10 -top-16 h-40 w-40 rounded-full blur-[70px]"
                style={{ background: 'var(--color-halo-secondary)' }}
            />

            <div className="relative overflow-x-auto pb-2">
                <div className="flex min-w-[720px] items-center justify-between">
                    {steps.map((step, index) => (
                        <div key={step.id} className="flex flex-1 items-center last:flex-none">
                            <motion.div
                                initial={{ opacity: 0, scale: 0.85 }}
                                whileInView={{ opacity: 1, scale: 1 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.06 }}
                                className="flex flex-col items-center gap-2"
                            >
                                <span className="relative flex h-3.5 w-3.5 items-center justify-center">
                                    <span
                                        className="absolute inset-0 rounded-full bg-primary/25 blur-[6px]"
                                        aria-hidden="true"
                                    />
                                    <span className="relative h-2.5 w-2.5 rounded-full bg-gradient-to-br from-primary to-tertiary shadow-[0_0_14px_var(--color-halo-primary)]" />
                                </span>
                                <span className="whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                                    {step.label}
                                </span>
                            </motion.div>

                            {index < steps.length - 1 ? (
                                <div className="relative mx-3 h-px flex-1 overflow-hidden bg-border">
                                    <motion.span
                                        className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-primary to-transparent"
                                        initial={{ x: '-120%' }}
                                        animate={{ x: '320%' }}
                                        transition={{
                                            duration: 2.1,
                                            delay: index * 0.18,
                                            repeat: Infinity,
                                            repeatDelay: 0.9,
                                            ease: 'linear',
                                        }}
                                    />
                                </div>
                            ) : null}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
