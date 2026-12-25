// Runs before the first paint, so the page never flashes in the wrong theme.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem("sentra-theme");
  } catch (error) {
    // Storage can be blocked. The system theme applies then.
  }
  var dark = saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
