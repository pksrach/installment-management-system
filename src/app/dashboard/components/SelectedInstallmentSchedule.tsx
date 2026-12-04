'use client'

import type { Dispatch, SetStateAction } from 'react'
import DateInput from '@/components/DateInput'
import ScrollArea from '@/components/ScrollArea'
import { formatDecimal } from '@/lib/format-number'
import type {
  InstallmentPayment,
  SavedInstallment,
  SavedScheduleEntry,
} from '../types'

type SelectedInstallmentScheduleProps = {
  selectedInstallment: SavedInstallment
  outstandingPrincipal: number
  paymentMessage: string
  paymentError: boolean
  paymentDate: string
  setPaymentDate: Dispatch<SetStateAction<string>>
  confirmPayoff: () => void
  isRecordingPayment: boolean
  isLoadingSelectedInstallment: boolean
  savedSchedule: SavedScheduleEntry[]
  scheduleDateValue: (entry: SavedScheduleEntry) => string
  setScheduleDateDrafts: Dispatch<SetStateAction<Record<string, string>>>
  savingScheduleDateEntryId: string | null
  saveSchedulePaymentDate: (
    entryId: string,
    paymentDate: string
  ) => Promise<void>
  paymentStatus: (entry: SavedScheduleEntry) => string
  recordPayment: (
    paymentType: InstallmentPayment['paymentType'],
    scheduleEntryId?: string
  ) => Promise<void>
  scheduledTotals: { payment: number; principal: number; interest: number }
}

export default function SelectedInstallmentSchedule({
  selectedInstallment,
  outstandingPrincipal,
  paymentMessage,
  paymentError,
  paymentDate,
  setPaymentDate,
  confirmPayoff,
  isRecordingPayment,
  isLoadingSelectedInstallment,
  savedSchedule,
  scheduleDateValue,
  setScheduleDateDrafts,
  savingScheduleDateEntryId,
  saveSchedulePaymentDate,
  paymentStatus,
  recordPayment,
  scheduledTotals,
}: SelectedInstallmentScheduleProps) {
  return (
    <>
      <div className="space-y-2 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-5 shadow-xl sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-400">
          Selected installment
        </p>
        <h2 className="text-lg font-bold text-white">
          {selectedInstallment.itemCategory} —{' '}
          {selectedInstallment.itemDescription}
        </h2>
        <p className="text-xs text-slate-400">
          Invoice date:{' '}
          {selectedInstallment.invoiceIssueDate?.slice(0, 10) || 'Not provided'}
          {' · '}Payer: {selectedInstallment.payerName || 'Not provided'}
          {' · '}ID: {selectedInstallment.payerIdCardNumber || 'Not provided'}
        </p>
      </div>
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-5 shadow-xl sm:p-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-400">
            Payment tracking
          </p>
          <p className="text-sm text-slate-300">
            Outstanding principal:{' '}
            <span className="font-bold text-white">
              ${formatDecimal(outstandingPrincipal)}
            </span>
          </p>
          <p className="text-xs text-slate-400">
            Scheduled payments are recorded in full. A payoff settles the
            remaining principal and waives future interest.
          </p>
          {paymentMessage && (
            <p
              role={paymentError ? 'alert' : 'status'}
              className={`text-xs ${paymentError ? 'text-red-400' : 'text-emerald-400'}`}
            >
              {paymentMessage}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <div className="space-y-1 text-xs text-slate-300">
            <span>Record payment date</span>
            <DateInput
              ariaLabel="Record payment date"
              value={paymentDate}
              onChange={setPaymentDate}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none sm:w-64"
            />
          </div>
          <button
            type="button"
            onClick={confirmPayoff}
            disabled={
              isRecordingPayment ||
              isLoadingSelectedInstallment ||
              outstandingPrincipal <= 0 ||
              !paymentDate
            }
            className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRecordingPayment
              ? 'Recording payment...'
              : `Pay off balance ($${formatDecimal(outstandingPrincipal)})`}
          </button>
        </div>
      </div>
      {/* Table 1: Internal Store Accounting Table */}
      <div className="bg-slate-800 border border-slate-700 rounded-2xl px-3 py-6 shadow-xl space-y-4 sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-700 pb-3">
          <div>
            <h2 className="text-base font-bold text-white">
              1. Full Store Amortization Schedule (Internal Accounting)
            </h2>
            <p className="text-xs text-slate-400">
              Includes principal breakdown,{' '}
              {formatDecimal(selectedInstallment.monthlyInterestRate * 100)}%
              interest profit, and ending balances.
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded-full">
            Internal
          </span>
        </div>

        <ScrollArea
          ariaLabel="full store amortization schedule"
          className="max-h-96 overflow-auto overscroll-contain"
        >
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="sticky top-0 z-10 border-b border-slate-700 bg-slate-900 font-semibold text-slate-200">
              <tr>
                <th className="p-3">Month</th>
                <th className="p-3">Payment Date</th>
                <th className="p-3">Starting Balance</th>
                <th className="p-3">Total Payment</th>
                <th className="p-3">Principal Paid</th>
                <th className="p-3">
                  Interest (
                  {formatDecimal(selectedInstallment.monthlyInterestRate * 100)}
                  %)
                </th>
                <th className="p-3">Ending Balance</th>
                <th className="p-3">Payment Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {savedSchedule.map((row, idx) => (
                <tr
                  key={row.id}
                  className={idx % 2 === 1 ? 'bg-slate-900/30' : ''}
                >
                  <td className="p-3 font-semibold text-white">
                    {row.monthLabel}
                  </td>
                  <td className="p-3">
                    <DateInput
                      ariaLabel={`Payment date for ${row.monthLabel}`}
                      value={scheduleDateValue(row)}
                      disabled={
                        isLoadingSelectedInstallment ||
                        savingScheduleDateEntryId !== null
                      }
                      onChange={(value) =>
                        setScheduleDateDrafts((current) => ({
                          ...current,
                          [row.id]: value,
                        }))
                      }
                      className="block w-36 rounded border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none disabled:opacity-60"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void saveSchedulePaymentDate(
                          row.id,
                          scheduleDateValue(row)
                        )
                      }
                      disabled={
                        savingScheduleDateEntryId !== null ||
                        isLoadingSelectedInstallment ||
                        scheduleDateValue(row) ===
                          (row.paymentDate?.slice(0, 10) ?? '')
                      }
                      className="ml-1 rounded bg-blue-700 px-2 py-1 text-[10px] text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {savingScheduleDateEntryId === row.id
                        ? 'Saving...'
                        : 'Save'}
                    </button>
                  </td>
                  <td
                    className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3`}
                  >
                    ${formatDecimal(row.startingBalance)}
                  </td>
                  <td
                    className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3 text-amber-400 font-bold`}
                  >
                    ${formatDecimal(row.totalPayment)}
                  </td>
                  <td
                    className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3`}
                  >
                    ${formatDecimal(row.principalPaid)}
                  </td>
                  <td
                    className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3 text-emerald-400`}
                  >
                    ${formatDecimal(row.interestPaid)}
                  </td>
                  <td
                    className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3 text-white font-medium`}
                  >
                    ${formatDecimal(row.endingBalance)}
                  </td>
                  <td className="p-3">
                    {row.isPaid ? (
                      paymentStatus(row)
                    ) : row.totalPayment <= 0 ? (
                      'No payment due'
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void recordPayment('INSTALLMENT', row.id)
                        }
                        disabled={
                          isRecordingPayment || isLoadingSelectedInstallment
                        }
                        className="whitespace-nowrap rounded-md bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white no-underline hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isRecordingPayment ? 'Recording...' : 'Mark paid'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-900 font-bold text-white border-t-2 border-slate-700">
                <td className="p-3">Total</td>
                <td className="p-3">-</td>
                <td className="p-3">-</td>
                <td className="p-3 text-amber-400">
                  ${formatDecimal(scheduledTotals.payment)}
                </td>
                <td className="p-3">
                  ${formatDecimal(scheduledTotals.principal)}
                </td>
                <td className="p-3 text-emerald-400">
                  ${formatDecimal(scheduledTotals.interest)}
                </td>
                <td className="p-3">$0</td>
                <td className="p-3">-</td>
              </tr>
            </tbody>
          </table>
        </ScrollArea>
      </div>

      {/* Table 2: Simplified Customer Schedule Table (Requested explicitly below main) */}
      <div className="bg-slate-800 border border-slate-700 rounded-2xl px-3 py-6 shadow-xl space-y-4 sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-700 pb-3">
          <div>
            <h2 className="text-base font-bold text-white">
              2. Customer Payment Schedule (Simplified for Customer)
            </h2>
            <p className="text-xs text-slate-400">
              Paid and settled entries are crossed out in this schedule.
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-full">
            Customer View
          </span>
        </div>

        <ScrollArea
          ariaLabel="customer payment schedule"
          className="max-h-96 overflow-auto overscroll-contain"
        >
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="sticky top-0 z-10 border-b border-slate-700 bg-slate-900 font-semibold text-slate-200">
              <tr>
                <th className="p-3">Month</th>
                <th className="p-3">Payment Date</th>
                <th className="p-3">Starting Balance</th>
                <th className="p-3">Total Monthly Payment</th>
                <th className="p-3">Payment Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {savedSchedule.map((row, idx) => (
                <tr
                  key={row.id}
                  className={idx % 2 === 1 ? 'bg-slate-900/30' : ''}
                >
                  <td className="p-3 font-semibold text-white">
                    {row.monthIndex === 0
                      ? 'Upfront'
                      : `Month ${row.monthIndex}`}
                  </td>
                  <td className="p-3">
                    {row.paymentDate?.slice(0, 10) ?? '—'}
                  </td>
                  <td
                    className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3 text-slate-300`}
                  >
                    ${formatDecimal(row.startingBalance)}
                  </td>
                  <td
                    className={`${row.isPaid ? 'line-through opacity-60' : ''} p-3 text-emerald-400 font-bold text-sm`}
                  >
                    ${formatDecimal(row.totalPayment)}
                  </td>
                  <td className="p-3">{paymentStatus(row)}</td>
                </tr>
              ))}
              <tr className="bg-slate-900 font-bold text-white border-t-2 border-slate-700">
                <td className="p-3">Total Paid by Customer</td>
                <td className="p-3">-</td>
                <td className="p-3">-</td>
                <td className="p-3 text-emerald-400 text-base">
                  ${formatDecimal(scheduledTotals.payment)}
                </td>
                <td className="p-3">-</td>
              </tr>
            </tbody>
          </table>
        </ScrollArea>
      </div>
    </>
  )
}
