"use client";

import { useLocale } from "./i18n/react";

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

export function afterFamilySignIn() {
  return pendingFamilyInvite() ? "/family/" : "/";
}

const messages = {
  ru: {
    section: "Машины в семейном доступе",
    label: "Семейный доступ",
    share: "Поделиться с семьёй",
    shareDescription: "По ссылке можно добавить машину в свой гараж и редактировать её журнал. Ссылка действует 7 дней и рассчитана на одного получателя.",
    create: "Создать ссылку",
    copy: "Копировать ссылку",
    copied: "Ссылка скопирована",
    revoke: "Закрыть семейный доступ",
    revokeConfirm: "Закрыть доступ всем участникам и отменить приглашения для этой машины?",
    cancel: "Отмена",
    checking: "Проверяем семейный доступ…",
    linkReady: "Ссылка готова",
    linkDescription: "Отправьте ссылку родственнику. Она действует 7 дней.",
    leave: "Убрать из моего гаража",
    leaveConfirm: "Убрать эту машину из вашего гаража?",
    invite: "С вами поделились автомобилем",
    inviteDescription: "Вы сможете обновлять пробег и вести журнал обслуживания этой машины.",
    accept: "Добавить в гараж",
    signIn: "Войдите, чтобы открыть приглашение",
    signInAction: "Войти",
    unavailable: "Семейный доступ недоступен",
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
    shareDescription: "The link lets someone add the car to their garage and edit its log. It expires after 7 days and works for one recipient.",
    create: "Create link",
    copy: "Copy link",
    copied: "Link copied",
    revoke: "Revoke family access",
    revokeConfirm: "Revoke access for everyone and cancel invitations for this vehicle?",
    cancel: "Cancel",
    checking: "Checking family access…",
    linkReady: "Your link is ready",
    linkDescription: "Send the link to a family member. It expires after 7 days.",
    leave: "Remove from my garage",
    leaveConfirm: "Remove this vehicle from your garage?",
    invite: "A vehicle was shared with you",
    inviteDescription: "You can update the mileage and keep this vehicle’s maintenance log.",
    accept: "Add to garage",
    signIn: "Sign in to open the invitation",
    signInAction: "Sign in",
    unavailable: "Family access is unavailable",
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
