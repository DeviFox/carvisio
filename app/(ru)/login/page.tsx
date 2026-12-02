"use client";

import { ScreenLink as Link, useScreenRouter } from "@/components/screen-navigation";
import { FormEvent, Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import AuthShell, { EmailField, FormError, GoogleSignIn, PasswordField, SubmitButton } from "@/components/auth-shell";
import styles from "@/components/auth.module.css";
import { ApiError, api } from "@/lib/api";
import { emailFormatError, commonAuthError, focusOnDesktop, looksLikeEmail, useAuth } from "@/lib/auth";
import { afterFamilySignIn } from "@/lib/family";
import { useT } from "@/lib/i18n/react";

type Errors = { email?: string; password?: string };
const googleLinkSubmitValue = "google-link";

function GoogleLoginNotice() {
  const t = useT();
  const result = useSearchParams().get("google");
  if (result === "email_taken") return <p className={styles.subtitle} role="status">{t.auth.google.linkPrompt}</p>;
  if (result === "error") return <FormError>{t.auth.google.error}</FormError>;
  return null;
}

function LoginSubmit({ busy, onSkip }: { busy: boolean; onSkip: () => void }) {
  const t = useT();
  if (useSearchParams().get("google") !== "email_taken") {
    return <SubmitButton busy={busy} busyText={t.auth.login.busy}>{t.auth.signIn}</SubmitButton>;
  }
  return (
    <>
      <SubmitButton busy={busy} busyText={t.auth.google.linkBusy} value={googleLinkSubmitValue}>
        {t.auth.google.linkSubmit}
      </SubmitButton>
      <Link href="/login/" className={`${styles.link} ${styles.linkSkip}`} onClick={(event) => {
        if (busy) event.preventDefault();
        else onSkip();
      }}>
        {t.auth.google.linkSkip}
      </Link>
    </>
  );
}

export default function LoginPage() {
  const router = useScreenRouter();
  const t = useT();
  const status = useAuth((s) => s.status);
  const signedIn = useAuth((s) => s.signedIn);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    useAuth.getState().load();
    if (!new URLSearchParams(window.location.search).has("google")) {
      focusOnDesktop(emailRef.current);
    }
  }, []);

  // Already signed in (opened from a bookmark): nothing to do here.
  useEffect(() => {
    if (status === "user" && !busy) router.replace(afterFamilySignIn());
  }, [status, busy, router]);

  // A field's message goes away as soon as the owner starts fixing it.
  const clear = (field: keyof Errors) => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const linkGoogle = submitter instanceof HTMLButtonElement && submitter.value === googleLinkSubmitValue;
    const next: Errors = {};
    if (!looksLikeEmail(email)) next.email = emailFormatError();
    if (!password) next.password = t.auth.login.enterPassword;
    setErrors(next);
    setFormError("");
    const url = new URL(window.location.href);
    if (!linkGoogle && url.searchParams.has("google")) {
      url.searchParams.delete("google");
      window.history.replaceState(window.history.state, "", url);
    }
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();

    setBusy(true);
    try {
      const signIn = linkGoogle ? api.linkGoogle : api.login;
      const user = await signIn(email.trim(), password);
      signedIn(user, linkGoogle ? t.auth.google.linked : t.auth.login.signedIn(user.email));
      router.replace(afterFamilySignIn());
    } catch (err) {
      const statusCode = err instanceof ApiError ? err.status : undefined;
      let message = commonAuthError(err);
      if (statusCode === 401) message = t.auth.login.wrong;
      if (linkGoogle && statusCode === 410) message = t.auth.google.linkExpired;
      if (linkGoogle && statusCode === 409) message = t.auth.google.linkConflict;
      setFormError(message);
      setBusy(false);
    }
  }

  // Signed in and on the way to the garage: don't flash the form.
  if (status === "user" && !busy) return null;

  return (
    <AuthShell
      title={t.auth.login.title}
      aside={<>{t.auth.login.noAccount} <Link href="/register/" className={styles.link}>{t.auth.login.register}</Link></>}
    >
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        {formError ? <FormError>{formError}</FormError> : (
          <Suspense fallback={null}><GoogleLoginNotice /></Suspense>
        )}
        <EmailField
          ref={emailRef}
          value={email}
          onChange={(v) => { setEmail(v); clear("email"); }}
          error={errors.email}
        />
        <PasswordField
          ref={passwordRef}
          label={t.auth.password}
          autoComplete="current-password"
          value={password}
          onChange={(v) => { setPassword(v); clear("password"); }}
          error={errors.password}
          labelAside={<Link href="/forgot-password/" className={styles.labelLink}>{t.auth.login.forgot}</Link>}
        />
        <Suspense fallback={<SubmitButton busy={busy} busyText={t.auth.login.busy}>{t.auth.signIn}</SubmitButton>}>
          <LoginSubmit busy={busy} onSkip={() => setFormError("")} />
        </Suspense>
      </form>
      <Suspense fallback={null}><GoogleSignIn busy={busy} /></Suspense>
    </AuthShell>
  );
}
