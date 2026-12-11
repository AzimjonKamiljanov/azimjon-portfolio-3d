import { mainSkills, profile, projectList } from "./corpus.js";

/**
 * Ready-made answers for when the model may not or cannot be called. They cost
 * nothing and, like the model, only repeat the site's own public data.
 */

const KEYWORDS = [
  [
    "contact",
    /contact|e-?mail|reach (him|azimjon)|\bhire|aloqa|bog'lan|murojaat|yollash|связ|контакт|почт|написать|нанять/,
  ],
  [
    "skills",
    /skill|stack|tech|programming|python|javascript|texnolog|dasturlash|ko'nikma|навык|технолог|стек|программир/,
  ],
  [
    "education",
    /stud(y|ies|ent)|universit|school|educat|o'qi|ta'lim|talaba|univer|учеб|учит|универ|образован|школ/,
  ],
  ["projects", /project|portfolio|github|loyiha|proyekt|проект|портфолио/],
  [
    "languages",
    /speak|english|russian|language|qaysi til|tillar|ingliz|язык|говорит/,
  ],
  [
    "location",
    /\bwhere\b|\blive|location|\bcity|country|qayer|yasha|shahar|где |живет|город|откуда/,
  ],
  ["who", /\bwho\b|about|\bkim|haqida|(^|\s)кто|расскажи|о нем/],
];

const list = (items) => items.join(", ");
const titles = (lang) => list(projectList.map((p) => p[lang].title));
const schools = (lang) =>
  profile.education
    .map((e) => `${e.institution} (${e.degree[lang]})`)
    .join("; ");
const spoken = list(profile.languages.map((l) => `${l.name} (${l.level})`));
const { links } = profile;

const ANSWERS = {
  uz: {
    who: `Men saytning AI yordamchisiman, Azimjonning o'zi emasman. ${profile.name}: ${profile.title.uz}. ${profile.tagline.uz}.`,
    projects: `Saytdagi loyihalar: ${titles("uz")}. Batafsil: katalog yoki ${links.github}`,
    skills: `Asosiy texnologiyalari: ${list(mainSkills)}.`,
    education: `Ta'lim: ${schools("uz")}.`,
    languages: `Biladigan tillari: ${spoken}.`,
    location: `Joylashuvi: ${profile.location}.`,
    contact: `Azimjon bilan saytdagi aloqa formasi yoki Telegram orqali bog'lanish mumkin: ${links.telegramPersonal}`,
    unknown:
      "Buni bilmayman: menda faqat saytdagi ochiq ma'lumotlar bor. Azimjonning o'zidan aloqa formasi orqali so'rashingiz mumkin.",
  },
  en: {
    who: `I'm the site's AI assistant, not Azimjon himself. ${profile.name}: ${profile.title.en}. ${profile.tagline.en}.`,
    projects: `Projects on this site: ${titles("en")}. More in the catalogue or at ${links.github}`,
    skills: `His main technologies: ${list(mainSkills)}.`,
    education: `Education: ${schools("en")}.`,
    languages: `Languages he speaks: ${spoken}.`,
    location: `He is based in ${profile.location}.`,
    contact: `You can reach Azimjon through the contact form on this site or on Telegram: ${links.telegramPersonal}`,
    unknown:
      "I don't know: I only have the public information on this site. You can ask Azimjon directly through the contact form.",
  },
  ru: {
    who: `Я AI-ассистент сайта, а не сам Азимжон. ${profile.name}: ${profile.title.ru}. ${profile.tagline.ru}.`,
    projects: `Проекты на сайте: ${titles("ru")}. Подробнее в каталоге или на ${links.github}`,
    skills: `Основные технологии: ${list(mainSkills)}.`,
    education: `Образование: ${schools("ru")}.`,
    languages: `Языки: ${spoken}.`,
    location: `Местоположение: ${profile.location}.`,
    contact: `Связаться с Азимжоном можно через форму на сайте или в Telegram: ${links.telegramPersonal}`,
    unknown:
      "Я этого не знаю: у меня есть только открытая информация с сайта. Спросить самого Азимжона можно через форму связи.",
  },
};

const normalize = (text) =>
  text
    .toLowerCase()
    .replace(/[ʻʼ‘’`]/g, "'")
    .replace(/ё/g, "е");

/** Answers a question from the fixed list, or says it does not know. */
export function faqAnswer(question, lang) {
  const text = normalize(question);

  const project = projectList.find((p) =>
    ["en", "uz", "ru"].some((l) => text.includes(normalize(p[l].title))),
  );
  if (project) {
    const { title, subtitle } = project[lang];
    return `${title}: ${subtitle}.${project.link ? ` ${project.link}` : ""}`;
  }

  const topic = KEYWORDS.find(([, pattern]) => pattern.test(text))?.[0];
  return ANSWERS[lang][topic ?? "unknown"];
}

/** Replaces a reply in which the model pretended to be Azimjon. */
export const notAzimjon = (lang) => ANSWERS[lang].who;
