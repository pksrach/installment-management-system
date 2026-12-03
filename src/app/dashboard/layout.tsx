import type { ReactNode } from 'react'
import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth-options'
import Providers from '@/components/Providers'
import PendingApproval from '@/components/PendingApproval'
import { prisma } from '@/lib/prisma'

export default async function DashboardLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const session = await getServerSession(authOptions)

  if (!session) {
    return redirect('/login')
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isActive: true },
  })

  if (!user) {
    throw new Error('Authenticated session has no matching user record')
  }

  if (!user.isActive) {
    return <PendingApproval />
  }

  return <Providers session={session}>{children}</Providers>
}
