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
    id: "email-code-sign-in",
    publishedAt: "2026-12-02T05:03:49Z",
    audience: "everyone",
    text: {
      ru: {
        title: "Вход по коду из письма",
        description: "Добавлена возможность входа по одноразовому коду из письма.",
      },
      en: {
        title: "Sign in with an email code",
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
        title: "Раздел «Что нового?»",
        description: "История обновлений доступна в шапке гаража и карточки автомобиля.",
      },
      en: {
        title: "What’s new?",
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
        title: "Новые иллюстрации кузовов",
        description: "В карточках пикапов, внедорожников, минивэнов и грузовых фургонов появились новые иллюстрации.",
      },
      en: {
        title: "New body style illustrations",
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
        title: "Добавлять автомобиль стало проще",
        description: "Для начала достаточно марки, модели и типа кузова. Год, пробег и VIN можно указать в разделе «Дополнительные данные».",
      },
      en: {
        title: "An easier way to add a car",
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
        title: "Обратная связь",
        description: "Кнопка «Написать нам» внизу страницы открывает форму, где можно сообщить об ошибке или предложить улучшение.",
      },
      en: {
        title: "Send us feedback",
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
        title: "PDF-отчёт об обслуживании",
        description: "Откройте «Отчёт для PDF» в карточке автомобиля, чтобы сохранить историю обслуживания и записи о заменах деталей.",
      },
      en: {
        title: "Service history as a PDF",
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

export function hasUnreadRelease(notes: readonly ReleaseNote[], scope: string, accountSince?: string) {
  const since = Date.parse((scope === "guest" ? read(guestSinceKey) : accountSince) ?? "");
  return notes.some((note) => Date.parse(note.publishedAt) > since && !read(readKey(scope, note)));
}

export function markReleasesRead(notes: readonly ReleaseNote[], scope: string) {
  for (const note of notes) {
    const key = readKey(scope, note);
    if (!read(key)) write(key, "1");
  }
  window.dispatchEvent(new Event(storageChanged));
}
