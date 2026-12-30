(function () {
  // Someone who left in a hurry must not meet this site again by pressing Back or Forward. Typing the address still works.
  var leave = function () {
    document.documentElement.hidden = true;
    location.replace("https://www.google.com/");
  };
  var left = function () {
    try {
      return sessionStorage.getItem("left");
    } catch (e) {
      return null;
    }
  };
  var how = performance.getEntriesByType("navigation")[0];
  if (left()) {
    if (how && how.type === "back_forward") leave();
    else sessionStorage.removeItem("left");
  }
  addEventListener("pageshow", function (e) {
    if (e.persisted && left()) leave();
  });

  var d = document.documentElement,
    get = function (k) {
      try {
        return localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    };
  d.dataset.theme = get("sakina.theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  var lang = get("sakina.lang") || (navigator.language.toLowerCase().indexOf("ar") === 0 ? "ar" : "en");
  d.lang = lang;
  d.dir = lang === "ar" ? "rtl" : "ltr";
})();
