import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CreditCard,
  Loader2,
  Mail,
  Send,
} from 'lucide-react';
import { API_ENDPOINTS } from '@/constants';
import { apiInstance } from '@/lib/axiosInstance';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { FadeIn } from '@/components/motion/FadeIn';
import { Aurora } from '@/components/marketing/Aurora';
import { MarketingCTA } from '@/components/marketing/MarketingCTA';
import { toast } from 'sonner';

type Status = 'idle' | 'sending' | 'success';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Where to go next, using destinations that actually exist in the product.
 * These are real links, not placeholders.
 */
const nextSteps = [
  {
    icon: BookOpen,
    title: 'Read the documentation',
    body: 'Every authentication, API key, session and metrics endpoint the platform exposes.',
    to: '/docs',
    cta: 'Open docs',
  },
  {
    icon: CreditCard,
    title: 'Compare plans',
    body: 'Start on the free plan, then move up when your key and request needs grow.',
    to: '/pricing',
    cta: 'View pricing',
  },
];

export default function Contact() {
  const [status, setStatus] = useState<Status>('idle');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    message: '',
  });

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const validate = () => {
    const errors: Record<string, string> = {};

    if (!formData.name.trim()) {
      errors.name = 'Enter your name so we know who to reply to.';
    }
    if (!formData.email.trim()) {
      errors.email = 'Enter your email address.';
    } else if (!EMAIL_RE.test(formData.email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (!formData.message.trim()) {
      errors.message = 'Describe what you need help with.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!validate()) return;

    setStatus('sending');

    try {
      const response = await apiInstance.post(API_ENDPOINTS.GENERAL.CONTACT, {
        name: formData.name.trim(),
        email: formData.email.trim(),
        message: formData.message.trim(),
      });

      if (!response.data?.success) {
        const message =
          response.data?.message ||
          'We could not send your message. Please try again.';
        setFormError(message);
        setStatus('idle');
        toast.error(message);
        return;
      }

      setStatus('success');
      setFormData({ name: '', email: '', message: '' });
      toast.success(response.data.message || 'Message sent.');
    } catch (err) {
      // A rejected request (offline, 429, 5xx) must not leave the form stuck
      // in its sending state.
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ||
        'We could not reach the server. Check your connection and try again.';
      setFormError(message);
      setStatus('idle');
      toast.error(message);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden px-6 pb-24 pt-8 md:pt-10">
      <Aurora />

      <div className="relative mx-auto max-w-7xl">
        <FadeIn>
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface-elevated/60 px-3 py-1 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Contact
            </div>
            <h1 className="font-display text-4xl font-bold tracking-tight text-gradient md:text-5xl">
              Talk to the team behind Authrix
            </h1>
            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
              Tell us what you are building and what you need from your
              authentication layer. Messages sent here are delivered to the
              Authrix team by email.
            </p>
          </div>
        </FadeIn>

        <div className="mt-16 grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:items-start">
          <FadeIn delay={0.05}>
            <div className="space-y-6">
              <div className="card-lift gradient-ring relative overflow-hidden rounded-2xl border border-border glass-panel p-6 md:p-8">
                <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary/25 via-primary/10 to-tertiary/25 text-primary ring-1 ring-inset ring-primary/20 shadow-[0_8px_20px_var(--color-halo-primary)]">
                  <Mail className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="font-display text-xl font-bold text-foreground">
                  What to include
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  The more context you give, the faster we can help. Mention
                  your stack, the flows you are implementing, and any endpoint
                  that is behaving unexpectedly.
                </p>
                <ul className="mt-5 space-y-2 text-sm text-muted-foreground">
                  {[
                    'The authentication flow you are integrating.',
                    'Whether the question is about API keys or session handling.',
                    'Any request or response you want us to look at.',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-3">
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <span className="leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid gap-4">
                {nextSteps.map((step) => (
                  <Link
                    key={step.to}
                    to={step.to}
                    className="card-lift group rounded-2xl border border-border bg-surface-elevated/50 p-5 transition-colors hover:border-primary/40"
                  >
                    <div className="flex items-start gap-4">
                      <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <step.icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-medium text-foreground">
                          {step.title}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                          {step.body}
                        </p>
                        <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
                          {step.cta}
                          <ArrowRight
                            className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </FadeIn>

          <FadeIn delay={0.1}>
            <div className="gradient-ring relative overflow-hidden rounded-3xl border border-border glass-panel p-6 shadow-ambient md:p-8" data-ring="strong">
              {status === 'success' ? (
                <div
                  className="flex flex-col items-center justify-center py-16 text-center"
                  role="status"
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success-container text-success">
                    <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
                  </div>
                  <h2 className="mt-6 font-display text-2xl font-bold text-foreground">
                    Message sent
                  </h2>
                  <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                    Thanks for reaching out. Your message is on its way to the
                    Authrix team.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-8"
                    onClick={() => setStatus('idle')}
                  >
                    Send another message
                  </Button>
                </div>
              ) : (
                <>
                  <h2 className="font-display text-2xl font-bold text-foreground">
                    Send a message
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    All fields are required.
                  </p>

                  {formError ? (
                    <div
                      role="alert"
                      className="mt-6 rounded-xl border border-destructive/40 bg-destructive-container p-4 text-sm text-destructive"
                    >
                      {formError}
                    </div>
                  ) : null}

                  <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
                    <Input
                      label="Full name"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      autoComplete="name"
                      placeholder="Jane Doe"
                      error={fieldErrors.name}
                      disabled={status === 'sending'}
                    />

                    <Input
                      label="Work email"
                      name="email"
                      type="email"
                      value={formData.email}
                      onChange={handleChange}
                      autoComplete="email"
                      placeholder="you@company.com"
                      error={fieldErrors.email}
                      disabled={status === 'sending'}
                    />

                    <Textarea
                      label="Project details"
                      name="message"
                      value={formData.message}
                      onChange={handleChange}
                      rows={5}
                      placeholder="Describe your project requirements and use case..."
                      error={fieldErrors.message}
                      disabled={status === 'sending'}
                    />

                    <Button
                      type="submit"
                      size="lg"
                      className="w-full"
                      disabled={status === 'sending'}
                    >
                      {status === 'sending' ? (
                        <>
                          <Loader2
                            className="h-5 w-5 animate-spin"
                            aria-hidden="true"
                          />
                          Sending...
                        </>
                      ) : (
                        <>
                          Send message
                          <Send className="h-4 w-4" aria-hidden="true" />
                        </>
                      )}
                    </Button>
                  </form>
                </>
              )}
            </div>
          </FadeIn>
        </div>
      </div>

      <div className="relative mt-24">
        <MarketingCTA />
      </div>
    </div>
  );
}
