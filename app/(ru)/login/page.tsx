"use client";

import { ScreenLink as Link, useScreenRouter } from "@/components/screen-navigation";
import { FormEvent, Suspense, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import AuthShell, { EmailField, FormError, GoogleSignIn, PasswordField, SubmitButton } from "@/components/auth-shell";
import styles from "@/components/auth.module.css";
import form from "@/components/dialog.module.css";
import { ApiError, api, type User } from "@/lib/api";
import { emailFormatError, commonAuthError, focusOnDesktop, looksLikeEmail, useAuth } from "@/lib/auth";
import { afterFamilySignIn } from "@/lib/family";
import { useT } from "@/lib/i18n/react";

type Errors = { email?: string; password?: string; code?: string };
type LoginAction = "password" | "request" | "verify";
const googleLinkSubmitValue = "google-link";
const codeLength = 4;

function GoogleLoginNotice() {
  const t = useT();
  const result = useSearchParams().get("google");
  if (result === "email_taken") return <p className={styles.subtitle} role="status">{t.auth.google.linkPrompt}</p>;
  if (result === "error") return <FormError>{t.auth.google.error}</FormError>;
  return null;
}

function LoginSubmit({ busy, signingIn, onSkip, children }: {
  busy: boolean;
  signingIn: boolean;
  onSkip: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const linkGoogle = useSearchParams().get("google") === "email_taken";
  return (
    <>
      <SubmitButton
        busy={signingIn}
        busyText={linkGoogle ? t.auth.google.linkBusy : t.auth.login.busy}
        value={linkGoogle ? googleLinkSubmitValue : undefined}
      >
        {linkGoogle ? t.auth.google.linkSubmit : t.auth.login.withPassword}
      </SubmitButton>
      {children}
      {linkGoogle ? <Link href="/login/" className={`${styles.link} ${styles.linkSkip}`} onClick={(event) => {
        if (busy) event.preventDefault();
        else onSkip();
      }}>
        {t.auth.google.linkSkip}
      </Link> : null}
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
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [codeError, setCodeError] = useState("");
  const [action, setAction] = useState<LoginAction | null>(null);
  const busy = action !== null;
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const codeId = useId();

  useEffect(() => {
    useAuth.getState().load();
    if (!new URLSearchParams(window.location.search).has("google")) {
      focusOnDesktop(emailRef.current);
    }
  }, []);

  useEffect(() => {
    if (challenge) focusOnDesktop(codeRef.current);
  }, [challenge]);

  // Already signed in (opened from a bookmark): nothing to do here.
  useEffect(() => {
    if (status === "user" && !busy) router.replace(afterFamilySignIn());
  }, [status, busy, router]);

  // A field's message goes away as soon as the owner starts fixing it.
  const clear = (field: keyof Errors) => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));

  function finishSignIn(user: User, linkGoogle = false) {
    signedIn(user, linkGoogle ? t.auth.google.linked : t.auth.login.signedIn(user.email));
    router.replace(afterFamilySignIn());
  }

  async function sendCode() {
    if (busy) return;
    const address = email.trim();
    setFormError("");
    setCodeError("");
    if (!looksLikeEmail(address)) {
      setErrors({ email: emailFormatError() });
      emailRef.current?.focus();
      return;
    }
    setErrors({});
    setAction("request");
    try {
      const { challenge: token } = await api.requestEmailCode(address);
      setChallenge(token);
      setCode("");
    } catch (err) {
      setFormError(commonAuthError(err));
    } finally {
      setAction(null);
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    if (busy || !challenge) return;
    setFormError("");
    setCodeError("");
    if (code.length !== codeLength) {
      setErrors({ code: t.auth.emailCode.invalidFormat });
      codeRef.current?.focus();
      return;
    }
    setErrors({});
    setAction("verify");
    try {
      finishSignIn(await api.verifyEmailCode(challenge, code));
    } catch (err) {
      setCodeError(err instanceof ApiError && err.status === 401 ? t.auth.emailCode.wrong : commonAuthError(err));
      setAction(null);
    }
  }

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
    setCodeError("");
    const url = new URL(window.location.href);
    if (!linkGoogle && url.searchParams.has("google")) {
      url.searchParams.delete("google");
      window.history.replaceState(window.history.state, "", url);
    }
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();

    setAction("password");
    try {
      const signIn = linkGoogle ? api.linkGoogle : api.login;
      finishSignIn(await signIn(email.trim(), password), linkGoogle);
    } catch (err) {
      const statusCode = err instanceof ApiError ? err.status : undefined;
      let message = commonAuthError(err);
      if (statusCode === 401) message = t.auth.login.wrong;
      if (linkGoogle && statusCode === 410) message = t.auth.google.linkExpired;
      if (linkGoogle && statusCode === 409) message = t.auth.google.linkConflict;
      setFormError(message);
      setAction(null);
    }
  }

  // Signed in and on the way to the garage: don't flash the form.
  if (status === "user" && !busy) return null;

  const requestButton = (
    <button type="button" className={styles.requestCode} aria-busy={action === "request"} aria-disabled={busy} onClick={() => void sendCode()}>
      {action === "request" ? t.auth.emailCode.sending : challenge ? t.auth.emailCode.resend : t.auth.emailCode.send}
    </button>
  );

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
          readOnly={busy}
          onChange={(value) => {
            setEmail(value);
            setChallenge(null);
            setCode("");
            setFormError("");
            setCodeError("");
            setErrors((previous) => ({ ...previous, email: undefined, code: undefined }));
          }}
          error={errors.email}
        />
        <PasswordField
          ref={passwordRef}
          label={t.auth.password}
          autoComplete="current-password"
          value={password}
          onChange={(value) => { setPassword(value); clear("password"); }}
          error={errors.password}
          labelAside={<Link href="/forgot-password/" className={styles.labelLink}>{t.auth.login.forgot}</Link>}
        />
        <div className={styles.loginActions}>
          <Suspense fallback={<>
            <SubmitButton busy={action === "password"} busyText={t.auth.login.busy}>{t.auth.login.withPassword}</SubmitButton>
            {requestButton}
          </>}>
            <LoginSubmit busy={busy} signingIn={action === "password"} onSkip={() => setFormError("")}>
              {requestButton}
            </LoginSubmit>
          </Suspense>
        </div>
      </form>
      {challenge ? (
        <form className={`${styles.form} ${styles.codeForm}`} onSubmit={verifyCode} noValidate>
          <p className={styles.subtitle} role="status">
            {t.auth.emailCode.sentBefore} <strong>{email.trim()}</strong>. {t.auth.emailCode.sentAfter}
          </p>
          <FormError>{codeError}</FormError>
          <div className={form.field}>
            <label htmlFor={codeId} className={form.label}>{t.auth.emailCode.label}</label>
            <input
              ref={codeRef}
              id={codeId}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              spellCheck={false}
              readOnly={busy}
              className={`${form.input} ${errors.code ? form.invalid : ""}`}
              value={code}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, "").slice(0, codeLength));
                clear("code");
                setCodeError("");
              }}
              aria-invalid={errors.code ? true : undefined}
              aria-describedby={errors.code ? `${codeId}-error` : undefined}
            />
            {errors.code ? <div id={`${codeId}-error`} className={form.error}>{errors.code}</div> : null}
          </div>
          <SubmitButton busy={action === "verify"} busyText={t.auth.login.busy}>{t.auth.emailCode.signIn}</SubmitButton>
        </form>
      ) : null}
      <Suspense fallback={null}><GoogleSignIn busy={busy} /></Suspense>
    </AuthShell>
  );
}
