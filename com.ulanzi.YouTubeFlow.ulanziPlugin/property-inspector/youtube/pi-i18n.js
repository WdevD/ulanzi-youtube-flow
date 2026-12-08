/*
 * Property Inspector translations.
 *
 * English is the source language and the fallback. Portuguese is
 * auto-detected from navigator.language until a language selector or
 * real pt_BR translations land.
 */
(function () {
  "use strict";

  var DICT = {
    en: {
      openGui: "Open configuration GUI",
      globalSettings: "Global settings",
      apiKeyMissingSuffix: " — API key missing",
      advancedOptions: "Advanced options",
      windowsNote: "Windows: speed and fullscreen work; quality and auto-like are macOS-only."
    },
    pt_PT: {
      openGui: "Abrir GUI de configuração",
      globalSettings: "Configurações globais",
      apiKeyMissingSuffix: " — API key em falta",
      advancedOptions: "Opções avançadas",
      windowsNote:
        "Windows: velocidade e fullscreen funcionam; qualidade e auto-like são exclusivos do macOS."
    },
    pt_BR: {
      openGui: "Abrir GUI de configuração",
      globalSettings: "Configurações globais",
      apiKeyMissingSuffix: " — API key ausente",
      advancedOptions: "Opções avançadas",
      windowsNote:
        "Windows: velocidade e tela cheia funcionam; qualidade e auto-like são exclusivos do macOS."
    }
  };

  function detectLanguage() {
    var nav = String(navigator.language || navigator.userLanguage || "en").toLowerCase();

    if (nav === "pt-br") {
      return "pt_BR";
    }
    if (nav.indexOf("pt") === 0) {
      return "pt_PT";
    }

    return "en";
  }

  window.YTFLOW_PI_T = function (key) {
    var lang = detectLanguage();
    var dict = DICT[lang] || DICT.en;
    var fallback = lang === "pt_BR" ? DICT.pt_PT : DICT.en;

    return dict[key] || fallback[key] || DICT.en[key] || key;
  };
})();
