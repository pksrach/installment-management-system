import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth-options'
import { isValidDateOnly, toDateOnly } from '@/lib/installment-input'
import { prisma } from '@/lib/prisma'

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; entryId: string }> }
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

  const { id, entryId } = await context.params
  if (!uuidPattern.test(id) || !uuidPattern.test(entryId)) {
    return NextResponse.json(
      { error: 'Invalid installment or schedule entry ID' },
      { status: 400 }
    )
  }

  const body: unknown = await request.json()
  if (typeof body !== 'object' || body === null || !('paymentDate' in body)) {
    return NextResponse.json(
      { error: 'A payment date is required' },
      { status: 400 }
    )
  }

  const paymentDate = body.paymentDate
  if (
    paymentDate !== null &&
    (typeof paymentDate !== 'string' ||
      (paymentDate !== '' && !isValidDateOnly(paymentDate)))
  ) {
    return NextResponse.json(
      { error: 'Payment date must be a valid date or empty' },
      { status: 400 }
    )
  }

  const installment = await prisma.installmentPlan.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  })
  if (!installment) {
    return NextResponse.json(
      { error: 'Installment not found' },
      { status: 404 }
    )
  }

  const updated = await prisma.installmentScheduleEntry.updateMany({
    where: { id: entryId, installmentPlanId: id },
    data: {
      paymentDate:
        typeof paymentDate === 'string' && paymentDate
          ? toDateOnly(paymentDate)
          : null,
    },
  })
  if (updated.count === 0) {
    return NextResponse.json(
      { error: 'Schedule entry not found for this installment' },
      { status: 404 }
    )
  }

  const updatedInstallment = await prisma.installmentPlan.findFirst({
    where: { id, userId: user.id },
    include: {
      scheduleEntries: { orderBy: { monthIndex: 'asc' } },
      payments: { orderBy: { paymentDate: 'asc' } },
    },
  })

  return NextResponse.json(updatedInstallment)
}
