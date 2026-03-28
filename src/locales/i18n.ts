import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "@/locales/en";
import { zhCN } from "@/locales/zh-CN";

void i18n.use(initReactI18next).init({
  lng: "zh-CN",
  fallbackLng: "en",
  resources: {
    en: { translation: en },
    "zh-CN": { translation: zhCN },
  },
  interpolation: {
    escapeValue: false,
  },
});

export { i18n };


