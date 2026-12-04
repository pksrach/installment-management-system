'use client'

import Image from 'next/image'
import { signOut, useSession } from 'next-auth/react'
import { LogOut, Plus } from 'lucide-react'
import { useState } from 'react'
import { clearDashboardSessionCache } from '../data'

type DashboardHeaderProps = {
  onStartNewInstallment: () => void
  isCopyingInstallment: boolean
}

export default function DashboardHeader({
  onStartNewInstallment,
  isCopyingInstallment,
}: DashboardHeaderProps) {
  const { data: session } = useSession()
  const profileName = session?.user?.name || 'Store Admin'
  const profileImage = session?.user?.image || null
  const [failedProfileImage, setFailedProfileImage] = useState<string | null>(
    null
  )
  const profileInitials =
    profileName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? '')
      .join('')
      .toUpperCase() || 'U'

  return (
    <header className="sticky top-0 z-40 mx-auto flex w-full max-w-7xl flex-col items-stretch justify-between gap-4 border-b border-slate-800 bg-slate-900/95 py-3 backdrop-blur md:flex-row md:items-center">
      <div className="min-w-0 md:w-auto">
        <h1 className="flex min-w-0 items-center gap-2 text-xl font-bold leading-tight text-white sm:text-2xl">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/10">
            <Image
              src="/logo.ico"
              alt="Installment Management System logo"
              width={32}
              height={32}
              className="h-8 w-8 object-contain"
            />
          </span>
          <span className="min-w-0">Installment Payment System</span>
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-slate-400 sm:text-sm">
          Manage installment plans, payments, and schedules.
        </p>
      </div>

      <div className="flex w-full flex-row items-center gap-2 sm:w-auto sm:gap-3 max-[350px]:flex-col">
        <button
          type="button"
          onClick={onStartNewInstallment}
          disabled={isCopyingInstallment}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-2.5 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-950/30 transition hover:from-blue-500 hover:to-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-60 max-[350px]:w-full max-[350px]:flex-none sm:w-auto sm:flex-none sm:px-4 sm:text-sm"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/15">
            <Plus className="h-4 w-4" />
          </span>
          New Installment
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 p-2 max-[350px]:w-full max-[350px]:flex-none sm:w-auto sm:flex-none sm:gap-4 sm:px-4">
          {profileImage && failedProfileImage !== profileImage ? (
            <Image
              src={profileImage}
              alt={`${profileName} profile`}
              width={36}
              height={36}
              unoptimized
              onError={() => setFailedProfileImage(profileImage)}
              className="h-8 w-8 shrink-0 rounded-full border border-blue-500 sm:h-9 sm:w-9"
            />
          ) : (
            <span
              role="img"
              aria-label={`${profileName} initials`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-blue-500 bg-blue-500/20 text-xs font-semibold text-blue-100 sm:h-9 sm:w-9"
            >
              {profileInitials}
            </span>
          )}
          <div className="min-w-0 flex-1 text-[10px] leading-tight sm:text-xs">
            <p className="truncate font-semibold text-white">{profileName}</p>
            <p className="truncate text-slate-400">{session?.user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              clearDashboardSessionCache()
              void signOut({ callbackUrl: '/login' })
            }}
            aria-label="Sign out"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-700 hover:text-red-400 sm:p-2"
            title="Sign Out"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </div>
    </header>
  )
}
