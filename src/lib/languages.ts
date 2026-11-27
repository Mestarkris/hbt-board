export interface Language {
  code: string; // BCP-47, also used for speech synthesis
  name: string; // English name, shown to staff
  native: string; // name in the language itself, shown to patients
}

// The full list a ward can choose from. Remote Config decides which of these are
// switched on, and which run on-device versus in the cloud.
export const LANGUAGES: Language[] = [
  { code: "en", name: "English", native: "English" },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "fr", name: "French", native: "Français" },
  { code: "pt", name: "Portuguese", native: "Português" },
  { code: "ar", name: "Arabic", native: "العربية" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "zh", name: "Chinese", native: "中文" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "sw", name: "Swahili", native: "Kiswahili" },
  { code: "yo", name: "Yoruba", native: "Yorùbá" },
  { code: "ha", name: "Hausa", native: "Hausa" },
  { code: "ig", name: "Igbo", native: "Asụsụ Igbo" },
  { code: "pcm", name: "Nigerian Pidgin", native: "Naijá" },
  { code: "am", name: "Amharic", native: "አማርኛ" },
  { code: "tl", name: "Tagalog", native: "Tagalog" },
];

export const RTL = new Set(["ar"]);

export function lang(code: string): Language {
  return LANGUAGES.find((l) => l.code === code) ?? { code, name: code, native: code };
}
