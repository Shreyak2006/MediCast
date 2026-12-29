import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  acceptTransfer,
  cancelTransfer,
  createTransfer,
  dispatchTransfer,
  getAvailableSurplus,
  getTransfers,
  receiveTransfer,
  rejectTransfer,
} from '../api/transfers'
import type {
  SurplusOffer,
  TransferRecord,
  TransferStatus,
  TransfersOverview,
} from '../api/transfers'
import Modal from '../components/Modal'
import {
  Button,
  CloseIcon,
  Field,
  IconButton,
  Input,
  Notice,
  PageHeader,
  Panel,
  RefreshIcon,
  SearchInput,
  StatusBadge,
  Toast,
} from '../components/ui'
import { formatDateTime, formatNumber } from '../lib/format'
import { filterBySearch } from '../lib/search'

const POSITIVE_WHOLE_NUMBER = /^\d+$/

function statusTone(
  status: TransferStatus,
): 'neutral' | 'positive' | 'warning' | 'danger' | 'accent' {
  if (status === 'received') return 'positive'
  if (status === 'accepted') return 'accent'
  if (status === 'requested' || status === 'dispatched') return 'warning'
  if (status === 'rejected') return 'danger'
  return 'neutral'
}

function statusLabel(status: TransferStatus): string {
  if (status === 'requested') return 'Requested'
  if (status === 'accepted') return 'Accepted'
  if (status === 'dispatched') return 'Dispatched'
  if (status === 'received') return 'Received'
  if (status === 'rejected') return 'Rejected'
  return 'Cancelled'
}

function SummaryMetric({
  label,
  value,
  note,
}: {
  label: string
  value: string
  note: string
}) {
  return (
    <div className="rounded-xl border border-line bg-paper/70 px-5 py-4">
      <p className="record-label">{label}</p>
      <p className="tabular-data mt-1.5 text-3xl font-semibold tracking-tight text-ink">
        {value}
      </p>
      <p className="mt-1 text-xs text-muted">{note}</p>
    </div>
  )
}

function TransfersPage() {
  const [offers, setOffers] = useState<SurplusOffer[]>([])
  const [overview, setOverview] = useState<TransfersOverview>({
    incoming: [],
    outgoing: [],
  })
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [toastMessage, setToastMessage] = useState('')
  const [offerQuery, setOfferQuery] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)

  const [selectedOffer, setSelectedOffer] = useState<SurplusOffer | null>(null)
  const [requestQty, setRequestQty] = useState('')
  const [requestError, setRequestError] = useState('')
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false)

  async function loadAll({ quiet = false } = {}) {
    if (quiet) setIsRefreshing(true)
    else setIsLoading(true)
    setLoadError('')
    try {
      const [nextOffers, nextOverview] = await Promise.all([
        getAvailableSurplus(),
        getTransfers(),
      ])
      setOffers(nextOffers)
      setOverview(nextOverview)
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Could not load stock transfers.',
      )
    } finally {
      if (quiet) setIsRefreshing(false)
      else setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadAll()
  }, [])

  function openRequestModal(offer: SurplusOffer) {
    const suggested = Math.min(offer.requester_shortfall, offer.available_surplus)
    setSelectedOffer(offer)
    setRequestQty(String(Math.max(1, suggested)))
    setRequestError('')
    setActionError('')
  }

  function setSuggestedQuantity() {
    if (!selectedOffer) return
    const suggested = Math.min(
      selectedOffer.requester_shortfall,
      selectedOffer.available_surplus,
    )
    setRequestQty(String(Math.max(1, suggested)))
    setRequestError('')
  }

  function setMaxQuantity() {
    if (!selectedOffer) return
    setRequestQty(String(Math.max(1, selectedOffer.available_surplus)))
    setRequestError('')
  }

  function closeRequestModal() {
    if (isSubmittingRequest) return
    setSelectedOffer(null)
    setRequestError('')
  }

  async function handleCreateTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedOffer) return

    const trimmed = requestQty.trim()
    const amount = Number(trimmed)
    if (!POSITIVE_WHOLE_NUMBER.test(trimmed) || amount <= 0) {
      setRequestError('Enter a positive whole number.')
      return
    }
    if (amount > selectedOffer.available_surplus) {
      setRequestError(
        `Cannot exceed available surplus (${formatNumber(selectedOffer.available_surplus)} ${selectedOffer.supplier_unit}).`,
      )
      return
    }

    setRequestError('')
    setIsSubmittingRequest(true)
    try {
      await createTransfer({
        from_hospital_id: selectedOffer.supplier_hospital_id,
        from_medicine_id: selectedOffer.supplier_medicine_id,
        to_medicine_id: selectedOffer.requester_medicine_id,
        quantity: amount,
      })
      const msg = `Requested ${formatNumber(amount)} ${selectedOffer.supplier_unit} of ${selectedOffer.supplier_medicine} from ${selectedOffer.supplier_hospital_name}.`
      setSelectedOffer(null)
      setToastMessage(msg)
      await loadAll({ quiet: true })
    } catch (error) {
      setRequestError(
        error instanceof Error ? error.message : 'Could not create transfer request.',
      )
    } finally {
      setIsSubmittingRequest(false)
    }
  }

  async function runTransition(
    transfer: TransferRecord,
    action: 'accept' | 'reject' | 'cancel' | 'dispatch' | 'receive',
  ) {
    setBusyId(transfer.id)
    setActionError('')
    try {
      if (action === 'accept') {
        await acceptTransfer(transfer.id)
        setToastMessage(`Accepted request #${transfer.id} for ${transfer.medicine}.`)
      } else if (action === 'reject') {
        await rejectTransfer(transfer.id)
        setToastMessage(`Rejected request #${transfer.id}.`)
      } else if (action === 'cancel') {
        await cancelTransfer(transfer.id)
        setToastMessage(`Cancelled request #${transfer.id}.`)
      } else if (action === 'dispatch') {
        await dispatchTransfer(transfer.id)
        setToastMessage(
          `Dispatched ${formatNumber(transfer.quantity)} ${transfer.unit} of ${transfer.medicine}.`,
        )
      } else {
        await receiveTransfer(transfer.id)
        setToastMessage(
          `Received ${formatNumber(transfer.quantity)} ${transfer.unit} of ${transfer.medicine} into inventory.`,
        )
      }
      await loadAll({ quiet: true })
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not update transfer status.',
      )
    } finally {
      setBusyId(null)
    }
  }

  const visibleOffers = filterBySearch(offers, offerQuery, (offer) => [
    offer.supplier_medicine,
    offer.requester_medicine,
    offer.supplier_hospital_name,
    offer.supplier_state,
    offer.supplier_district ?? '',
  ])

  const activeIncoming = overview.incoming.filter(
    (t) => t.status === 'requested' || t.status === 'accepted',
  ).length
  const activeOutgoing = overview.outgoing.filter(
    (t) => t.status === 'requested' || t.status === 'accepted' || t.status === 'dispatched',
  ).length

  return (
    <section className="space-y-6">
      <PageHeader
        kicker="Mutual aid"
        title="Transfers"
        description="Request spare stock from other hospitals for medicines with a 30-day shortfall, and manage incoming or outgoing dispatches."
        actions={
          <IconButton
            label="Refresh transfers"
            onClick={() => void loadAll({ quiet: true })}
            disabled={isLoading || isRefreshing}
          >
            <RefreshIcon
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin motion-reduce:animate-none' : ''}`}
            />
          </IconButton>
        }
      />

      {toastMessage && (
        <Toast message={toastMessage} onDismiss={() => setToastMessage('')} />
      )}

      {loadError && <Notice type="error">{loadError}</Notice>}
      {actionError && <Notice type="error">{actionError}</Notice>}

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryMetric
          label="Matching spare stock"
          value={isLoading ? '—' : formatNumber(offers.length)}
          note="Offers for your 30-day shortfalls"
        />
        <SummaryMetric
          label="Incoming action needed"
          value={isLoading ? '—' : formatNumber(activeIncoming)}
          note="Requests to review or dispatch"
        />
        <SummaryMetric
          label="Active outgoing"
          value={isLoading ? '—' : formatNumber(activeOutgoing)}
          note="Requested, accepted, or in transit"
        />
      </div>

      <Panel
        title="Available spare stock"
        description="Other hospitals' available surplus above their 30-day plan and accepted transfers, matched by exact medicine name and unit. The request form pre-fills your shortfall, but you can request more or less (up to the available surplus)."
        actions={
          <SearchInput
            id="surplus-search"
            label="Search spare stock"
            placeholder="Search medicine or hospital…"
            value={offerQuery}
            onChange={setOfferQuery}
          />
        }
        noPadding
      >
        {isLoading ? (
          <div className="space-y-3 p-6">
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="h-12 animate-pulse rounded-xl bg-paper motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : offers.length === 0 ? (
          <div className="p-6">
            <div className="rounded-xl border border-dashed border-line bg-paper/70 px-5 py-8 text-center">
              <p className="text-sm font-semibold text-ink">
                No matching spare stock available right now
              </p>
              <p className="mt-1 text-xs text-muted">
                Offers appear when your hospital has a 30-day shortfall and another
                hospital holds surplus stock of the same medicine and unit.
              </p>
            </div>
          </div>
        ) : visibleOffers.length === 0 ? (
          <div className="p-6">
            <p className="rounded-xl border border-dashed border-line bg-paper/70 px-5 py-8 text-center text-sm text-muted">
              No spare stock offers match “{offerQuery.trim()}”.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table min-w-[760px]">
              <thead>
                <tr>
                  <th scope="col">Medicine</th>
                  <th scope="col">Supplying hospital</th>
                  <th scope="col" className="text-right">
                    Your shortfall
                  </th>
                  <th scope="col" className="text-right">
                    Available surplus
                  </th>
                  <th scope="col" className="text-right">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleOffers.map((offer) => {
                  const suggested = Math.min(
                    offer.requester_shortfall,
                    offer.available_surplus,
                  )
                  return (
                    <tr
                      key={`${offer.supplier_hospital_id}-${offer.supplier_medicine_id}-${offer.requester_medicine_id}`}
                    >
                      <td>
                        <p className="font-semibold text-ink">{offer.supplier_medicine}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          Unit: {offer.supplier_unit}
                        </p>
                      </td>
                      <td>
                        <p className="font-medium text-ink">
                          {offer.supplier_hospital_name}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {[offer.supplier_district, offer.supplier_state]
                            .filter(Boolean)
                            .join(', ') || 'Location not specified'}
                        </p>
                      </td>
                      <td className="tabular-data text-right text-sm font-medium text-warn-ink">
                        {formatNumber(offer.requester_shortfall)}{' '}
                        <span className="text-xs font-normal text-muted">
                          {offer.requester_unit}
                        </span>
                      </td>
                      <td className="text-right">
                        <p className="tabular-data text-sm font-semibold text-signal-ok">
                          {formatNumber(offer.available_surplus)}{' '}
                          <span className="text-xs font-normal text-muted">
                            {offer.supplier_unit}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          Suggested: {formatNumber(Math.max(1, suggested))}{' '}
                          {offer.supplier_unit}
                        </p>
                      </td>
                      <td className="text-right">
                        <Button
                          type="button"
                          onClick={() => openRequestModal(offer)}
                          className="px-3.5 py-1.5 text-xs"
                        >
                          Request
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title="Incoming requests"
          description="Requests from other hospitals for your spare stock."
          noPadding
        >
          {isLoading ? (
            <div className="space-y-3 p-6">
              <div className="h-16 animate-pulse rounded-xl bg-paper motion-reduce:animate-none" />
            </div>
          ) : overview.incoming.length === 0 ? (
            <div className="p-6">
              <div className="rounded-xl border border-dashed border-line bg-paper/70 px-4 py-8 text-center">
                <p className="text-sm font-medium text-ink">No incoming requests</p>
                <p className="mt-1 text-xs text-muted">
                  Requests sent to your hospital will appear here.
                </p>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {overview.incoming.map((transfer) => {
                const isBusy = busyId === transfer.id
                return (
                  <li key={transfer.id} className="space-y-3 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-ink">{transfer.medicine}</p>
                          <StatusBadge tone={statusTone(transfer.status)}>
                            {statusLabel(transfer.status)}
                          </StatusBadge>
                        </div>
                        <p className="mt-1 text-xs text-muted">
                          To {transfer.to_hospital_name}
                          {([transfer.to_hospital_district, transfer.to_hospital_state]
                            .filter(Boolean)
                            .join(', ') && (
                            <span>
                              {' '}
                              (
                              {[transfer.to_hospital_district, transfer.to_hospital_state]
                                .filter(Boolean)
                                .join(', ')}
                              )
                            </span>
                          ))}{' '}
                          ·{' '}
                          <span className="tabular-data font-semibold text-ink">
                            {formatNumber(transfer.quantity)} {transfer.unit}
                          </span>
                        </p>
                        <p className="tabular-data mt-1 text-[11px] text-muted">
                          Requested {formatDateTime(transfer.created_at)}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {transfer.status === 'requested' && (
                          <>
                            <Button
                              type="button"
                              onClick={() => void runTransition(transfer, 'accept')}
                              disabled={isBusy}
                              className="px-3 py-1.5 text-xs"
                            >
                              {isBusy ? 'Working…' : 'Accept'}
                            </Button>
                            <Button
                              type="button"
                              variant="danger"
                              onClick={() => void runTransition(transfer, 'reject')}
                              disabled={isBusy}
                              className="px-3 py-1.5 text-xs"
                            >
                              Reject
                            </Button>
                          </>
                        )}
                        {transfer.status === 'accepted' && (
                          <Button
                            type="button"
                            onClick={() => void runTransition(transfer, 'dispatch')}
                            disabled={isBusy}
                            className="px-3 py-1.5 text-xs"
                          >
                            {isBusy ? 'Dispatching…' : 'Mark dispatched'}
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title="Outgoing requests"
          description="Requests your hospital has sent to other facilities."
          noPadding
        >
          {isLoading ? (
            <div className="space-y-3 p-6">
              <div className="h-16 animate-pulse rounded-xl bg-paper motion-reduce:animate-none" />
            </div>
          ) : overview.outgoing.length === 0 ? (
            <div className="p-6">
              <div className="rounded-xl border border-dashed border-line bg-paper/70 px-4 py-8 text-center">
                <p className="text-sm font-medium text-ink">No outgoing requests</p>
                <p className="mt-1 text-xs text-muted">
                  Use Available spare stock above to request supplies.
                </p>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {overview.outgoing.map((transfer) => {
                const isBusy = busyId === transfer.id
                return (
                  <li key={transfer.id} className="space-y-3 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-ink">{transfer.medicine}</p>
                          <StatusBadge tone={statusTone(transfer.status)}>
                            {statusLabel(transfer.status)}
                          </StatusBadge>
                        </div>
                        <p className="mt-1 text-xs text-muted">
                          From {transfer.from_hospital_name}
                          {([transfer.from_hospital_district, transfer.from_hospital_state]
                            .filter(Boolean)
                            .join(', ') && (
                            <span>
                              {' '}
                              (
                              {[transfer.from_hospital_district, transfer.from_hospital_state]
                                .filter(Boolean)
                                .join(', ')}
                              )
                            </span>
                          ))}{' '}
                          ·{' '}
                          <span className="tabular-data font-semibold text-ink">
                            {formatNumber(transfer.quantity)} {transfer.unit}
                          </span>
                        </p>
                        <p className="tabular-data mt-1 text-[11px] text-muted">
                          Requested {formatDateTime(transfer.created_at)}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {(transfer.status === 'requested' ||
                          transfer.status === 'accepted') && (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => void runTransition(transfer, 'cancel')}
                            disabled={isBusy}
                            className="px-3 py-1.5 text-xs"
                          >
                            {isBusy ? 'Working…' : 'Cancel'}
                          </Button>
                        )}
                        {transfer.status === 'dispatched' && (
                          <Button
                            type="button"
                            onClick={() => void runTransition(transfer, 'receive')}
                            disabled={isBusy}
                            className="px-3 py-1.5 text-xs"
                          >
                            {isBusy ? 'Receiving…' : 'Mark received'}
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Modal
        open={selectedOffer !== null}
        onClose={closeRequestModal}
        labelledBy="transfer-request-title"
        size="md"
      >
        <Panel
          titleId="transfer-request-title"
          title="Confirm transfer request"
          description="The quantity is pre-filled to your 30-day shortfall. You can request more or less, up to the supplier's available surplus."
          actions={
            <IconButton
              label="Close transfer request dialog"
              onClick={closeRequestModal}
              disabled={isSubmittingRequest}
            >
              <CloseIcon />
            </IconButton>
          }
        >
          {selectedOffer && (
            <form onSubmit={handleCreateTransfer} className="space-y-5">
              <dl className="grid gap-3 rounded-xl border border-line bg-paper/70 p-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt className="record-label">Supplying hospital</dt>
                  <dd className="mt-1 text-sm font-semibold text-ink">
                    {selectedOffer.supplier_hospital_name}
                  </dd>
                  <dd className="mt-0.5 text-xs text-muted">
                    {[selectedOffer.supplier_district, selectedOffer.supplier_state]
                      .filter(Boolean)
                      .join(', ') || 'Location not specified'}
                  </dd>
                </div>
                <div>
                  <dt className="record-label">Medicine / unit</dt>
                  <dd className="mt-1 text-sm font-semibold text-ink">
                    {selectedOffer.supplier_medicine}
                  </dd>
                  <dd className="mt-0.5 text-xs text-muted">
                    Unit: {selectedOffer.supplier_unit}
                  </dd>
                </div>
                <div>
                  <dt className="record-label">Your 30-day shortfall</dt>
                  <dd className="tabular-data mt-1 text-sm font-semibold text-warn-ink">
                    {formatNumber(selectedOffer.requester_shortfall)}{' '}
                    {selectedOffer.requester_unit}
                  </dd>
                </div>
                <div>
                  <dt className="record-label">Available surplus</dt>
                  <dd className="tabular-data mt-1 text-sm font-semibold text-signal-ok">
                    {formatNumber(selectedOffer.available_surplus)}{' '}
                    {selectedOffer.supplier_unit}
                  </dd>
                  <dd className="mt-0.5 text-xs text-muted">
                    Maximum you can request now
                  </dd>
                </div>
                <div>
                  <dt className="record-label">Suggested (auto)</dt>
                  <dd className="tabular-data mt-1 text-sm font-semibold text-ink">
                    {formatNumber(
                      Math.max(
                        1,
                        Math.min(
                          selectedOffer.requester_shortfall,
                          selectedOffer.available_surplus,
                        ),
                      ),
                    )}{' '}
                    {selectedOffer.supplier_unit}
                  </dd>
                  <dd className="mt-0.5 text-xs text-muted">
                    Based on your shortfall
                  </dd>
                </div>
              </dl>

              <Field
                label={`Quantity to request (${selectedOffer.supplier_unit})`}
                htmlFor="transfer-quantity"
                hint={`Pre-filled to your shortfall. You may request up to ${formatNumber(selectedOffer.available_surplus)} ${selectedOffer.supplier_unit} (available surplus).`}
                error={requestError}
                errorId="transfer-quantity-error"
              >
                <div className="space-y-2">
                  <Input
                    id="transfer-quantity"
                    type="number"
                    min={1}
                    max={selectedOffer.available_surplus}
                    step={1}
                    inputMode="numeric"
                    value={requestQty}
                    onChange={(event) => {
                      setRequestQty(event.target.value)
                      setRequestError('')
                    }}
                    disabled={isSubmittingRequest}
                    className="tabular-data"
                    autoFocus
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={setSuggestedQuantity}
                      disabled={isSubmittingRequest}
                      className="px-3 py-1.5 text-xs"
                    >
                      Use shortfall
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={setMaxQuantity}
                      disabled={isSubmittingRequest}
                      className="px-3 py-1.5 text-xs"
                    >
                      Request max available
                    </Button>
                  </div>
                  {(() => {
                    const amount = Number(requestQty)
                    if (!POSITIVE_WHOLE_NUMBER.test(requestQty.trim()) || amount <= 0) {
                      return null
                    }
                    const diff = amount - selectedOffer.requester_shortfall
                    if (diff === 0) {
                      return (
                        <p className="text-xs text-muted">
                          Matches your 30-day shortfall.
                        </p>
                      )
                    }
                    if (diff < 0) {
                      return (
                        <p className="text-xs text-muted">
                          Requests {formatNumber(Math.abs(diff))}{' '}
                          {selectedOffer.supplier_unit} less than your 30-day shortfall.
                        </p>
                      )
                    }
                    return (
                      <p className="text-xs text-muted">
                        Requests {formatNumber(diff)} {selectedOffer.supplier_unit} more
                        than your 30-day shortfall.
                      </p>
                    )
                  })()}
                </div>
              </Field>

              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={closeRequestModal}
                  disabled={isSubmittingRequest}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmittingRequest}>
                  {isSubmittingRequest ? 'Sending request…' : 'Confirm request'}
                </Button>
              </div>
            </form>
          )}
        </Panel>
      </Modal>
    </section>
  )
}

export default TransfersPage
