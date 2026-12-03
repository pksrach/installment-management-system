import type { InstallmentRow } from '@/lib/calculator'
import { toDateOnly } from '@/lib/installment-input'

export function createScheduleEntryData(
  installmentPlanId: string,
  rows: InstallmentRow[]
) {
  return rows.map((row, monthIndex) => {
    return {
      installmentPlanId,
      monthIndex,
      monthLabel: String(row.month),
      paymentDate: toDateOnly(row.paymentDate || null),
      startingBalance: row.startingBalance,
      totalPayment: row.totalPayment,
      principalPaid: row.principalPaid,
      interestPaid: row.interestPaid,
      totalMonthCost: row.totalMonthCost,
      endingBalance: row.endingBalance,
      isPaid: false,
      paidAt: null,
    }
  })
}
