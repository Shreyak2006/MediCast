import { useEffect, useMemo, useState } from "react";
import { getInventory, getInventoryCover } from "../api/inventory";
import type { InventoryCoverItem, InventoryItem } from "../api/inventory";
import IndiaDengueMap from "../components/IndiaDengueMap";
import MonthlyUseChart from "../components/MonthlyUseChart";
import SeasonalityChart from "../components/SeasonalityChart";
import StockLedger from "../components/StockLedger";
import { Notice, PageHeader, Select } from "../components/ui";
import { useAuth } from "../context/useAuth";
import { getCoverInfoFromCover } from "../lib/cover";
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

function DashboardPage() {
  const { organization } = useAuth();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [coverItems, setCoverItems] = useState<InventoryCoverItem[]>([]);
  const [coverFailed, setCoverFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const months = useMemo(() => getRecentMonths(12), []);
  const [monthKey, setMonthKey] = useState(months[months.length - 1].key);
  const selectedMonth =
    months.find((month) => month.key === monthKey) ?? months[months.length - 1];

  useEffect(() => {
    let cancelled = false;

    async function loadInventory() {
      try {
        const data = await getInventory();
        if (!cancelled) {
          setItems(data);
        }
        try {
          const cover = await getInventoryCover();
          if (!cancelled) {
            setCoverItems(cover);
          }
        } catch {
          if (!cancelled) {
            setCoverItems([]);
            setCoverFailed(true);
          }
        }
      } catch {
        if (!cancelled) {
          setError("Could not load inventory. Please try again later.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadInventory();

    return () => {
      cancelled = true;
    };
  }, []);

  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
  const coverByName = Object.fromEntries(
    coverItems.map((item) => [item.name, getCoverInfoFromCover(item)]),
  );
  const unitsNeeded = coverItems.reduce(
    (sum, item) => sum + (item.shortfall ?? 0),
    0,
  );
  const unknownCount = coverItems.filter(
    (item) => item.shortfall == null,
  ).length;
  const coverUnavailable = coverFailed || unknownCount > 0;
  const gapTone =
    unitsNeeded > 0
      ? "text-signal-low"
      : coverUnavailable
        ? "text-ink"
        : "text-accent";
  let gapNote = "All items meet 30-day cover";
  if (coverFailed) {
    gapNote = "Cover estimate unavailable";
  } else if (unknownCount > 0) {
    gapNote = `${unknownCount} of ${coverItems.length} need yearly sales to estimate`;
  } else if (unitsNeeded > 0) {
    gapNote = "Units needed for target cover";
  }

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Operations overview"
        title="Dashboard"
        description="Monitor current stock, spot cover gaps, and review model-based demand estimates for planning."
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

      {isLoading && (
        <div className="rounded-md border border-line bg-surface px-5 py-8 text-sm text-muted">
          Loading inventory…
        </div>
      )}

      {!isLoading && error && <Notice type="error">{error}</Notice>}

      {!isLoading && !error && items.length === 0 && (
        <div className="rounded-md border border-dashed border-line bg-paper px-5 py-8 text-sm text-muted">
          No inventory data yet.
        </div>
      )}

      {!isLoading && !error && items.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border border-line bg-surface px-5 py-4">
              <p className="record-label">Tracked medicines</p>
              <p className="tabular-data mt-2 text-3xl font-semibold tracking-tight text-ink">
                {items.length}
              </p>
              <p className="mt-1 text-xs text-muted">
                Items in current inventory
              </p>
            </div>
            <div className="rounded-md border border-line bg-surface px-5 py-4">
              <p className="record-label">Units on hand</p>
              <p className="tabular-data mt-2 text-3xl font-semibold tracking-tight text-ink">
                {formatNumber(totalUnits)}
              </p>
              <p className="mt-1 text-xs text-muted">
                Total tracked stock units
              </p>
            </div>
            <div className="rounded-md border border-line bg-surface px-5 py-4">
              <p className="record-label">30-day gap</p>
              <p
                className={`tabular-data mt-2 text-3xl font-semibold tracking-tight ${gapTone}`}
              >
                {coverFailed ? "—" : formatNumber(unitsNeeded)}
              </p>
              <p className="mt-1 text-xs text-muted">{gapNote}</p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="record-label">Inventory</p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
                  Stock ledger
                </h2>
              </div>
              <p className="text-xs text-muted">Units and cover by medicine</p>
            </div>
            <StockLedger
              items={items}
              coverByMedicine={coverByName}
              showCoverage
            />
          </div>
        </>
      )}

      <section
        aria-labelledby="demand-intelligence-heading"
        className="space-y-4 border-t border-line pt-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-accent">Planning signals</p>
            <h2
              id="demand-intelligence-heading"
              className="mt-1 text-xl font-semibold tracking-tight text-ink"
            >
              Demand intelligence
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              Model estimates from the trained seasonal model, not a
              surveillance feed.
            </p>
          </div>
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
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="rounded-md border border-line bg-surface p-5">
            <MonthlyUseChart coverItems={coverItems} />
          </div>
          <div className="rounded-md border border-line bg-surface p-5">
            <IndiaDengueMap
              month={selectedMonth}
              selectedState={organization?.state}
            />
          </div>
        </div>
        <SeasonalityChart
          state={organization?.state}
          medicine="Dengue medicines"
        />
      </section>
    </section>
  );
}

export default DashboardPage;
