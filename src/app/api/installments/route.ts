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
    select: {
      id: true,
      itemCategory: true,
      itemDescription: true,
      fullPrice: true,
      downPayment: true,
      monthlyInterestRate: true,
      totalMonths: true,
      monthlyPayment: true,
      customMonthlyPayment: true,
      paymentStartDate: true,
      createdAt: true,
      _count: { select: { scheduleEntries: true } },
      scheduleEntries: {
        where: { monthIndex: 0, isPaid: true },
        select: { id: true },
      },
    },
  })

  const installmentIds = installments.map((installment) => installment.id)
  const upfrontEntries = installments.flatMap((installment) =>
    installment.scheduleEntries.map((entry) => ({
      id: entry.id,
      installmentPlanId: installment.id,
    }))
  )

  if (upfrontEntries.length > 0) {
    const upfrontPayments = await prisma.installmentPayment.findMany({
      where: {
        installmentPlanId: { in: installmentIds },
        OR: [
          { scheduleEntryId: { in: upfrontEntries.map((entry) => entry.id) } },
          { paymentType: 'PAYOFF' },
        ],
      },
      select: {
        installmentPlanId: true,
        scheduleEntryId: true,
        paymentType: true,
      },
    })
    const paidUpfrontEntryIds = new Set(
      upfrontPayments.flatMap((payment) =>
        payment.scheduleEntryId ? [payment.scheduleEntryId] : []
      )
    )
    const paidOffInstallmentIds = new Set(
      upfrontPayments
        .filter((payment) => payment.paymentType === 'PAYOFF')
        .map((payment) => payment.installmentPlanId)
    )
    const staleUpfrontEntryIds = upfrontEntries
      .filter(
        (entry) =>
          !paidUpfrontEntryIds.has(entry.id) &&
          !paidOffInstallmentIds.has(entry.installmentPlanId)
      )
      .map((entry) => entry.id)

    if (staleUpfrontEntryIds.length > 0) {
      await prisma.installmentScheduleEntry.updateMany({
        where: { id: { in: staleUpfrontEntryIds }, isPaid: true },
        data: { isPaid: false, paidAt: null },
      })
    }
  }

  const missingScheduleEntries = installments.flatMap((installment) => {
    if (installment._count.scheduleEntries > 0) return []
    const calculation = calculateInstallments(
      installment.fullPrice,
      installment.downPayment,
      installment.monthlyInterestRate,
      installment.totalMonths,
      installment.customMonthlyPayment ?? undefined,
      installment.paymentStartDate?.toISOString().slice(0, 10)
    )
    return createScheduleEntryData(installment.id, calculation.mainSchedule)
  })

  if (missingScheduleEntries.length > 0) {
    await prisma.installmentScheduleEntry.createMany({
      data: missingScheduleEntries,
      skipDuplicates: true,
    })
  }

  const scheduleCounts =
    installmentIds.length > 0
      ? await prisma.installmentScheduleEntry.groupBy({
          by: ['installmentPlanId', 'isPaid'],
          where: {
            installmentPlanId: { in: installmentIds },
            totalPayment: { gt: 0 },
          },
          _count: { _all: true },
        })
      : []
  const countsByInstallment = new Map<
    string,
    { paidCount: number; remainingCount: number }
  >()
  for (const count of scheduleCounts) {
    const totals = countsByInstallment.get(count.installmentPlanId) ?? {
      paidCount: 0,
      remainingCount: 0,
    }
    if (count.isPaid) {
      totals.paidCount = count._count._all
    } else {
      totals.remainingCount = count._count._all
    }
    countsByInstallment.set(count.installmentPlanId, totals)
  }

  return NextResponse.json(
    installments.map((installment) => ({
      id: installment.id,
      itemCategory: installment.itemCategory,
      itemDescription: installment.itemDescription,
      fullPrice: installment.fullPrice,
      totalMonths: installment.totalMonths,
      monthlyPayment: installment.monthlyPayment,
      createdAt: installment.createdAt,
      ...(countsByInstallment.get(installment.id) ?? {
        paidCount: 0,
        remainingCount: 0,
      }),
    }))
  )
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
