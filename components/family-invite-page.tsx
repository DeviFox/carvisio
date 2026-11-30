"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { pendingFamilyInvite, rememberFamilyInvite, useFamilyText } from "@/lib/family";
import { FamilyCarSummary, FamilyDialog } from "./family-controls";
import GarageLoader from "./garage-loader";
import garage from "@/app/page.module.css";
import styles from "./family.module.css";

export default function FamilyInvitePage() {
  const status = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);
  const [token, setToken] = useState<string | null>();
  const router = useRouter();
  const text = useFamilyText();

  useEffect(() => {
    const raw = location.hash.slice(1) || pendingFamilyInvite();
    const valid = raw && /^[A-Za-z0-9_-]{43}$/.test(raw) ? raw : null;
    rememberFamilyInvite(valid);
    // The URL fragment and tab storage are available only after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(valid);
    if (location.hash) history.replaceState(history.state, "", "/family/");
  }, []);

  function close() {
    rememberFamilyInvite(null);
    router.replace("/");
  }

  if (token === undefined || status === "unknown") return <GarageLoader />;
  if (token && status === "user" && userId) return <Invitation key={userId + token} token={token} close={close} />;
  return (
    <FamilyDialog title={token ? text.signIn : text.invite} onClose={close}>
      {token ? <Link className={garage.primaryBtn} href="/login/">{text.signInAction}</Link> : <p>{text.invalid}</p>}
    </FamilyDialog>
  );
}

function Invitation({ token, close }: { token: string; close: () => void }) {
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof api.previewFamilyInvite>>>();
  const [error, setError] = useState<"invalid" | "plan" | "failed">();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const text = useFamilyText();
  const router = useRouter();

  useEffect(() => {
    let active = true;
    void api.previewFamilyInvite(token).then(
      (value) => { if (active) setPreview(value); },
      (error: unknown) => {
        if (active) setError(error instanceof ApiError && error.status === 404 ? "invalid" : "failed");
      },
    );
    return () => { active = false; };
  }, [token, attempt]);

  async function accept() {
    setBusy(true);
    setError(undefined);
    try {
      const { id } = await api.acceptFamilyInvite(token);
      rememberFamilyInvite(null);
      router.replace(`/car/?family=${id}`);
    } catch (error) {
      setError(error instanceof ApiError && error.status === 403 ? "plan" :
        error instanceof ApiError && error.status === 404 ? "invalid" : "failed");
    } finally {
      setBusy(false);
    }
  }

  if (!preview && !error) return <GarageLoader />;
  return (
    <FamilyDialog title={text.invite} onClose={() => { if (!busy) close(); }}>
      {preview && (
        <>
          <div className={styles.miniCard}><FamilyCarSummary vehicle={preview.vehicle} /></div>
          <p>{text.inviteDescription}</p>
          {!preview.eligible && <p>{text.plan}</p>}
          <button type="button" className={garage.primaryBtn} disabled={busy || !preview.eligible || error === "invalid"} onClick={accept}>{text.accept}</button>
        </>
      )}
      {error && <p role="alert">{text[error]}</p>}
      {!preview && error === "failed" && <button type="button" className={styles.action} onClick={() => { setError(undefined); setAttempt(attempt + 1); }}>{text.retry}</button>}
    </FamilyDialog>
  );
}
