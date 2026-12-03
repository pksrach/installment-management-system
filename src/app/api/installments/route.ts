import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth-options'
import { calculateInstallments } from '@/lib/calculator'
import { prisma } from '@/lib/prisma'

function isInstallmentRequest(body: unknown): body is {
  itemCategory: string
  itemDescription: string
  fullPrice: number
  downPayment: number
  monthlyInterestRate: number
  totalMonths: number
  customMonthlyPayment?: number | null
  paymentStartDate?: string | null
} {
  if (typeof body !== 'object' || body === null) return false
  const data = body as Record<string, unknown>

  return (
    typeof data.itemCategory === 'string' &&
    typeof data.itemDescription === 'string' &&
    typeof data.fullPrice === 'number' &&
    typeof data.downPayment === 'number' &&
    typeof data.monthlyInterestRate === 'number' &&
    typeof data.totalMonths === 'number' &&
    (!('customMonthlyPayment' in data) ||
      data.customMonthlyPayment === null ||
      typeof data.customMonthlyPayment === 'number') &&
    (!('paymentStartDate' in data) ||
      data.paymentStartDate === null ||
      typeof data.paymentStartDate === 'string')
  )
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, isActive: true },
  })
  if (!user?.isActive) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body: unknown = await request.json()
  if (!isInstallmentRequest(body)) {
    return NextResponse.json(
      { error: 'Invalid installment details' },
      { status: 400 }
    )
  }

  const itemCategory = body.itemCategory.trim()
  const itemDescription = body.itemDescription.trim()
  const {
    fullPrice,
    downPayment,
    monthlyInterestRate,
    totalMonths,
    customMonthlyPayment,
    paymentStartDate,
  } = body

  if (
    !itemCategory ||
    !itemDescription ||
    itemDescription.length > 200 ||
    !Number.isFinite(fullPrice) ||
    !Number.isFinite(downPayment) ||
    !Number.isFinite(monthlyInterestRate) ||
    !Number.isInteger(totalMonths) ||
    fullPrice < 0 ||
    downPayment < 0 ||
    downPayment > fullPrice ||
    monthlyInterestRate < 0 ||
    totalMonths < 1 ||
    totalMonths > 600 ||
    (customMonthlyPayment !== undefined &&
      customMonthlyPayment !== null &&
      (!Number.isFinite(customMonthlyPayment) || customMonthlyPayment <= 0))
  ) {
    return NextResponse.json(
      { error: 'Installment details are outside the allowed range' },
      { status: 400 }
    )
  }

  const category = await prisma.itemCategory.findUnique({
    where: { name: itemCategory },
    select: { name: true },
  })
  if (!category) {
    return NextResponse.json(
      { error: 'Select a category from the available categories' },
      { status: 400 }
    )
  }

  const calculation = calculateInstallments(
    fullPrice,
    downPayment,
    monthlyInterestRate / 100,
    totalMonths,
    customMonthlyPayment ?? undefined,
    paymentStartDate ?? undefined
  )

  const installment = await prisma.installmentPlan.create({
    data: {
      userId: user.id,
      itemCategory: category.name,
      itemDescription,
      fullPrice,
      downPayment,
      financedPrincipal: calculation.financedPrincipal,
      monthlyInterestRate: monthlyInterestRate / 100,
      totalMonths,
      monthlyPayment: calculation.roundedPmt,
    },
    select: { id: true, itemCategory: true, itemDescription: true },
  })

  return NextResponse.json(installment, { status: 201 })
}
