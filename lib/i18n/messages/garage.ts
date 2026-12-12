import { plural } from "../format";

// The garage (home) screen and the chrome around every screen: top bar,
// theme and language toggles, footer, the "how it works" story.
const ru = {
  sections: "Разделы",
  garage: "Гараж",
  toGarage: "В гараж",
  howItWorks: "Помощь",
  settings: {
    title: "Настройки",
    app: "Приложение",
    appLanguage: "Язык приложения",
    appearance: "Оформление",
    reference: "Справочник",
    language: "Язык",
    theme: "Тема",
    themes: { system: "Системная", light: "Светлая", dark: "Тёмная" },
    install: "Установить приложение",
    installIos: "В меню «Поделиться» выберите «На экран „Домой“». Если появится переключатель «Открыть как веб-приложение», включите его. Затем нажмите «Добавить».",
  },
  journalLink: "Как вести журнал обслуживания",
  aboutNav: "О carvisio",
  costsLink: "Расходы на автомобиль",
  partsLink: "Срок замены деталей",

  title: "Мой гараж",
  addCar: "Добавить автомобиль",
  carsInGarage: "Автомобили в гараже",
  addAnotherCar: "Добавить ещё автомобиль",
  emptyDesc: "Для начала достаточно марки, модели и типа кузова.",
  welcome: {
    title: "Добавьте первый автомобиль",
    description: "Ведите историю обслуживания, учитывайте расходы и следите за сроками замены деталей.",
    noAccount: "Регистрация не требуется",
    demoTitle: "Хотите сначала разобраться?",
    demoDescription: "Попробуйте Carvisio на примере автомобиля.",
    demoAction: "Открыть демо",
  },
  mileageMissing: "Пробег не указан",
  tracking: (n: number) =>
    `Отслеживается ${n} ${plural(n, { one: "деталь", few: "детали", many: "деталей", other: "детали" })}`,
  noLifeSet: "Срок службы деталей не задан",
  addFirstReplacement: "Добавьте первую замену",
  cars: (n: number) => plural(n, { one: "автомобиль", few: "автомобиля", many: "автомобилей", other: "автомобиля" }),
  storedLocally: "Машины хранятся на этом устройстве. Войдите, чтобы получить доступ к гаражу на всех устройствах.",
  toGuestVehicles: "К гостевым автомобилям",
  refused:
    "Часть изменений не сохранена. Они останутся на этом устройстве, попробуем отправить снова при следующем открытии.",
  offline: "Нет связи с сервером. Изменения сохранены локально и будут синхронизированы, когда связь появится.",
  offlineMode: "Офлайн-режим",
  offlineAvailable: "Доступны сохранённые данные автомобилей.",
  synced: "Гараж синхронизирован.",
  setup: {
    title: "Настройте свой автомобиль",
    count: (complete: number) => `${complete} из 3`,
    vehicle: "Добавить автомобиль",
    mileage: "Указать текущий пробег",
    service: "Добавить первую запись об обслуживании",
    completed: "Выполнено.",
    later: "Заполнить позже",
  },
  survey: {
    question: "Как вам Carvisio?",
    yes: "Нравится",
    no: "Не нравится",
    reasonsTitle: "Что не понравилось?",
    reasons: {
      browsing: "Пока просто смотрю",
      noValue: "Не вижу пользы",
      tooLong: "Долго заполнять",
      noData: "Нет данных под рукой",
      broken: "Что-то не работает",
    },
    thanks: "Спасибо!",
    close: "Закрыть опрос",
  },
  tips: {
    replacement: "Если укажете интервал замены, Carvisio покажет, сколько осталось до следующей.",
    mileage: "По текущему пробегу Carvisio пересчитывает, сколько километров осталось до замены деталей.",
    repeat: "«Повторить замену» подставит стоимость, заметку и срок службы из прошлой записи.",
    dismiss: "Скрыть подсказку",
  },
  demo: {
    badge: "Демо",
    open: "Открыть демонстрационный DeLorean",
    title: "Демонстрационный автомобиль",
    back: "В мой гараж",
    intro: "Добавляйте записи, меняйте пробег и изучайте возможности Carvisio.",
    pads: "Тормозные колодки",
    padsNote: "Заменили передние колодки. Интервал задан для примера.",
    tires: "Шины",
    tiresNote: "Проверили давление и глубину протектора.",
    fan: "Вентилятор радиатора",
    fanNote: "Восстановили контакт в разъёме вентилятора.",
  },

  intro: {
    heading: "Помощь с Carvisio",
    example: "Пример",
    back: "К разделам справки",
    practice: "Попробовать на демонстрационном автомобиле",
    actions: {
      systems: "Открыть двигатель",
      replacement: "Добавить запись",
      mileage: "Обновить пробег",
      repeat: "Повторить замену",
      report: "Открыть отчёт",
      inspection: "Записать осмотр",
    },
    topics: {
      demo: { label: "Попробовать на примере", description: "DeLorean с историей обслуживания" },
      install: { label: "Установка приложения", description: "Как установить Carvisio на телефон и пользоваться им без интернета" },
      systems: { label: "Системы и компоненты", description: "Детали и история работ" },
      replacement: { label: "Записи об обслуживании", description: "Замены, ремонты и осмотры" },
      mileage: { label: "Пробег и срок службы", description: "Остаток до следующей замены" },
      repeat: { label: "Повторная замена", description: "Данные из прошлой записи" },
      report: { label: "Отчёт и PDF", description: "История работ и расходов" },
      inspection: { label: "Осмотр и состояние", description: "Износ и статус детали" },
    },
    install: {
      intro: "Carvisio можно установить прямо из браузера и открывать как обычное приложение.",
      platforms: [
        { label: "iPhone и iPad", description: "В Safari нажмите «Поделиться» и выберите «На экран „Домой“». Если есть переключатель «Открыть как веб-приложение», включите его. Затем нажмите «Добавить»." },
        { label: "Android", description: "Откройте меню браузера и выберите установку приложения. В Chrome выберите «Установить и создать ярлык», затем нажмите «Установить»." },
        { label: "Компьютер", description: "Воспользуйтесь значком установки в адресной строке или выберите установку приложения в меню браузера." },
      ],
      offline: "Один раз откройте приложение с интернетом, чтобы загрузить гараж. После этого можно просматривать сохранённые автомобили и обновлять пробег без сети.",
    },
    details: {
      systems: {
        steps: [
          { label: "Откройте систему", description: "Нажмите на систему на схеме или в списке. Детали появятся в ней по мере добавления записей." },
          { label: "Выберите деталь", description: "На её странице видно состояние, срок службы и историю работ." },
        ],
      },
      replacement: {
        steps: [
          { label: "Нажмите «Добавить запись»", description: "Выберите, что сделали. Если детали ещё нет в списке, нажмите «+ Новая деталь»." },
          { label: "Заполните данные", description: "Укажите дату и пробег. Для замены можно задать интервал по пробегу или времени." },
        ],
      },
      mileage: {
        steps: [
          { label: "Нажмите «Обновить пробег»", description: "Введите текущее показание одометра и сохраните." },
          { label: "Проверьте остаток до замены", description: "Он пересчитается для деталей с интервалом по пробегу." },
        ],
      },
      repeat: {
        steps: [
          { label: "Нажмите «Повторить замену»", description: "Кнопка появится в карточке детали, когда в истории есть замена." },
          { label: "Проверьте новую запись", description: "Стоимость, заметка и интервал подставятся из предыдущей замены. Проверьте дату и пробег." },
        ],
      },
      report: {
        steps: [
          { label: "Откройте отчёт", description: "Рядом с названием машины выберите «Отчёт для PDF». Если видите троеточие, сначала откройте это меню." },
          { label: "Выберите данные и сохраните", description: "Отметьте, нужны ли расходы и состояние деталей. Затем нажмите «Сохранить PDF»." },
        ],
      },
      inspection: {
        steps: [
          { label: "Добавьте осмотр детали", description: "В форме «Добавить запись» выберите «Осмотр» и нужную деталь." },
          { label: "Укажите результат", description: "При износе выберите «Требует внимания». Статус изменится, даже если по расчёту до замены ещё есть запас." },
        ],
        estimate: "По расчёту",
      },
    },
  },
};

export type GarageMessages = typeof ru;

const en: GarageMessages = {
  sections: "Sections",
  garage: "Garage",
  toGarage: "To the garage",
  howItWorks: "Help",
  settings: {
    title: "Settings",
    app: "Application",
    appLanguage: "App language",
    appearance: "Appearance",
    reference: "Help guide",
    language: "Language",
    theme: "Theme",
    themes: { system: "System", light: "Light", dark: "Dark" },
    install: "Install app",
    installIos: "From the Share menu, choose Add to Home Screen. Turn on Open as Web App if you see that option, then tap Add.",
  },
  journalLink: "How to keep a maintenance log",
  aboutNav: "About carvisio",
  costsLink: "Car expense tracking",
  partsLink: "Part service life",

  title: "My garage",
  addCar: "Add a car",
  carsInGarage: "Cars in the garage",
  addAnotherCar: "Add another car",
  emptyDesc: "Start with the make, model and body type.",
  welcome: {
    title: "Add your first car",
    description: "Keep a service history, track expenses and see when parts are due for replacement.",
    noAccount: "No account needed",
    demoTitle: "Want to look around first?",
    demoDescription: "Try Carvisio on a car.",
    demoAction: "Open the demo",
  },
  mileageMissing: "Mileage not set",
  tracking: (n) => `Tracking ${n} ${plural(n, { one: "part", other: "parts" })}`,
  noLifeSet: "No service life set for parts",
  addFirstReplacement: "Add the first replacement",
  cars: (n) => plural(n, { one: "car", other: "cars" }),
  storedLocally: "Cars are stored on this device. Sign in to reach your garage from any device.",
  toGuestVehicles: "Back to guest vehicles",
  refused: "Some changes weren't saved. They stay on this device; we'll try sending them again next time.",
  offline: "No connection to the server. Changes are saved locally and will sync when you're back online.",
  offlineMode: "Offline mode",
  offlineAvailable: "Saved vehicle data is available.",
  synced: "Garage is in sync.",
  setup: {
    title: "Set up your car",
    count: (complete) => `${complete} of 3`,
    vehicle: "Add a car",
    mileage: "Enter the current mileage",
    service: "Add your first maintenance record",
    completed: "Complete.",
    later: "Do this later",
  },
  survey: {
    question: "How do you like Carvisio?",
    yes: "I like it",
    no: "I don't like it",
    reasonsTitle: "What didn't you like?",
    reasons: {
      browsing: "Just looking around",
      noValue: "I don't see the point",
      tooLong: "It takes too long",
      noData: "I don't have the details at hand",
      broken: "Something isn't working",
    },
    thanks: "Thank you!",
    close: "Close survey",
  },
  tips: {
    replacement: "Set a replacement interval and Carvisio will show how much time or distance is left.",
    mileage: "Carvisio uses the current mileage to work out how far you can drive before each part is due.",
    repeat: "Repeat a replacement to copy the cost, note and service life from the previous record.",
    dismiss: "Dismiss tip",
  },
  demo: {
    badge: "Demo",
    open: "Open the DeLorean demo",
    title: "Demo car",
    back: "Back to my garage",
    intro: "Add records, update mileage and explore what Carvisio can do.",
    pads: "Brake pads",
    padsNote: "Replaced the front pads. Service interval set for this example.",
    tires: "Tyres",
    tiresNote: "Checked tyre pressure and tread depth.",
    fan: "Radiator fan",
    fanNote: "Restored the connection at the fan connector.",
  },

  intro: {
    heading: "Carvisio help",
    example: "Example",
    back: "Back to help topics",
    practice: "Try it on the demo car",
    actions: {
      systems: "Open Engine",
      replacement: "Add record",
      mileage: "Update mileage",
      repeat: "Repeat replacement",
      report: "Open report",
      inspection: "Record an inspection",
    },
    topics: {
      demo: { label: "Try the demo", description: "A DeLorean with its own service history" },
      install: { label: "Install the app", description: "How to install Carvisio on your phone and use it offline" },
      systems: { label: "Systems and components", description: "Parts and service history" },
      replacement: { label: "Maintenance records", description: "Replacements, repairs and inspections" },
      mileage: { label: "Mileage and service life", description: "What’s left before the next replacement" },
      repeat: { label: "Repeat a replacement", description: "Details from the previous record" },
      report: { label: "Reports and PDF", description: "Work and expenses" },
      inspection: { label: "Inspections and condition", description: "Wear and part status" },
    },
    install: {
      intro: "You can install Carvisio directly from your browser and open it like a regular app.",
      platforms: [
        { label: "iPhone and iPad", description: "In Safari, tap Share and choose Add to Home Screen. Turn on Open as Web App if that option appears, then tap Add." },
        { label: "Android", description: "Open your browser’s menu and choose the install option. In Chrome, choose Install and create shortcut, then tap Install." },
        { label: "Computer", description: "Use the install icon in the address bar or look for the install option in your browser’s menu." },
      ],
      offline: "Open the app once with an internet connection to load your garage. You can then view your saved cars and update mileage offline.",
    },
    details: {
      systems: {
        steps: [
          { label: "Open a system", description: "Select it on the diagram or in the system list. Parts appear there as you add service records." },
          { label: "Choose a part", description: "The part’s page shows its condition, service life and history." },
        ],
      },
      replacement: {
        steps: [
          { label: "Select Add record", description: "Choose what you did. If the part is missing from the list, click “+ New part”." },
          { label: "Enter the details", description: "Enter the date and mileage. For a replacement, you can set an interval by distance or time." },
        ],
      },
      mileage: {
        steps: [
          { label: "Select Update mileage", description: "Enter the current odometer reading and save." },
          { label: "Check the remaining distance", description: "It updates for parts with a mileage-based interval." },
        ],
      },
      repeat: {
        steps: [
          { label: "Select Repeat replacement", description: "The button appears on the part’s page once a replacement has been recorded." },
          { label: "Check the new record", description: "The cost, note and interval carry over. Check the date and mileage." },
        ],
      },
      report: {
        steps: [
          { label: "Open the report", description: "Choose “PDF report” next to the car’s name. If you see a three-dot button, open that menu first." },
          { label: "Choose what to include and save", description: "Choose whether to include costs and part condition, then select Save PDF." },
        ],
      },
      inspection: {
        steps: [
          { label: "Add a part inspection", description: "In Add record, select Inspection and choose a part." },
          { label: "Record what you found", description: "If you find wear, select “Needs attention”. The status changes even if the estimate shows mileage left before replacement." },
        ],
        estimate: "Estimated",
      },
    },
  },
};

export const garage = { ru, en };
