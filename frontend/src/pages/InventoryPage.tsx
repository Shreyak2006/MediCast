import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { addInventory, getInventory, removeInventory } from '../api/inventory'
import type { InventoryItem } from '../api/inventory'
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
  PlusIcon,
  SearchInput,
  StatusBadge,
} from '../components/ui'
import { useAuth } from '../context/useAuth'
import { getCoverInfo } from '../lib/cover'
import { formatNumber } from '../lib/format'
import { filterBySearch } from '../lib/search'

const POSITIVE_WHOLE_NUMBER = /^\d+$/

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
    <div className="px-5 py-4 sm:px-6 sm:py-5">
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
  const [medicine, setMedicine] = useState('')
  const [isLoadingMedicines, setIsLoadingMedicines] = useState(true)
  const [medicinesError, setMedicinesError] = useState('')
  const [medicineQuery, setMedicineQuery] = useState('')

  const [mode, setMode] = useState<StockAction>('add')
  const [quantity, setQuantity] = useState('')
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)

  const isAdding = mode === 'add'

  useEffect(() => {
    let cancelled = false

    async function loadMedicines() {
      try {
        const items = await getInventory()
        if (!cancelled) {
          setMedicines(items)
          setMedicine(items[0]?.medicine ?? '')
        }
      } catch {
        if (!cancelled) {
          setMedicinesError('Could not load medicines. Please try again later.')
        }
      } finally {
        if (!cancelled) {
          setIsLoadingMedicines(false)
        }
      }
    }

    loadMedicines()

    return () => {
      cancelled = true
    }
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

    if (!name) {
      setError('Enter a medicine name.')
      return
    }

    if (!POSITIVE_WHOLE_NUMBER.test(value) || amount <= 0) {
      setError(
        isAdding
          ? 'Quantity must be a positive whole number.'
          : 'Enter a positive whole number of units to remove.',
      )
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

    setError('')
    setIsSubmitting(true)

    try {
      const item = isAdding
        ? await addInventory({ medicine: name, quantity: amount })
        : await removeInventory({ medicine: name, quantity: amount })

      setMedicines((current) =>
        current.some((entry) => entry.medicine === item.medicine)
          ? current.map((entry) => (entry.medicine === item.medicine ? item : entry))
          : [...current, item],
      )
      setConfirmation(
        `${isAdding ? 'Added' : 'Removed'} ${formatNumber(amount)} units ${
          isAdding ? 'to' : 'from'
        } ${name}.`,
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

  function openModal(medicineName?: string, action: StockAction = 'add', initialQuantity = '') {
    if (!isAdmin) return
    setMedicine(medicineName ?? medicines[0]?.medicine ?? '')
    setMode(action)
    setQuantity(initialQuantity)
    setError('')
    setConfirmation('')
    setIsModalOpen(true)
  }

  function closeModal() {
    setIsModalOpen(false)
    setError('')
  }

  function switchMode(nextMode: StockAction) {
    setMode(nextMode)
    setQuantity('')
    setError('')
  }

  const totalUnits = medicines.reduce((sum, item) => sum + item.quantity, 0)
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
  const currentCover = selectedItem ? getCoverInfo(medicineName, selectedItem.quantity) : null
  const afterCover = previewQuantity !== null ? getCoverInfo(medicineName, previewQuantity) : null
  const coverByMedicine = medicines.map((item) => ({
    item,
    cover: getCoverInfo(item.medicine, item.quantity),
  }))
  const visibleCoverItems = filterBySearch(
    coverByMedicine,
    medicineQuery,
    ({ item }) => [item.medicine],
  )
  const visibleMedicines = visibleCoverItems.map(({ item }) => item)
  const restockItems = coverByMedicine.filter(({ cover }) => cover.neededUnits > 0)
  const visibleRestockItems = filterBySearch(
    restockItems,
    medicineQuery,
    ({ item }) => [item.medicine],
  )
  const totalNeeded = restockItems.reduce((sum, { cover }) => sum + cover.neededUnits, 0)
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
            <p className="rounded-md bg-success-bg px-4 py-3 text-sm text-success-ink ring-1 ring-inset ring-success-line">
              All medicines meet the 30-day target.
            </p>
          ) : visibleRestockItems.length === 0 ? (
            <p className="rounded-md border border-dashed border-line bg-paper px-4 py-6 text-center text-sm text-muted">
              No medicines in the restock queue match “{medicineQuery.trim()}”.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {visibleRestockItems.map(({ item, cover }) => (
                <li
                  key={item.medicine}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{item.medicine}</p>
                    <p className="tabular-data mt-1 text-xs text-muted">
                      {cover.days === 0
                        ? 'No cover left'
                        : `${formatNumber(cover.days)} days cover`}{' '}
                      · add {formatNumber(cover.neededUnits)} units
                    </p>
                  </div>
                  {isAdmin && (
                    <IconButton
                      label={`Add ${formatNumber(cover.neededUnits)} units of ${item.medicine}`}
                      onClick={() => openModal(item.medicine, 'add', String(cover.neededUnits))}
                    >
                      <PlusIcon />
                    </IconButton>
                  )}
                </li>
              ))}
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
              title={isAdding ? 'Add stock' : 'Remove stock'}
              description={
                isAdding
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
                    variant={isAdding ? 'secondary' : 'primary'}
                    onClick={() => switchMode('remove')}
                    className="flex-1"
                  >
                    Remove stock
                  </Button>
                </div>

                <Field
                  label="Medicine"
                  htmlFor="stock-medicine"
                  hint="Choose a tracked medicine or type a new one."
                >
                  <Input
                    id="stock-medicine"
                    list="stock-medicine-options"
                    value={medicine}
                    onChange={(event) => {
                      setMedicine(event.target.value)
                      setError('')
                      setQuantity('')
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

                {isAdding && currentCover && currentCover.neededUnits > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuantity(String(currentCover.neededUnits))}
                    className="inline-flex items-center rounded-md border border-accent/30 bg-accent-soft px-3 py-2 text-xs font-medium text-accent transition-colors hover:bg-accent-soft/70 focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
                  >
                    Use suggested {formatNumber(currentCover.neededUnits)} units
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
                    <p className="record-label">Cover outlook · demo usage</p>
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
                    <p className="mt-3 text-[11px] text-muted">Basis: {currentCover.basis}</p>
                  </div>
                )}

                <Button type="submit" className="w-full" disabled={isSubmitting || formDisabled}>
                  {isSubmitting
                    ? isAdding
                      ? 'Adding…'
                      : 'Removing…'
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
