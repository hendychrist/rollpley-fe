"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { ROUTES } from "@/constants/routes";
import { createClient } from "@/lib/supabase/client";
import { emptySplitApi } from "@/redux/api";
import { store } from "@/redux/store";
import type { ApiClientError } from "@/type/api";
import { normalizeApiError, toApiClientError } from "@/utils/api-error";

export function useAuth() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    void supabase.auth.getUser().then((result: { data: { user: { email?: string } | null } }) => setEmail(result.data.user?.email ?? null));
    const { data } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => setEmail(session?.user.email ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  async function logout() {
    setLoggingOut(true);
    await createClient().auth.signOut();
    store.dispatch(emptySplitApi.util.resetApiState());
    router.replace(ROUTES.login);
    router.refresh();
  }

  return { email, logout, loggingOut };
}

const SIGN_IN_FAILED_EXPLANATION = "Check your email and password. If access should be available, contact the system administrator.";

/** An authentication failure (returned or thrown by the SDK) with the sign-in copy. */
function signInFailure(status: number, message: string, code?: string): ApiClientError {
  const normalized = normalizeApiError({ status, data: { message, error: { code: code ?? "AUTH_FAILED" }, data: null, meta: null } }, { method: "POST" });
  return { ...normalized, title: "Sign-in failed", explanation: SIGN_IN_FAILED_EXPLANATION };
}

/**
 * A thrown (not returned) sign-in failure, classified through the shared
 * normalization. Raw exception text is never shown: unknown exceptions get
 * the generic "unexpected" copy.
 */
function signInException(reason: unknown): ApiClientError {
  const context = { method: "POST" };
  if (typeof navigator !== "undefined" && navigator.onLine === false) return normalizeApiError({ status: "FETCH_ERROR", error: "Sign-in request could not be sent while offline" }, context);
  if (reason instanceof Error) {
    const { status, code } = reason as Error & { status?: unknown; code?: unknown };
    if (typeof status === "number" && status >= 400) return signInFailure(status, reason.message, typeof code === "string" ? code : undefined);
    if (reason.name === "AbortError" || reason.name === "TimeoutError") return normalizeApiError({ status: "TIMEOUT_ERROR", error: "Sign-in request timed out" }, context);
    if (reason instanceof TypeError || reason.name === "AuthRetryableFetchError") return normalizeApiError({ status: "FETCH_ERROR", error: "Sign-in request could not reach the authentication service" }, context);
  }
  return toApiClientError(null, context);
}

export function useLogin() {
  const router = useRouter();
  const [error, setError] = useState<ApiClientError | null>(null);
  const [loading, setLoading] = useState(false);
  // Synchronous guard: repeated submits (Enter, double click) before the
  // disabled button re-renders start only one sign-in request.
  const signingInRef = useRef(false);

  async function login(email: string, password: string, next: string = ROUTES.payroll) {
    if (signingInRef.current) return;
    signingInRef.current = true;
    setError(null);
    setLoading(true);
    let authError: Awaited<ReturnType<ReturnType<typeof createClient>["auth"]["signInWithPassword"]>>["error"];
    try { ({ error: authError } = await createClient().auth.signInWithPassword({ email, password })); }
    catch (reason) {
      // The SDK normally returns errors; a thrown one is classified, never rethrown.
      setError(signInException(reason));
      return;
    }
    finally { signingInRef.current = false; setLoading(false); }
    if (authError) {
      setError(signInFailure(authError.status || 401, authError.message, authError.code));
      return;
    }
    router.replace(next.startsWith("/") && !next.startsWith("//") ? next : ROUTES.payroll);
    router.refresh();
  }

  return { login, loading, error };
}
