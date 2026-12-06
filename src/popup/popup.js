// Popup: what websites told tracking companies about you, in plain language.

import { OTHER_TRACKERS } from "../analysis/company-names.js";
import { plural } from "../analysis/wording.js";
import { $, companyClass, el } from "../ui/dom.js";

const REFRESH_MS = 1000;
const KIND_TITLES = {
  did: "What you did",
  identity: "Who you are",
  looking: "What you were looking at",
  other: "Other",
};
const CERTAINTY = {
  decoded: "Decoded: we know what these fields mean",
  detected: "Detected: we recognize these fields, but their exact meaning is our best inference",
  unrecognized: "Unrecognized: sent to the company, meaning unknown",
};

const factCount = leaks => leaks.filter(l => l.kind !== "other").length;
const cardId = company => `card-${companyClass(company)}`;

function short(text, max = 200) {
  const t = String(text);
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

// Shown with "Show technical details": certainty, send count and the raw fields.
function techView(leak) {
  return el("div", { className: "tech" },
    `${CERTAINTY[leak.certainty] || leak.certainty}.${leak.count ? ` Sent ${plural(leak.count, "time")}.` : ""}`,
    leak.fields.length > 0 && el("table", {}, ...leak.fields.map(([k, v]) =>
      el("tr", {}, el("td", { textContent: k }), el("td", { textContent: short(v), title: String(v) })))));
}

// "→ a.com, b.com and 3 more": who received a fact or a shared ID.
function recipientsLine(recipients, max = 5) {
  const more = recipients.length - max;
  return el("div", { className: "to", textContent: `→ ${recipients.slice(0, max).join(", ")}${more > 0 ? ` and ${more} more` : ""}` });
}

function companyCard({ company, leaks }) {
  const facts = factCount(leaks);
  const card = el("article", { className: "company", id: cardId(company) },
    el("h2", {},
      el("span", { className: companyClass(company), textContent: company }),
      el("span", { className: "muted", textContent: facts ? `learned ${plural(facts, "thing")}` : "" })));
  for (const [kind, title] of Object.entries(KIND_TITLES)) {
    const ofKind = leaks.filter(l => l.kind === kind);
    if (ofKind.length) {
      card.append(el("h3", { textContent: title }), el("ul", {}, ...ofKind.map(l =>
        el("li", { className: kind }, l.text, l.recipients && recipientsLine(l.recipients), techView(l)))));
    }
  }
  return card;
}

// 1. Who got information about you on this page: decoded companies (jump to their card), then the rest.
function renderRecipients({ site, thisPage, otherTrackers }) {
  $("headline").textContent = !site ? "Open a website to see what it shares about you." :
    thisPage.length || otherTrackers.length ? "These companies got information about you on this page" :
      "Nothing sent to trackers on this page yet";
  $("recipients").replaceChildren(...thisPage.filter(g => g.company !== OTHER_TRACKERS).map((g) => {
    const facts = factCount(g.leaks);
    const chip = el("button", { type: "button", className: "chip" },
      el("span", { className: companyClass(g.company), textContent: g.company }),
      facts > 0 && el("span", { className: "muted", textContent: ` · ${plural(facts, "thing")}` }));
    chip.addEventListener("click", () => $(cardId(g.company))?.scrollIntoView({ behavior: "smooth" }));
    return chip;
  }));
  $("others").hidden = !otherTrackers.length;
  $("others-summary").textContent = `+ ${plural(otherTrackers.length, "other tracker")}` +
    ` (${otherTrackers.slice(0, 3).join(", ")}${otherTrackers.length > 3 ? ", …" : ""})`;
  $("others-list").textContent = `${otherTrackers.join(", ")}. We can't decode what these receive yet.`;
}

// 2. IDs shared between companies, named by what they are; per-event codes tucked away below.
function renderShared({ ids, events }) {
  $("shared").hidden = !ids.length && !events;
  $("shared-list").replaceChildren(...ids.map(id =>
    el("li", {}, el("strong", { textContent: id.label }), recipientsLine(id.companies, Infinity), techView(id))));
  $("events").hidden = !events;
  if (events) {
    $("events-summary").textContent =
      `Also shared: matching codes for ${plural(events.count, "event")} (${events.companies.join(", ")})`;
    $("events-body").replaceChildren(
      el("p", { className: "muted", textContent:
        "Codes for single events, like one product view, let these companies match the same event in their records." }),
      techView(events));
  }
}

// 3. A card per company for this page, and for earlier pages on the site.
function render(summary) {
  $("site").textContent = summary.site || "";
  renderRecipients(summary);
  renderShared(summary.sharedIds);
  $("this-page").replaceChildren(...summary.thisPage.map(companyCard));
  $("earlier").hidden = !summary.earlier.length;
  $("earlier-list").replaceChildren(...summary.earlier.map(companyCard));
}

let tabId = null;
let lastJson = "";

async function refresh() {
  const summary = await browser.runtime.sendMessage({ type: "getSummary", tabId });
  const json = JSON.stringify(summary);
  if (json !== lastJson) {
    lastJson = json;
    render(summary);
  }
}

// Technical view preference, remembered in this browser (fine if storage is unavailable).
function setUpTechnicalToggle() {
  const toggle = $("technical");
  try {
    toggle.checked = localStorage.getItem("technical") === "1";
  } catch { /* ignore */ }
  document.body.classList.toggle("technical", toggle.checked);
  toggle.addEventListener("change", () => {
    document.body.classList.toggle("technical", toggle.checked);
    try {
      localStorage.setItem("technical", toggle.checked ? "1" : "0");
    } catch { /* ignore */ }
  });
}

setUpTechnicalToggle();
$("inspector").addEventListener("click", () => {
  browser.tabs.create({ url: browser.runtime.getURL(`inspector/inspector.html?tab=${tabId}`) });
  window.close();
});

// ?tab= lets tests open the popup for a specific tab.
tabId = Number(new URLSearchParams(location.search).get("tab")) ||
  (await browser.tabs.query({ active: true, currentWindow: true }))[0]?.id;
await refresh();
setInterval(refresh, REFRESH_MS);
