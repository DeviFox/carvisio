import type { Locale } from "@/lib/i18n";

type ReleaseNote = {
  id: string;
  publishedAt: string;
  audience: "everyone" | "account";
  text: Record<Locale, { title: string; description: string }>;
};

// Keep IDs stable when correcting copy. Give each new announcement its own ID.
const releaseNotes: readonly ReleaseNote[] = [
  {
    id: "settings-and-account-menus",
    publishedAt: "2026-12-07T17:12:18Z",
    audience: "everyone",
    text: {
      ru: {
        title: "Обновили меню настроек и аккаунта",
        description: "Собрали настройки языка и оформления, уведомлений, справочник, раздел «Что нового?» и обратную связь в меню под шестерёнкой. Жёлтая точка отмечает непрочитанные обновления.\n\n  Справочник на компьютере стал компактнее.",
      },
      en: {
        title: "Updated settings and account menus",
        description: "Language, appearance, notifications, the help guide, What’s new and feedback now live in the menu under the gear icon. A yellow dot marks unread updates.\n\n  The help guide on desktop is now more compact.",
      },
    },
  },
  {
    id: "planned-maintenance",
    publishedAt: "2026-12-07T10:00:00Z",
    audience: "account",
    text: {
      ru: {
        title: "Добавили планы работ",
        description: "В карточке автомобиля можно запланировать обслуживание по дате или пробегу либо сохранить работу без срока.",
      },
      en: {
        title: "Added planned work",
        description: "Plan maintenance from the vehicle page by date or mileage, or save a task without a deadline.",
      },
    },
  },
  {
    id: "maintenance-push-notifications",
    publishedAt: "2026-12-06T10:00:00Z",
    audience: "account",
    text: {
      ru: {
        title: "Добавили push-уведомления",
        description: "Включите уведомления в настройках, чтобы получать напоминания о замене деталей и обновлении пробега.\n\nДля iPhone добавили пошаговую инструкцию по установке Carvisio на экран «Домой» и включению уведомлений.",
      },
      en: {
        title: "Added push notifications",
        description: "Turn on notifications in settings to receive reminders about part replacements and mileage updates.\n\nOn iPhone, step-by-step instructions explain how to add Carvisio to your Home Screen and enable notifications.",
      },
    },
  },
  {
    id: "pdf-report-editor",
    publishedAt: "2026-12-06T06:32:50Z",
    audience: "everyone",
    text: {
      ru: {
        title: "Обновили отчёт для PDF",
        description: "Отчёт открывается на отдельном экране с предпросмотром. Можно сохранить всю историю обслуживания или выбрать нужные даты.",
      },
      en: {
        title: "Updated the vehicle PDF report",
        description: "Preview the report on its own screen and save either the full service history or a selected date range.",
      },
    },
  },
  {
    id: "install-carvisio",
    publishedAt: "2026-12-04T10:08:01Z",
    audience: "everyone",
    text: {
      ru: {
        title: "Carvisio теперь можно установить на телефон",
        description: "Воспользуйтесь функцией установки приложения в меню браузера, чтобы добавить Carvisio на главный экран телефона и открывать его как обычное приложение. Скачивать ничего из магазина приложений не нужно.",
      },
      en: {
        title: "You can now install Carvisio on your phone",
        description: "Use the install option in your browser’s menu to add Carvisio to your phone’s home screen and open it like a regular app. No app store download is required.",
      },
    },
  },
  {
    id: "offline-mode",
    publishedAt: "2026-12-04T10:08:01Z",
    audience: "everyone",
    text: {
      ru: {
        title: "Офлайн-режим",
        description: "Просматривайте автомобили, проверяйте состояние деталей и обновляйте пробег даже без интернета. Изменения пробега автоматически синхронизируются при следующем запуске приложения с подключением к сети.",
      },
      en: {
        title: "Offline mode",
        description: "View your cars, check the condition of their parts and update mileage even without an internet connection. Mileage changes sync automatically the next time you open the app with an internet connection.",
      },
    },
  },
  {
    id: "simpler-service-records",
    publishedAt: "2026-12-03T09:09:53Z",
    audience: "everyone",
    text: {
      ru: {
        title: "Упростили добавление записей об обслуживании",
        description: `Форма стала компактнее: основные поля всегда под рукой, а заметка и настройки срока до следующей замены раскрываются при необходимости.`,
      },
      en: {
        title: "Simplified logging car maintenance",
        description: `The form is more compact. Key fields are always visible, and you can expand the note and replacement interval settings as needed.`,
      },
    },
  },
  {
    id: "demo-car-and-help",
    publishedAt: "2026-12-03T02:55:36Z",
    audience: "everyone",
    text: {
      ru: {
        title: "Обновили знакомство с Carvisio",
        description: `Переработали экран приветствия и добавили демонстрационный автомобиль, на котором можно попробовать функции приложения без регистрации.

Обновили раздел помощи: теперь в нём есть пошаговые инструкции, наглядные примеры и возможность сразу попробовать описанные действия.

После добавления своего автомобиля появятся подсказки, которые помогут заполнить пробег и добавить первую запись об обслуживании.`,
      },
      en: {
        title: "A new way to get started with Carvisio",
        description: `We redesigned the welcome screen and added a demo car so you can try Carvisio without signing up.

The help guide now has step-by-step instructions, visual examples and shortcuts that let you try each action right away.

After you add your own car, prompts help you enter its mileage and log your first service.`,
      },
    },
  },
  {
    id: "email-code-sign-in",
    publishedAt: "2026-12-02T05:03:49Z",
    audience: "everyone",
    text: {
      ru: {
        title: "Добавили вход по коду из письма",
        description: "Добавлена возможность входа по одноразовому коду из письма.",
      },
      en: {
        title: "Added sign-in by email code",
        description: "You can now sign in with a one-time code sent by email.",
      },
    },
  },
  {
    id: "part-resource-indicator",
    publishedAt: "2026-12-01T09:37:27Z",
    audience: "everyone",
    text: {
      ru: {
        title: "Обновили индикатор ресурса деталей",
        description: "Полоска заполняется по мере расхода ресурса. Рядом видно, сколько ещё осталось по пробегу или времени. Просроченное обслуживание отмечает красная штриховка.",
      },
      en: {
        title: "Updated part service life indicator",
        description: "The bar fills as the part uses up its service life. The label shows how much mileage or time is left. Red stripes show when service is overdue.",
      },
    },
  },
  {
    id: "whats-new",
    publishedAt: "2026-12-01T01:03:24Z",
    audience: "everyone",
    text: {
      ru: {
        title: "Добавили раздел «Что нового?»",
        description: "История обновлений доступна в шапке гаража и карточки автомобиля.",
      },
      en: {
        title: "Added the What’s New section",
        description: "Find the update history in the garage and vehicle page headers.",
      },
    },
  },
  {
    id: "vehicle-body-illustrations",
    publishedAt: "2026-12-01T07:47:23+07:00",
    audience: "everyone",
    text: {
      ru: {
        title: "Добавили иллюстрации кузовов",
        description: "В карточках пикапов, внедорожников, минивэнов и грузовых фургонов появились новые иллюстрации.",
      },
      en: {
        title: "Added body style illustrations",
        description: "Pickup trucks, off-road vehicles, minivans, cargo vans now have their own illustrations.",
      },
    },
  },
  {
    id: "simpler-vehicle-setup",
    publishedAt: "2026-11-28T19:00:24+07:00",
    audience: "everyone",
    text: {
      ru: {
        title: "Упростили добавление автомобиля",
        description: "Для начала достаточно марки, модели и типа кузова. Год, пробег и VIN можно указать в разделе «Дополнительные данные».",
      },
      en: {
        title: "Simplified adding a car",
        description: "Start with the make, model, and body style. Add the year, mileage, or VIN under “Additional details”.",
      },
    },
  },
  {
    id: "feedback-form",
    publishedAt: "2026-11-25T19:22:13+07:00",
    audience: "everyone",
    text: {
      ru: {
        title: "Добавили форму обратной связи",
        description: "Кнопка «Написать нам» внизу страницы открывает форму, где можно сообщить об ошибке или предложить улучшение.",
      },
      en: {
        title: "Added a feedback form",
        description: "Use “Write to us” at the bottom of the page to report a bug or suggest an improvement.",
      },
    },
  },
  {
    id: "service-history-pdf",
    publishedAt: "2026-11-13T11:15:16+07:00",
    audience: "everyone",
    text: {
      ru: {
        title: "Добавили отчёт об обслуживании в PDF",
        description: "Откройте «Отчёт для PDF» в карточке автомобиля, чтобы сохранить историю обслуживания и записи о заменах деталей.",
      },
      en: {
        title: "Added PDF service reports",
        description: "Open “PDF report” on the vehicle page to save the service history and parts replacements as a PDF.",
      },
    },
  },
];

const storagePrefix = "carvisio.whats-new.v1.";
const guestSinceKey = storagePrefix + "guest-since";
const storageChanged = storagePrefix + "changed";
const memory = new Map<string, string>();

function read(key: string) {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key);
  } catch {
    return memory.get(key);
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    memory.set(key, value);
  }
}

export function subscribeToReleaseReads(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === null || event.key.startsWith(storagePrefix)) onChange();
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener(storageChanged, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(storageChanged, onChange);
  };
}

export function rememberGuestSince(since: number) {
  if (read(guestSinceKey)) return;
  write(guestSinceKey, new Date(since).toISOString());
  window.dispatchEvent(new Event(storageChanged));
}

export function visibleReleaseNotes(inAccount: boolean) {
  return releaseNotes
    .filter((note) => inAccount || note.audience === "everyone")
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

function readKey(scope: string, note: ReleaseNote) {
  return storagePrefix + scope + "." + note.id;
}

export function unreadReleaseIds(notes: readonly ReleaseNote[], scope: string, accountSince?: string) {
  const since = Date.parse((scope === "guest" ? read(guestSinceKey) : accountSince) ?? "");
  return notes.filter((note) => Date.parse(note.publishedAt) > since && !read(readKey(scope, note))).map((note) => note.id);
}

export function markReleasesRead(notes: readonly ReleaseNote[], scope: string) {
  for (const note of notes) {
    const key = readKey(scope, note);
    if (!read(key)) write(key, "1");
  }
  window.dispatchEvent(new Event(storageChanged));
}
