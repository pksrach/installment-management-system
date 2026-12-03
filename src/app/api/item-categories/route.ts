import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@/generated/prisma/client'

async function getActiveUserId() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return null

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, isActive: true },
  })

  return user?.isActive ? user.id : null
}

export async function GET() {
  const userId = await getActiveUserId()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const [categories, planCounts] = await Promise.all([
    prisma.itemCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, sortOrder: true },
    }),
    prisma.installmentPlan.groupBy({
      by: ['itemCategory'],
      _count: { _all: true },
    }),
  ])
  const countsByCategory = new Map(
    planCounts.map(({ itemCategory, _count }) => [itemCategory, _count._all])
  )

  return NextResponse.json(
    categories.map((category) => ({
      ...category,
      planCount: countsByCategory.get(category.name) ?? 0,
    }))
  )
}

export async function POST(request: Request) {
  const userId = await getActiveUserId()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body: unknown = await request.json()
  if (
    typeof body !== 'object' ||
    body === null ||
    !('name' in body) ||
    typeof body.name !== 'string'
  ) {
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

  const existingCategories = await prisma.itemCategory.findMany({
    select: { name: true },
  })
  if (
    existingCategories.some(
      (category) => category.name.toLowerCase() === name.toLowerCase()
    )
  ) {
    return NextResponse.json(
      { error: 'This category already exists' },
      { status: 409 }
    )
  }

  try {
    const currentOrder = await prisma.itemCategory.aggregate({
      _max: { sortOrder: true },
    })
    const category = await prisma.itemCategory.create({
      data: { name, sortOrder: (currentOrder._max.sortOrder ?? -1) + 1 },
      select: { id: true, name: true, sortOrder: true },
    })
    return NextResponse.json({ ...category, planCount: 0 }, { status: 201 })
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
