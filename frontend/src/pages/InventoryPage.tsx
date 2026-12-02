import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  addInventory,
  getInventory,
  getInventoryCover,
  removeInventory,
  updateYearlySales,
} from '../api/inventory'
import type { InventoryCoverItem, InventoryItem } from '../api/inventory'
import CoverStatus from '../components/CoverStatus'
import StockLedger from '../components/StockLedger'
import type { StockAction } from '../components/StockLedger'
import {
  Button,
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
  StatusBadge,
} from '../components/ui'
import { useAuth } from '../context/useAuth'
import { getCoverInfoFromCover } from '../lib/cover'
import { formatNumber } from '../lib/format'
import { filterBySearch } from '../lib/search'

const POSITIVE_WHOLE_NUMBER = /^\d+$/

type InventoryDialogMode = StockAction | 'sales'

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path strokeLinecap="round" d="m5 5 10 10M15 5 5 15" />
    </svg>
  )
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

function InventoryPage() {
  const { role } = useAuth()
  const isAdmin = role === 'admin'

  const [medicines, setMedicines] = useState<InventoryItem[]>([])
  const [coverItems, setCoverItems] = useState<InventoryCoverItem[]>([])
  const [medicine, setMedicine] = useState('')
  const [isLoadingMedicines, setIsLoadingMedicines] = useState(true)
  const [medicinesError, setMedicinesError] = useState('')
  const [medicineQuery, setMedicineQuery] = useState('')

  const [mode, setMode] = useState<InventoryDialogMode>('add')
  const [quantity, setQuantity] = useState('')
  const [yearlySales, setYearlySales] = useState('')
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)

  const isAdding = mode === 'add'
  const isSettingSales = mode === 'sales'

  async function loadMedicines() {
    setIsLoadingMedicines(true)
    try {
      const [items, cover] = await Promise.all([getInventory(), getInventoryCover()])
      setMedicines(items)
      setCoverItems(cover)
      setMedicine((current) => current || items[0]?.medicine || '')
      setMedicinesError('')
    } catch {
      setMedicinesError('Could not load medicines. Please try again later.')
    } finally {
      setIsLoadingMedicines(false)
    }
  }

  useEffect(() => {
    void loadMedicines()
  }, [])

  useEffect(() => {
    if (!isModalOpen) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsModalOpen(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isModalOpen])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setConfirmation('')

    const name = medicine.trim()
    const value = quantity.trim()
    const amount = Number(value)
    const yearlySalesValue = yearlySales.trim()
    const selected = medicines.find((item) => item.medicine === name)
    const isNewMedicine = isAdding && !selected

    if (!name) {
      setError('Enter a medicine name.')
      return
    }

    if (isSettingSales) {
      if (!selected) {
        setError('Choose a tracked medicine to update.')
        return
      }
      if (!POSITIVE_WHOLE_NUMBER.test(yearlySalesValue) || Number(yearlySalesValue) <= 0) {
        setError('Average sold per year must be a positive whole number.')
        return
      }
    } else {
      if (!POSITIVE_WHOLE_NUMBER.test(value) || amount <= 0) {
        setError(
          isAdding
            ? 'Quantity must be a positive whole number.'
            : 'Enter a positive whole number of units to remove.',
        )
        return
      }

      if (isNewMedicine && yearlySalesValue && !POSITIVE_WHOLE_NUMBER.test(yearlySalesValue)) {
        setError('Average sold per year must be a whole number, 0 or greater.')
        return
      }

      if (!isAdding && (!selectedItem || amount > selectedItem.quantity)) {
        setError(
          selectedItem
            ? `Only ${formatNumber(selectedItem.quantity)} units are available to remove.`
            : 'Choose a tracked medicine to remove stock.',
        )
        return
      }
    }

    setError('')
    setIsSubmitting(true)

    try {
      if (isSettingSales) {
        await updateYearlySales({ medicine: name, yearly_sales: Number(yearlySalesValue) })
      } else if (isAdding) {
        await addInventory({
          medicine: name,
          quantity: amount,
          ...(isNewMedicine && yearlySalesValue ? { yearly_sales: Number(yearlySalesValue) } : {}),
        })
      } else {
        await removeInventory({ medicine: name, quantity: amount })
      }

      await loadMedicines()
      setConfirmation(
        isSettingSales
          ? `Updated yearly sales for ${name} to ${formatNumber(Number(yearlySalesValue))}.`
          : `${isAdding ? 'Added' : 'Removed'} ${formatNumber(amount)} units ${
              isAdding ? 'to' : 'from'
            } ${name}.`,
      )
      setQuantity('')
      setYearlySales('')
      setIsModalOpen(false)
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : isSettingSales
            ? 'Could not update yearly sales. Please try again.'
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
    const nextMedicine = medicineName ?? medicines[0]?.medicine ?? ''
    const selected = medicines.find((item) => item.medicine === nextMedicine)
    setMedicine(nextMedicine)
    setMode(action)
    setQuantity(initialQuantity)
    setYearlySales(
      action === 'sales' && selected?.yearly_sales != null
        ? String(selected.yearly_sales)
        : '',
    )
    setError('')
    setConfirmation('')
    setIsModalOpen(true)
  }

  function closeModal() {
    setIsModalOpen(false)
    setError('')
  }

  function switchMode(nextMode: InventoryDialogMode) {
    const selected = medicines.find((item) => item.medicine === medicine.trim())
    setMode(nextMode)
    setQuantity('')
    setYearlySales(
      nextMode === 'sales' && selected?.yearly_sales != null
        ? String(selected.yearly_sales)
        : '',
    )
    setError('')
  }

  const totalUnits = medicines.reduce((sum, item) => sum + item.quantity, 0)
  const coverByName = Object.fromEntries(
    coverItems.map((item) => [item.name, getCoverInfoFromCover(item)]),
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
      ? getCoverInfoFromCover({
          name: medicineName,
          current_stock: previewQuantity,
          target_stock: currentCover.targetUnits,
          shortfall:
            currentCover.targetUnits === null
              ? null
              : Math.max(0, currentCover.targetUnits - previewQuantity),
          expected_daily_use:
            currentCover.targetUnits === null ? null : currentCover.targetUnits / 30,
          days_of_cover:
            currentCover.targetUnits === null || currentCover.targetUnits === 0
              ? null
              : (previewQuantity / (currentCover.targetUnits / 30)),
          status: 'ok',
          reason: currentCover.reason,
        })
      : undefined
  const visibleMedicines = filterBySearch(medicines, medicineQuery, (item) => [item.medicine])
  const restockItems = coverItems.filter((item) => (item.shortfall ?? 0) > 0)
  const visibleRestockItems = filterBySearch(restockItems, medicineQuery, (item) => [item.name])
  const totalNeeded = restockItems.reduce((sum, item) => sum + (item.shortfall ?? 0), 0)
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
        description="Track on-hand units, cover, and the stock needed to keep shelves ready."
        actions={
          isAdmin ? (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => openModal(undefined, 'add')}>
                <PlusIcon /> Add stock
              </Button>
              <Button variant="secondary" onClick={() => openModal(undefined, 'remove')}>
                <MinusIcon /> Remove stock
              </Button>
              <Button variant="secondary" onClick={() => openModal(undefined, 'sales')}>
                <PencilIcon /> Set yearly sales
              </Button>
            </div>
          ) : (
            <StatusBadge tone="neutral">Read only</StatusBadge>
          )
        }
      />

      {confirmation && <Notice type="success">{confirmation}</Notice>}

      {!isAdmin && (
        <p className="rounded-md border border-line bg-surface px-4 py-3 text-sm text-muted">
          Inventory is read-only for members. Contact an admin to add or remove stock.
        </p>
      )}

      {!isLoadingMedicines && medicinesError && <Notice type="error">{medicinesError}</Notice>}

      <Panel
        title="Stock position"
        description="Current units and the extra stock needed to reach 30-day cover."
      >
        <div className="divide-y divide-line sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Metric
            label="Medicines"
            value={formatNumber(medicines.length)}
            note="Items in this ledger"
          />
          <Metric
            label="Units on hand"
            value={formatNumber(totalUnits)}
            note="Across all medicines"
          />
          <Metric
            label="Units to restock"
            value={formatNumber(totalNeeded)}
            note="To reach 30-day cover"
            tone={totalNeeded > 0 ? 'warning' : 'default'}
          />
        </div>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel
          title="Stock ledger"
          description={`On-hand units and cover estimates for each medicine. Showing ${formatNumber(visibleMedicines.length)} of ${formatNumber(medicines.length)}.`}
          actions={
            <SearchInput
              id="inventory-search"
              label="Search medicines"
              placeholder="Search medicines…"
              value={medicineQuery}
              onChange={setMedicineQuery}
            />
          }
        >
          {isLoadingMedicines ? (
            <p className="text-sm text-muted">Loading stock ledger…</p>
          ) : (
            <StockLedger
              items={visibleMedicines}
              onAction={isAdmin ? openModal : undefined}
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

        <Panel title="Restock queue" description="Extra units needed to reach the 30-day target.">
          {isLoadingMedicines ? (
            <p className="text-sm text-muted">Loading restock needs…</p>
          ) : restockItems.length === 0 ? (
            <div className="rounded-md border border-success-line bg-success-bg px-4 py-4 text-sm text-success-ink">
              All medicines meet the 30-day target.
            </div>
          ) : visibleRestockItems.length === 0 ? (
            <div className="rounded-md border border-dashed border-line bg-paper px-4 py-6 text-center text-sm text-muted">
              No medicines in the restock queue match “{medicineQuery.trim()}”.
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {visibleRestockItems.map((item) => {
                const cover = coverByName[item.name]
                const days = cover?.days
                const neededUnits = item.shortfall ?? 0
                return (
                  <li
                    key={item.name}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{item.name}</p>
                      <p className="mt-1 text-xs text-muted">
                        {days === 0
                          ? 'No cover left'
                          : days === null || days === undefined
                            ? 'Add yearly sales to estimate'
                            : `${formatNumber(days)} days cover`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <p className="tabular-data text-sm font-medium text-signal-low">
                        +{formatNumber(neededUnits)}
                        <span className="ml-1 text-[11px] font-normal text-muted">units</span>
                      </p>
                      {isAdmin && (
                        <IconButton
                          label={`Add ${formatNumber(neededUnits)} units of ${item.name}`}
                          onClick={() => openModal(item.name, 'add', String(neededUnits))}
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

      {isAdmin && isModalOpen && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-ink/30 backdrop-blur-sm"
            onClick={closeModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="stock-modal-title"
            className="fixed left-1/2 top-16 z-50 max-h-[calc(100vh-5rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-y-auto sm:top-20 sm:max-h-[calc(100vh-6rem)]"
          >
            <Panel
              title={
                isSettingSales ? 'Set yearly sales' : isAdding ? 'Add stock' : 'Remove stock'
              }
              description={
                isSettingSales
                  ? 'Update the average units sold per year for an existing medicine.'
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
                    variant={isSettingSales ? 'primary' : 'secondary'}
                    onClick={() => switchMode('sales')}
                    className="flex-1"
                  >
                    Yearly sales
                  </Button>
                </div>

                <Field
                  label="Medicine"
                  htmlFor="stock-medicine"
                  hint={
                    isSettingSales
                      ? 'Choose a tracked medicine.'
                      : 'Choose a tracked medicine or type a new one.'
                  }
                >
                  <Input
                    id="stock-medicine"
                    list="stock-medicine-options"
                    value={medicine}
                    onChange={(event) => {
                      const nextMedicine = event.target.value
                      setMedicine(nextMedicine)
                      setError('')
                      setQuantity('')
                      if (isSettingSales) {
                        const selected = medicines.find(
                          (item) => item.medicine === nextMedicine,
                        )
                        setYearlySales(
                          selected?.yearly_sales != null ? String(selected.yearly_sales) : '',
                        )
                      }
                    }}
                    disabled={isLoadingMedicines}
                    autoFocus
                  />
                  <datalist id="stock-medicine-options">
                    {medicines.map((item) => (
                      <option key={item.medicine} value={item.medicine} />
                    ))}
                  </datalist>
                </Field>

                {(isNewMedicine || isSettingSales) && (
                  <Field
                    label="Average sold per year"
                    htmlFor="stock-yearly-sales"
                    hint={
                      isSettingSales
                        ? 'Positive whole number used to estimate cover.'
                        : 'Optional. Used to estimate cover and restock needs.'
                    }
                  >
                    <Input
                      id="stock-yearly-sales"
                      type="number"
                      min={isSettingSales ? '1' : '0'}
                      step="1"
                      inputMode="numeric"
                      placeholder="e.g. 1200"
                      value={yearlySales}
                      onChange={(event) => {
                        setYearlySales(event.target.value)
                        setError('')
                      }}
                      disabled={formDisabled}
                    />
                  </Field>
                )}

                {isSettingSales && error && <Notice type="error">{error}</Notice>}

                {!isSettingSales && (
                  <Field
                    label={isAdding ? 'Units received' : 'Units to remove'}
                    htmlFor="stock-quantity"
                    hint={
                      isAdding
                        ? 'Enter the number of units added to stock.'
                        : `Up to ${formatNumber(selectedItem?.quantity ?? 0)} units available.`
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
                )}

                {isAdding && currentCover && (currentCover.neededUnits ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuantity(String(currentCover.neededUnits))}
                    className="inline-flex items-center rounded-md border border-accent/30 bg-accent-soft px-3 py-2 text-xs font-medium text-accent transition-colors hover:bg-accent-soft/70 focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
                  >
                    Use suggested {formatNumber(currentCover.neededUnits ?? 0)} units
                  </button>
                )}

                {previewQuantity !== null && selectedItem && (
                  <dl
                    id="stock-preview"
                    className="grid grid-cols-2 divide-x divide-line rounded-md border border-line bg-paper"
                  >
                    <div className="px-4 py-3">
                      <dt className="record-label">Current stock</dt>
                      <dd className="tabular-data mt-1 text-xl font-semibold text-ink">
                        {formatNumber(selectedItem.quantity)}
                        <span className="ml-1 text-xs font-normal text-muted">units</span>
                      </dd>
                    </div>
                    <div className="px-4 py-3">
                      <dt className="record-label">{isAdding ? 'After receipt' : 'After issue'}</dt>
                      <dd
                        className={`tabular-data mt-1 text-xl font-semibold ${previewQuantity < 0 ? 'text-signal-low' : 'text-accent'}`}
                      >
                        {formatNumber(previewQuantity)}
                        <span className="ml-1 text-xs font-normal text-muted">units</span>
                      </dd>
                    </div>
                  </dl>
                )}

                {selectedItem && currentCover && (
                  <div id="stock-cover" className="rounded-md border border-line bg-surface p-4">
                    <p className="record-label">Cover outlook · model estimate</p>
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
                        ? currentCover.reason ?? 'Add yearly sales to estimate'
                        : 'Basis: 30-day backend calculation'}
                    </p>
                  </div>
                )}

                <Button type="submit" className="w-full" disabled={isSubmitting || formDisabled}>
                  {isSubmitting
                    ? isSettingSales
                      ? 'Saving…'
                      : isAdding
                        ? 'Adding…'
                        : 'Removing…'
                    : isSettingSales
                      ? 'Save yearly sales'
                      : isAdding
                        ? 'Add to stock'
                        : 'Remove from stock'}
                </Button>
              </form>
            </Panel>
          </div>
        </>
      )}
    </section>
  )
}

export default InventoryPage
