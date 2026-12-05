import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  addInventory,
  addMedicine,
  getInventory,
  getSupplyPlan,
  removeInventory,
  retireMedicine,
  updateDemandRate,
} from '../api/inventory'
import type { AppliesTo, InventoryItem, SupplyPlan } from '../api/inventory'
import CoverStatus from '../components/CoverStatus'
import Modal from '../components/Modal'
import StockLedger from '../components/StockLedger'
import type { StockAction } from '../components/StockLedger'
import {
  Button,
  CloseIcon,
  Field,
  IconButton,
  Input,
  MinusIcon,
  Notice,
  PageHeader,
  Panel,
  PencilIcon,
  PlusIcon,
  SearchInput,
  Select,
  StatusBadge,
  Toast,
} from '../components/ui'
import { useAuth } from '../context/useAuth'
import {
  getCoverInfoFromDays,
  getCoverInfoFromPlanMedicine,
  TARGET_DAYS,
} from '../lib/cover'
import {
  DISEASES,
  diseaseLabel,
  formatAppliesTo,
} from '../lib/demand'
import { formatNumber } from '../lib/format'
import { filterBySearch } from '../lib/search'

const POSITIVE_WHOLE_NUMBER = /^\d+$/
const DEMO_PER_CASE = '1'

type InventoryDialogMode = StockAction | 'rate'

function currentMonthKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function Metric({
  label,
  value,
  note,
  tone = 'default',
}: {
  label: string
  value: string
  note: string
  tone?: 'default' | 'warning'
}) {
  return (
    <div className="px-5 py-4">
      <p className="record-label">{label}</p>
      <p
        className={`tabular-data mt-2 text-3xl font-semibold tracking-tight ${tone === 'warning' ? 'text-signal-low' : 'text-ink'}`}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-muted">{note}</p>
    </div>
  )
}

function LedgerSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading inventory…</span>
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-4 rounded-md border border-line bg-surface px-4 py-3"
        >
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-40 max-w-full animate-pulse rounded bg-line/60 motion-reduce:animate-none" />
            <div className="h-3 w-24 animate-pulse rounded bg-line/40 motion-reduce:animate-none" />
          </div>
          <div className="h-5 w-16 shrink-0 animate-pulse rounded bg-line/60 motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  )
}

function InventoryPage() {
  const { role } = useAuth()
  const isAdmin = role === 'admin'

  const [medicines, setMedicines] = useState<InventoryItem[]>([])
  const [plan, setPlan] = useState<SupplyPlan | null>(null)
  const [medicine, setMedicine] = useState('')
  const [isLoadingMedicines, setIsLoadingMedicines] = useState(true)
  const [medicinesError, setMedicinesError] = useState('')
  const [medicineQuery, setMedicineQuery] = useState('')

  const [mode, setMode] = useState<InventoryDialogMode>('add')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('units')
  const [rateDisease, setRateDisease] = useState<string>('dengue')
  const [perCase, setPerCase] = useState('')
  const [appliesTo, setAppliesTo] = useState<AppliesTo>('all')
  const [sharePercent, setSharePercent] = useState('100')
  const [yearlySales, setYearlySales] = useState('')
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isAddingMedicine, setIsAddingMedicine] = useState(false)
  const [newMedicineName, setNewMedicineName] = useState('')
  const [newMedicineUnit, setNewMedicineUnit] = useState('')
  const [isSavingMedicine, setIsSavingMedicine] = useState(false)
  const [isConfirmingRetire, setIsConfirmingRetire] = useState(false)
  const [isRetiringMedicine, setIsRetiringMedicine] = useState(false)
  const [medicineFormError, setMedicineFormError] = useState('')

  const isAdding = mode === 'add'
  const isSettingRate = mode === 'rate'

  async function loadData({ quiet = false } = {}) {
    if (quiet) setIsRefreshing(true)
    else setIsLoadingMedicines(true)
    try {
      const [items, nextPlan] = await Promise.all([
        getInventory(),
        getSupplyPlan({ start_date: `${currentMonthKey()}-01`, days: TARGET_DAYS }),
      ])
      setMedicines(items)
      setPlan(nextPlan)
      setMedicine((current) => {
        if (items.some((item) => item.medicine === current)) return current
        return (
          items.find((item) => item.is_active)?.medicine ?? items[0]?.medicine ?? ''
        )
      })
      setMedicinesError('')
    } catch {
      setMedicinesError('Could not load inventory. Please try again later.')
    } finally {
      if (quiet) setIsRefreshing(false)
      else setIsLoadingMedicines(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [])

  function populateRateFields(item: InventoryItem | undefined, disease: string) {
    const existing = item?.rates.find((rate) => rate.disease === disease)
    if (existing) {
      setPerCase(
        existing.per_case === null ? DEMO_PER_CASE : String(existing.per_case),
      )
      setAppliesTo(existing.applies_to)
      setSharePercent(String(Math.round(existing.applies_to_share * 100)))
      return
    }
    setPerCase(DEMO_PER_CASE)
    setAppliesTo('all')
    setSharePercent('100')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setConfirmation('')

    const name = medicine.trim()
    const selected = medicines.find((item) => item.medicine === name)
    const isNewMedicine = isAdding && !selected

    if (!name) {
      setError('Enter a medicine name.')
      return
    }

    if (isSettingRate) {
      if (!selected) {
        setError('Choose a tracked medicine to set a rate.')
        return
      }

      const perCaseValue = perCase.trim()
      let parsedPerCase: number | null = null
      if (perCaseValue !== '') {
        const amount = Number(perCaseValue)
        if (!Number.isFinite(amount) || amount < 0) {
          setError('Units per case must be zero or greater, or blank to set locally.')
          return
        }
        parsedPerCase = amount
      }

      const share = Number(sharePercent)
      if (!Number.isFinite(share) || share < 0 || share > 100) {
        setError('Share of cases must be between 0 and 100.')
        return
      }

      setError('')
      setIsSubmitting(true)

      try {
        await updateDemandRate({
          medicine: name,
          disease: rateDisease,
          per_case: parsedPerCase,
          applies_to: appliesTo,
          applies_to_share: share / 100,
          yearly_sales: yearlySales === '' ? null : Number(yearlySales),
        })
        await loadData({ quiet: true })
        setConfirmation(
          `Saved the ${diseaseLabel(rateDisease)} rate for ${name}.`,
        )
        setIsModalOpen(false)
      } catch (submitError) {
        setError(
          submitError instanceof Error
            ? submitError.message
            : 'Could not save the rate. Please try again.',
        )
      } finally {
        setIsSubmitting(false)
      }
      return
    }

    const value = quantity.trim()
    const amount = Number(value)

    if (!POSITIVE_WHOLE_NUMBER.test(value) || amount <= 0) {
      setError(
        isAdding
          ? 'Quantity must be a positive whole number.'
          : 'Enter a positive whole number of units to remove.',
      )
      return
    }

    if (!isAdding && (!selected || amount > selected.quantity)) {
      setError(
        selected
          ? `Only ${formatNumber(selected.quantity)} ${selected.unit} are available to remove.`
          : 'Choose a tracked medicine to remove stock.',
      )
      return
    }

    setError('')
    setIsSubmitting(true)

    try {
      if (isAdding) {
        await addInventory({
          medicine: name,
          quantity: amount,
          ...(isNewMedicine ? { unit: unit.trim() || 'units' } : {}),
        })
      } else {
        await removeInventory({ medicine: name, quantity: amount })
      }

      await loadData({ quiet: true })
      setConfirmation(
        `${isAdding ? 'Added' : 'Removed'} ${formatNumber(amount)} ${
          selected?.unit ?? unit.trim() ?? 'units'
        } ${isAdding ? 'to' : 'from'} ${name}.`,
      )
      setQuantity('')
      setIsModalOpen(false)
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : isAdding
            ? 'Could not add stock. Please try again.'
            : 'Could not remove stock. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  function openModal(
    medicineName?: string,
    action: InventoryDialogMode = 'add',
    initialQuantity = '',
  ) {
    if (!isAdmin) return
    const nextMedicine =
      medicineName ??
      medicines.find((item) => item.is_active)?.medicine ??
      medicines[0]?.medicine ??
      ''
    const selected = medicines.find((item) => item.medicine === nextMedicine)
    const nextDisease = selected?.rates[0]?.disease ?? 'dengue'
    setMedicine(nextMedicine)
    setMode(action)
    setQuantity(initialQuantity)
    setUnit(selected?.unit ?? 'units')
    setRateDisease(nextDisease)
    populateRateFields(selected, nextDisease)
    resetMedicineManagement()
    setError('')
    setConfirmation('')
    setIsModalOpen(true)
  }

  function closeModal() {
    setIsModalOpen(false)
    setError('')
    resetMedicineManagement()
  }

  function switchMode(nextMode: InventoryDialogMode) {
    const selected = medicines.find((item) => item.medicine === medicine.trim())
    setMode(nextMode)
    setQuantity('')
    setError('')
    resetMedicineManagement()
    if (nextMode === 'rate') {
      const nextDisease = selected?.rates[0]?.disease ?? rateDisease
      setRateDisease(nextDisease)
      populateRateFields(selected, nextDisease)
    }
  }

  function changeRateDisease(disease: string) {
    setRateDisease(disease)
    populateRateFields(
      medicines.find((item) => item.medicine === medicine.trim()),
      disease,
    )
  }

  function changeMedicine(nextMedicine: string) {
    setMedicine(nextMedicine)
    setError('')
    setQuantity('')
    const selected = medicines.find((item) => item.medicine === nextMedicine)
    setUnit(selected?.unit ?? 'units')
    if (isSettingRate) {
      populateRateFields(selected, rateDisease)
    }
  }

  function resetMedicineManagement() {
    setIsAddingMedicine(false)
    setNewMedicineName('')
    setNewMedicineUnit('')
    setIsConfirmingRetire(false)
    setMedicineFormError('')
  }

  async function addNewMedicine() {
    const name = newMedicineName.trim()
    if (!name) {
      setMedicineFormError('Enter a medicine name.')
      return
    }

    setIsSavingMedicine(true)
    setMedicineFormError('')
    try {
      const created = await addMedicine(
        name,
        newMedicineUnit.trim() || undefined,
      )
      await loadData({ quiet: true })
      setMedicine(created.medicine)
      setUnit(created.unit)
      populateRateFields(created, rateDisease)
      setIsAddingMedicine(false)
      setNewMedicineName('')
      setNewMedicineUnit('')
      setConfirmation(`${created.medicine} was added.`)
    } catch (addError) {
      setMedicineFormError(
        addError instanceof Error
          ? addError.message
          : 'Could not add medicine. Please try again.',
      )
    } finally {
      setIsSavingMedicine(false)
    }
  }

  async function retireSelectedMedicine() {
    if (!selectedItem) return

    const name = selectedItem.medicine
    const fallback = medicines.find(
      (item) => item.is_active && item.medicine !== name,
    )

    setIsRetiringMedicine(true)
    setMedicineFormError('')
    try {
      await retireMedicine(name)
      await loadData({ quiet: true })
      setIsConfirmingRetire(false)
      if (fallback) {
        setMedicine(fallback.medicine)
        setUnit(fallback.unit)
        const nextDisease = fallback.rates[0]?.disease ?? rateDisease
        setRateDisease(nextDisease)
        populateRateFields(fallback, nextDisease)
      } else {
        setMedicine('')
        populateRateFields(undefined, rateDisease)
      }
      setConfirmation(`${name} was retired.`)
    } catch (retireError) {
      setMedicineFormError(
        retireError instanceof Error
          ? retireError.message
          : 'Could not retire medicine. Please try again.',
      )
    } finally {
      setIsRetiringMedicine(false)
    }
  }

  const coverByName = Object.fromEntries(
    (plan?.medicines ?? []).map((item) => [
      item.medicine,
      getCoverInfoFromPlanMedicine(item),
    ]),
  )
  const medicineName = medicine.trim()
  const selectedItem = medicines.find((item) => item.medicine === medicineName)
  const quantityValue = quantity.trim()
  const enteredQuantity = Number(quantityValue)
  const hasValidQuantity =
    POSITIVE_WHOLE_NUMBER.test(quantityValue) &&
    enteredQuantity > 0 &&
    (isAdding || !selectedItem || enteredQuantity <= selectedItem.quantity)
  const previewQuantity =
    selectedItem && hasValidQuantity
      ? isAdding
        ? selectedItem.quantity + enteredQuantity
        : selectedItem.quantity - enteredQuantity
      : null
  const currentCover = coverByName[medicineName]
  const afterCover =
    previewQuantity !== null && currentCover && currentCover.targetUnits !== null
      ? getCoverInfoFromDays({
          days:
            currentCover.targetUnits > 0
              ? previewQuantity / (currentCover.targetUnits / TARGET_DAYS)
              : TARGET_DAYS,
          targetUnits: currentCover.targetUnits,
          currentStock: previewQuantity,
          unit: selectedItem?.unit ?? 'units',
        })
      : undefined
  const visibleMedicines = filterBySearch(medicines, medicineQuery, (item) => [
    item.medicine,
    ...item.rates.map((rate) => diseaseLabel(rate.disease)),
  ])
  const restockItems = (plan?.medicines ?? []).filter((item) => (item.gap ?? 0) > 0)
  const visibleRestockItems = filterBySearch(restockItems, medicineQuery, (item) => [
    item.medicine,
    ...item.diseases.map(diseaseLabel),
  ])
  const activeMedicines = medicines.filter((item) => item.is_active)
  const needRateCount = activeMedicines.filter(
    (item) =>
      item.rates.length === 0 ||
      item.rates.some((rate) => rate.per_case === null),
  ).length
  const belowTargetCount = restockItems.length
  const retiredWithStock = medicines.filter(
    (item) => !item.is_active && item.quantity > 0,
  )
  const isNewMedicine = isAdding && medicineName.length > 0 && !selectedItem
  const formDisabled = isLoadingMedicines || (!isAdding && medicines.length === 0)
  const describedBy =
    [
      error ? 'stock-quantity-error' : null,
      previewQuantity !== null ? 'stock-preview' : null,
      currentCover ? 'stock-cover' : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Stock management"
        title="Inventory"
        description="Track on-hand items, the diseases they serve, and the stock needed for the current demand plan."
        actions={
          isAdmin ? (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => openModal(undefined, 'add')}>
                <PlusIcon /> Add stock
              </Button>
              <Button variant="secondary" onClick={() => openModal(undefined, 'remove')}>
                <MinusIcon /> Remove stock
              </Button>
              <Button variant="secondary" onClick={() => openModal(undefined, 'rate')}>
                <PencilIcon /> Set usage rate
              </Button>
            </div>
          ) : (
            <StatusBadge tone="neutral">Read only</StatusBadge>
          )
        }
      />

      {confirmation && (
        <Toast message={confirmation} onDismiss={() => setConfirmation('')} />
      )}

      {!isAdmin && (
        <p className="rounded-md border border-line bg-surface px-4 py-3 text-sm text-muted">
          Inventory is read-only for members. Contact an admin to add or remove stock.
        </p>
      )}

      {retiredWithStock.length > 0 && (
        <Notice type="error">
          {retiredWithStock.length === 1
            ? `${retiredWithStock[0].medicine} is retired but still holds stock.`
            : `${retiredWithStock.length} retired items still hold stock.`}{' '}
          Transfer that quantity to a current medicine so it is counted in the
          demand plan.
        </Notice>
      )}

      {!isLoadingMedicines && medicinesError && <Notice type="error">{medicinesError}</Notice>}

      <Panel
        title="Stock position"
        description="Counts, not summed units: tablets, litres, and sets cannot be added together."
      >
        <div className="divide-y divide-line sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Metric
            label="Medicines"
            value={formatNumber(medicines.length)}
            note="Items tracked for this hospital"
          />
          <Metric
            label="Below target"
            value={formatNumber(belowTargetCount)}
            note="For the next 30 days"
            tone={belowTargetCount > 0 ? 'warning' : 'default'}
          />
          <Metric
            label="Need a rate"
            value={formatNumber(needRateCount)}
            note="Before their demand can be estimated"
            tone={needRateCount > 0 ? 'warning' : 'default'}
          />
        </div>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel
          title="Stock items"
          description={`On-hand items, units, and the diseases they serve. Showing ${formatNumber(visibleMedicines.length)} of ${formatNumber(medicines.length)}.`}
          actions={
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <SearchInput
                id="inventory-search"
                label="Search medicines"
                placeholder="Search medicines…"
                value={medicineQuery}
                onChange={setMedicineQuery}
              />
              {isRefreshing && (
                <span className="shrink-0 text-xs text-muted" aria-live="polite">
                  Refreshing…
                </span>
              )}
            </div>
          }
        >
          {isLoadingMedicines ? (
            <LedgerSkeleton rows={5} />
          ) : (
            <StockLedger
              items={visibleMedicines}
              onSetRate={isAdmin ? (name) => openModal(name, 'rate') : undefined}
              showCoverage
              coverByMedicine={coverByName}
              emptyMessage={
                medicineQuery.trim()
                  ? `No medicines match “${medicineQuery.trim()}”`
                  : 'No medicines yet'
              }
            />
          )}
        </Panel>

        <Panel
          title="Restock queue"
          description="Items with a gap in the current 30-day demand plan."
        >
          {isLoadingMedicines ? (
            <LedgerSkeleton rows={3} />
          ) : restockItems.length === 0 ? (
            <div className="rounded-md border border-success-line bg-success-bg px-4 py-4 text-sm text-success-ink">
              All rated medicines meet the 30-day target.
            </div>
          ) : visibleRestockItems.length === 0 ? (
            <div className="rounded-md border border-dashed border-line bg-paper px-4 py-6 text-center text-sm text-muted">
              No medicines in the restock queue match “{medicineQuery.trim()}”.
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {visibleRestockItems.map((item) => {
                const cover = coverByName[item.medicine]
                const days = cover?.days
                const neededUnits = item.gap ?? 0
                return (
                  <li
                    key={item.medicine}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{item.medicine}</p>
                      <p className="mt-1 text-xs text-muted">
                        {days === 0
                          ? 'No cover left'
                          : days === null || days === undefined
                            ? 'Cover unavailable'
                            : `${formatNumber(days)} days cover`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <p className="tabular-data text-sm font-medium text-signal-low">
                        +{formatNumber(neededUnits)}
                        <span className="ml-1 text-[11px] font-normal text-muted">
                          {item.unit}
                        </span>
                      </p>
                      {isAdmin && (
                        <IconButton
                          label={`Add ${formatNumber(neededUnits)} ${item.unit} of ${item.medicine}`}
                          onClick={() =>
                            openModal(item.medicine, 'add', String(neededUnits))
                          }
                        >
                          <PlusIcon />
                        </IconButton>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      {isAdmin && (
        <Modal
          open={isModalOpen}
          onClose={closeModal}
          labelledBy="stock-modal-title"
          size="md"
        >
          <Panel
            titleId="stock-modal-title"
            title={
              isSettingRate
                ? 'Set usage rate'
                : isAdding
                  ? 'Add stock'
                  : 'Remove stock'
            }
            description={
              isSettingRate
                ? 'Choose how many units one case needs, and which cases the rate applies to.'
                : isAdding
                  ? 'Record units received into this ledger.'
                  : 'Record units issued or used from this ledger.'
            }
            actions={
              <IconButton label="Close stock form" onClick={closeModal}>
                <CloseIcon />
              </IconButton>
            }
          >
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="flex gap-2 border-b border-line pb-5">
                  <Button
                    type="button"
                    variant={isAdding ? 'primary' : 'secondary'}
                    onClick={() => switchMode('add')}
                    className="flex-1"
                  >
                    Add stock
                  </Button>
                  <Button
                    type="button"
                    variant={mode === 'remove' ? 'primary' : 'secondary'}
                    onClick={() => switchMode('remove')}
                    className="flex-1"
                  >
                    Remove stock
                  </Button>
                  <Button
                    type="button"
                    variant={isSettingRate ? 'primary' : 'secondary'}
                    onClick={() => switchMode('rate')}
                    className="flex-1"
                  >
                    Usage rate
                  </Button>
                </div>

                <Field
                  label="Medicine"
                  htmlFor="stock-medicine"
                  hint={
                    isSettingRate
                      ? 'Choose a tracked medicine.'
                      : 'Choose a tracked medicine or type a new one.'
                  }
                >
                  {isSettingRate ? (
                    <Select
                      id="stock-medicine"
                      value={medicine}
                      onChange={(event) => changeMedicine(event.target.value)}
                      disabled={formDisabled}
                      autoFocus
                    >
                      {medicines.map((item) => (
                        <option key={item.medicine} value={item.medicine}>
                          {item.medicine}
                          {!item.is_active ? ' (retired)' : ''}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <>
                      <Input
                        id="stock-medicine"
                        list="stock-medicine-options"
                        value={medicine}
                        onChange={(event) => changeMedicine(event.target.value)}
                        disabled={isLoadingMedicines}
                        autoFocus
                      />
                      <datalist id="stock-medicine-options">
                        {medicines.map((item) => (
                          <option key={item.medicine} value={item.medicine} />
                        ))}
                      </datalist>
                    </>
                  )}
                </Field>

                {isSettingRate && (
                  <div className="rounded-md border border-line bg-paper p-4">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setIsAddingMedicine((current) => !current)
                          setIsConfirmingRetire(false)
                          setMedicineFormError('')
                        }}
                      >
                        {isAddingMedicine ? 'Cancel new medicine' : 'Add new medicine'}
                      </Button>
                      {selectedItem?.is_active && (
                        <Button
                          type="button"
                          variant="danger"
                          onClick={() => {
                            setIsConfirmingRetire(true)
                            setIsAddingMedicine(false)
                            setMedicineFormError('')
                          }}
                        >
                          Retire medicine
                        </Button>
                      )}
                    </div>

                    {isAddingMedicine && (
                      <div
                        className="mt-4 space-y-4"
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            void addNewMedicine()
                          }
                        }}
                      >
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label="Medicine name" htmlFor="new-medicine-name">
                            <Input
                              id="new-medicine-name"
                              value={newMedicineName}
                              onChange={(event) => {
                                setNewMedicineName(event.target.value)
                                setMedicineFormError('')
                              }}
                              disabled={isSavingMedicine}
                              placeholder="e.g. Doxycycline"
                              autoFocus
                            />
                          </Field>
                          <Field
                            label="Unit"
                            htmlFor="new-medicine-unit"
                            hint="Defaults to “units”."
                          >
                            <Input
                              id="new-medicine-unit"
                              value={newMedicineUnit}
                              onChange={(event) => {
                                setNewMedicineUnit(event.target.value)
                                setMedicineFormError('')
                              }}
                              disabled={isSavingMedicine}
                              placeholder="e.g. tablets"
                            />
                          </Field>
                        </div>
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setIsAddingMedicine(false)
                              setNewMedicineName('')
                              setNewMedicineUnit('')
                              setMedicineFormError('')
                            }}
                            disabled={isSavingMedicine}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            onClick={() => void addNewMedicine()}
                            disabled={isSavingMedicine || !newMedicineName.trim()}
                          >
                            {isSavingMedicine ? 'Adding…' : 'Add medicine'}
                          </Button>
                        </div>
                      </div>
                    )}

                    {isConfirmingRetire && selectedItem && (
                      <div className="mt-4 rounded-md border border-danger-line bg-danger-bg p-3">
                        <p className="text-sm text-danger-ink">
                          Retire {selectedItem.medicine}? It will be excluded from the
                          demand plan. Stock and history are kept.
                        </p>
                        <div className="mt-3 flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setIsConfirmingRetire(false)
                              setMedicineFormError('')
                            }}
                            disabled={isRetiringMedicine}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            variant="danger"
                            onClick={() => void retireSelectedMedicine()}
                            disabled={isRetiringMedicine}
                          >
                            {isRetiringMedicine ? 'Retiring…' : 'Retire medicine'}
                          </Button>
                        </div>
                      </div>
                    )}

                    {medicineFormError && (
                      <div className="mt-4">
                        <Notice type="error">{medicineFormError}</Notice>
                      </div>
                    )}
                  </div>
                )}

                {isSettingRate ? (
                  <>
                    <Field
                      label="Disease"
                      htmlFor="rate-disease"
                      hint="Each rate belongs to one disease."
                    >
                      <Select
                        id="rate-disease"
                        value={rateDisease}
                        onChange={(event) => changeRateDisease(event.target.value)}
                        disabled={formDisabled}
                      >
                        {DISEASES.map((disease) => (
                          <option key={disease} value={disease}>
                            {diseaseLabel(disease)}
                          </option>
                        ))}
                      </Select>
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field
                        label="Units per case"
                        htmlFor="rate-per-case"
                        hint="Prefilled with a demo value; clear it to set locally."
                      >
                        <Input
                          id="rate-per-case"
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          placeholder="e.g. 12"
                          value={perCase}
                          onChange={(event) => {
                            setPerCase(event.target.value)
                            setError('')
                          }}
                          disabled={formDisabled}
                          className="tabular-data"
                        />
                      </Field>

                      <Field
                        label="Share of cases (%)"
                        htmlFor="rate-share"
                        hint="100 means every case. Use less if only some cases need it."
                      >
                        <Input
                          id="rate-share"
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          inputMode="decimal"
                          value={sharePercent}
                          onChange={(event) => {
                            setSharePercent(event.target.value)
                            setError('')
                          }}
                          disabled={formDisabled}
                          className="tabular-data"
                        />
                      </Field>

                      <Field
                        label="Yearly usage"
                        htmlFor="rate-yearly-sales"
                        hint="Total units used per year, in the medicine's own unit. Blank clears it."
                      >
                        <Input
                          id="rate-yearly-sales"
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          placeholder="e.g. 1200"
                          value={yearlySales}
                          onChange={(event) => {
                            const v = event.target.value
                            setYearlySales(v === '' ? '' : v)
                            setError('')
                          }}
                          disabled={formDisabled}
                          className="tabular-data"
                        />
                      </Field>
                    </div>

                    {selectedItem && selectedItem.rates.length > 0 && (
                      <div className="rounded-md border border-line bg-paper px-4 py-3 text-xs text-muted">
                        <p className="font-medium text-ink">
                          Current rates for {selectedItem.medicine}
                        </p>
                        <ul className="mt-2 space-y-1">
                          {selectedItem.rates.map((rate) => (
                            <li key={rate.disease}>
                              {diseaseLabel(rate.disease)}:{' '}
                              {rate.per_case === null
                                ? 'set locally'
                                : `${formatNumber(rate.per_case, 2)} ${selectedItem.unit} per case`}{' '}
                              · {formatAppliesTo(rate)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {isNewMedicine && (
                      <Field
                        label="Unit"
                        htmlFor="stock-unit"
                        hint="Tablets, litres, sets, courses, blisters…"
                      >
                        <Input
                          id="stock-unit"
                          value={unit}
                          onChange={(event) => {
                            setUnit(event.target.value)
                            setError('')
                          }}
                          disabled={formDisabled}
                          placeholder="e.g. tablets"
                        />
                      </Field>
                    )}

                    <Field
                      label={
                        isAdding
                          ? `Units received${selectedItem ? ` (${selectedItem.unit})` : ''}`
                          : `Units to remove${selectedItem ? ` (${selectedItem.unit})` : ''}`
                      }
                      htmlFor="stock-quantity"
                      hint={
                        isAdding
                          ? 'Enter the number of units added to stock.'
                          : `Up to ${formatNumber(selectedItem?.quantity ?? 0)} ${selectedItem?.unit ?? 'units'} available.`
                      }
                      error={error}
                      errorId="stock-quantity-error"
                    >
                      <Input
                        id="stock-quantity"
                        type="number"
                        min="1"
                        max={isAdding ? undefined : selectedItem?.quantity}
                        step="1"
                        inputMode="numeric"
                        placeholder={isAdding ? 'e.g. 50' : 'e.g. 10'}
                        value={quantity}
                        onChange={(event) => {
                          setQuantity(event.target.value)
                          setError('')
                        }}
                        disabled={formDisabled}
                        aria-invalid={Boolean(error)}
                        aria-describedby={describedBy}
                        className="tabular-data"
                      />
                    </Field>
                  </>
                )}

                {isSettingRate && error && <Notice type="error">{error}</Notice>}

                {!isSettingRate &&
                  isAdding &&
                  currentCover &&
                  (currentCover.neededUnits ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setQuantity(String(currentCover.neededUnits))}
                      className="inline-flex items-center rounded-md border border-accent/30 bg-accent-soft px-3 py-2 text-xs font-medium text-accent transition-colors hover:bg-accent-soft/70 focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
                    >
                      Use suggested {formatNumber(currentCover.neededUnits ?? 0)}{' '}
                      {selectedItem?.unit ?? 'units'}
                    </button>
                  )}

                {!isSettingRate && previewQuantity !== null && selectedItem && (
                  <dl
                    id="stock-preview"
                    className="grid grid-cols-2 divide-x divide-line rounded-md border border-line bg-paper"
                  >
                    <div className="px-4 py-3">
                      <dt className="record-label">Current stock</dt>
                      <dd className="tabular-data mt-1 text-xl font-semibold text-ink">
                        {formatNumber(selectedItem.quantity)}
                        <span className="ml-1 text-xs font-normal text-muted">
                          {selectedItem.unit}
                        </span>
                      </dd>
                    </div>
                    <div className="px-4 py-3">
                      <dt className="record-label">{isAdding ? 'After receipt' : 'After issue'}</dt>
                      <dd
                        className={`tabular-data mt-1 text-xl font-semibold ${previewQuantity < 0 ? 'text-signal-low' : 'text-accent'}`}
                      >
                        {formatNumber(previewQuantity)}
                        <span className="ml-1 text-xs font-normal text-muted">
                          {selectedItem.unit}
                        </span>
                      </dd>
                    </div>
                  </dl>
                )}

                {!isSettingRate && selectedItem && currentCover && (
                  <div id="stock-cover" className="rounded-md border border-line bg-surface p-4">
                    <p className="record-label">Cover outlook · demand plan</p>
                    <div className="mt-3 grid gap-4 sm:grid-cols-2 sm:divide-x sm:divide-line">
                      <div>
                        <p className="text-xs text-muted">Now</p>
                        <div className="mt-2">
                          <CoverStatus info={currentCover} compact />
                        </div>
                      </div>
                      <div>
                        <p className="text-xs text-muted">After</p>
                        <div className="mt-2">
                          {afterCover ? (
                            <CoverStatus info={afterCover} compact />
                          ) : (
                            <span className="text-xs text-muted">Enter a quantity</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 text-[11px] text-muted">
                      {currentCover.level === 'unknown'
                        ? currentCover.reason ?? 'Set a per-case rate to estimate cover'
                        : 'Basis: 30-day demand plan'}
                    </p>
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={isSubmitting || formDisabled}
                >
                  {isSubmitting
                    ? isSettingRate
                      ? 'Saving…'
                      : isAdding
                        ? 'Adding…'
                        : 'Removing…'
                    : isSettingRate
                      ? 'Save usage rate'
                      : isAdding
                        ? 'Add to stock'
                        : 'Remove from stock'}
                </Button>
              </form>
          </Panel>
        </Modal>
      )}
    </section>
  )
}

export default InventoryPage
