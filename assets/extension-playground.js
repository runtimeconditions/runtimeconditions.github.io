// Extension Playground: runs extension-generator and extension-adapter in the browser, through
// the WebAssembly bundle that is published under /wasm/extension-playground/.
const PUBLISHED_BUNDLE = "https://runtimeconditions.io/wasm/extension-playground/latest/";
// Hosts where ?wasm=<base url> may point the page at another bundle, to test a local build.
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];
// The order of the file tabs in step 2. Other files follow in name order.
const FILE_ORDER = ["runtimeconditions.extension.yaml", "adapter.yaml", "kubernetes-schema.yaml"];
// The Go module of extension-generator and extension-adapter, as its go.mod in the rc-demos
// repository names it. The bundle does not report it, so the page has to name it.
const TOOLS_MODULE = "github.com/runtimeconditions/rc-demos/extension-generator";
// The branch of rc-demos that the commands run the tools from. The bundle is built from it too.
const TOOLS_BRANCH = "main";
// The file and folder names in the commands of the How to check page. The page asks to save the YAML under them.
const COMMAND_FILES = {
  api: "platform-api.yaml",
  profile: "profile.yaml",
  catalog: "./extensions",
  resources: "platform-resources.yaml",
};
// How long a Copy button says "Copied" before it says "Copy" again.
const COPIED_MS = 2000;
// How long a copy hint ("Nothing to copy.", or press Ctrl+C) stays on the page.
const COPY_HINT_MS = 6000;
// The status of Platform resources when the extension changes after Adapt.
const EXTENSION_CHANGED = "The extension changed, so the old resources were removed.";
// Coloring an editor takes time on each key. Above COLOR_LATER characters the editor colors the
// text after a short pause in typing; above COLOR_MAX it shows plain text.
const COLOR_LATER = 50_000;
const COLOR_MAX = 200_000;
const COLOR_PAUSE_MS = 200;

const $ = (selector) => document.querySelector(selector);
const examplesBox = $("#examples");
const generateForm = $("#generate-form");
const generateButton = $("#generate");
const idPrefixInput = $("#id-prefix");
const versionInput = $("#extension-version");
const kindInput = $("#extension-kind");
const renamesInput = $("#renames");
const generateSettings = $("#generate-settings");
const extensionDetails = $("#extension-details");
const apiSource = $("#api-source");
const apiStatus = $("#api-status");
// A Generate error shows in step 2, in place of the extension.
const generateFeedback = { status: $("#generate-status"), alert: $("#generate-error"), panel: $("#step-extension").closest("section") };

const extensionEmpty = $("#extension-empty");
// The text of step 2 before Generate. Its HTML has it, so that it shows also without JavaScript.
const EMPTY_TEXT = extensionEmpty.textContent;
const extensionResult = $("#extension-result");
const extensionChoice = $("#extension-choice");
const extensionChoiceLabel = $("#extension-choice-label");
const warningsBox = $("#extension-warnings");
const fileTabs = $("#file-tabs");
const filePanel = $("#file-panel");
const fileHeading = $("#file-heading");
const fileYaml = $("#file-yaml");
const skippedBox = $("#skipped-checks");
const copyStatus = $("#copy-status");

const importButton = $("#import-extension");
const importStatus = $("#import-status");
// The link to the Condition page follows the status of a generated extension.
const nextLink = document.createElement("a");
nextLink.className = "extension-playground-next";
nextLink.href = "#condition";
const adaptForm = $("#adapt-form");
const adaptButton = $("#adapt");
const namespaceInput = $("#namespace");
const profileSource = $("#profile-source");
const resourcesYaml = $("#resources-yaml");
const adapterYaml = $("#adapter-yaml");
const adapterHeading = $("#adapter-heading");
const adapterStatus = $("#adapter-status");
const adaptDetails = $("#adapt-details");
const adaptNotes = $("#adapt-notes");
// Adapt and Import errors show inside the Platform resources box, in place of the YAML.
const adaptFeedback = { status: $("#resources-status"), alert: $("#adapt-error"), panel: $(".extension-playground-resources-panel") };

const refreshAPI = both(highlightEditor(apiSource, $("#api-highlight"), showPlainInput), editorLineNumbers(apiSource));
const refreshProfile = both(highlightEditor(profileSource, $("#profile-highlight")), editorLineNumbers(profileSource));
const fileBox = outputLineNumbers(fileYaml);
const resourcesBox = outputLineNumbers(resourcesYaml);
const adapterBox = outputLineNumbers(adapterYaml);

let playground;
let examples = [];
let generated = null;
// currentFile is the path of the generated file that step 2 shows.
let currentFile = "";
// adapted keeps the Profile that the shown resources come from, and the links of their lines.
// adaptProblems keeps the Profile of the last Adapt error, and where each problem is.
let adapted = null;
let adaptProblems = null;
// shownAdapterPath is the path of the adapter.yaml that the Adapter box shows.
let shownAdapterPath = "";
// starterProfile is the text that Import last put in the Profile. Import asks before it replaces other text.
let starterProfile = "";
// adapterChoice is the id of the extension picked in the Adapter box, when the Profile uses several.
let adapterChoice = "";
let busy = false;

// bundleBase returns the address of the bundle folder. Only on a local host may ?wasm= change it.
function bundleBase() {
  const override = new URLSearchParams(location.search).get("wasm");
  if (override && LOCAL_HOSTS.includes(location.hostname)) {
    const base = new URL(override, location.href).href;
    return base.endsWith("/") ? base : base + "/";
  }
  return PUBLISHED_BUNDLE;
}

// highlightEditor colors the YAML of an editor. A large text is colored only after a pause in
// typing, and a very large one not at all, so that typing stays quick. onPlain, when given, hears
// whether the text is too large to color.
function highlightEditor(source, code, onPlain = () => {}) {
  if (!window.rcSyntax || !("ResizeObserver" in window)) return () => {};
  const editor = source.parentElement;
  const layer = code.parentElement;
  let timer;
  let plain = false;
  const syncScroll = () => {
    layer.scrollTop = source.scrollTop;
    layer.scrollLeft = source.scrollLeft;
  };
  const sizeLayer = () => {
    layer.style.width = source.clientWidth + "px";
    layer.style.height = source.clientHeight + "px";
    syncScroll();
  };
  // Without colors the editor shows its own text, so it is never hidden behind old colors.
  const color = (on) => {
    editor.classList.toggle("is-highlighted", on);
    if (!on) code.textContent = "";
  };
  const render = () => {
    clearTimeout(timer);
    const tooLarge = source.value.length > COLOR_MAX;
    if (tooLarge !== plain) onPlain((plain = tooLarge));
    color(!tooLarge);
    if (tooLarge) return;
    window.rcSyntax.render(code, source.value, "yaml");
    sizeLayer();
  };
  const typed = () => {
    const length = source.value.length;
    if (length <= COLOR_LATER || length > COLOR_MAX) {
      render();
      return;
    }
    color(false);
    clearTimeout(timer);
    timer = setTimeout(render, COLOR_PAUSE_MS);
  };

  source.addEventListener("input", typed);
  source.addEventListener("scroll", syncScroll);
  new ResizeObserver(sizeLayer).observe(source);
  render();
  return render;
}

// both returns a function that runs two functions.
function both(first, second) {
  return () => {
    first();
    second();
  };
}

// addLineNumbers puts a column of line numbers at the left of a code box. scroller is the element
// that scrolls; the numbers move with it. It returns the function that counts the lines again.
function addLineNumbers(box, scroller, countLines) {
  const gutter = document.createElement("div");
  gutter.className = "line-numbers";
  gutter.setAttribute("aria-hidden", "true");
  const numbers = document.createElement("div");
  gutter.append(numbers);
  box.prepend(gutter);
  box.classList.add("has-line-numbers");
  let shown = 0;
  const sync = () => {
    numbers.style.transform = `translateY(${-scroller.scrollTop}px)`;
  };
  scroller.addEventListener("scroll", sync, { passive: true });
  return () => {
    const count = Math.max(1, countLines());
    if (count !== shown) {
      shown = count;
      numbers.textContent = Array.from({ length: count }, (_, index) => index + 1).join("\n");
      box.style.setProperty("--line-number-digits", String(String(count).length));
    }
    sync();
  };
}

// editorLineNumbers numbers the lines of an editor. A last empty line counts: the caret can be on it.
function editorLineNumbers(source) {
  const refresh = addLineNumbers(source.parentElement, source, () => source.value.split("\n").length);
  source.addEventListener("input", refresh);
  refresh();
  return refresh;
}

// outputLineNumbers numbers the lines of a YAML output, and counts them again when it changes. A last
// empty line does not count: a pre shows no line after the last line break. It returns the box
// that holds the numbers and the output.
function outputLineNumbers(code) {
  const pre = code.parentElement;
  const box = document.createElement("div");
  box.className = "playground-output-box";
  pre.before(box);
  box.append(pre);
  const refresh = addLineNumbers(box, pre, () => outputLines(code).length);
  new MutationObserver(refresh).observe(code, { childList: true, characterData: true, subtree: true });
  refresh();
  return box;
}

// outputLines returns the lines of a YAML output, without the empty line after the last line break.
function outputLines(code) {
  return code.textContent ? code.textContent.replace(/\n$/, "").split("\n") : [];
}

function setText(source, text, refresh) {
  source.value = text;
  source.scrollTop = 0;
  source.scrollLeft = 0;
  refresh();
}

function renderYaml(code, text) {
  if (window.rcSyntax) window.rcSyntax.render(code, text, "yaml");
  else code.textContent = text;
  // New text makes the bands of an output with links old.
  outputMaps.get(code)?.reset();
}

// Messages. A feedback is { status, alert, panel }: status is a short visible line (role=status),
// alert is where an error shows (role=alert), and panel, when set, is the box or the step whose
// content the error takes the place of, so that an error never changes the size of the boxes.

// showError shows a title, then the text of the error made easy to read (see problemNodes), then
// more paragraphs: strings, or nodes such as one from linkParagraph. feedback.lastError keeps the
// text, so that another view can show it too.
function showError(feedback, title, message, ...more) {
  feedback.status.textContent = "";
  feedback.lastError = message;
  const heading = document.createElement("strong");
  heading.textContent = title;
  feedback.alert.replaceChildren(heading, ...problemNodes(message), ...more.map((part) => (typeof part === "string" ? paragraph(part) : part)));
  feedback.panel?.classList.add("has-error");
  feedback.alert.scrollTop = 0;
  feedback.alert.scrollIntoView({ block: "nearest" });
}

// clearError takes the error away, and shows the code of the panel again.
function clearError(feedback) {
  feedback.alert.replaceChildren();
  feedback.panel?.classList.remove("has-error");
  feedback.lastError = "";
}

// showStatus shows a short line about progress or a result, such as "Adapting…", and clears the error.
function showStatus(feedback, message = "") {
  clearError(feedback);
  setLine(feedback.status, message);
}

// setLine changes the text of a line only when it is new, so that screen readers do not read it again.
// A line that is cut short to keep the boxes in place gets all of its text as its tooltip.
function setLine(line, text) {
  if (line.textContent !== text || line.childElementCount) line.textContent = text;
  lineTitle(line);
}

function lineTitle(line) {
  if (line.scrollHeight > line.clientHeight + 1 || line.scrollWidth > line.clientWidth + 1) line.title = line.textContent;
  else line.removeAttribute("title");
}

// A line in a hidden view has no size, and a new width cuts it at another place, so the tooltips
// are set again when a view shows and when the window changes size.
function lineTitles() {
  for (const line of document.querySelectorAll(".extension-playground-line")) lineTitle(line);
}

function paragraph(text) {
  const element = document.createElement("p");
  element.textContent = text;
  return element;
}

// linkParagraph makes a paragraph in which the words label are a link, such as "Generate page" to #api.
function linkParagraph(text, label, href) {
  const element = document.createElement("p");
  const [before, after = ""] = text.split(label);
  const link = document.createElement("a");
  link.href = href;
  link.textContent = label;
  element.append(before, link, after);
  return element;
}

// The prefix that names where an error comes from: "profile: " or a file such as "input.yaml: ".
const ERROR_SOURCE = /^(?:profile|[\w.-]+\.ya?ml): /;
// The start of the errors of one Condition, such as "condition main-db: ".
const ERROR_CONDITION = /^condition (\S+?): /;
// The longest Condition name that an error heading shows in full: the longest Kubernetes label value.
const MAX_NAME = 63;
// A field as a JSON pointer in quotes, such as '/interface/tls/mode'.
const ERROR_POINTER = /'(\/[^'\s]*)'/g;
// The start of a problem about one field: "at '/x': " from the schema check, or a Kubernetes
// message such as "interface.x: Invalid value: " or 'unknown field "x"'.
const ERROR_FIELD = /^(?:at '|unknown field |[\w.[\]<>*-]+: [A-Z])/;
const KUBERNETES_FIELD = /^([\w.[\]<>*-]+)(?=: [A-Z])/;

// problemNodes makes the text of an error easy to read. The tools put "; " between problems, and
// "condition NAME: " before the problems of a Condition. Each Condition gets a small heading, each
// problem a list item, and a field such as '/interface/tls/mode' shows as interface.tls.mode.
// Text with one problem and no Condition stays one paragraph. "; " also comes before advice,
// such as "has no version; set Version", so a part that starts no new problem stays with the
// problem before it.
function problemNodes(text) {
  const groups = [];
  for (const part of String(text ?? "").split("; ")) {
    const rest = part.replace(ERROR_SOURCE, "");
    const condition = ERROR_CONDITION.exec(rest);
    const last = groups.at(-1)?.problems;
    if (!condition && rest === part && last?.length && !ERROR_FIELD.test(rest)) {
      last[last.length - 1] += "; " + rest;
      continue;
    }
    // A part that names its file but no Condition is about the Profile or about several Conditions,
    // such as two Conditions that get the same resource name, so it starts a group of its own.
    if (condition || !groups.length || rest !== part) groups.push({ name: condition?.[1] ?? "", lead: "", problems: [] });
    const group = groups.at(-1);
    let problem = condition ? rest.slice(condition[0].length) : rest;
    // "the interface does not match the schema: at '/x': ..." has a lead before its first field,
    // and so has "the Kubernetes API server would reject the X resource: interface.x: ...".
    const lead = !group.problems.length && /^(.+?): (?=at '|[\w.[\]<>*-]+: [A-Z])/s.exec(problem);
    if (lead) {
      group.lead = lead[1];
      problem = problem.slice(lead[0].length);
    }
    if (problem) group.problems.push(problem.replace(/^at ('[^']*'): /, "$1: "));
  }
  return groups.flatMap(({ name, lead, problems }) => {
    const nodes = [];
    if (name) {
      // A very long name is cut short; the heading keeps it in full as its tooltip.
      const heading = document.createElement("h4");
      heading.textContent = "Condition " + (name.length > MAX_NAME ? name.slice(0, MAX_NAME) + "…" : name);
      if (name.length > MAX_NAME) heading.title = name;
      nodes.push(heading);
    }
    if (lead) nodes.push(richParagraph("p", lead));
    if (problems.length === 1 && !name && !lead) nodes.push(markProblem(richParagraph("p", problems[0]), name, problems[0]));
    else if (problems.length) {
      const list = document.createElement("ul");
      list.append(...problems.map((problem) => markProblem(richParagraph("li", problem), name, problem)));
      nodes.push(list);
    }
    return nodes;
  });
}

// markProblem names on the element of a problem its Condition and its first field, as the page shows
// the field, so that the place of the problem in the Profile can be found (see bindProblems).
function markProblem(element, condition, text) {
  const pointer = [...text.matchAll(ERROR_POINTER)][0];
  const field = KUBERNETES_FIELD.exec(text)?.[1] ?? (pointer ? pointerField(pointer[1]) : "");
  element.dataset.condition = condition;
  element.dataset.field = field;
  return element;
}

// pointerField writes a JSON pointer such as /interface/tls/mode with dots: interface.tls.mode.
function pointerField(pointer) {
  return pointer
    .slice(1)
    .split("/")
    .map((key) => key.replaceAll("~1", "/").replaceAll("~0", "~"))
    .join(".");
}

// richParagraph makes an element with the text of a problem: it starts with a capital letter, and
// each field is code, written with dots.
function richParagraph(tag, text) {
  const element = document.createElement(tag);
  let last = 0;
  // A Kubernetes message starts with its field, such as "interface.x: Invalid value: ...", or with
  // <nil> when it is about the whole resource.
  const field = KUBERNETES_FIELD.exec(text);
  if (field) {
    if (field[1] === "<nil>") element.append("The resource");
    else element.append(Object.assign(document.createElement("code"), { textContent: field[1] }));
    last = field[1].length;
  }
  for (const match of text.matchAll(ERROR_POINTER)) {
    element.append(capitalize(text.slice(last, match.index), last === 0));
    const code = document.createElement("code");
    code.textContent = pointerField(match[1]) || "the whole value";
    element.append(code);
    last = match.index + match[0].length;
  }
  element.append(capitalize(text.slice(last), last === 0));
  return element;
}

function capitalize(text, first) {
  return first ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

// The page has three views: Generate (#api), Condition to resource (#condition) and How to check
// (#check). The links in the header switch between them, and the address keeps the view.
const VIEWS = ["api", "condition", "check"];
const PAGE_TITLE = document.title;
// showView shows the view of the address. The title of the tab names the view. After a switch, the
// heading of the view takes the focus, so that screen readers say where the reader is now.
function showView(switched = false) {
  const name = location.hash.slice(1);
  const view = VIEWS.includes(name) ? name : VIEWS[0];
  for (const element of document.querySelectorAll("[data-view]")) element.hidden = element.dataset.view !== view;
  for (const link of document.querySelectorAll("[data-view-link]")) {
    if (link.dataset.viewLink === view) {
      link.setAttribute("aria-current", "page");
      document.title = link.textContent.trim() + " | " + PAGE_TITLE;
    } else link.removeAttribute("aria-current");
  }
  if (switched) document.querySelector(`[data-view="${view}"] h2`)?.focus({ preventScroll: true });
}
window.addEventListener("hashchange", () => {
  clearSources();
  showView(true);
  // A view starts at the top. A smooth scroll that is still running, such as the one to step 2,
  // can move the page once more, so the page goes to the top again a frame later.
  const top = () => window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  top();
  requestAnimationFrame(top);
  // A dropdown that opened while its view was hidden gets its size now.
  for (const dropdown of dropdowns) if (dropdown.open) fitDropdown(dropdown);
  lineTitles();
});
showView();

// The box headers of a page get the same height, so that the code boxes start on one line when the
// buttons of one header wrap, or one header has taller buttons. In one column, each header keeps its
// own height.
function alignHeaders(flow) {
  const headers = [...flow.querySelectorAll(".playground-panel > .example-title")];
  if (!("ResizeObserver" in window)) return;
  const align = () => {
    for (const header of headers) header.style.minHeight = "";
    if (getComputedStyle(flow).gridTemplateColumns.split(" ").length < headers.length) return;
    const tallest = Math.max(...headers.map((header) => header.getBoundingClientRect().height));
    for (const header of headers) header.style.minHeight = tallest + "px";
  };
  const observer = new ResizeObserver(align);
  for (const element of [flow, ...headers]) observer.observe(element);
}
alignHeaders(adaptForm);
alignHeaders(generateForm.closest("[data-view]"));

// A dropdown (Options, Details, Warnings, Notes) closes on a click outside it, when the focus
// leaves it, and on Escape anywhere, so that it never covers the control that has the focus.
const dropdowns = [...document.querySelectorAll(".extension-playground-settings")];
document.addEventListener("click", (event) => {
  for (const dropdown of dropdowns) {
    if (dropdown.open && !dropdown.contains(event.target)) dropdown.open = false;
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  for (const dropdown of dropdowns.filter((item) => item.open)) {
    const hadFocus = dropdown.contains(document.activeElement);
    dropdown.open = false;
    // The focus was in the dropdown, so it goes back to the button of the dropdown.
    if (hadFocus) dropdown.querySelector("summary").focus();
  }
});
for (const dropdown of dropdowns) {
  // A click on text in the dropdown moves the focus to no element. The click handler deals with clicks.
  dropdown.addEventListener("focusout", (event) => {
    if (dropdown.open && event.relatedTarget && !dropdown.contains(event.relatedTarget)) dropdown.open = false;
  });
  dropdown.addEventListener("toggle", () => fitDropdown(dropdown));
}
window.addEventListener("resize", () => {
  for (const dropdown of dropdowns) if (dropdown.open) fitDropdown(dropdown);
  lineTitles();
});

// The space that a dropdown keeps from the edge of its card, and the least height it gets.
const DROPDOWN_MARGIN = 8;
const DROPDOWN_MIN = 96;

// fitDropdown keeps an open dropdown inside its card. In the wide layout a card scrolls, so it cuts
// off what goes past its edge. The dropdown opens upward when there is more room there, and scrolls
// inside when it is still too tall. A dropdown body that scrolls and has no controls takes the
// focus, so that the keyboard can scroll it.
function fitDropdown(dropdown) {
  const body = dropdown.querySelector(":scope > :not(summary)");
  body.style.maxHeight = "";
  dropdown.classList.remove("opens-up");
  // A dropdown in a hidden view has no box to fit in. showView fits it when its view shows.
  if (!dropdown.open || !body.offsetParent) {
    body.removeAttribute("tabindex");
    return;
  }
  const card = dropdown.closest(".extension-playground-step");
  if (dropdown.open && card && getComputedStyle(card).overflowY !== "visible") {
    const box = card.getBoundingClientRect();
    const top = box.top + card.clientTop + DROPDOWN_MARGIN;
    const bottom = Math.min(box.bottom - card.clientTop, window.innerHeight) - DROPDOWN_MARGIN;
    // The dropdown hangs from the header that holds it, with a gap.
    const header = body.offsetParent.getBoundingClientRect();
    const gap = body.getBoundingClientRect().top - header.bottom;
    const below = bottom - header.bottom - gap;
    const above = header.top - gap - top;
    const height = body.getBoundingClientRect().height;
    const up = height > below && above > below;
    dropdown.classList.toggle("opens-up", up);
    const room = Math.max(DROPDOWN_MIN, Math.floor(up ? above : below));
    if (height > room) body.style.maxHeight = room + "px";
  }
  const scrolls = dropdown.open && body.scrollHeight > body.clientHeight;
  if (scrolls && !body.querySelector("input, select, button, a[href]")) body.tabIndex = 0;
  else body.removeAttribute("tabindex");
}

// The editors say that they wait for the playground, because they cannot take text before it loads.
const editorPlaceholders = new Map([apiSource, profileSource].map((source) => [source, source.placeholder]));
function showLoading(loading) {
  for (const [source, placeholder] of editorPlaceholders) {
    source.placeholder = loading ? "Loading the extension playground…" : placeholder;
  }
}

// The line of step 1 says when the input is too large to color, unless it has a newer message.
const PLAIN_INPUT = "This input is large, so the editor shows it without colors.";
let plainInput = false;
function showPlainInput(plain) {
  plainInput = plain;
  clearApiStatus();
}

function clearApiStatus() {
  setLine(apiStatus, plainInput ? PLAIN_INPUT : "");
}

function setBusy(value) {
  busy = value;
  const controls = [generateButton, adaptButton, importButton, ...examplesBox.querySelectorAll("button"), ...fileTabs.querySelectorAll("button")];
  for (const control of controls) {
    if (value) control.setAttribute("aria-disabled", "true");
    else control.removeAttribute("aria-disabled");
  }
  for (const input of [idPrefixInput, versionInput, kindInput, renamesInput, apiSource, namespaceInput, profileSource]) {
    input.readOnly = value;
  }
  extensionChoice.disabled = value;
}

// load imports the bundle and starts its worker. It returns false when that failed.
async function load() {
  const loading = "Loading the extension playground…";
  showStatus(generateFeedback, loading);
  showStatus(adaptFeedback, loading);
  showLoading(true);
  generateButton.disabled = true;
  setBusy(true);
  try {
    const library = await import(new URL("playground.js", bundleBase()).href);
    playground = library.createWorkerPlayground();
    const { version, skippedChecks } = await playground.ready;
    showSkippedChecks(version, skippedChecks);
    await loadExamples();
    showStatus(generateFeedback);
    if (!apiSource.value.trim() && examples.length) useExample(examples[0]);
    else setLine(apiStatus, "Ready to generate.");
    if (adaptFeedback.status.textContent === loading) showStatus(adaptFeedback);
    return true;
  } catch (error) {
    stopPlayground();
    showError(
      generateFeedback,
      "Could not load the extension playground",
      "The playground files could not be downloaded or started. Check your connection, then select Retry loading.",
      "Details: " + error.message,
    );
    // The Condition page needs the playground too, so it says so where its result would be.
    showError(
      adaptFeedback,
      "Could not load the extension playground",
      "The playground files could not be downloaded or started.",
      linkParagraph("Check your connection, then select Retry loading on the Generate page.", "Generate page", "#api"),
      "Details: " + error.message,
    );
    return false;
  } finally {
    showLoading(false);
    setBusy(false);
    generateButton.disabled = false;
    generateButton.textContent = playground ? "Generate" : "Retry loading";
  }
}

function stopPlayground() {
  playground?.terminate();
  playground = undefined;
  adaptButton.disabled = true;
}

function showSkippedChecks(version, skippedChecks) {
  $("#skipped-list").replaceChildren(
    ...skippedChecks.map((check) => {
      const item = document.createElement("li");
      item.textContent = check;
      return item;
    }),
  );
  $("#module-version").textContent = "Playground version: " + version;
  skippedBox.hidden = !skippedChecks.length;
}

// loadExamples shows the example buttons. Without examples the playground still works with pasted input.
async function loadExamples() {
  try {
    examples = await playground.examples();
  } catch {
    examples = [];
    const note = document.createElement("p");
    note.className = "short";
    note.textContent = "The examples could not be loaded. You can still paste your own Promise, XRD or CRD.";
    examplesBox.replaceChildren(note);
    return;
  }
  examplesBox.replaceChildren(
    ...examples.map((example) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = example.title;
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => {
        if (!busy) useExample(example);
      });
      example.button = button;
      return button;
    }),
  );
}

function useExample(example) {
  for (const item of examples) item.button.setAttribute("aria-pressed", String(item === example));
  const { idPrefix, version, kind } = example.options;
  if (idPrefix) idPrefixInput.value = idPrefix;
  versionInput.value = version ?? "";
  kindInput.value = kind ?? "";
  renamesInput.value = example.options.renames?.join(", ") ?? "";
  clearInvalid();
  setText(apiSource, example.data, refreshAPI);
  renderCommands();
  clearGenerated();
  showStatus(generateFeedback);
  setLine(apiStatus, "Loaded " + example.title + ". Select Generate.");
}

function clearGenerated() {
  generated = null;
  extensionResult.hidden = true;
  extensionDetails.hidden = true;
  extensionDetails.open = false;
  extensionEmpty.hidden = false;
  setLine(extensionEmpty, EMPTY_TEXT);
  showWarnings([]);
  fileYaml.textContent = "";
  currentFile = "";
  fileMap.reset();
  adaptButton.disabled = true;
  clearAdapted(EXTENSION_CHANGED);
  showImportStatus();
  showAdapter();
}

// clearAdapted empties Platform resources and takes its error away. When it removes resources,
// the status line says why.
function clearAdapted(reason = "") {
  const hadResources = Boolean(resourcesYaml.textContent);
  const hadError = adaptFeedback.panel.classList.contains("has-error");
  adapted = null;
  adaptProblems = null;
  resourcesYaml.textContent = "";
  resourcesMap.reset();
  adaptNotes.hidden = true;
  adaptNotes.open = false;
  adaptDetails.replaceChildren();
  if (hadResources || hadError) showStatus(adaptFeedback, hadResources ? reason : "");
}

function generateOptions() {
  const options = { idPrefix: idPrefixInput.value.trim() };
  const version = versionInput.value.trim();
  const kind = kindInput.value.trim();
  // Commas part the renames, so that an error quotes the whole rename, spaces and all. Spaces
  // around "=" do not count.
  const renames = renamesInput.value
    .split(",")
    .map((rename) => rename.trim().replace(/\s*=\s*/, "="))
    .filter(Boolean);
  if (version) options.version = version;
  if (kind) options.kind = kind;
  if (renames.length) options.renames = renames;
  return options;
}

// call runs one playground call. A rejected call means the worker stopped, so the playground
// must be loaded again.
async function call(feedback, title, work) {
  setBusy(true);
  try {
    return await work();
  } catch (error) {
    stopPlayground();
    showError(feedback, title, error.message, linkParagraph("Select Retry loading on the Generate page to load the playground again. Your edits are kept.", "Generate page", "#api"));
    return null;
  } finally {
    setBusy(false);
    generateButton.textContent = playground ? "Generate" : "Retry loading";
  }
}

async function generate() {
  if (!playground) {
    if (!(await load())) return;
    // After a stop during Adapt, keep the extension and the edited Profile.
    if (generated) {
      adaptButton.disabled = false;
      showStatus(adaptFeedback, "Ready to adapt the Profile.");
      return;
    }
  }

  const source = apiSource.value;
  clearInvalid();
  const missing = [
    [source.trim(), apiSource, "Enter a Promise, XRD or CRD."],
    [idPrefixInput.value.trim(), idPrefixInput, "Enter an extension ID prefix."],
  ].find(([value]) => !value);
  if (missing) {
    const [, input, message] = missing;
    showStatus(generateFeedback);
    setLine(apiStatus, message);
    showInvalid(input, apiStatus);
    return;
  }

  clearGenerated();
  clearApiStatus();
  setLine(extensionEmpty, "The extension shows here when Generate is done.");
  showStatus(generateFeedback, "Generating…");
  // Messages start with the name of the input. The user pasted it or picked an example, so the
  // name tells nothing and is left out.
  const name = examples.find((example) => example.data === source)?.file ?? COMMAND_FILES.api;
  const withoutName = (text) => text.replaceAll(name + ": ", "");
  const result = await call(generateFeedback, "Could not generate the extension", () =>
    playground.generate([{ name, data: source }], generateOptions()),
  );
  if (!result) return;
  if (result.error) {
    const message = withoutName(result.error);
    showError(generateFeedback, "Could not generate the extension", message, ...tabHint(message, source));
    const input = optionInput(message);
    if (input) {
      setLine(apiStatus, "Check " + optionName(input) + " in Options: see step 2.");
      showInvalid(input, generateFeedback.alert);
    }
    return;
  }
  if (!result.extensions?.length) {
    showError(generateFeedback, "Could not generate the extension", "The input has no Promise, XRD or CRD that can become an extension.");
    return;
  }

  generated = result;
  // The lines of the links count over this text, so an edit after Generate makes them old.
  generated.source = source;
  showWarnings((result.warnings ?? []).map(withoutName), result.extensions.length);
  extensionChoice.replaceChildren(
    ...result.extensions.map((extension, index) => new Option(extension.kind + " " + extension.version, String(index))),
  );
  extensionChoiceLabel.hidden = result.extensions.length < 2;
  showExtension(0);
  extensionEmpty.hidden = true;
  extensionResult.hidden = false;
  extensionDetails.hidden = false;
  const count = result.extensions.length;
  showStatus(generateFeedback, count === 1 ? "Extension generated." : count + " extensions generated.");
  // The arrow only shows the way; screen readers do not read it.
  const arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "→";
  nextLink.replaceChildren(count === 1 ? "Use it in a Condition " : "Use them in a Condition ", arrow);
  generateFeedback.status.append(" ", nextLink);
  showImportStatus();
  showResult();
}

// showResult brings step 2 into view when it is under step 1, on narrow screens, so that the
// result of Generate does not stay out of sight.
function showResult() {
  const step = generateFeedback.panel;
  if (step.closest("[data-view]").hidden) return;
  if (getComputedStyle(step.parentElement).gridTemplateColumns.split(" ").length > 1) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // The scroll padding of the page keeps the step below the sticky header.
  step.scrollIntoView({ block: "start", behavior: still ? "instant" : "smooth" });
}

// The names that the bundle gives the Options fields in its messages, such as "set Version".
const OPTION_ERRORS = [
  [idPrefixInput, /\bExtension ID prefix\b/],
  [versionInput, /\bVersion\b/],
  [kindInput, /(?:^|[:;] )Kind\b/],
  [renamesInput, /\brename\b/],
];

// optionInput returns the Options field that an error is about, if any.
function optionInput(message) {
  return OPTION_ERRORS.find(([, pattern]) => pattern.test(message))?.[0];
}

// optionName is the name of a field as its label shows it, without "(optional)".
function optionName(input) {
  return input.closest("label").firstChild.textContent.replace("(optional)", "").trim();
}

// showInvalid marks a field as wrong, links it to the message that says why, and moves the focus
// to it. A field in Options opens Options first. The next edit takes the mark away.
function showInvalid(input, message) {
  input.setAttribute("aria-invalid", "true");
  input.setAttribute("aria-describedby", message.id);
  if (generateSettings.contains(input) && !input.closest("[data-view]").hidden) {
    generateSettings.open = true;
    // Fit Options before the focus scrolls the field into view, so that the card does not scroll
    // and the Generate button stays where it is.
    fitDropdown(generateSettings);
  }
  input.focus();
}

function clearInvalid(form = generateForm) {
  for (const input of form.querySelectorAll("[aria-invalid]")) {
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
  }
}

// tabHint explains a YAML error that comes from a tab at the start of a line, which YAML does not allow.
function tabHint(message, source) {
  if (!/\byaml: /.test(message)) return [];
  const line = source.split("\n").findIndex((text) => /^ *\t/.test(text));
  return line < 0 ? [] : ["Line " + (line + 1) + " starts with a tab. YAML needs spaces at the start of a line, not tabs."];
}

// selectedExtension is the extension that step 2 shows, or undefined before Generate.
function selectedExtension() {
  return generated?.extensions[Number(extensionChoice.value) || 0];
}

// scanProfile finds the extensions and the Condition kinds in the text of a Profile, with a simple
// line scan: the page has no YAML parser, and the text may be half typed.
function scanProfile(text) {
  const found = { extensions: [], kinds: [] };
  const unquote = (value) => value.trim().replace(/^(["'])(.*)\1$/, "$2");
  let block = "";
  let itemIndent = -1;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/(^|\s)#.*$/, "").trimEnd();
    if (!line.trim()) continue;
    const top = /^([\w-]+):\s*(.*)$/.exec(line);
    if (top) {
      [, block] = top;
      itemIndent = -1;
      const flow = /^\[(.*)\]$/.exec(top[2]);
      if (block === "extensions" && flow) found.extensions.push(...flow[1].split(",").map(unquote).filter(Boolean));
      continue;
    }
    const item = /^(\s*)-\s+(.*)$/.exec(line);
    if (block === "extensions" && item) found.extensions.push(unquote(item[2]));
    if (block !== "conditions") continue;
    // The keys of a Condition start two columns after its "- ".
    if (item && itemIndent < 0) itemIndent = item[1].length + 2;
    const key = item && item[1].length + 2 === itemIndent ? item[2] : line.slice(itemIndent).startsWith(" ") ? "" : line.slice(itemIndent);
    const kind = itemIndent >= 0 && /^kind:\s*(.+)$/.exec(key);
    if (kind && !found.kinds.includes(unquote(kind[1]))) found.kinds.push(unquote(kind[1]));
  }
  return found;
}

// showImportStatus says which extension the Profile uses, or what Import will do.
function showImportStatus() {
  const extension = selectedExtension();
  if (!extension) {
    setLine(importStatus, "Import runs Generate with the Promise, XRD or CRD of the Generate page.");
    return;
  }
  const listed = scanProfile(profileSource.value).extensions;
  const used = generated.extensions.filter((item) => listed.includes(item.id));
  const name = (item) => item.kind + " " + item.version;
  if (used.includes(extension)) {
    setLine(importStatus, "Uses " + used.map(name).join(" and ") + ".");
  } else if (used.length) {
    setLine(importStatus, "Uses " + used.map(name).join(" and ") + ". Import gets the starter Profile of " + name(extension) + ".");
  } else {
    setLine(importStatus, "The Generate page has " + name(extension) + ". Import it to get a starter Profile.");
  }
}

function adapterPath(extension) {
  return Object.keys(extension.files).find((name) => name.split("/").pop() === "adapter.yaml");
}

// adapterExtensions returns the extensions whose adapter.yaml the Adapter box can show: those of the
// kinds in the Profile, in the order of the Profile, or else the extension of the Generate page.
function adapterExtensions() {
  if (!generated) return [];
  const used = scanProfile(profileSource.value)
    .kinds.map((kind) => generated.extensions.find((extension) => extension.kind === kind))
    .filter(Boolean);
  return (used.length ? used : [selectedExtension()]).filter(adapterPath);
}

// showAdapter shows the adapter.yaml of the kind that the Profile uses: the file that tells the
// adapter which resource a Condition of that kind becomes. When the Profile uses several kinds, a
// select in the line above the box picks one.
function showAdapter() {
  const extensions = adapterExtensions();
  const extension = extensions.find((item) => item.id === adapterChoice) ?? extensions[0];
  const path = extension && adapterPath(extension);
  adapterHeading.title = path ?? "";
  // Another file makes the bands in the Adapter box old.
  if ((path ?? "") !== shownAdapterPath) clearSources();
  shownAdapterPath = path ?? "";
  if (!path) {
    adapterYaml.textContent = "";
    setLine(adapterStatus, "Generate an extension to see its adapter.yaml here.");
    return;
  }
  if (extensions.length < 2) {
    setLine(adapterStatus, "The adapter.yaml of " + extension.kind + " " + extension.version + ".");
  } else {
    // Build the select again only when the kinds change, so that it keeps the focus while the Profile is typed.
    const ids = extensions.map((item) => item.id).join(" ");
    let select = adapterStatus.querySelector("select");
    if (!select || select.dataset.ids !== ids) {
      const label = document.createElement("label");
      label.htmlFor = "adapter-choice";
      label.textContent = "The adapter.yaml of";
      select = document.createElement("select");
      select.id = "adapter-choice";
      select.dataset.ids = ids;
      select.append(...extensions.map((item) => new Option(item.kind + " " + item.version, item.id)));
      select.addEventListener("change", () => {
        adapterChoice = select.value;
        showAdapter();
      });
      adapterStatus.replaceChildren(label, " ", select);
    }
    select.value = extension.id;
  }
  // The text is compared, not the name: a new Generate empties the box, and a rename can change the
  // file of the same extension.
  if (adapterYaml.textContent !== extension.files[path]) {
    clearSources();
    renderYaml(adapterYaml, extension.files[path]);
    adapterYaml.parentElement.scrollTop = 0;
  }
}

// askImport asks in the Import line before Import replaces a Profile that the user wrote or changed.
function askImport() {
  const yes = document.createElement("button");
  yes.type = "button";
  yes.className = "is-primary";
  yes.textContent = "Replace";
  yes.addEventListener("click", () => {
    if (busy) return;
    importButton.focus();
    void importExtension();
  });
  const no = document.createElement("button");
  no.type = "button";
  no.textContent = "Cancel";
  no.addEventListener("click", () => {
    showImportStatus();
    importButton.focus();
  });
  importStatus.replaceChildren("Replace your Profile with the starter Profile?", " ", yes, " ", no);
  yes.focus();
}

// importExtension puts the starter Profile of the extension of the Generate page into the
// Profile. When there is no extension yet, it generates one first.
async function importExtension() {
  if (!generated) {
    setLine(importStatus, "Generating the extension…");
    await generate();
    if (!generated) {
      showImportStatus();
      const reason = generateFeedback.lastError || apiStatus.textContent || "The Promise, XRD or CRD has no API that can become an extension.";
      showError(
        adaptFeedback,
        "Could not import the extension",
        reason,
        linkParagraph("Fix it on the Generate page, then select Import again.", "Generate page", "#api"),
      );
      return;
    }
  }
  const extension = selectedExtension();
  setText(profileSource, extension.starterProfile, refreshProfile);
  clearInvalid(adaptForm);
  starterProfile = profileSource.value;
  clearAdapted();
  showStatus(adaptFeedback);
  adaptButton.disabled = !playground;
  setLine(importStatus, "Imported the starter Profile of " + extension.kind + " " + extension.version + ".");
  showAdapter();
  renderCommands();
}

// showWarnings lists the warnings of Generate in the header of step 2. The bundle gives one list for
// all the extensions of the input, so with several extensions the list says it is for all of them.
function showWarnings(warnings, extensions = 1) {
  $("#extension-warnings-intro").textContent =
    (extensions > 1 ? "For all " + extensions + " extensions. Each warning names its Promise, XRD or CRD. " : "") +
    "The JSON Schema of an extension cannot check these parts of the Promise, XRD or CRD. Each warning says what checks it instead.";
  warningsBox.hidden = !warnings.length;
  warningsBox.open = false;
  $("#extension-warnings-count").textContent = String(warnings.length);
  warningsBox.querySelector("ul").replaceChildren(
    ...warnings.map((warning) => {
      const item = document.createElement("li");
      item.textContent = warning;
      return item;
    }),
  );
}

function fileRank(path) {
  const index = FILE_ORDER.indexOf(path.split("/").pop());
  return index < 0 ? FILE_ORDER.length : index;
}

function showExtension(index) {
  const extension = generated.extensions[index];
  extensionChoice.value = String(index);
  $("#extension-kind-value").textContent = extension.kind;
  $("#extension-types").textContent = extension.interfaceTypes.join(", ");
  $("#extension-version-value").textContent = extension.version;
  $("#extension-id").textContent = extension.id;

  const paths = Object.keys(extension.files).sort((a, b) => fileRank(a) - fileRank(b) || a.localeCompare(b));
  const tabs = paths.map((path, tabIndex) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = "file-tab-" + tabIndex;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", "file-panel");
    tab.textContent = path.split("/").pop();
    tab.title = path;
    tab.addEventListener("click", () => {
      if (!busy) showFile(tabs, tabIndex, extension.files, paths);
    });
    tab.addEventListener("keydown", (event) => {
      const next = {
        ArrowLeft: (tabIndex + tabs.length - 1) % tabs.length,
        ArrowRight: (tabIndex + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      if (busy) return;
      showFile(tabs, next, extension.files, paths);
      tabs[next].focus();
    });
    return tab;
  });
  fileTabs.replaceChildren(...tabs);
  showFile(tabs, 0, extension.files, paths);

  // Adapt uses the files of every extension, so a result of Adapt stays when another one is picked.
  adaptButton.disabled = !playground;
  showAdapter();
}

function showFile(tabs, index, files, paths) {
  tabs.forEach((tab, i) => {
    tab.setAttribute("aria-selected", String(i === index));
    tab.tabIndex = i === index ? 0 : -1;
  });
  filePanel.setAttribute("aria-labelledby", tabs[index].id);
  revealTab(tabs[index]);
  // The tab and the heading show the file name; the tooltip has the folder too.
  fileHeading.textContent = paths[index].split("/").pop();
  fileHeading.title = paths[index];
  currentFile = paths[index];
  renderYaml(fileYaml, files[paths[index]]);
  fileYaml.parentElement.scrollTop = 0;
}

// revealTab scrolls the tab list sideways, when it scrolls, so that the whole name of a tab shows.
function revealTab(tab) {
  const list = tab.parentElement.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  if (box.left < list.left) tab.parentElement.scrollLeft -= list.left - box.left;
  else if (box.right > list.right) tab.parentElement.scrollLeft += box.right - list.right;
}

async function adapt() {
  if (!generated || !playground) return;
  const profile = profileSource.value;
  if (!profile.trim()) {
    setLine(importStatus, "Enter a Profile.");
    showInvalid(profileSource, importStatus);
    return;
  }

  clearAdapted();
  showStatus(adaptFeedback, "Adapting…");
  const options = {};
  const namespace = namespaceInput.value.trim();
  if (namespace) options.namespace = namespace;
  const result = await call(adaptFeedback, "Could not adapt the Profile", () => playground.adapt(profile, generated.files, options));
  if (!result) return;
  if (result.error) {
    adaptProblems = { profile, problems: result.problems ?? [] };
    showError(adaptFeedback, "Could not adapt the Profile", result.error);
    bindProblems(adaptFeedback.alert, adaptProblems.problems);
    return;
  }

  // The links count the lines of result.resources, so they hold only when the box shows it as it is.
  adapted = { profile, links: result.resources ? result.links ?? [] : [] };
  renderYaml(resourcesYaml, result.resources || "# No resources were written.\n");
  const written = result.written ?? [];
  const skipped = result.skipped ?? [];
  showDetails([
    ["Skipped", skipped],
    ["Notes", result.notes ?? []],
  ]);
  showStatus(adaptFeedback, adaptSummary(written.length, skipped.length, result.notes?.length ?? 0));
}

// adaptSummary is the status line after Adapt, such as "Wrote 1 resource. 1 Condition was skipped: see Notes.".
function adaptSummary(written, skipped, notes) {
  if (!written && !skipped) return "No Conditions in the Profile.";
  const count = (number, one, many) => (number === 1 ? "1 " + one : number + " " + many);
  const result = written ? "Wrote " + count(written, "resource.", "resources.") : "No resources were written.";
  const more = [];
  if (skipped) more.push(count(skipped, "Condition was skipped", "Conditions were skipped"));
  // A note is about a rule or a format, so the line names neither.
  if (notes) more.push(count(notes, "check was not run in the browser", "checks were not run in the browser"));
  return more.length ? result + " " + more.join(" and ") + ": see Notes." : result;
}

// shellWord quotes a value for a POSIX shell, unless it has only characters that need no quotes.
function shellWord(value) {
  return /^[\w@%+=:,./-]+$/.test(value) ? value : "'" + value.replaceAll("'", "'\\''") + "'";
}

// command joins a command and its flags, one flag per line.
function command(first, ...flags) {
  return [first, ...flags].join(" \\\n  ");
}

function showCommand(id, text) {
  const code = document.getElementById(id);
  if (window.rcSyntax) window.rcSyntax.render(code, text, "shell");
  else code.textContent = text;
}

// renderCommands fills in the commands of the How to check page from the inputs of steps 1 and 3.
function renderCommands() {
  const options = generateOptions();
  const tool = (name) => "go run " + TOOLS_MODULE + "/cmd/" + name + "@" + TOOLS_BRANCH;
  const generateFlags = ["--from " + COMMAND_FILES.api, "--id-prefix " + shellWord(options.idPrefix)];
  if (options.version) generateFlags.push("--version " + shellWord(options.version));
  if (options.kind) generateFlags.push("--kind " + shellWord(options.kind));
  for (const rename of options.renames ?? []) generateFlags.push("--rename " + shellWord(rename));
  generateFlags.push("--out " + COMMAND_FILES.catalog);
  showCommand("command-generate", command(tool("extension-generator"), ...generateFlags));

  showCommand("command-validate", command("rc profile validate " + COMMAND_FILES.profile, "--catalog " + COMMAND_FILES.catalog));

  const adaptFlags = ["--profile " + COMMAND_FILES.profile, "--catalog " + COMMAND_FILES.catalog];
  const namespace = namespaceInput.value.trim();
  if (namespace) adaptFlags.push("--namespace " + shellWord(namespace));
  adaptFlags.push("--out " + COMMAND_FILES.resources);
  showCommand("command-adapt", command(tool("extension-adapter"), ...adaptFlags));

  showCommand("command-cluster", "kubectl apply --dry-run=server -f " + COMMAND_FILES.resources);
}

// openInNewTab shows the YAML of a box on a page of its own, in a new tab, with the colours of this page.
function openInNewTab(button) {
  const target = document.getElementById(button.dataset.open);
  const block = target.closest(".playground-panel");
  const title = block.querySelector(".example-title > :is(label, h3)").textContent;
  const text = target instanceof HTMLTextAreaElement ? target.value : target.textContent;
  const code = document.createElement("code");
  renderYaml(code, text || "# Nothing here yet.\n");
  const escape = (value) =>
    value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // The new page uses the stylesheet and the theme of this page.
  const stylesheet = document.querySelector('link[rel="stylesheet"][href*="styles.css"]')?.href ?? "";
  const root = document.documentElement;
  const theme = root.dataset.theme ? ` data-theme="${escape(root.dataset.theme)}"` : "";
  const style = root.getAttribute("style") ? ` style="${escape(root.getAttribute("style"))}"` : "";
  const html = `<!doctype html>
<html lang="en"${theme}${style}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
${stylesheet ? `<link rel="stylesheet" href="${escape(stylesheet)}">` : ""}
<style>
body { margin: 0; background: var(--code-bg); }
.yaml-page-title { position: sticky; top: 0; margin: 0; padding: 10px 16px; border-bottom: 1px solid var(--line); background: var(--surface-2); color: var(--muted); font-size: 13px; font-weight: 760; }
.yaml-page pre { min-height: 100vh; margin: 0; border: 0; border-radius: 0; }
</style>
</head>
<body class="yaml-page">
<h1 class="yaml-page-title">${escape(title)}</h1>
<pre><code>${code.innerHTML}</code></pre>
</body>
</html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  link.click();
  // The new tab has the page once it loads, so the URL can go after a while.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// showCopied switches a Copy button between its copy icon and its "copied" tick.
function showCopied(button, copied) {
  button.classList.toggle("is-copied", copied);
  button.title = copied ? "Copied" : "Copy";
  button.querySelector(".copy-label").textContent = copied ? "Copied" : "Copy";
}

// copyText copies the text of a Copy button's box: a command, a YAML file or an editor. Without
// clipboard access it selects the text instead, so that the keyboard can copy it.
function copyText(button) {
  const target = document.getElementById(button.dataset.copy);
  const editable = target instanceof HTMLTextAreaElement;
  const block = target.closest(".extension-playground-command, .playground-panel");
  const title = block.querySelector(".example-title :is(span, label, h3)").textContent;
  removeCopyHints();
  clearTimeout(button.copiedTimer);
  showCopied(button, false);
  const text = editable ? target.value : target.textContent;
  // An empty box keeps what the clipboard has.
  if (!text.trim()) {
    showCopyHint(block, "Nothing to copy: " + title + " is empty.");
    return;
  }
  // writeText starts inside the click handler, which the browser needs to allow it.
  const copied = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"));
  copied.then(
    () => {
      showCopied(button, true);
      copyStatus.textContent = "Copied: " + title + ".";
      button.copiedTimer = setTimeout(() => showCopied(button, false), COPIED_MS);
    },
    () => {
      if (editable) {
        target.focus();
        target.select();
      } else {
        const range = document.createRange();
        range.selectNodeContents(target);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      showCopyHint(block, "The page could not copy the text, so it selected it. Press Ctrl+C, or Command+C on a Mac, to copy it.");
    },
  );
}

// showCopyHint shows a short hint on a box. Only one hint shows at a time, and only for a while.
let copyHintTimer;
function showCopyHint(block, text) {
  removeCopyHints();
  const hint = document.createElement("p");
  hint.className = "extension-playground-copy-hint";
  hint.textContent = text;
  block.append(hint);
  copyStatus.textContent = text;
  copyHintTimer = setTimeout(removeCopyHints, COPY_HINT_MS);
}

function removeCopyHints() {
  clearTimeout(copyHintTimer);
  for (const hint of document.querySelectorAll(".extension-playground-copy-hint")) hint.remove();
}

function showDetails(groups) {
  const parts = [];
  for (const [title, items] of groups) {
    if (!items.length) continue;
    const heading = document.createElement("strong");
    heading.textContent = title;
    const list = document.createElement("ul");
    for (const text of items) {
      const item = document.createElement("li");
      item.textContent = text;
      list.append(item);
    }
    parts.push(heading, list);
  }
  adaptDetails.replaceChildren(...parts);
  adaptNotes.hidden = !parts.length;
  $("#adapt-notes-count").textContent = String(groups.reduce((sum, [, items]) => sum + items.length, 0));
}

// Source links. The bundle says, for each line of a generated file and of Platform resources, which
// lines of the input, the Profile or adapter.yaml it comes from. It finds them in the YAML; the page
// only draws them. A click on a line, or the keyboard, puts a band on those lines; Escape or a click
// elsewhere takes the bands away. An older bundle sends no links, and then the boxes work as before.

// The longest part of a line that the keyboard cursor reads out.
const READ_LINE_MAX = 80;
const sourceLine = $("#source-line");

// addBands puts a layer of line bands over a code box. scroller is the textarea or the pre that
// scrolls; the bands move with it. countLines counts its lines. The kinds of band are "source" (lines
// that a line comes from), "from" (the line that was picked), "cursor" (the line of the keyboard)
// and "hover" (the line under the pointer, when it has a source). When some "source" bands are out
// of view, a button at the top or the bottom of the box says how many, and scrolls to the next one.
function addBands(box, scroller, countLines) {
  const layer = document.createElement("div");
  layer.className = "playground-bands";
  layer.setAttribute("aria-hidden", "true");
  const track = document.createElement("div");
  layer.append(track);
  // The buttons are not in the layer: the layer is hidden from screen readers and takes no clicks.
  const marks = document.createElement("div");
  marks.className = "playground-band-marks";
  const more = { above: moreButton("above"), below: moreButton("below") };
  marks.append(more.above, more.below);
  box.append(layer, marks);
  const shown = new Map();
  // Both boxes use white-space: pre, so each line is one row of the same height.
  const metrics = () => {
    const style = getComputedStyle(scroller);
    const size = parseFloat(style.fontSize) || 13;
    return { line: parseFloat(style.lineHeight) || size * 1.5, top: parseFloat(style.paddingTop) || 0 };
  };
  // hidden returns the "source" bands that are all above or all below the lines that show.
  const hidden = () => {
    const { line, top } = metrics();
    const first = scroller.scrollTop - top;
    const last = first + scroller.clientHeight;
    const ranges = shown.get("source") ?? [];
    return {
      above: ranges.filter((range) => range.end * line <= first),
      below: ranges.filter((range) => (range.start - 1) * line >= last),
    };
  };
  const mark = () => {
    const out = hidden();
    for (const side of ["above", "below"]) {
      const button = more[side];
      const count = out[side].length;
      const hide = count === 0;
      // A button that goes away while it has the focus gives the focus to the other button, or else
      // to the box, so that the keyboard does not lose its place.
      if (hide && document.activeElement === button) {
        const other = more[side === "above" ? "below" : "above"];
        if (out[side === "above" ? "below" : "above"].length) other.focus({ preventScroll: true });
        else scroller.focus({ preventScroll: true });
      }
      button.hidden = hide;
      if (!hide) {
        // The button shows only the count, so that it fits in the line numbers. Its name says it all.
        const name = count + " more marked " + (count === 1 ? "range" : "ranges") + " " + side;
        button.querySelector(".playground-band-more-text").textContent = String(count);
        button.setAttribute("aria-label", name);
        button.title = name + ". Select to scroll to it.";
      }
    }
  };
  const sync = () => {
    track.style.transform = `translateY(${-scroller.scrollTop}px)`;
    mark();
  };
  // The layer covers the text of the scroller, but not its scroll bars. Its left edge is at the line
  // numbers (see the CSS). The buttons sit in the same place.
  const fit = () => {
    for (const element of [layer, marks]) {
      element.style.top = scroller.offsetTop + scroller.clientTop + "px";
      element.style.height = scroller.clientHeight + "px";
      element.style.right = Math.max(0, box.clientWidth - scroller.offsetLeft - scroller.clientLeft - scroller.clientWidth) + "px";
    }
    sync();
  };
  const draw = (kind) => {
    for (const band of track.querySelectorAll(".is-" + kind)) band.remove();
    const { line, top } = metrics();
    for (const range of shown.get(kind) ?? []) {
      const band = document.createElement("div");
      band.className = "playground-band is-" + kind;
      band.style.top = top + (range.start - 1) * line + "px";
      band.style.height = (range.end - range.start + 1) * line + "px";
      track.append(band);
    }
  };
  const redraw = () => {
    fit();
    for (const kind of shown.keys()) draw(kind);
  };
  scroller.addEventListener("scroll", sync, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(redraw).observe(scroller);

  const bands = {
    box,
    count: () => Math.max(1, countLines()),
    show(kind, ranges) {
      shown.set(kind, ranges);
      fit();
      draw(kind);
    },
    // clear takes away the bands of one kind, or of all kinds.
    clear(kind) {
      for (const name of kind ? [kind] : [...shown.keys()]) {
        shown.delete(name);
        draw(name);
      }
      mark();
    },
    // lineAt returns the number of the line at a height on the screen, or 0 when no line is there.
    lineAt(clientY) {
      const { line, top } = metrics();
      const y = clientY - scroller.getBoundingClientRect().top - scroller.clientTop + scroller.scrollTop - top;
      const number = Math.floor(y / line) + 1;
      return number >= 1 && number <= countLines() ? number : 0;
    },
    // firstVisible is the first line that shows in full; rows is how many lines show at once.
    firstVisible() {
      const { line, top } = metrics();
      return Math.min(this.count(), Math.max(1, Math.ceil((scroller.scrollTop - top) / line) + 1));
    },
    rows() {
      const style = getComputedStyle(scroller);
      const height = scroller.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);
      return Math.max(1, Math.floor(height / metrics().line));
    },
    // keep scrolls the least that brings one line into view, at once: the keyboard cursor follows it.
    keep(number) {
      const { line, top } = metrics();
      const start = top + (number - 1) * line;
      if (start < scroller.scrollTop) scroller.scrollTop = number === 1 ? 0 : start;
      else if (start + line > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = start + line - scroller.clientHeight;
    },
    // reveal scrolls a range into view, about a third from the top, when it does not show in full.
    // It changes neither the focus nor the caret. It returns a function that says where the range
    // is on the screen once the box has scrolled, for showOnPage.
    reveal(range) {
      const { line, top } = metrics();
      const start = top + (range.start - 1) * line;
      const end = top + range.end * line;
      const view = scroller.clientHeight;
      let goal = scroller.scrollTop;
      if (start < goal || end > goal + view) {
        const wanted = end - start > (view * 2) / 3 ? start - top : start - view / 3;
        goal = Math.max(0, Math.min(scroller.scrollHeight - view, wanted));
        scroller.scrollTo({ top: goal, behavior: scrollBehavior() });
      }
      return () => {
        const inner = scroller.getBoundingClientRect().top + scroller.clientTop;
        return { top: inner + Math.max(0, start - goal), bottom: inner + Math.min(view, end - goal) };
      };
    },
  };
  // A button scrolls to the nearest band on its side.
  more.above.addEventListener("click", () => {
    const ranges = hidden().above;
    if (ranges.length) bands.reveal(ranges.at(-1));
  });
  more.below.addEventListener("click", () => {
    const ranges = hidden().below;
    if (ranges.length) bands.reveal(ranges[0]);
  });
  return bands;
}

// moreButton makes the button that says how many bands are out of view on one side of a box.
function moreButton(side) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "playground-band-more is-" + side;
  button.hidden = true;
  button.title = "Scroll to the next marked lines " + side;
  const arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = side === "above" ? "↑" : "↓";
  const text = document.createElement("span");
  text.className = "playground-band-more-text";
  button.append(arrow, text);
  return button;
}

// showOnPage scrolls the page, when it must, so that a band and the status line that tells about
// it both show, as in the one-column layout where the box can be out of the window. It scrolls as
// little as it can. When both do not fit in the window, the band shows.
function showOnPage(band, status) {
  // The site header covers the top of the window only while it stays in place. In the one-column
  // layout it scrolls away with the page, so it covers nothing.
  const siteHeader = document.querySelector(".site-header");
  const header = siteHeader && getComputedStyle(siteHeader).position !== "static" ? Math.max(0, siteHeader.getBoundingClientRect().bottom) : 0;
  const gap = 8;
  const low = header + gap;
  const high = window.innerHeight - gap;
  const place = band();
  const line = status.getBoundingClientRect();
  // Each pair is the least and the most the page may scroll down (less than 0 is up).
  const both = [Math.max(place.bottom, line.bottom) - high, Math.min(place.top, line.top) - low];
  const alone = [place.bottom - high, place.top - low];
  const [least, most] = both[0] <= both[1] ? both : alone[0] <= alone[1] ? alone : [alone[1], alone[1]];
  const distance = Math.min(most, Math.max(least, 0));
  if (Math.abs(distance) >= 1) window.scrollBy({ top: distance, behavior: scrollBehavior() });
}

function scrollBehavior() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
}

const apiBands = addBands(apiSource.parentElement, apiSource, () => apiSource.value.split("\n").length);
const profileBands = addBands(profileSource.parentElement, profileSource, () => profileSource.value.split("\n").length);
const adapterBands = addBands(adapterBox, adapterYaml.parentElement, () => outputLines(adapterYaml).length);
const fileBands = addBands(fileBox, fileYaml.parentElement, () => outputLines(fileYaml).length);
const resourcesBands = addBands(resourcesBox, resourcesYaml.parentElement, () => outputLines(resourcesYaml).length);
const allBands = [apiBands, profileBands, adapterBands, fileBands, resourcesBands];

// The boxes that a target can point at. A target of the input names its index in the inputs of
// Generate: the page sends one input. A target of adapter.yaml names its path in the files.
const TARGET_BOXES = [
  { source: "input", bands: apiBands, name: "the input", shows: (target) => (target.input ?? 0) === 0 },
  { source: "profile", bands: profileBands, name: "the Profile", shows: () => true },
  { source: "adapter", bands: adapterBands, name: "adapter.yaml", shows: (target) => target.path === shownAdapterPath },
];

// The Options fields that a line can come from, by the name the bundle gives them.
const OPTION_INPUTS = { idPrefix: idPrefixInput, version: versionInput, kind: kindInput, rename: renamesInput, namespace: namespaceInput };

// sourcesShown is true while bands show where something comes from.
let sourcesShown = false;

// mapOutput lets the lines of an output box show where they come from: by a click, or with the
// arrow keys and Enter when the box has the focus. map names the box for messages, gives its links,
// and says whether its source changed since they were made.
const outputMaps = new Map();
function mapOutput(code, bands, map) {
  const pre = code.parentElement;
  let cursor = 0;
  let hover = 0;
  let pointed = 0;
  const links = () => map.links() ?? [];

  const setHover = (line) => {
    if (line === hover) return;
    hover = line;
    pre.classList.toggle("is-over-link", Boolean(line));
    bands.show("hover", line ? [{ start: line, end: line }] : []);
  };
  const moveCursor = (line) => {
    cursor = line;
    bands.show("cursor", [{ start: line, end: line }]);
    bands.keep(line);
    const text = outputLines(code)[line - 1] ?? "";
    sourceLine.textContent = "Line " + line + ": " + (text.trim() ? (text.length > READ_LINE_MAX ? text.slice(0, READ_LINE_MAX) + "…" : text) : "empty");
  };
  const pick = (line) => {
    cursor = line;
    bands.show("cursor", [{ start: line, end: line }]);
    showSource(output, line);
  };

  pre.addEventListener("click", (event) => {
    if (busy || !links().length || !inText(pre, event)) return;
    // A click that ends a text selection leaves the selection alone.
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && pre.contains(selection.anchorNode)) return;
    const line = bands.lineAt(event.clientY);
    if (line) pick(line);
  });
  pre.addEventListener("mousemove", (event) => {
    const line = busy || !inText(pre, event) ? 0 : bands.lineAt(event.clientY);
    // The checks below run only when the pointer moves to another line.
    if (line === pointed) return;
    pointed = line;
    setHover(line && mappableLines(links())[line] && !map.stale() ? line : 0);
  });
  pre.addEventListener("mouseleave", () => {
    pointed = 0;
    setHover(0);
  });
  // The arrow keys move a cursor over the lines, Enter or Space shows where its line comes from.
  // Left and Right still scroll sideways. Without links the keys keep their usual work.
  pre.addEventListener("keydown", (event) => {
    if (busy || !links().length || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const count = outputLines(code).length;
    if (!count) return;
    const start = cursor || bands.firstVisible();
    const next = {
      ArrowDown: cursor ? cursor + 1 : start,
      ArrowUp: cursor ? cursor - 1 : start,
      PageDown: start + bands.rows(),
      PageUp: start - bands.rows(),
      Home: 1,
      End: count,
    }[event.key];
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pick(Math.min(start, count));
      return;
    }
    if (next === undefined) return;
    event.preventDefault();
    moveCursor(Math.min(count, Math.max(1, next)));
  });

  const output = {
    ...map,
    bands,
    links,
    // reset forgets the cursor and the bands, for new text in the box.
    reset() {
      cursor = 0;
      hover = 0;
      pointed = 0;
      pre.classList.remove("is-over-link");
      bands.clear();
      clearSources();
      // The help names the keys only when the box has links.
      if (links().length) pre.setAttribute("aria-describedby", "source-map-help");
      else pre.removeAttribute("aria-describedby");
    },
  };
  outputMaps.set(code, output);
  return output;
}

// inText says whether a pointer event is on the text of a box, not on its scroll bars.
function inText(element, event) {
  const box = element.getBoundingClientRect();
  const x = event.clientX - box.left - element.clientLeft;
  const y = event.clientY - box.top - element.clientTop;
  return x >= 0 && y >= 0 && x < element.clientWidth && y < element.clientHeight;
}

// mappableLines marks the lines that a link starts from, so that the pointer can show them.
const mappable = new WeakMap();
function mappableLines(links) {
  if (!mappable.has(links)) {
    const lines = new Uint8Array(links.reduce((last, link) => Math.max(last, link.from.end), 0) + 2);
    for (const link of links) lines.fill(1, link.from.start, link.from.end + 1);
    mappable.set(links, lines);
  }
  return mappable.get(links);
}

// pickLink returns the link of a line: of the links whose lines hold it, the one with the fewest
// lines; on a tie, the first one.
function pickLink(links, line) {
  let found = null;
  for (const link of links) {
    if (link.from.start > line || link.from.end < line) continue;
    if (!found || link.from.end - link.from.start < found.from.end - found.from.start) found = link;
  }
  return found;
}

const fileMap = mapOutput(fileYaml, fileBands, {
  page: "api",
  name: () => fileHeading.textContent,
  links: () => selectedExtension()?.links?.[currentFile],
  stale: () => (generated && apiSource.value !== generated.source ? "The input changed. Select Generate again to see where lines come from." : ""),
  writer: "the generator",
  origin: "the input",
});

const resourcesMap = mapOutput(resourcesYaml, resourcesBands, {
  page: "condition",
  name: () => "Platform resources",
  links: () => adapted?.links,
  stale: () => (adapted && profileSource.value !== adapted.profile ? "The Profile changed. Select Adapt again to see where lines come from." : ""),
  writer: "the adapter",
  origin: "the Profile",
});

// showSource shows where a line of an output comes from, and says it in the status line.
function showSource(map, line) {
  clearSources(false);
  const stale = map.stale();
  if (stale) {
    announce(map.page, stale);
    return;
  }
  const link = pickLink(map.links(), line);
  const places = link ? drawTargets(link.to) : [];
  const options = link ? optionWords(link.options) : [];
  const name = map.name();
  if (!places.length && !options.length) {
    announce(map.page, "Line " + line + " of " + name + " is written by " + map.writer + ". It does not come from one place in " + map.origin + ".");
    return;
  }
  map.bands.show("from", [link.from]);
  sourcesShown = true;
  announce(map.page, "Line " + line + " of " + name + " comes from " + joinWords([...places, ...options]) + ".");
}

// drawTargets puts bands on the lines of the targets, scrolls each box to the first target, and
// returns the places for the status line, such as "lines 3–5 of the input". When the targets are in
// an adapter.yaml that the Adapter box does not show, the box shows it first. The band of the first
// box waits in pageBand until the status line has its text: then announce scrolls the page to both.
let pageBand = null;
function drawTargets(targets) {
  const path = targets.find((target) => target.source === "adapter")?.path;
  if (path && path !== shownAdapterPath) showAdapterFile(path);
  const places = [];
  let first = true;
  for (const { source, bands, name, shows } of TARGET_BOXES) {
    const count = bands.count();
    const mine = targets
      .filter((target) => target.source === source && shows(target) && target.start <= count)
      .map((target) => ({ start: Math.max(1, target.start), end: Math.min(count, Math.max(target.start, target.end)) }));
    if (!mine.length) continue;
    const ranges = mergeRanges(mine);
    bands.show("source", ranges);
    const band = bands.reveal(revealRange(ranges, mine[0], bands.rows()));
    if (first) pageBand = band;
    first = false;
    sourcesShown = true;
    places.push(lineWords(ranges) + " of " + name);
  }
  return places;
}

// revealRange returns the lines to scroll into view in a box with rows lines: the most bands that
// fit at once, and of those, the ones with the first target, else the first ones. ranges are sorted.
function revealRange(ranges, firstTarget, rows) {
  let best = null;
  for (let i = 0; i < ranges.length; i++) {
    let j = i;
    while (j + 1 < ranges.length && ranges[j + 1].end - ranges[i].start + 1 <= rows) j++;
    const window = { start: ranges[i].start, end: ranges[j].end, count: j - i + 1 };
    window.hasFirst = window.start <= firstTarget.start && firstTarget.start <= window.end;
    if (!best || window.count > best.count || (window.count === best.count && window.hasFirst && !best.hasFirst)) best = window;
  }
  return { start: best.start, end: best.end };
}

// showAdapterFile makes the Adapter box show the adapter.yaml at a path, when the Profile uses its extension.
function showAdapterFile(path) {
  const extension = generated?.extensions.find((item) => adapterPath(item) === path);
  if (!extension) return;
  adapterChoice = extension.id;
  showAdapter();
}

// mergeRanges sorts ranges of lines and joins those that overlap or touch, so that no line gets two bands.
function mergeRanges(ranges) {
  const merged = [];
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
}

// lineWords writes ranges of lines in words: "line 3", "lines 3–5", "lines 3, 7 and 30–34".
function lineWords(ranges) {
  const one = ranges.length === 1 && ranges[0].start === ranges[0].end;
  return (one ? "line " : "lines ") + joinWords(ranges.map(({ start, end }) => (start === end ? String(start) : start + "–" + end)));
}

// optionWords names the Options fields a line comes from, such as "the Version option".
function optionWords(options = []) {
  const names = [...new Set(options)].map((option) => (OPTION_INPUTS[option] ? optionName(OPTION_INPUTS[option]) : option));
  if (!names.length) return [];
  return ["the " + joinWords(names) + (names.length > 1 ? " options" : " option")];
}

function joinWords(words) {
  return words.length < 2 ? words.join("") : words.slice(0, -1).join(", ") + " and " + words.at(-1);
}

// announce says where something comes from in the visible status line of the page: on the Generate
// page the line of step 1, on the Condition page the line of step 3, or the line of Platform
// resources while the line of step 3 asks whether to replace the Profile. When the bands go, the
// line gets back what it had: an edit takes the bands away first, so that text is still true.
let announced = null;
function announce(page, text) {
  const line = page === "api" ? apiStatus : importStatus.querySelector("button") ? adaptFeedback.status : importStatus;
  if (announced?.line !== line) releaseAnnouncement();
  const before = announced?.before ?? line.textContent;
  setLine(line, text);
  announced = { line, text, before };
  // Escape or a click elsewhere gives the line its old text back.
  sourcesShown = true;
  // With no band, as for a line that the generator writes itself, the status line alone must show.
  showOnPage(pageBand ?? (() => line.getBoundingClientRect()), line);
  pageBand = null;
}

function releaseAnnouncement() {
  if (announced && announced.line.textContent === announced.text) setLine(announced.line, announced.before);
  announced = null;
}

// clearSources takes the source bands away. With release, the status line gets back its old text.
function clearSources(release = true) {
  pageBand = null;
  for (const bands of allBands) {
    bands.clear("source");
    bands.clear("from");
  }
  for (const element of document.querySelectorAll(".is-shown-problem")) element.classList.remove("is-shown-problem");
  sourcesShown = false;
  if (release) releaseAnnouncement();
}

// bindProblems lets each problem of an Adapt error show its place in the Profile. The bundle lists
// the problems with their Condition and field; each problem element of the page names the same (see
// markProblem). The n-th element with a Condition and field is the n-th problem with them. When the
// bundle has no problem with that field, the element gets the n-th problem of its Condition that
// names no field. A problem with a place gets a "Show in Profile" button; a click on its text works too.
function bindProblems(alert, problems) {
  const seen = new Map();
  const matching = (condition, field) => problems.filter((problem) => (problem.condition ?? "") === condition && (problem.field ?? "") === field);
  for (const element of alert.querySelectorAll("[data-condition]")) {
    const { condition, field } = element.dataset;
    const key = condition + "\n" + field;
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    const exact = matching(condition, field);
    const problem = exact.length ? exact[index] : matching(condition, "")[index];
    if (!problem?.to?.length) continue;
    const inProfile = problem.to.some((target) => target.source === "profile");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "extension-playground-show";
    // The visible text is short; screen readers also hear which problem the button is for.
    const about = [field, condition && "Condition " + condition].filter(Boolean).join(", ");
    button.append(inProfile ? "Show in Profile" : "Show in adapter.yaml");
    if (about) button.append(Object.assign(document.createElement("span"), { className: "visually-hidden", textContent: ": " + about }));
    button.addEventListener("click", () => showProblem(element, problem));
    element.classList.add("is-mappable");
    element.addEventListener("click", (event) => {
      if (event.target.closest("button") || !window.getSelection()?.isCollapsed) return;
      showProblem(element, problem);
    });
    element.append(" ", button);
  }
}

// showProblem shows the lines of the Profile that a problem of Adapt is about.
function showProblem(element, problem) {
  if (busy) return;
  clearSources(false);
  if (adaptProblems && profileSource.value !== adaptProblems.profile) {
    announce("condition", "The Profile changed. Select Adapt again to see where the problems are.");
    return;
  }
  const places = drawTargets(problem.to);
  const subject = (problem.field ? " with " + problem.field : "") + (problem.condition ? " of Condition " + problem.condition : "");
  if (!places.length) {
    announce("condition", "The problem" + subject + " has no line to show in the Profile.");
    return;
  }
  element.classList.add("is-shown-problem");
  announce("condition", "The problem" + subject + " is on " + joinWords(places) + ".");
}

// Escape takes the bands away, unless it closes a dropdown first: the listener runs before the
// one of the dropdowns.
document.addEventListener(
  "keydown",
  (event) => {
    if (event.key !== "Escape" || !sourcesShown || dropdowns.some((dropdown) => dropdown.open)) return;
    clearSources();
  },
  true,
);
// A click outside the boxes with links, the boxes they point at and the error list takes the bands away.
document.addEventListener("click", (event) => {
  if (!sourcesShown) return;
  const keep = [fileYaml.parentElement, resourcesYaml.parentElement, ...TARGET_BOXES.map(({ bands }) => bands.box), adaptFeedback.alert];
  if (!keep.some((element) => element.contains(event.target))) clearSources();
});

generateForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!busy) void generate();
});

adaptForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!busy) void adapt();
});

generateForm.addEventListener("input", (event) => {
  clearSources();
  renderCommands();
  clearInvalid();
  // An edit makes the message of step 1 old.
  clearApiStatus();
  if (event.target === apiSource) {
    for (const example of examples) example.button.setAttribute("aria-pressed", "false");
  }
  if (generated) {
    clearGenerated();
    showStatus(generateFeedback, "Generate the extension again for your edits.");
  } else if (playground) {
    // Without the playground, the error says how to load it again, so it stays.
    clearError(generateFeedback);
    setLine(extensionEmpty, EMPTY_TEXT);
  }
});

adaptForm.addEventListener("input", (event) => {
  // The select of the Adapter box only picks which adapter.yaml to show.
  if (event.target.id === "adapter-choice") return;
  clearSources();
  renderCommands();
  clearInvalid(adaptForm);
  if (event.target === profileSource) {
    showImportStatus();
    showAdapter();
  }
  // Without the playground, the error says how to load it again, so it stays.
  if (playground) clearAdapted("Adapt the Profile again for your edits.");
});

extensionChoice.addEventListener("change", () => {
  if (!generated) return;
  showExtension(Number(extensionChoice.value));
  showImportStatus();
});

// Import asks first when the Profile has text that Import did not put there.
importButton.addEventListener("click", () => {
  if (busy) return;
  const text = profileSource.value;
  if (text.trim() && text !== starterProfile) askImport();
  else void importExtension();
});

for (const button of document.querySelectorAll("[data-open]")) {
  button.addEventListener("click", () => openInNewTab(button));
}
for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", () => copyText(button));
}
// The next action takes a copy hint away. A Copy button makes its own hint.
document.addEventListener("click", (event) => {
  if (!event.target.closest("[data-copy]")) removeCopyHints();
});
document.addEventListener("input", removeCopyHints);
window.addEventListener("hashchange", removeCopyHints);

renderCommands();
showImportStatus();
showAdapter();
void load();
