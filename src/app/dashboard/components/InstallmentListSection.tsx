'use client'

import ScrollArea from '@/components/ScrollArea'
import { formatDecimal } from '@/lib/format-number'
import { Copy, Trash2 } from 'lucide-react'
import type { InstallmentSummary } from '../types'

type InstallmentListSectionProps = {
  installmentsLoading: boolean
  installmentsError: string
  isLoadingSelectedInstallment: boolean
  selectedInstallmentError: string
  installmentActionMessage: string
  installmentActionError: boolean
  savedInstallments: InstallmentSummary[]
  selectedInstallmentId: string | null
  copyingInstallmentId: string | null
  deletingInstallmentId: string | null
  onSelectInstallment: (installmentId: string) => void
  onCopyInstallment: (installment: InstallmentSummary) => void
  onDeleteInstallment: (installment: InstallmentSummary) => void
}

export default function InstallmentListSection({
  installmentsLoading,
  installmentsError,
  isLoadingSelectedInstallment,
  selectedInstallmentError,
  installmentActionMessage,
  installmentActionError,
  savedInstallments,
  selectedInstallmentId,
  copyingInstallmentId,
  deletingInstallmentId,
  onSelectInstallment,
  onCopyInstallment,
  onDeleteInstallment,
}: InstallmentListSectionProps) {
  return (
    <section className="max-w-7xl mx-auto mt-6 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-5 shadow-xl sm:p-5">
      <div className="mb-4">
        <div>
          <h2 className="text-lg font-bold text-white">Installments</h2>
          <p className="text-xs text-slate-400">
            Select a saved installment to view its details and schedules.
          </p>
        </div>
      </div>
      {installmentsLoading && (
        <p className="text-sm text-slate-400">Loading installments...</p>
      )}
      {installmentsError && (
        <p role="alert" className="mb-3 text-sm text-red-400">
          {installmentsError}
        </p>
      )}
      {isLoadingSelectedInstallment && (
        <p role="status" className="mb-3 text-sm text-blue-300">
          Loading selected installment details...
        </p>
      )}
      {selectedInstallmentError && (
        <p role="alert" className="mb-3 text-sm text-red-400">
          {selectedInstallmentError}
        </p>
      )}
      {installmentActionMessage && (
        <p
          role={installmentActionError ? 'alert' : 'status'}
          className={`mb-3 text-sm ${installmentActionError ? 'text-red-400' : 'text-emerald-400'}`}
        >
          {installmentActionMessage}
        </p>
      )}
      {!installmentsLoading && savedInstallments.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-700 p-4 text-sm text-slate-400">
          No saved installments yet. Complete the form below and create one.
        </p>
      )}
      {savedInstallments.length > 0 && (
        <ScrollArea
          ariaLabel="saved installment cards"
          className="grid max-h-96 grid-cols-1 gap-3 overflow-y-auto overscroll-contain pr-2 sm:grid-cols-2 xl:grid-cols-3"
        >
          {savedInstallments.map((installment) => {
            const paymentCount =
              installment.paidCount + installment.remainingCount
            const paymentProgress = paymentCount
              ? (installment.paidCount / paymentCount) * 100
              : 0

            return (
              <article
                key={installment.id}
                className={`rounded-xl border px-3 py-4 transition sm:p-4 ${
                  selectedInstallmentId === installment.id
                    ? 'border-blue-500 bg-blue-600/10'
                    : 'border-slate-700 bg-slate-900/50 hover:border-slate-500'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (selectedInstallmentId !== installment.id) {
                      onSelectInstallment(installment.id)
                    }
                  }}
                  disabled={
                    isLoadingSelectedInstallment ||
                    copyingInstallmentId !== null ||
                    deletingInstallmentId !== null
                  }
                  className="w-full text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-slate-700 px-2.5 py-1 text-[10px] font-semibold text-slate-200">
                      {installment.itemCategory}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {installment.createdAt.slice(0, 10)}
                    </span>
                  </div>
                  <p className="mt-3 truncate text-sm font-semibold text-white">
                    {installment.itemDescription}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                    <span>${formatDecimal(installment.fullPrice)}</span>
                    <span>{installment.totalMonths} months</span>
                    <span>
                      ${formatDecimal(installment.monthlyPayment)} / mo
                    </span>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    <div className="flex justify-between gap-2 text-[10px] font-medium">
                      <span className="text-emerald-400">
                        Paid: {installment.paidCount}
                      </span>
                      <span className="text-amber-400">
                        Remaining: {installment.remainingCount}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-700">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${paymentProgress}%` }}
                      />
                    </div>
                  </div>
                </button>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onCopyInstallment(installment)}
                    disabled={
                      isLoadingSelectedInstallment ||
                      copyingInstallmentId !== null ||
                      deletingInstallmentId !== null
                    }
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-blue-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copyingInstallmentId === installment.id
                      ? 'Loading...'
                      : 'Copy to new'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteInstallment(installment)}
                    disabled={
                      isLoadingSelectedInstallment ||
                      copyingInstallmentId !== null ||
                      deletingInstallmentId !== null
                    }
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-900/70 px-3 py-1.5 text-xs font-medium text-red-300 transition hover:border-red-500 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </article>
            )
          })}
        </ScrollArea>
      )}
    </section>
  )
}
