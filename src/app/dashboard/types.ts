export type ItemCategory = {
  id: string
  name: string
  planCount: number
  sortOrder: number
}

export type PendingConfirmation = {
  title: string
  message: string
  confirmLabel: string
  variant: 'primary' | 'warning' | 'danger'
  onCancel: () => void
  onConfirm: () => void
}

export type SavedScheduleEntry = {
  id: string
  monthIndex: number
  monthLabel: string
  paymentDate: string | null
  startingBalance: number
  totalPayment: number
  principalPaid: number
  interestPaid: number
  totalMonthCost: number
  endingBalance: number
  isPaid: boolean
  paidAt: string | null
}

export type InstallmentPayment = {
  id: string
  scheduleEntryId: string | null
  amount: number
  paymentDate: string
  paymentType: 'INSTALLMENT' | 'PAYOFF'
}

export type SavedInstallment = {
  id: string
  itemCategory: string
  itemDescription: string
  fullPrice: number
  downPayment: number
  financedPrincipal: number
  monthlyInterestRate: number
  totalMonths: number
  monthlyPayment: number
  customMonthlyPayment: number | null
  paymentStartDate: string | null
  invoiceIssueDate: string | null
  payerName: string | null
  payerIdCardNumber: string | null
  createdAt: string
  scheduleEntries: SavedScheduleEntry[]
  payments: InstallmentPayment[]
}

export type InstallmentSummary = {
  id: string
  itemCategory: string
  itemDescription: string
  fullPrice: number
  totalMonths: number
  monthlyPayment: number
  createdAt: string
  paidCount: number
  remainingCount: number
}
