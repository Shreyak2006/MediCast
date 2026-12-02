import { useEffect, useMemo, useState } from "react";
import { getSupplyPlan } from "../api/inventory";
import type { SupplyPlan } from "../api/inventory";
import IndiaDengueMap from "../components/IndiaDengueMap";
import SeasonalityChart from "../components/SeasonalityChart";
import SupplyPlanTable from "../components/SupplyPlanTable";
import { Notice, PageHeader, Panel, Select } from "../components/ui";
import { useAuth } from "../context/useAuth";
import { formatNumber } from "../lib/format";

type MonthOption = { key: string; label: string; fullLabel: string };

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const HORIZONS = [
  { days: 15, label: "15 days" },
  { days: 30, label: "30 days" },
  { days: 60, label: "60 days" },
  { days: 90, label: "90 days" },
];

function getRecentMonths(count = 12): MonthOption[] {
  const today = new Date();
  const lastFullMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(
      lastFullMonth.getFullYear(),
      lastFullMonth.getMonth() - count + 1 + index,
      1,
    );
    const month = date.getMonth();
    return {
      key: `${date.getFullYear()}-${String(month + 1).padStart(2, "0")}`,
      label: MONTH_LABELS[month],
      fullLabel: `${MONTH_LABELS[month]} ${date.getFullYear()}`,
    };
  });
}

function Metric({
  label,
  value,
  note,
  tone = "default",
}: {
  label: string;
  value: string;
  note: string;
  tone?: "default" | "warning";
}) {
  return (
    <div className="rounded-md border border-line bg-surface px-5 py-4">
      <p className="record-label">{label}</p>
      <p
        className={`tabular-data mt-2 text-3xl font-semibold tracking-tight ${
          tone === "warning" ? "text-signal-low" : "text-ink"
        }`}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-muted">{note}</p>
    </div>
  );
}

function DashboardPage() {
  const { organization } = useAuth();
  const [plan, setPlan] = useState<SupplyPlan | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const months = useMemo(() => getRecentMonths(12), []);
  const [monthKey, setMonthKey] = useState(months[months.length - 1].key);
  const [horizonDays, setHorizonDays] = useState("30");
  const selectedMonth =
    months.find((month) => month.key === monthKey) ?? months[months.length - 1];

  useEffect(() => {
    let cancelled = false;

    async function loadPlan() {
      setIsLoading(true);
      setError("");
      try {
        const data = await getSupplyPlan({
          month: monthKey,
          days: Number(horizonDays),
        });
        if (!cancelled) {
          setPlan(data);
        }
      } catch {
        if (!cancelled) {
          setError("Could not load the supply plan. Please try again later.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadPlan();

    return () => {
      cancelled = true;
    };
  }, [monthKey, horizonDays]);

  const allItems = plan?.diseases.flatMap((disease) => disease.items) ?? [];
  const availableDiseases =
    plan?.diseases.filter((disease) => disease.expected_cases !== null) ?? [];
  const expectedCases = availableDiseases.reduce(
    (sum, disease) => sum + (disease.expected_cases ?? 0),
    0,
  );
  const belowTarget = allItems.filter((item) => (item.gap ?? 0) > 0).length;
  const needsRate = allItems.filter(
    (item) => item.status === "needs_rate",
  ).length;

  let expectedNote = "Model estimate for the selected horizon";
  if (plan && plan.diseases.length > 0) {
    expectedNote =
      availableDiseases.length === plan.diseases.length
        ? "Dengue and cholera forecasts combined"
        : `${availableDiseases.length} of ${plan.diseases.length} disease forecasts available`;
  }

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Operations overview"
        title="Dashboard"
        description="Expected cases and the medicine gap for the selected month and planning horizon."
        actions={
          organization?.name ? (
            <div className="rounded-md border border-line bg-surface px-4 py-3">
              <p className="record-label">Organization</p>
              <p className="mt-1 text-sm font-medium text-ink">
                {organization.name}
              </p>
            </div>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-end gap-3 rounded-md border border-line bg-surface px-4 py-3">
        <label className="block w-full sm:w-52">
          <span className="mb-1.5 block text-sm font-medium text-ink">
            Month
          </span>
          <Select
            value={monthKey}
            onChange={(event) => setMonthKey(event.target.value)}
            className="tabular-data"
          >
            {months.map((month) => (
              <option key={month.key} value={month.key}>
                {month.fullLabel}
              </option>
            ))}
          </Select>
        </label>
        <label className="block w-full sm:w-40">
          <span className="mb-1.5 block text-sm font-medium text-ink">
            Planning horizon
          </span>
          <Select
            value={horizonDays}
            onChange={(event) => setHorizonDays(event.target.value)}
            className="tabular-data"
          >
            {HORIZONS.map((horizon) => (
              <option key={horizon.days} value={horizon.days}>
                {horizon.label}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {isLoading && (
        <div className="rounded-md border border-line bg-surface px-5 py-8 text-sm text-muted">
          Loading supply plan…
        </div>
      )}

      {!isLoading && error && <Notice type="error">{error}</Notice>}

      {!isLoading && !error && plan && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Metric
              label="Expected cases"
              value={
                availableDiseases.length > 0 ? formatNumber(expectedCases, 1) : "—"
              }
              note={expectedNote}
            />
            <Metric
              label="Items below target"
              value={formatNumber(belowTarget)}
              note={`For the next ${horizonDays} days`}
              tone={belowTarget > 0 ? "warning" : "default"}
            />
            <Metric
              label="Items needing a rate"
              value={formatNumber(needsRate)}
              note="Set locally before they can be estimated"
              tone={needsRate > 0 ? "warning" : "default"}
            />
          </div>

          <Panel
            title="Supply plan"
            description="Required units per medicine, compared with what is on hand. Each disease has its own item list."
          >
            <SupplyPlanTable
              diseases={plan.diseases}
              emptyMessage="No demand rates are configured for this hospital yet."
            />
          </Panel>
        </>
      )}

      <section
        aria-labelledby="demand-intelligence-heading"
        className="space-y-4 border-t border-line pt-6"
      >
        <div>
          <p className="text-xs font-medium text-accent">Planning signals</p>
          <h2
            id="demand-intelligence-heading"
            className="mt-1 text-xl font-semibold tracking-tight text-ink"
          >
            Demand intelligence
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Model estimates from the trained seasonal models, not a surveillance
            feed. The map follows the month selected above.
          </p>
        </div>

        <div className="rounded-md border border-line bg-surface p-5">
          <IndiaDengueMap
            month={selectedMonth}
            selectedState={organization?.state}
          />
        </div>
        <SeasonalityChart state={organization?.state} disease="dengue" />
      </section>
    </section>
  );
}

export default DashboardPage;
