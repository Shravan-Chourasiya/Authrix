import { Link, useNavigate } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/Badge"
import { PageHeader } from "@/components/Layout/PageHeader"
import { Check } from "lucide-react"
import { PRICING_PLANS, SUBSCRIPTION_PLANS } from "@/constants"

const SettingsBilling = () => {
  const navigate = useNavigate()

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Billing"
        description="Plans, pricing and upgrades."
      />

      <div className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
        <h2 className="text-h5 font-semibold text-on-surface">Your subscription</h2>
        <p className="mt-2 text-sm text-secondary">
          The API does not currently expose your active subscription to the
          dashboard, so this page cannot show which plan you are on or when it
          renews. Your plan and its expiry are visible to Authrix administrators,
          and the plan you purchase below is applied to your account immediately.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {PRICING_PLANS.map((plan) => {
          const config = SUBSCRIPTION_PLANS[plan.title]
          return (
            <section
              key={plan.title}
              className="flex flex-col rounded-lg border border-outline-variant bg-surface-container-lowest p-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-h5 font-semibold text-on-surface">
                  {plan.title}
                </h3>
                {plan.isFeatured && <Badge variant="active">Most keys</Badge>}
              </div>
              <p className="mt-3">
                <span className="text-h3 font-bold text-on-surface">
                  ${plan.price}
                </span>
                <span className="text-sm text-secondary">
                  {" "}
                  / {config.duration} months
                </span>
              </p>
              <ul className="mt-4 flex-1 space-y-2">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2 text-sm text-secondary">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-success"
                      aria-hidden="true"
                    />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                {plan.price === 0 ? (
                  <Button variant="outline" className="w-full" asChild>
                    <Link to="/keys">Use the free plan</Link>
                  </Button>
                ) : (
                  <Button
                    className="w-full"
                    onClick={() =>
                      navigate(`/checkout?plan=${encodeURIComponent(plan.title)}`)
                    }
                  >
                    Choose {plan.title}
                  </Button>
                )}
              </div>
              {config.autoRenew && (
                <p className="mt-3 text-xs text-secondary">
                  Renews automatically at the end of the term.
                </p>
              )}
            </section>
          )
        })}
      </div>

      <div className="rounded-lg border border-outline-variant bg-surface-container-lowest p-6">
        <h2 className="text-h5 font-semibold text-on-surface">Payment history</h2>
        <p className="mt-2 text-sm text-secondary">
          Payment and transaction records are not exposed through the dashboard API.
          Support can retrieve them for your account on request.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link to="/pricing">Compare plans</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link to="/contact">Contact support</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}

export default SettingsBilling
