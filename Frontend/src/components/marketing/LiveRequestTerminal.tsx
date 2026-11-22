import { motion } from 'motion/react';
import { useEffect, useState } from 'react';

type LogType = 'info' | 'dim' | 'success' | 'highlight';

interface TerminalLog {
    type: LogType;
    text: string;
}

const logs: TerminalLog[] = [
    { type: 'info', text: '> POST /api/v1/auth/login' },
    { type: 'dim', text: '  Host: authrix api' },
    { type: 'dim', text: '  Content-Type: application/json' },
    { type: 'success', text: '✓ Request received' },
    { type: 'success', text: '✓ Validation passed' },
    { type: 'info', text: '→ Authenticating credentials' },
    { type: 'success', text: '✓ Authentication verified' },
    { type: 'info', text: '→ Creating session' },
    { type: 'success', text: '✓ Session created' },
    { type: 'highlight', text: '← 200 OK' },
];

/** Real cookie lifetimes from the session layer, shown as a status strip. */
const sessionFacts = [
    { label: 'acToken', value: '10m' },
    { label: 'rfToken', value: '7d' },
];

export function LiveRequestTerminal() {
    const [visibleLogs, setVisibleLogs] = useState<TerminalLog[]>([]);

    useEffect(() => {
        const timeouts: ReturnType<typeof setTimeout>[] = [];

        const runSequence = () => {
            setVisibleLogs([]);

            logs.forEach((_, index) => {
                timeouts.push(
                    setTimeout(() => {
                        setVisibleLogs(() => logs.slice(0, index + 1));
                    }, index * 320)
                );
            });

            timeouts.push(
                setTimeout(() => {
                    runSequence();
                }, logs.length * 320 + 3500)
            );
        };

        runSequence();

        return () => {
            timeouts.forEach((timeout) => clearTimeout(timeout));
        };
    }, []);

    return (
        <div className="relative mx-auto w-full max-w-2xl">
            {/* Light source behind the panel, so it reads as floating above the page. */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-6 -z-10 rounded-[2rem] blur-2xl"
                style={{ background: 'var(--color-halo-primary)', opacity: 0.7 }}
            />

            <div
                className="gradient-ring overflow-hidden rounded-2xl border border-border glass-panel text-left shadow-ambient"
                data-ring="strong"
            >
                <div className="relative flex items-center gap-2 border-b border-border bg-gradient-to-r from-surface-elevated/90 via-surface-container/70 to-surface-elevated/90 px-4 py-3">
                    <span className="h-3 w-3 rounded-full border border-error/40 bg-error/25" />
                    <span className="h-3 w-3 rounded-full border border-warning/40 bg-warning/25" />
                    <span className="h-3 w-3 rounded-full border border-success/40 bg-success/25" />
                    <span className="ml-2 font-mono text-xs text-muted-foreground">
                        authrix ~ request flow
                    </span>

                    <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-success">
                        <span className="h-1.5 w-1.5 animate-shimmer rounded-full bg-success" aria-hidden="true" />
                        live
                    </span>
                </div>

                <div className="relative min-h-[320px] overflow-hidden bg-background/60 p-6 font-mono text-sm">
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-primary/5 to-transparent"
                    />

                    {visibleLogs.map((log, index) => (
                        <motion.div
                            key={`${log.text}-${index}`}
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.18 }}
                            className={`relative mb-2 ${
                                log.type === 'success'
                                    ? 'text-success'
                                    : log.type === 'highlight'
                                        ? 'font-semibold text-primary'
                                        : log.type === 'dim'
                                            ? 'text-muted-foreground'
                                            : 'text-foreground'
                            }`}
                        >
                            {log.text}
                        </motion.div>
                    ))}

                    {visibleLogs.length < logs.length ? (
                        <motion.span
                            animate={{ opacity: [1, 0, 1] }}
                            transition={{ duration: 0.75, repeat: Infinity }}
                            className="relative ml-1 inline-block h-4 w-2 bg-primary"
                        />
                    ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border bg-surface-elevated/40 px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                    {sessionFacts.map((fact) => (
                        <span key={fact.label} className="inline-flex items-center gap-1.5">
                            <span className="h-1 w-1 rounded-full bg-primary/70" aria-hidden="true" />
                            {fact.label}
                            <span className="text-foreground/70">{fact.value}</span>
                        </span>
                    ))}
                    <span className="ml-auto inline-flex items-center gap-1.5">
                        <span className="h-1 w-1 rounded-full bg-tertiary" aria-hidden="true" />
                        HttpOnly · Secure · SameSite=Strict
                    </span>
                </div>
            </div>
        </div>
    );
}
