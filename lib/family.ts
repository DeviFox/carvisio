"use client";

import { useSyncExternalStore } from "react";
import { USER_KEY, useAuth } from "./auth";
import { useLocale } from "./i18n/react";
import { pendingPushDestination } from "./push-destination";

import { FAMILY_INVITE_KEY as inviteKey } from "./family-invite-key";

export function pendingFamilyInvite() {
  try {
    return sessionStorage.getItem(inviteKey);
  } catch {
    return null;
  }
}

export function rememberFamilyInvite(token: string | null) {
  try {
    if (token) sessionStorage.setItem(inviteKey, token);
    else sessionStorage.removeItem(inviteKey);
  } catch {
    // The invitation can still be reopened from its original link.
  }
}

export function afterSignIn() {
  return pendingPushDestination() ?? (pendingFamilyInvite() ? "/family/" : "/");
}

function subscribeToRememberedUser(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === USER_KEY || event.key === null) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

export function isCurrentFamilyUser(userId: string) {
  if (useAuth.getState().user?.id !== userId) return false;
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? "null")?.id === userId;
  } catch {
    return true;
  }
}

export function useFamilyUserId() {
  const userId = useAuth((state) => state.user?.id);
  return useSyncExternalStore(subscribeToRememberedUser, () => userId && isCurrentFamilyUser(userId) ? userId : undefined, () => undefined);
}

const messages = {
  ru: {
    section: "Машины в семейном доступе",
    label: "Семейный доступ",
    share: "Поделиться с семьёй",
    shareDescription: "Другой участник сможет добавить машину в свой гараж и вести её журнал. Ссылка действует 7 дней.",
    create: "Создать ссылку",
    copy: "Копировать ссылку",
    copied: "Ссылка скопирована",
    revoke: "Закрыть семейный доступ",
    revokeConfirm: "Закрыть доступ всем участникам и отменить приглашения для этой машины?",
    cancel: "Отмена",
    checking: "Проверяем семейный доступ…",
    pendingInvite: "Приглашение ждёт ответа",
    linkDescription: "Скопируйте ссылку и отправьте её другому участнику.",
    replaceInvite: "Создать новую ссылку",
    replaceDescription: "Чтобы снова поделиться машиной, создайте новую ссылку.",
    cancelInvite: "Отменить приглашение",
    leave: "Убрать из моего гаража",
    leaveConfirm: "Убрать эту машину из вашего гаража?",
    invite: "С вами поделились автомобилем",
    inviteDescription: "Вы сможете обновлять пробег и вести журнал обслуживания этой машины.",
    accept: "Добавить в гараж",
    signIn: "Войдите, чтобы открыть приглашение",
    signInAction: "Войти",
    unavailable: "Семейный доступ недоступен",
    offlineReadOnly: "Доступна сохранённая копия. Для редактирования подключитесь к интернету.",
    offlineUnavailable: "Откройте эту машину с интернетом, чтобы просматривать её без сети.",
    invalid: "Приглашение недоступно. Возможно, срок ссылки истёк или её уже использовали.",
    failed: "Не удалось выполнить действие. Попробуйте ещё раз.",
    saving: "Сохраняем изменения…",
    saveFailed: "Изменения пока не сохранены.",
    conflict: "Журнал изменился. Загрузите актуальную версию перед новой правкой.",
    discard: "Загрузить журнал заново",
    discardConfirm: "Сбросить несохранённые изменения и загрузить актуальный журнал?",
    retry: "Повторить",
    garage: "В гараж",
    close: "Закрыть",
  },
  en: {
    section: "Shared family vehicles",
    label: "Family access",
    share: "Share with family",
    shareDescription: "A family member can add this car to their garage and keep its log. The link expires after 7 days.",
    create: "Create link",
    copy: "Copy link",
    copied: "Link copied",
    revoke: "Revoke family access",
    revokeConfirm: "Revoke access for everyone and cancel invitations for this vehicle?",
    cancel: "Cancel",
    checking: "Checking family access…",
    pendingInvite: "Invitation pending",
    linkDescription: "Copy the link and send it to a family member.",
    replaceInvite: "Create a new link",
    replaceDescription: "Create a new link to share this vehicle again.",
    cancelInvite: "Cancel invitation",
    leave: "Remove from my garage",
    leaveConfirm: "Remove this vehicle from your garage?",
    invite: "A vehicle was shared with you",
    inviteDescription: "You can update the mileage and keep this vehicle’s maintenance log.",
    accept: "Add to garage",
    signIn: "Sign in to open the invitation",
    signInAction: "Sign in",
    unavailable: "Family access is unavailable",
    offlineReadOnly: "You’re viewing a saved copy. Connect to the internet to make changes.",
    offlineUnavailable: "Open this vehicle with an internet connection to view it offline later.",
    invalid: "This invitation is unavailable. The link may have expired or been used.",
    failed: "Something went wrong. Try again.",
    saving: "Saving changes…",
    saveFailed: "Your changes haven’t been saved.",
    conflict: "The log has changed. Load the latest version before editing again.",
    discard: "Reload the log",
    discardConfirm: "Discard unsaved changes and load the latest log?",
    retry: "Try again",
    garage: "Back to garage",
    close: "Close",
  },
};

export function useFamilyText() {
  return messages[useLocale()];
}
