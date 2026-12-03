export type InstallmentInput = {
  itemCategory: string
  itemDescription: string
  fullPrice: number
  downPayment: number
  monthlyInterestRate: number
  totalMonths: number
  customMonthlyPayment: number | null
  paymentStartDate: string | null
  invoiceIssueDate: string | null
  payerName: string | null
  payerIdCardNumber: string | null
}

export function isValidDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  )
}

export function parseInstallmentInput(
  body: unknown
): { input: InstallmentInput } | { error: string } {
  if (typeof body !== 'object' || body === null) {
    return { error: 'Invalid installment details' }
  }

  const data = body as Record<string, unknown>
  const nullableString = (value: unknown) =>
    value === null || typeof value === 'string'

  if (
    typeof data.itemCategory !== 'string' ||
    typeof data.itemDescription !== 'string' ||
    typeof data.fullPrice !== 'number' ||
    typeof data.downPayment !== 'number' ||
    typeof data.monthlyInterestRate !== 'number' ||
    typeof data.totalMonths !== 'number' ||
    (data.customMonthlyPayment !== undefined &&
      data.customMonthlyPayment !== null &&
      typeof data.customMonthlyPayment !== 'number') ||
    !nullableString(data.paymentStartDate ?? null) ||
    !nullableString(data.invoiceIssueDate ?? null) ||
    !nullableString(data.payerName ?? null) ||
    !nullableString(data.payerIdCardNumber ?? null)
  ) {
    return { error: 'Invalid installment details' }
  }

  const input: InstallmentInput = {
    itemCategory: data.itemCategory.trim(),
    itemDescription: data.itemDescription.trim(),
    fullPrice: data.fullPrice,
    downPayment: data.downPayment,
    monthlyInterestRate: data.monthlyInterestRate,
    totalMonths: data.totalMonths,
    customMonthlyPayment:
      typeof data.customMonthlyPayment === 'number'
        ? data.customMonthlyPayment
        : null,
    paymentStartDate:
      typeof data.paymentStartDate === 'string' && data.paymentStartDate
        ? data.paymentStartDate
        : null,
    invoiceIssueDate:
      typeof data.invoiceIssueDate === 'string' && data.invoiceIssueDate
        ? data.invoiceIssueDate
        : null,
    payerName:
      typeof data.payerName === 'string' && data.payerName.trim()
        ? data.payerName.trim()
        : null,
    payerIdCardNumber:
      typeof data.payerIdCardNumber === 'string' &&
      data.payerIdCardNumber.trim()
        ? data.payerIdCardNumber.trim()
        : null,
  }

  if (
    !input.itemCategory ||
    !input.itemDescription ||
    input.itemDescription.length > 200 ||
    !Number.isFinite(input.fullPrice) ||
    !Number.isFinite(input.downPayment) ||
    !Number.isFinite(input.monthlyInterestRate) ||
    !Number.isInteger(input.totalMonths) ||
    input.fullPrice < 0 ||
    input.downPayment < 0 ||
    input.downPayment > input.fullPrice ||
    input.monthlyInterestRate < 0 ||
    input.totalMonths < 1 ||
    input.totalMonths > 600 ||
    (input.customMonthlyPayment !== null &&
      (!Number.isFinite(input.customMonthlyPayment) ||
        input.customMonthlyPayment <= 0)) ||
    (input.paymentStartDate !== null &&
      !isValidDateOnly(input.paymentStartDate)) ||
    (input.invoiceIssueDate !== null &&
      !isValidDateOnly(input.invoiceIssueDate))
  ) {
    return { error: 'Installment details are outside the allowed range' }
  }

  return { input }
}

export function toDateOnly(value: string | null) {
  return value ? new Date(`${value}T00:00:00.000Z`) : null
}
