import projects from "../data/projects.json";

// Small local walkthroughs. Only the public project descriptions inform these steps.
const routes = {
  Mercury: [
    ["EJS", "Express", "sql.js"],
    [
      "Qabul vaqtini tanlang|Choose an appointment|Выберите приём",
      "So‘rov serverga boradi|The server receives the request|Сервер получает запрос",
      "Qabul yozuvi saqlanadi|Appointment saved|Запись сохранена",
    ],
  ],
  Venus: [
    ["UZ / EN", "Python", "Offline"],
    [
      "Ovozli buyruq|Voice command|Голосовая команда",
      "Modul tanlanadi|Select a module|Выбор модуля",
      "Lokal javob|Local reply|Локальный ответ",
    ],
  ],
  Earth: [
    ["WebSocket", "faster-whisper", "Ollama", "TTS"],
    [
      "Telefondan ovoz|Voice from phone|Голос с телефона",
      "Ovoz matnga o‘tadi|Speech to text|Распознавание речи",
      "Lokal model javob tuzadi|Local model drafts a reply|Локальная модель готовит ответ",
      "Javob quloqchinda eshitiladi|Reply plays in the earbuds|Ответ звучит в наушниках",
    ],
  ],
  Mars: [
    ["Telegram", "Python", "aiosqlite"],
    [
      "Guruhda ovoz berish|Group vote|Голосование",
      "Bot ovozlarni hisoblaydi|Bot counts votes|Бот считает голоса",
      "O‘yin holati yangilanadi|Game state updated|Состояние игры обновлено",
    ],
  ],
  Jupiter: [
    ["Pydantic", "ChromaDB", "DuckDuckGo", "Rich"],
    [
      "So‘rov shaklini tekshirish|Validate the request|Проверка запроса",
      "Xotiradan izlash|Search memory|Поиск в памяти",
      "Internetdan qidirish|Search the web|Поиск в интернете",
      "Terminalda javob|Terminal output|Ответ в терминале",
    ],
  ],
  Saturn: [
    ["Next.js", "zustand", "react-three-fiber", "GSAP"],
    [
      "Sahifani ochish|Open page|Открытие страницы",
      "Tanlangan obyekt|Selected object|Выбранный объект",
      "Sahna yangilanadi|Update scene|Обновление сцены",
      "Kamera harakati|Camera motion|Движение камеры",
    ],
  ],
  Uranus: [
    ["MediaPipe", "Three.js", "GLSL"],
    [
      "Qo‘l belgilari|Hand landmarks|Точки кисти",
      "Obyektni tanlash|Pick an object|Выбор объекта",
      "Yorug‘likni hisoblash|Shade pixels|Расчёт освещения",
    ],
  ],
  Neptune: [
    ["Android", "Kotlin"],
    [
      "Telefon platformasi|Phone platform|Платформа телефона",
      "Ilova tili|App language|Язык приложения",
    ],
  ],
  Pluto: [
    ["Python", "Shell", "Docker"],
    [
      "Dasturlash tili|Language|Язык",
      "Skriptlar|Scripts|Скрипты",
      "Konteyner|Container|Контейнер",
    ],
  ],
};
export function matchProject(text) {
  const normalized = text.toLowerCase();
  const matches = [
    ["Mercury", /caretrack|clinic|klinika|клиник/],
    ["Venus", /jarvis|джарвис/],
    ["Pluto", /cyberagent/],
    ["Earth", /cyber agent|кибер агент|voice|ovoz|голос/],
    ["Mars", /mafia|mafiya|мафи|detective|detektiv/],
    ["Jupiter", /elite|chromadb/],
    ["Saturn", /cosmic|next\.js/],
    ["Uranus", /three\.js|webgl|solar|quyosh/],
    ["Neptune", /poco/],
  ];
  return (
    matches.find(([, pattern]) => pattern.test(normalized))?.[0] ??
    (/\bai\b|ии проект/.test(normalized) ? "Earth" : null)
  );
}
export function renderWorld(root, id, lang) {
  root.replaceChildren();
  const route = routes[id];
  root.hidden = !route;
  if (!route) return;
  const t = (text) => text.split("|")[{ uz: 0, en: 1, ru: 2 }[lang]];
  function el(tag, text, parent = root) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  const [tools, steps] = route;
  const details = el("details", "");
  const limited = id === "Pluto" || id === "Neptune";
  el(
    "summary",
    limited
      ? t("X-Ray · Texnologiyalar|X-Ray · Technologies|X-Ray · Технологии")
      : t("X-Ray · Ishlash misoli|X-Ray · Example flow|X-Ray · Пример работы"),
    details,
  );
  const track = el("div", "", details);
  track.className = "flow-track";
  const output = el("p", "", details);
  output.setAttribute("aria-live", "polite");
  function show(i) {
    for (const [j, item] of Array.from(track.children).entries())
      item.setAttribute("aria-pressed", String(i === j));
    output.textContent = `${i + 1} / ${tools.length}  ·  ${t(steps[i])}`;
  }
  tools.forEach((tool, i) => {
    const b = el("button", tool, track);
    b.type = "button";
    b.onclick = () => show(i);
  });
  show(0);
  if (id === "Venus" || id === "Earth") {
    const wave = el("div", "", details);
    wave.className = "voice-wave";
    wave.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 32; i++) el("i", "", wave);
    const demo = el(
      "button",
      t("Ovoz namunasi|Audio sample|Звуковой пример"),
      details,
    );
    demo.type = "button";
    const status = el(
      "p",
      t(
        "Sintezlangan signal · mikrofonsiz|Synthesized signal · no microphone|Синтезированный сигнал · без микрофона",
      ),
      details,
    );
    demo.onclick = async () => {
      if (!window.AudioContext) return;
      demo.disabled = true;
      const ctx = new AudioContext();
      try {
        await ctx.resume();
        const gain = ctx.createGain();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        const data = new Uint8Array(analyser.frequencyBinCount);
        gain.connect(analyser).connect(ctx.destination);
        const start = ctx.currentTime;
        [220, 330, 294, 440].forEach((hz, i) => {
          const osc = ctx.createOscillator(),
            time = start + i * 0.31;
          osc.type = "triangle";
          osc.frequency.value = hz;
          osc.connect(gain);
          gain.gain.setValueAtTime(0, time);
          gain.gain.linearRampToValueAtTime(0.08, time + 0.06);
          gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);
          osc.start(time);
          osc.stop(time + 0.3);
        });
        await new Promise((resolve) => {
          function draw() {
            const elapsed = ctx.currentTime - start;
            if (
              !demo.isConnected ||
              !details.open ||
              !demo.offsetParent ||
              elapsed > 1.4 ||
              document.hidden
            ) {
              resolve();
              return;
            }
            analyser.getByteFrequencyData(data);
            if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
              Array.from(wave.children).forEach((bar, i) => {
                bar.style.height = `${3 + data[i] * 0.18}px`;
              });
            show(
              Math.min(
                steps.length - 1,
                Math.floor((elapsed * steps.length) / 1.24),
              ),
            );
            requestAnimationFrame(draw);
          }
          draw();
        });
      } catch {
        status.textContent = t(
          "Ovoz mavjud emas|Audio unavailable|Звук недоступен",
        );
      } finally {
        demo.disabled = false;
        await ctx.close();
      }
    };
  }
  if (id === "Jupiter") {
    const prompt = el(
      "p",
      t(
        "Mahalliy qidiruv · texnologiyani tanlang|Local search · choose a technology|Локальный поиск · выберите технологию",
      ),
      details,
    );
    for (const name of ["Python", "Three.js", "Kotlin"]) {
      const btn = el("button", name, details);
      btn.type = "button";
      btn.onclick = () => {
        show(1);
        prompt.textContent = projects
          .filter((p) => p.id !== "sun" && p.en.tags.includes(name))
          .map((p) => p[lang].title)
          .join(" · ");
      };
    }
  }
  if (id === "Saturn" || id === "Uranus") {
    const orbit = el("div", "", details);
    orbit.className = "world-ring";
    const slider = el("input", "", details);
    slider.type = "range";
    slider.min = "0";
    slider.max = "90";
    slider.value = "24";
    slider.setAttribute(
      "aria-label",
      t("Halqa qiyaligi|Ring tilt|Наклон кольца"),
    );
    slider.oninput = () => {
      orbit.style.transform = `rotate(-17deg) rotateX(${slider.value}deg)`;
      show(steps.length - 1);
    };
    slider.oninput();
  }
  const project = projects.find((p) => p.id === id);
  if (project?.link && project.commit) {
    const link = el("a", `GitHub · ${project.commit.slice(0, 7)} ↗`, details);
    link.href = `${project.link}/commit/${project.commit}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "release-link";
  }

  if (id === "Mercury" || id === "Mars") {
    const status = el(
      "p",
      t("Mahalliy demo|Local demo|Локальная демонстрация"),
      details,
    );
    const clinic = id === "Mercury";
    const votes = [0, 0, 0];
    (clinic ? ["09:30", "10:00", "11:30"] : ["A", "B", "C"]).forEach(
      (label, i) => {
        const b = el("button", label, details);
        b.type = "button";
        b.onclick = () => {
          votes[i]++;
          show(2);
          if (clinic) {
            b.disabled = true;
            status.textContent = `${t("Band qilindi|Booked|Забронировано")} · ${label}`;
          } else
            status.textContent = votes
              .map((v, j) => `${"ABC"[j]} · ${v}`)
              .join("   /   ");
        };
      },
    );
  }
}
export function projectName(id, lang) {
  return projects.find((p) => p.id === id)?.[lang]?.title;
}
