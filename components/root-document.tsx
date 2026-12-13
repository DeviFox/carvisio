import Script from "next/script";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { YandexMetrika } from "@/components/yandex-metrika";
import { GoogleTag } from "@/components/google-tag";
import GarageSync from "@/components/garage-sync";
import ConfirmationDialogHost from "@/components/confirmation-dialog";
import AuthNotice from "@/components/auth-notice";
import PwaProvider from "@/components/pwa-provider";
import { PwaUpdateSplash } from "@/components/pwa-update-notice";
import { PWA_UPDATE_BOOT_SCRIPT } from "@/lib/pwa-update-state";
import { NavigationProvider } from "@/components/screen-navigation";
import TouchInteractions from "@/components/touch-interactions";
import PushOfferHost from "@/components/push-offer-host";
import FeedbackHost from "@/components/feedback-dialog";
import FirstRecordSurvey from "@/components/first-record-survey";
import { LocaleProvider } from "@/lib/i18n/react";
import { LOCALE_BOOT_SCRIPT, type Locale } from "@/lib/i18n/core";
import { FAMILY_INVITE_BOOT_SCRIPT } from "@/lib/family-invite-key";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";

// The <html> shell shared by the root layouts, one per language: Russian
// pages and the /en/ pages differ only in <html lang> and their metadata.
export default function RootDocument({ lang, children }: { lang: Locale; children: React.ReactNode }) {
  return (
    // data-theme (and data-locale-pending) are set by the boot scripts before
    // React hydrates, hence the warning opt-out.
    <html lang={lang} className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      {/* A root layout's own <head>; the rule targets pages/_document. */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: FAMILY_INVITE_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: LOCALE_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: PWA_UPDATE_BOOT_SCRIPT }} />
      </head>
      <body>
        <PwaUpdateSplash locale={lang} />
        <TouchInteractions />
        <LocaleProvider>
          <PwaProvider>
            <NavigationProvider>{children}<PushOfferHost /></NavigationProvider>
          </PwaProvider>
          <AuthNotice floating />
          <FeedbackHost />
          <FirstRecordSurvey />
          <GarageSync />
          <ConfirmationDialogHost />
        </LocaleProvider>
        <Script src="https://yandex.ru/ads/system/context.js" strategy="afterInteractive" async />
        <Script data-page-id="20487741" src="https://yandex.ru/ads/system/ap-loader.js" strategy="afterInteractive" async />
        <YandexMetrika />
        <GoogleTag />
      </body>
    </html>
  );
}
