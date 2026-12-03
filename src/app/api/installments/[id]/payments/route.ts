import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { Prisma } from '@/generated/prisma/client'
import { authOptions } from '@/lib/auth-options'
import { isValidDateOnly, toDateOnly } from '@/lib/installment-input'
import { prisma } from '@/lib/prisma'

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

class PaymentRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
  }
}

export async function POST(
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
  if (!uuidPattern.test(id)) {
    return NextResponse.json(
      { error: 'Invalid installment ID' },
      { status: 400 }
    )
  }

  const body: unknown = await request.json()
  if (typeof body !== 'object' || body === null) {
    return NextResponse.json(
      { error: 'Invalid payment details' },
      { status: 400 }
    )
  }

  const data = body as Record<string, unknown>
  if (data.paymentType !== 'INSTALLMENT' && data.paymentType !== 'PAYOFF') {
    return NextResponse.json(
      { error: 'Invalid payment details' },
      { status: 400 }
    )
  }
  const paymentType = data.paymentType
  const scheduleEntryId =
    typeof data.scheduleEntryId === 'string' ? data.scheduleEntryId : null
  if (
    typeof data.paymentDate !== 'string' ||
    !isValidDateOnly(data.paymentDate) ||
    (paymentType === 'INSTALLMENT' &&
      (!scheduleEntryId || !uuidPattern.test(scheduleEntryId)))
  ) {
    return NextResponse.json(
      { error: 'Invalid payment details' },
      { status: 400 }
    )
  }

  const paymentDate = toDateOnly(data.paymentDate)
  if (!paymentDate) {
    return NextResponse.json(
      { error: 'A payment date is required' },
      { status: 400 }
    )
  }

  try {
    const installment = await prisma.$transaction(
      async (transaction) => {
        const plan = await transaction.installmentPlan.findFirst({
          where: { id, userId: user.id },
          include: {
            scheduleEntries: { orderBy: { monthIndex: 'asc' } },
            payments: true,
          },
        })
        if (!plan) {
          throw new PaymentRequestError('Installment not found', 404)
        }
        if (plan.payments.some((payment) => payment.paymentType === 'PAYOFF')) {
          throw new PaymentRequestError(
            'This installment has already been paid off.',
            409
          )
        }

        if (paymentType === 'INSTALLMENT') {
          if (!scheduleEntryId) {
            throw new PaymentRequestError('Invalid schedule entry', 400)
          }
          const entry = plan.scheduleEntries.find(
            (scheduleEntry) => scheduleEntry.id === scheduleEntryId
          )
          if (!entry) {
            throw new PaymentRequestError(
              'Schedule entry not found for this installment',
              404
            )
          }
          if (entry.isPaid) {
            throw new PaymentRequestError(
              'This scheduled payment has already been recorded.',
              409
            )
          }
          if (entry.totalPayment <= 0) {
            throw new PaymentRequestError(
              'A payment cannot be recorded for a zero-balance schedule entry.',
              400
            )
          }

          await transaction.installmentPayment.create({
            data: {
              installmentPlanId: id,
              scheduleEntryId: entry.id,
              amount: entry.totalPayment,
              paymentDate,
              paymentType,
            },
          })
          const updated = await transaction.installmentScheduleEntry.updateMany(
            {
              where: { id: entry.id, installmentPlanId: id, isPaid: false },
              data: { isPaid: true, paidAt: paymentDate },
            }
          )
          if (updated.count !== 1) {
            throw new PaymentRequestError(
              'The schedule changed while recording the payment. Please try again.',
              409
            )
          }
        } else {
          const unpaidEntries = plan.scheduleEntries.filter(
            (entry) => !entry.isPaid
          )
          const outstandingPrincipal =
            Math.round(
              (unpaidEntries.reduce(
                (total, entry) => total + entry.principalPaid,
                0
              ) +
                Number.EPSILON) *
                100
            ) / 100
          if (!unpaidEntries.length || outstandingPrincipal <= 0) {
            throw new PaymentRequestError(
              'There is no outstanding principal to pay off.',
              409
            )
          }

          const updated = await transaction.installmentScheduleEntry.updateMany(
            {
              where: { installmentPlanId: id, isPaid: false },
              data: { isPaid: true, paidAt: paymentDate },
            }
          )
          if (updated.count !== unpaidEntries.length) {
            throw new PaymentRequestError(
              'The schedule changed while recording the payoff. Please try again.',
              409
            )
          }
          await transaction.installmentPayment.create({
            data: {
              installmentPlanId: id,
              amount: outstandingPrincipal,
              paymentDate,
              paymentType,
            },
          })
        }

        return transaction.installmentPlan.findUniqueOrThrow({
          where: { id },
          include: {
            scheduleEntries: { orderBy: { monthIndex: 'asc' } },
            payments: { orderBy: { paymentDate: 'asc' } },
          },
        })
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    )

    return NextResponse.json(installment)
  } catch (error) {
    if (error instanceof PaymentRequestError) {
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
            'The schedule changed while recording the payment. Reload and try again.',
        },
        { status: 409 }
      )
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return NextResponse.json(
        { error: 'This payment has already been recorded.' },
        { status: 409 }
      )
    }
    throw error
  }
}
