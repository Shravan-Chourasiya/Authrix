import { motion, type Variants } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

const fadeIn: Variants = {
    hidden: { opacity: 0, y: 12 },
    visible: {
        opacity: 1,
        y: 0,
        transition: {
            duration: 0.55,
            ease: [0.16, 1, 0.3, 1],
        },
    },
};

interface FadeInProps {
    children: ReactNode;
    delay?: number;
    className?: string;
    amount?: number;
    once?: boolean;
}

/** Tracks the OS-level motion preference without waiting for a subscription. */
function usePrefersReducedMotion() {
    const [reduced, setReduced] = useState(
        () =>
            typeof window !== 'undefined' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    useEffect(() => {
        const query = window.matchMedia('(prefers-reduced-motion: reduce)');
        const update = () => setReduced(query.matches);

        update();
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);

    return reduced;
}

export function FadeIn({
    children,
    delay = 0,
    className,
    amount = 0.25,
    once = true,
}: FadeInProps) {
    const reducedMotion = usePrefersReducedMotion();
    const ref = useRef<HTMLDivElement>(null);
    const [threshold, setThreshold] = useState(amount);

    // `amount` is a fraction of the element, so a block taller than the viewport
    // can never reach it and would stay invisible forever. Clamp the threshold
    // to a share of the viewport that is always reachable by scrolling.
    useEffect(() => {
        const element = ref.current;
        if (!element) return;

        const measure = () => {
            const height = element.offsetHeight;
            if (!height) return;

            const reachable = (window.innerHeight || 0) * 0.4;
            setThreshold(Math.min(amount, Math.max(0.01, reachable / height)));
        };

        measure();

        const observer = new ResizeObserver(measure);
        observer.observe(element);
        window.addEventListener('resize', measure);

        return () => {
            observer.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, [amount]);

    // Content must never depend on an animation to become visible.
    if (reducedMotion) {
        return <div className={className}>{children}</div>;
    }

    return (
        <motion.div
            ref={ref}
            variants={fadeIn}
            initial="hidden"
            whileInView="visible"
            viewport={{ once, amount: threshold }}
            transition={{ delay }}
            className={className}
        >
            {children}
        </motion.div>
    );
}
