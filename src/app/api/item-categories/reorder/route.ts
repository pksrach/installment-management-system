import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'

function isCategoryOrderRequest(
  body: unknown
): body is { categoryIds: string[] } {
  return (
    typeof body === 'object' &&
    body !== null &&
    'categoryIds' in body &&
    Array.isArray(body.categoryIds) &&
    body.categoryIds.every((id) => typeof id === 'string')
  )
}

function isValidCategoryId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    id
  )
}

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isActive: true },
  })
  if (!user?.isActive) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body: unknown = await request.json()
  if (!isCategoryOrderRequest(body)) {
    return NextResponse.json(
      { error: 'A complete category order is required' },
      { status: 400 }
    )
  }

  const requestedIds = body.categoryIds
  if (requestedIds.some((id) => !isValidCategoryId(id))) {
    return NextResponse.json(
      { error: 'Category order contains an invalid category ID' },
      { status: 400 }
    )
  }

  const categories = await prisma.itemCategory.findMany({
    select: { id: true },
  })
  const requestedIdSet = new Set(requestedIds)
  if (
    requestedIds.length !== categories.length ||
    requestedIdSet.size !== requestedIds.length ||
    categories.some((category) => !requestedIdSet.has(category.id))
  ) {
    return NextResponse.json(
      { error: 'Category order must include every current category once' },
      { status: 400 }
    )
  }

  await prisma.$transaction(
    requestedIds.map((id, sortOrder) =>
      prisma.itemCategory.update({
        where: { id },
        data: { sortOrder },
        select: { id: true },
      })
    )
  )

  return NextResponse.json({ success: true })
}
