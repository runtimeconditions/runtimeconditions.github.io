// Light and dark themes. This runs in the page head, before the page is drawn,
// so the chosen theme applies without a flash of the other one. Until a visitor
// picks a theme with the button in the header, the site follows their system.
(() => {
  const KEY = "rc-theme";
  const root = document.documentElement;
  const system = window.matchMedia("(prefers-color-scheme: dark)");

  const saved = () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  };

  const current = () => saved() || (system.matches ? "dark" : "light");

  const label = (button) => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    const text = `Switch to the ${next} theme`;
    button.setAttribute("aria-label", text);
    button.dataset.tip = text;
  };

  const apply = (theme) => {
    root.dataset.theme = theme;
    document.querySelectorAll(".theme-toggle").forEach(label);
  };

  apply(current());

  system.addEventListener("change", () => {
    if (!saved()) apply(current());
  });

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".theme-toggle").forEach((button) => {
      label(button);
      button.addEventListener("click", () => {
        const next = root.dataset.theme === "dark" ? "light" : "dark";
        try {
          localStorage.setItem(KEY, next);
        } catch {
          // Without storage the choice lasts until the page is left.
        }
        apply(next);
      });
    });
  });
})();
