import React from "react"

interface AuthLayoutProps {
  children: React.ReactNode
}

/**
 * Clay-themed responsive layout wrapper for Sign Up and Login pages.
 * Warm cream canvas and solid card surface from DESIGN.md.
 */
export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#fffaf0] px-4 py-8 font-sans selection:bg-[#f5f0e0] selection:text-[#0a0a0a] sm:py-12">
      {/* Main Centered Container */}
      <div className="mx-auto my-auto w-full max-w-[440px] space-y-6">
        {/* Brand Header */}
        <div className="space-y-2.5 text-center">
          <div className="mx-auto flex size-14 items-center justify-center transition-transform hover:scale-105">
            <img
              src="/sekkha_logo.svg"
              alt="Sekkha Logo"
              className="size-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0a0a0a] sm:text-3xl">
              Sekkha
            </h1>
            <p className="mt-1 text-xs font-medium text-[#6a6a6a] sm:text-sm">
              Youth Community & Attendance Platform
            </p>
          </div>
        </div>

        <div className="rounded-3xl border border-[#e5dec9] bg-white p-6 sm:p-8">
          {children}
        </div>
      </div>

      {/* Subtle Warm Footer */}
      <footer className="py-4 text-center text-xs font-medium text-[#6a6a6a]">
        &copy; {new Date().getFullYear()} Sekkha Apps. All rights reserved.
      </footer>
    </div>
  )
}
