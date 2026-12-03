import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth-options'
import { calculateInstallments } from '@/lib/calculator'
import { parseInstallmentInput, toDateOnly } from '@/lib/installment-input'
import { createScheduleEntryData } from '@/lib/installment-schedule'
import { prisma } from '@/lib/prisma'

async function getActiveUser() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return null
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, isActive: true },
  })

  return user?.isActive ? user : null
}

export async function GET() {
  const user = await getActiveUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const installments = await prisma.installmentPlan.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    include: {
      scheduleEntries: true,
      payments: { select: { scheduleEntryId: true, paymentType: true } },
    },
  })

  for (const installment of installments) {
    if (installment.scheduleEntries.length > 0) {
      const upfrontEntry = installment.scheduleEntries.find(
        (entry) => entry.monthIndex === 0
      )
      const upfrontHasRecordedPayment =
        upfrontEntry &&
        installment.payments.some(
          (payment) =>
            payment.scheduleEntryId === upfrontEntry.id ||
            payment.paymentType === 'PAYOFF'
        )
      if (upfrontEntry?.isPaid && !upfrontHasRecordedPayment) {
        await prisma.installmentScheduleEntry.updateMany({
          where: {
            id: upfrontEntry.id,
            isPaid: true,
          },
          data: {
            isPaid: false,
            paidAt: null,
          },
        })
      }
      continue
    }

    const calculation = calculateInstallments(
      installment.fullPrice,
      installment.downPayment,
      installment.monthlyInterestRate,
      installment.totalMonths,
      installment.customMonthlyPayment ?? undefined,
      installment.paymentStartDate?.toISOString().slice(0, 10)
    )
    await prisma.installmentScheduleEntry.createMany({
      data: createScheduleEntryData(installment.id, calculation.mainSchedule),
      skipDuplicates: true,
    })
  }

  const installmentsWithPayments = await prisma.installmentPlan.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    include: {
      scheduleEntries: { orderBy: { monthIndex: 'asc' } },
      payments: { orderBy: { paymentDate: 'asc' } },
    },
  })

  return NextResponse.json(installmentsWithPayments)
}

export async function POST(request: Request) {
  const user = await getActiveUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body: unknown = await request.json()
  const parsed = parseInstallmentInput(body)
  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }

  const input = parsed.input
  const category = await prisma.itemCategory.findUnique({
    where: { name: input.itemCategory },
    select: { name: true },
  })
  if (!category) {
    return NextResponse.json(
      { error: 'Select a category from the available categories' },
      { status: 400 }
    )
  }

  const calculation = calculateInstallments(
    input.fullPrice,
    input.downPayment,
    input.monthlyInterestRate / 100,
    input.totalMonths,
    input.customMonthlyPayment ?? undefined,
    input.paymentStartDate ?? undefined
  )

  const installment = await prisma.$transaction(async (transaction) => {
    const created = await transaction.installmentPlan.create({
      data: {
        userId: user.id,
        itemCategory: category.name,
        itemDescription: input.itemDescription,
        fullPrice: input.fullPrice,
        downPayment: input.downPayment,
        financedPrincipal: calculation.financedPrincipal,
        monthlyInterestRate: input.monthlyInterestRate / 100,
        totalMonths: input.totalMonths,
        monthlyPayment: calculation.roundedPmt,
        customMonthlyPayment: input.customMonthlyPayment,
        paymentStartDate: toDateOnly(input.paymentStartDate),
        invoiceIssueDate: toDateOnly(input.invoiceIssueDate),
        payerName: input.payerName,
        payerIdCardNumber: input.payerIdCardNumber,
      },
    })
    await transaction.installmentScheduleEntry.createMany({
      data: createScheduleEntryData(created.id, calculation.mainSchedule),
    })
    return transaction.installmentPlan.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        scheduleEntries: { orderBy: { monthIndex: 'asc' } },
        payments: true,
      },
    })
  })

  return NextResponse.json(installment, { status: 201 })
}
