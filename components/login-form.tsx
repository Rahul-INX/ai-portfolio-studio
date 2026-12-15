"use client";

import { signIn } from "next-auth/react";

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  return (
    <div className="mt-6">
      {googleEnabled ? (
        <button
          type="button"
          onClick={() => void signIn("google", { callbackUrl: "/admin" })}
          className="flex h-11 w-full items-center justify-center gap-3 rounded-md bg-[var(--foreground)] px-4 text-sm font-semibold text-[var(--background)]"
        >
          <span aria-hidden className="text-base font-bold">G</span>
          Continue with Google
        </button>
      ) : (
        <p className="text-sm text-[var(--muted)]" role="status">
          Google sign-in is not configured. Add the Google OAuth credentials to enable admin access.
        </p>
      )}
    </div>
  );
}
