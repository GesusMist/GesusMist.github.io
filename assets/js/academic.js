// Read the existing al-folio preference before the first paint.
const root = document.documentElement;
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
let preference;
try {
  preference = localStorage.getItem("theme");
} catch (error) {
  // Private browsing can block storage.
}

function applyTheme() {
  const system = systemTheme.matches ? "dark" : "light";
  root.dataset.theme = preference === "dark" || preference === "light" ? preference : system;
  const toggle = document.querySelector(".theme-switch");
  if (toggle) toggle.setAttribute("aria-pressed", root.dataset.theme === "dark");
}
applyTheme();
systemTheme.addEventListener("change", applyTheme);

document.addEventListener("DOMContentLoaded", () => {
  const toggle = document.querySelector(".theme-switch");
  applyTheme();
  toggle.hidden = false;
  toggle.addEventListener("click", () => {
    preference = root.dataset.theme === "dark" ? "light" : "dark";
    applyTheme();
    try {
      localStorage.setItem("theme", preference);
    } catch (error) {
      // Still apply the choice for this visit.
    }
  });

  const email = document.querySelector('.contacts a[href^="mailto:"]');
  if (email) email.title = decodeURIComponent(email.href.slice(7));

  if (document.getElementById("about")) {
    const links = Array.from(document.querySelectorAll(".masthead nav a"));
    const sections = links.map((link) => document.getElementById(link.hash.slice(1)));
    let active;
    function updateNavigation() {
      const tops = sections.map((section) => section.getBoundingClientRect().top);
      const selected = links.findIndex((link) => link.hash === location.hash);
      let current = 0;
      // On a short page, different anchors can share the same final scroll position.
      if (scrollY + innerHeight >= root.scrollHeight - 1) {
        current = selected >= 0 && tops[selected] >= 0 ? selected : scrollY ? links.length - 1 : 0;
      } else {
        tops.forEach((top, index) => {
          if (top <= Math.max(105, innerHeight / 3)) current = index;
        });
      }
      if (active === current) return;
      links.forEach((link) => link.removeAttribute("aria-current"));
      links[current].setAttribute("aria-current", "location");
      active = current;
    }
    window.addEventListener("hashchange", updateNavigation);
    window.addEventListener("scroll", updateNavigation, { passive: true });
    updateNavigation();
  }

  document.querySelectorAll(".copy").forEach((button) => {
    const code = button.parentNode.querySelector("code");
    let timeout;
    button.hidden = false;
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code.textContent);
        button.textContent = "Copied";
      } catch (error) {
        window.getSelection().selectAllChildren(code);
        button.textContent = "Selected for copying";
      }
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        button.textContent = "Copy BibTeX";
      }, 2400);
    });
  });
});
