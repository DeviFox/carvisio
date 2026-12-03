import type { Locale } from "../core";

// Copy for the indexed pages (metadata, landing articles, the OG image).
// Server-only: kept out of the client dictionaries so the app bundle doesn't
// carry it. Every claim here must be something the product actually does.

type Landing = {
  // Short name for links between the landing pages.
  navTitle: string;
  title: string;
  description: string;
  lead: string;
  cta: string;
  howTitle: string;
  steps: { title: string; text: string }[];
  featuresTitle: string;
  features: { title: string; text: string }[];
  faqTitle: string;
  faq: { q: string; a: string }[];
};

const ru = {
  siteTitle: "carvisio — история обслуживания автомобиля",
  siteDescription:
    "Записывайте пробег, ремонт и замену деталей, чтобы история обслуживания автомобиля всегда была под рукой.",
  homeTitle: "carvisio — журнал обслуживания автомобиля",
  homeDescription:
    "Записывайте пробег, ремонты и замены деталей. Для каждой машины хранится своя история работ и расходов. Начать можно без регистрации.",
  og: {
    title: "Журнал обслуживания автомобиля",
    subtitle: "Пробег, ремонты и замены деталей в одном журнале",
    alt: "carvisio — история обслуживания автомобиля",
  },
  features: [
    "История обслуживания: замены, ремонты, покупки и осмотры",
    "Интерактивная схема систем автомобиля",
    "Ресурс деталей по пробегу и времени",
    "Учёт расходов по автомобилям",
    "Отчёт об истории обслуживания в PDF",
  ],
  brandAria: "carvisio — в гараж",
  openGarage: "Открыть гараж",
  back: "Вернуться в гараж",
  footer: "carvisio · журнал работ и замен",
  related: "Ещё о carvisio",
  pages: {
    journal: {
      navTitle: "Журнал обслуживания",
      title: "Журнал обслуживания автомобиля онлайн",
      description:
        "Что записывать после ТО, ремонта и осмотра. Ведите историю по каждой машине, находите работы по системам и сохраняйте отчёт в PDF.",
      lead: "Журнал помогает вспомнить, что делали с машиной, когда меняли детали и о чём договорились с мастером. Начните с последней работы, о которой есть данные.",
      cta: "Открыть гараж",
      howTitle: "Что записывать после обслуживания",
      steps: [
        { title: "Дата и пробег", text: "Перенесите их из заказ-наряда. Пробег на момент работы пригодится для расчёта следующего интервала." },
        { title: "Какие работы выполнили", text: "Укажите, что заменили или отремонтировали. Для запчасти полезно сохранить артикул и место установки, если оно важно." },
        { title: "Результат осмотра", text: "Запишите, что обнаружили и за чем нужно следить к следующему визиту." },
      ],
      featuresTitle: "Журнал в Carvisio",
      features: [
        { title: "Добавление машины", text: "Укажите марку, модель и тип кузова. Год выпуска, тип топлива, пробег и VIN или номер кузова можно заполнить позже." },
        { title: "История по системам", text: "Откройте нужную зону на схеме автомобиля, например тормоза, и перейдите к деталям и их истории." },
        { title: "Отчёт в PDF", text: "Сохраните историю работ для сервиса или покупателя. При подготовке отчёта можно выбрать, показывать ли расходы и состояние деталей." },
      ],
      faqTitle: "Частые вопросы",
      faq: [
        { q: "Можно записать наблюдение без ремонта?", a: "Да. Выберите «Заметка». Её можно сохранить без указания детали или пробега." },
        { q: "Нужна ли регистрация?", a: "Начать можно без аккаунта. История работ сохраняется в браузере. Чтобы открыть гараж на других устройствах, войдите в аккаунт и перенесите туда данные." },
      ],
    },
    costs: {
      navTitle: "Учёт расходов",
      title: "Учёт расходов на автомобиль",
      description:
        "Как записывать расходы на ремонт, запчасти и обслуживание. В Carvisio стоимость хранится вместе с записью о работе, а итог виден в отчёте по машине.",
      lead: "Сохраняйте сумму рядом с записью о работе. Так можно увидеть, за что заплатили, свериться с документами и сравнить стоимость похожих работ.",
      cta: "Начать учёт расходов",
      howTitle: "Как записывать расходы",
      steps: [
        { title: "Берите сумму из чека", text: "Запишите, сколько заплатили фактически. Если восстанавливаете старую историю, используйте суммы из чеков и заказ-нарядов." },
        { title: "Учитывайте каждую оплату один раз", text: "Если деталь и установку оплатили отдельно, сложите суммы и внесите итог в запись о замене. Если покупку уже записали, добавьте только стоимость работы." },
        { title: "Добавляйте пояснение", text: "Название сервиса, артикул или номер заказ-наряда помогут найти нужный документ при следующем обслуживании." },
      ],
      featuresTitle: "Расходы в Carvisio",
      features: [
        { title: "Цена рядом с работой", text: "Внесите стоимость покупки, ремонта, замены или осмотра. В истории она будет видна вместе с датой и пробегом." },
        { title: "Итог по автомобилю", text: "Отчёт в карточке машины суммирует работы, для которых указана стоимость. У каждого автомобиля свой отчёт." },
        { title: "Цена из предыдущей замены", text: "При повторной замене Carvisio подставит указанную ранее стоимость. Её можно исправить перед сохранением записи." },
      ],
      faqTitle: "Частые вопросы",
      faq: [
        { q: "Что делать, если стоимость неизвестна?", a: "Оставьте поле пустым. Работа останется в истории и будет учтена в расходах, когда добавите сумму." },
        { q: "Как передать историю без цен?", a: "В настройках отчёта отключите показ расходов и сохраните PDF. Стоимость останется в записях гаража." },
      ],
    },
    parts: {
      navTitle: "Срок замены деталей",
      title: "Срок замены деталей автомобиля по пробегу и времени",
      description:
        "Как отсчитать срок от последней замены и учесть результаты осмотра. Carvisio рассчитывает остаток по заданным интервалам и показывает, что требует внимания.",
      lead: "Для планового обслуживания ориентируйтесь на регламент своей машины. Для деталей, которые меняют по состоянию, учитывайте результаты осмотра.",
      cta: "Открыть гараж",
      howTitle: "Как определить срок следующей замены",
      steps: [
        { title: "Возьмите интервал из регламента", text: "Сверьтесь с руководством для вашей модели. Для одной работы может быть указан пробег, срок по времени или оба ограничения." },
        { title: "Найдите последнюю замену", text: "Отсчитывайте от даты работы и показаний одометра в тот день. Если есть заказ-наряд, возьмите эти данные из него." },
        { title: "Сверьте пробег и время", text: "Если регламент задаёт два ограничения для одной работы, ориентируйтесь на то, которое наступит раньше." },
      ],
      featuresTitle: "Ресурс деталей в Carvisio",
      features: [
        { title: "Расчёт остатка", text: "Введите интервал сами. По дате замены и записанному пробегу Carvisio покажет, сколько времени или километров осталось." },
        { title: "Список «Требует внимания»", text: "В карточке машины видны детали, срок замены которых близок или уже прошёл. Там же отображаются детали с замечаниями по осмотру." },
        { title: "Результат осмотра", text: "Если мастер обнаружил износ раньше срока, сохраните результат осмотра. Статус детали будет учитывать этот результат." },
      ],
      faqTitle: "Частые вопросы",
      faq: [
        { q: "Что делать, если история детали неизвестна?", a: "Если нет записи о прошлой замене, начните с осмотра. Для расчёта используйте данные следующей подтверждённой замены." },
        { q: "Можно считать срок только по времени?", a: "Да. Для расчёта по времени нужны дата замены и интервал. Актуальное показание одометра понадобится для расчёта по километрам." },
      ],
    },
  } satisfies Record<string, Landing>,
};

export type SeoMessages = typeof ru;

const en: SeoMessages = {
  siteTitle: "carvisio: car service history",
  siteDescription: "Log mileage, repairs and part replacements so your car's service history is always at hand.",
  homeTitle: "carvisio: your garage online, service history and part life",
  homeDescription:
    "Keep the service history of your cars: mileage, replacements and repairs, the remaining life of installed parts and the state of each system. Start without signing up.",
  og: {
    title: "Car maintenance log",
    subtitle: "Mileage, replacements, repairs and part life in one history",
    alt: "carvisio: car service history",
  },
  features: [
    "Service history: replacements, repairs, purchases and inspections",
    "Interactive diagram of vehicle systems",
    "Part service life by mileage and time",
    "Expense tracking for each car",
    "Service history report as PDF",
  ],
  brandAria: "carvisio: to the garage",
  openGarage: "Open garage",
  back: "Back to the garage",
  footer: "carvisio · the work and parts history of your car",
  related: "More about carvisio",
  pages: {
    journal: {
      navTitle: "Maintenance log",
      title: "Online car maintenance log",
      description:
        "What to record after servicing, repairs and inspections. Keep a history for each car, find work by vehicle system and save a PDF report.",
      lead: "A maintenance log helps you remember what was done, when parts were replaced and what to bring up at the next workshop visit. Start with the most recent job you have a record of.",
      cta: "Open garage",
      howTitle: "What to record after servicing",
      steps: [
        { title: "Date and odometer reading", text: "Copy them from the service invoice. The reading at replacement gives you a starting point for the next interval." },
        { title: "Work completed", text: "Record what was replaced or repaired. For a new part, keep the part number and fitting position if they matter." },
        { title: "Inspection findings", text: "Note what the inspection found and what needs another look at the next visit." },
      ],
      featuresTitle: "The Carvisio maintenance log",
      features: [
        { title: "Add a car", text: "Enter the make, model and body type. You can add the year, fuel type, mileage and VIN or chassis number later." },
        { title: "History by system", text: "Open an area of the car diagram, such as the brakes, to find its parts and their work history." },
        { title: "PDF report", text: "Save the service history for a workshop or buyer. Choose whether to include costs and part condition in the report." },
      ],
      faqTitle: "Common questions",
      faq: [
        { q: "Can I log an observation without a repair?", a: "Yes. Choose “Note”. You can save it without entering a part or an odometer reading." },
        { q: "Do I need an account?", a: "You can start without one. Your service history is saved in your browser. To open it on another device, sign in and move the garage to your account." },
      ],
    },
    costs: {
      navTitle: "Expense tracking",
      title: "Car expense tracker online",
      description:
        "How to record the cost of servicing, repairs and parts. In Carvisio, each price sits alongside the work, with totals in the car's report.",
      lead: "Keep the amount alongside the job it paid for. That makes it easier to check invoices and compare what similar work cost over time.",
      cta: "Start tracking expenses",
      howTitle: "How to record car expenses",
      steps: [
        { title: "Use the amount you paid", text: "Check the receipt or invoice for the final amount, including when you are filling in older work." },
        { title: "Count each payment once", text: "If you paid for the part and fitting separately, combine the amounts in one replacement record. If the purchase is already recorded, enter just the fitting cost." },
        { title: "Leave a reference", text: "A workshop name, part number or invoice number makes it easier to find the paperwork at the next service." },
      ],
      featuresTitle: "Expenses in Carvisio",
      features: [
        { title: "Cost alongside each job", text: "Enter the price of a purchase, repair, replacement or inspection. The history keeps it with the date and odometer reading." },
        { title: "Totals for each car", text: "Open the report from the car's page to see the total for jobs with a recorded price. Each car has its own report." },
        { title: "Price from the last replacement", text: "When you repeat a replacement, Carvisio fills in the previous price if you recorded one. You can edit it before saving." },
      ],
      faqTitle: "Common questions",
      faq: [
        { q: "What if I don't know the price?", a: "Leave it blank. The job stays in the history and will count towards expenses when you add the price." },
        { q: "Can I share the history without showing prices?", a: "Turn off costs in the report options and save the PDF. Prices stay in your garage records." },
      ],
    },
    parts: {
      navTitle: "Part service life",
      title: "When to replace car parts by mileage and time",
      description:
        "How to work out the next replacement from the last one and account for inspection findings. Carvisio tracks the intervals you enter and shows what's due.",
      lead: "Use your car's maintenance schedule for routine servicing. For parts that are replaced based on wear, use the results of an inspection.",
      cta: "Open garage",
      howTitle: "How to work out when a replacement is due",
      steps: [
        { title: "Check your car's schedule", text: "Look up the interval for your model. A job can be due after a distance, after a period of time, or at either limit." },
        { title: "Find the last replacement", text: "Use the date and odometer reading when the work was done as your starting point. Check the invoice if you have it." },
        { title: "Check mileage and time", text: "If the schedule gives both limits for the same job, follow whichever comes first." },
      ],
      featuresTitle: "Part service life in Carvisio",
      features: [
        { title: "Remaining distance or time", text: "Enter your own interval. Carvisio uses the replacement date and recorded mileage to show how much time or distance remains." },
        { title: "“Needs attention” list", text: "The car's page brings together parts that are due soon, overdue or flagged at an inspection." },
        { title: "Inspection findings", text: "If a mechanic finds early wear, record the inspection. Carvisio uses the finding to display the part's condition." },
      ],
      faqTitle: "Common questions",
      faq: [
        { q: "What if I don't know the part's service history?", a: "If there's no record of the last replacement, start with an inspection. Use the next documented replacement as the starting point for the interval." },
        { q: "Can I track a time interval on its own?", a: "Yes. A time-based forecast uses the replacement date and interval. You need a current odometer reading to track distance remaining." },
      ],
    },
  },
};

export const seo = { ru, en } satisfies Record<Locale, SeoMessages>;
export type LandingPage = keyof SeoMessages["pages"];
