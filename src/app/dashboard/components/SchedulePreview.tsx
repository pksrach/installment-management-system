'use client'

import ScrollArea from '@/components/ScrollArea'
import { formatDecimal } from '@/lib/format-number'
import type { CalculationResult } from '@/lib/calculator'

type SchedulePreviewProps = {
  calculation: CalculationResult
  monthlyInterestRate: number
}

export default function SchedulePreview({
  calculation,
  monthlyInterestRate,
}: SchedulePreviewProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 text-sm text-blue-200">
        Live schedule preview. Both tables update as you change the installment
        details; payment tracking becomes available after you create the
        installment.
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-6 shadow-xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-700 pb-3">
          <div>
            <h2 className="text-base font-bold text-white">
              1. Full Store Amortization Schedule (Internal Accounting)
            </h2>
            <p className="text-xs text-slate-400">
              Includes principal breakdown, {formatDecimal(monthlyInterestRate)}
              % interest profit, and ending balances.
            </p>
          </div>
          <span className="rounded-full border border-blue-500/30 bg-blue-500/20 px-2.5 py-1 text-xs font-semibold text-blue-400">
            Preview
          </span>
        </div>

        <ScrollArea
          ariaLabel="full store amortization schedule preview"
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
                  Interest ({formatDecimal(monthlyInterestRate)}%)
                </th>
                <th className="p-3">Ending Balance</th>
                <th className="p-3">Payment Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {calculation.mainSchedule.map((row, idx) => (
                <tr
                  key={`preview-${idx}`}
                  className={idx % 2 === 1 ? 'bg-slate-900/30' : ''}
                >
                  <td className="p-3 font-semibold text-white">{row.month}</td>
                  <td className="p-3">{row.paymentDate || '—'}</td>
                  <td className="p-3">${formatDecimal(row.startingBalance)}</td>
                  <td className="p-3 font-bold text-amber-400">
                    ${formatDecimal(row.totalPayment)}
                  </td>
                  <td className="p-3">${formatDecimal(row.principalPaid)}</td>
                  <td className="p-3 text-emerald-400">
                    ${formatDecimal(row.interestPaid)}
                  </td>
                  <td className="p-3 font-medium text-white">
                    ${formatDecimal(row.endingBalance)}
                  </td>
                  <td className="p-3 text-blue-300">
                    {row.totalPayment > 0 ? 'Preview' : 'No payment due'}
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 border-slate-700 bg-slate-900 font-bold text-white">
                <td className="p-3">Total</td>
                <td className="p-3">-</td>
                <td className="p-3">-</td>
                <td className="p-3 text-amber-400">
                  ${formatDecimal(calculation.grandTotalPaid)}
                </td>
                <td className="p-3">${formatDecimal(calculation.fullPrice)}</td>
                <td className="p-3 text-emerald-400">
                  ${formatDecimal(calculation.totalInterestAccrued)}
                </td>
                <td className="p-3">$0</td>
                <td className="p-3">-</td>
              </tr>
            </tbody>
          </table>
        </ScrollArea>
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-6 shadow-xl sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-700 pb-3">
          <div>
            <h2 className="text-base font-bold text-white">
              2. Customer Payment Schedule (Simplified for Customer)
            </h2>
            <p className="text-xs text-slate-400">
              Preview of payment dates and amounts for the customer.
            </p>
          </div>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-400">
            Preview
          </span>
        </div>

        <ScrollArea
          ariaLabel="customer payment schedule preview"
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
              {calculation.customerSchedule.map((row, idx) => (
                <tr
                  key={`customer-preview-${idx}`}
                  className={idx % 2 === 1 ? 'bg-slate-900/30' : ''}
                >
                  <td className="p-3 font-semibold text-white">{row.month}</td>
                  <td className="p-3">{row.paymentDate || '—'}</td>
                  <td className="p-3">${formatDecimal(row.startingBalance)}</td>
                  <td className="p-3 text-sm font-bold text-emerald-400">
                    ${formatDecimal(row.totalMonthlyPayment)}
                  </td>
                  <td className="p-3 text-blue-300">
                    {row.totalMonthlyPayment > 0 ? 'Preview' : 'No payment due'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollArea>
      </div>
    </div>
  )
}
