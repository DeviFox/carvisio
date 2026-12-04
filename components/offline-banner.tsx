"use client";

import { useT } from "@/lib/i18n/react";
import { useSync } from "@/lib/sync";
import { WifiOffIcon } from "./icons";
import styles from "./offline-banner.module.css";

export default function OfflineBanner({ hasSavedData }: { hasSavedData: boolean }) {
  const offline = useSync((state) => state.offline);
  const { offlineMode, offlineAvailable } = useT().garage;

  return (
    <div role="status" className={styles.banner}>
      {offline && (
        <>
          <WifiOffIcon />
          <div>
            <strong>{offlineMode}</strong>
            {hasSavedData && <p>{offlineAvailable}</p>}
          </div>
        </>
      )}
    </div>
  );
}
