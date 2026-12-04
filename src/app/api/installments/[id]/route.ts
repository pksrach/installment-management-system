import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { Prisma } from '@/generated/prisma/client'
import { authOptions } from '@/lib/auth-options'
import { calculateInstallments } from '@/lib/calculator'
import { parseInstallmentInput, toDateOnly } from '@/lib/installment-input'
import { createScheduleEntryData } from '@/lib/installment-schedule'
import { prisma } from '@/lib/prisma'

class InstallmentEditError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    return NextResponse.json(
      { error: 'Invalid installment ID' },
      { status: 400 }
    )
  }

  const installment = await prisma.installmentPlan.findFirst({
    where: { id, userId: user.id },
    include: {
      scheduleEntries: { orderBy: { monthIndex: 'asc' } },
      payments: { orderBy: { paymentDate: 'asc' } },
    },
  })
  if (!installment) {
    return NextResponse.json(
      { error: 'Installment not found' },
      { status: 404 }
    )
  }

  return NextResponse.json(installment)
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    return NextResponse.json(
      { error: 'Invalid installment ID' },
      { status: 400 }
    )
  }

  const parsed = parseInstallmentInput(await request.json())
  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }

  const input = parsed.input
  const existingInstallment = await prisma.installmentPlan.findFirst({
    where: { id, userId: user.id },
    select: {
      itemCategory: true,
      createdAt: true,
      _count: { select: { payments: true } },
    },
  })
  if (!existingInstallment) {
    return NextResponse.json(
      { error: 'Installment not found' },
      { status: 404 }
    )
  }
  if (existingInstallment._count.payments > 0) {
    return NextResponse.json(
      {
        error:
          'This installment cannot be edited after a payment is recorded, to preserve its payment history.',
      },
      { status: 409 }
    )
  }

  const category = await prisma.itemCategory.findUnique({
    where: { name: input.itemCategory },
    select: { name: true },
  })
  if (!category && input.itemCategory !== existingInstallment.itemCategory) {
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

  try {
    const installment = await prisma.$transaction(
      async (transaction) => {
        const paymentCount = await transaction.installmentPayment.count({
          where: { installmentPlanId: id },
        })
        if (paymentCount > 0) {
          throw new InstallmentEditError(
            'This installment cannot be edited after a payment is recorded, to preserve its payment history.',
            409
          )
        }

        await transaction.installmentPlan.update({
          where: { id },
          data: {
            itemCategory: category?.name ?? existingInstallment.itemCategory,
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
        await transaction.installmentScheduleEntry.deleteMany({
          where: { installmentPlanId: id },
        })
        await transaction.installmentScheduleEntry.createMany({
          data: createScheduleEntryData(id, calculation.mainSchedule),
        })
        return transaction.installmentPlan.findUniqueOrThrow({
          where: { id },
          include: {
            scheduleEntries: { orderBy: { monthIndex: 'asc' } },
            payments: true,
          },
        })
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    )

    return NextResponse.json(installment)
  } catch (error) {
    if (error instanceof InstallmentEditError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      )
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      return NextResponse.json(
        {
          error:
            'A payment was recorded while this installment was being edited. Reload and try again.',
        },
        { status: 409 }
      )
    }
    throw error
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    return NextResponse.json(
      { error: 'Invalid installment ID' },
      { status: 400 }
    )
  }

  const result = await prisma.installmentPlan.deleteMany({
    where: { id, userId: user.id },
  })
  if (result.count === 0) {
    return NextResponse.json(
      { error: 'Installment not found' },
      { status: 404 }
    )
  }

  return NextResponse.json({ id })
}
