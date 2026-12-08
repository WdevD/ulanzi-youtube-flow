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
    }
  };

  function detectLanguage() {
    var nav = String(navigator.language || navigator.userLanguage || "en").toLowerCase();

    return nav.indexOf("pt") === 0 ? "pt_PT" : "en";
  }

  window.YTFLOW_PI_T = function (key) {
    var dict = DICT[detectLanguage()] || DICT.en;

    return dict[key] || DICT.en[key] || key;
  };
})();
