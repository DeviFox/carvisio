"use client";

import { ScreenLink as Link, useScreenRouter } from "@/components/screen-navigation";
import { FormEvent, Suspense, useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import AuthShell, { EmailField, FormError, GoogleSignIn, PasswordField, SubmitButton } from "@/components/auth-shell";
import styles from "@/components/auth.module.css";
import form from "@/components/dialog.module.css";
import { ApiError, api, type User } from "@/lib/api";
import { emailFormatError, commonAuthError, focusOnDesktop, looksLikeEmail, useAuth } from "@/lib/auth";
import { afterFamilySignIn } from "@/lib/family";
import { useT } from "@/lib/i18n/react";

type Errors = { email?: string; password?: string; code?: string };
type LoginMode = "choice" | "password";
type LoginAction = "password" | "request" | "verify";
const codeLength = 4;

function GoogleLoginNotice({ result }: { result: string | null }) {
  const t = useT();
  if (result === "email_taken") return <p className={styles.subtitle} role="status">{t.auth.google.linkPrompt}</p>;
  if (result === "error") return <FormError>{t.auth.google.error}</FormError>;
  return null;
}

function clearGoogleResult() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("google")) return;
  url.searchParams.delete("google");
  window.history.replaceState(window.history.state, "", url);
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginForm googleResult={null} />}>
      <LoginWithParams />
    </Suspense>
  );
}

function LoginWithParams() {
  return <LoginForm googleResult={useSearchParams().get("google")} />;
}

function LoginForm({ googleResult }: { googleResult: string | null }) {
  const router = useScreenRouter();
  const t = useT();
  const status = useAuth((s) => s.status);
  const signedIn = useAuth((s) => s.signedIn);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<LoginMode | null>(null);
  const activeGoogleResult = mode === null ? googleResult : null;
  const linkGoogle = activeGoogleResult === "email_taken";
  const showPassword = mode === "password" || linkGoogle;
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [action, setAction] = useState<LoginAction | null>(null);
  const busy = action !== null;
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const codeId = useId();

  useEffect(() => {
    useAuth.getState().load();
  }, []);

  useEffect(() => {
    if (challenge) focusOnDesktop(codeRef.current);
    else if (showPassword) focusOnDesktop(looksLikeEmail(emailRef.current?.value ?? "") ? passwordRef.current : emailRef.current);
    else if (!activeGoogleResult) focusOnDesktop(emailRef.current);
  }, [challenge, showPassword, activeGoogleResult]);

  // Already signed in (opened from a bookmark): nothing to do here.
  useEffect(() => {
    if (status === "user" && !busy) router.replace(afterFamilySignIn());
  }, [status, busy, router]);

  // A field's message goes away as soon as the owner starts fixing it.
  const clear = (field: keyof Errors) => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));

  function choosePassword() {
    setFormError("");
    setErrors({});
    setMode("password");
  }

  function chooseAgain() {
    if (busy) return;
    clearGoogleResult();
    setMode("choice");
    setChallenge(null);
    setPassword("");
    setCode("");
    setErrors({});
    setFormError("");
  }

  function finishSignIn(user: User, linkGoogle = false) {
    signedIn(user, linkGoogle ? t.auth.google.linked : t.auth.login.signedIn(user.email), linkGoogle ? "inline" : "toast");
    router.replace(afterFamilySignIn());
  }

  async function sendCode() {
    if (busy) return;
    const address = email.trim();
    setFormError("");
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

  async function verifyCode(token: string) {
    if (code.length !== codeLength) {
      setErrors({ code: t.auth.emailCode.invalidFormat });
      codeRef.current?.focus();
      return;
    }
    setErrors({});
    setAction("verify");
    try {
      finishSignIn(await api.verifyEmailCode(token, code));
    } catch (err) {
      setFormError(err instanceof ApiError && err.status === 401 ? t.auth.emailCode.wrong : commonAuthError(err));
      setAction(null);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFormError("");
    if (challenge) return verifyCode(challenge);
    if (!showPassword) return sendCode();
    const next: Errors = {};
    if (!looksLikeEmail(email)) next.email = emailFormatError();
    if (!password) next.password = t.auth.login.enterPassword;
    setErrors(next);
    if (!linkGoogle) clearGoogleResult();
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

  return (
    <AuthShell
      title={t.auth.login.title}
      aside={<>{t.auth.login.noAccount} <Link href="/register/" className={styles.link}>{t.auth.login.register}</Link></>}
    >
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        {formError ? <FormError>{formError}</FormError> : !challenge ? (
          <GoogleLoginNotice result={activeGoogleResult} />
        ) : null}
        {challenge ? <>
          <p className={styles.subtitle} role="status">
            {t.auth.emailCode.sentBefore} <strong>{email.trim()}</strong>. {t.auth.emailCode.sentAfter}
          </p>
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
                setFormError("");
              }}
              aria-invalid={errors.code ? true : undefined}
              aria-describedby={errors.code ? `${codeId}-error` : undefined}
            />
            {errors.code ? <div id={`${codeId}-error`} className={form.error}>{errors.code}</div> : null}
          </div>
          <SubmitButton busy={action === "verify"} busyText={t.auth.login.busy}>{t.auth.signIn}</SubmitButton>
        </> : <>
          <EmailField
            ref={emailRef}
            value={email}
            readOnly={busy}
            onChange={(value) => { setEmail(value); clear("email"); setFormError(""); }}
            error={errors.email}
          />
          {showPassword ? <>
            <PasswordField
              ref={passwordRef}
              label={t.auth.password}
              autoComplete="current-password"
              value={password}
              onChange={(value) => { setPassword(value); clear("password"); setFormError(""); }}
              error={errors.password}
              labelAside={<Link href="/forgot-password/" className={styles.labelLink}>{t.auth.login.forgot}</Link>}
            />
            <SubmitButton busy={busy} busyText={linkGoogle ? t.auth.google.linkBusy : t.auth.login.busy}>
              {linkGoogle ? t.auth.google.linkSubmit : t.auth.signIn}
            </SubmitButton>
          </> : (
            <div className={styles.loginActions}>
              <button type="button" className={`${form.primary} ${styles.submit}`} disabled={busy} onClick={choosePassword}>
                {t.auth.login.withPassword}
              </button>
              <button type="submit" className={styles.requestCode} aria-busy={busy} aria-disabled={busy}>
                {busy ? t.auth.emailCode.sending : t.auth.emailCode.send}
              </button>
            </div>
          )}
        </>}
        {showPassword || challenge ? (
          <div className={styles.loginLinks}>
            {challenge ? <button type="button" className={styles.link} disabled={busy} onClick={() => void sendCode()}>
              {action === "request" ? t.auth.emailCode.sending : t.auth.emailCode.resend}
            </button> : null}
            <button type="button" className={styles.link} disabled={busy} onClick={chooseAgain}>
              {t.auth.login.otherMethod}
            </button>
          </div>
        ) : null}
      </form>
      {!showPassword && !challenge ? <Suspense fallback={null}><GoogleSignIn busy={busy} /></Suspense> : null}
    </AuthShell>
  );
}
