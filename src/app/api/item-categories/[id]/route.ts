import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { Prisma } from '@/generated/prisma/client'
import { authOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'

async function isActiveUser() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return false

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isActive: true },
  })

  return user?.isActive ?? false
}

function isValidCategoryId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    id
  )
}

function isCategoryNameRequest(body: unknown): body is { name: string } {
  return (
    typeof body === 'object' &&
    body !== null &&
    'name' in body &&
    typeof body.name === 'string'
  )
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isActiveUser())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await context.params
  if (!isValidCategoryId(id)) {
    return NextResponse.json({ error: 'Invalid category ID' }, { status: 400 })
  }

  const body: unknown = await request.json()
  if (!isCategoryNameRequest(body)) {
    return NextResponse.json(
      { error: 'Category name is required' },
      { status: 400 }
    )
  }

  const name = body.name.trim()
  if (!name || name.length > 80) {
    return NextResponse.json(
      { error: 'Category name must be between 1 and 80 characters' },
      { status: 400 }
    )
  }

  const category = await prisma.itemCategory.findUnique({
    where: { id },
    select: { id: true, name: true },
  })
  if (!category) {
    return NextResponse.json({ error: 'Category not found' }, { status: 404 })
  }

  const categories = await prisma.itemCategory.findMany({
    where: { id: { not: id } },
    select: { name: true },
  })
  if (
    categories.some(
      (existing) => existing.name.toLowerCase() === name.toLowerCase()
    )
  ) {
    return NextResponse.json(
      { error: 'This category already exists' },
      { status: 409 }
    )
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const updatedCategory = await transaction.itemCategory.update({
        where: { id },
        data: { name },
        select: { id: true, name: true },
      })
      const { count: updatedPlanCount } =
        await transaction.installmentPlan.updateMany({
          where: { itemCategory: category.name },
          data: { itemCategory: name },
        })

      return { ...updatedCategory, updatedPlanCount }
    })

    return NextResponse.json(result)
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return NextResponse.json(
        { error: 'This category already exists' },
        { status: 409 }
      )
    }

    throw error
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isActiveUser())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await context.params
  if (!isValidCategoryId(id)) {
    return NextResponse.json({ error: 'Invalid category ID' }, { status: 400 })
  }

  const category = await prisma.itemCategory.findUnique({
    where: { id },
    select: { id: true, name: true },
  })
  if (!category) {
    return NextResponse.json({ error: 'Category not found' }, { status: 404 })
  }

  const planCount = await prisma.installmentPlan.count({
    where: { itemCategory: category.name },
  })
  const confirmIfUsed = new URL(request.url).searchParams.get('confirmUsed')

  if (planCount > 0 && confirmIfUsed !== 'true') {
    return NextResponse.json(
      {
        error: `This category is used by ${planCount} installment plan${planCount === 1 ? '' : 's'}.`,
        planCount,
        confirmationRequired: true,
      },
      { status: 409 }
    )
  }

  await prisma.itemCategory.delete({ where: { id } })

  return NextResponse.json({ id, name: category.name, planCount })
}
