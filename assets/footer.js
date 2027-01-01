// Keeps the year in the footer current. The year written in the page is what
// visitors see when scripts are turned off.
document.querySelectorAll("[data-current-year]").forEach((element) => {
  element.textContent = new Date().getFullYear();
});
