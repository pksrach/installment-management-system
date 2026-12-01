'use client'

import { signOut } from 'next-auth/react'

export default function PendingApproval() {
  return (
    <main className="min-h-screen bg-slate-900 text-slate-100 flex items-center justify-center p-4">
      <section
        role="status"
        className="max-w-md w-full bg-slate-800 border border-slate-700 rounded-2xl p-8 text-center space-y-4"
      >
        <h1 className="text-xl font-bold text-white">
          Access pending approval
        </h1>
        <p className="text-sm text-slate-300">
          Your account is signed in, but an administrator must approve access
          before you can use the system.
        </p>
        <p className="text-sm text-slate-400">
          Once approved, refresh this page to continue.
        </p>
        <button
          onClick={() => signOut({ callbackUrl: '/login' })}
          className="bg-slate-700 hover:bg-slate-600 text-white font-medium py-2 px-4 rounded-lg transition"
        >
          Sign Out
        </button>
      </section>
    </main>
  )
}
