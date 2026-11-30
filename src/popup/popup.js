// Popup: what websites told tracking companies about you, in plain language.
// All page-derived data is inserted with textContent, never as HTML.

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

const $ = id => document.getElementById(id);
let tabId = null;
let lastJson = "";

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(c => c !== null && c !== undefined && c !== false));
  return node;
}

function short(text, max = 200) {
  const t = String(text);
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function plural(n, word) {
  if (n === 1) {
    return `${n} ${word}`;
  }
  return `${n} ${word.endsWith("y") ? `${word.slice(0, -1)}ies` : `${word}s`}`;
}

function techView(leak) {
  return el("div", { className: "tech" },
    `${CERTAINTY[leak.certainty] || leak.certainty}.${leak.count ? ` Sent ${plural(leak.count, "time")}.` : ""}`,
    leak.fields.length ? el("table", {}, ...leak.fields.map(([k, v]) =>
      el("tr", {}, el("td", { textContent: k }), el("td", { textContent: short(v), title: String(v) })))) : null);
}

// For the "Other trackers" card: who received each fact.
function recipientsLine(leak) {
  if (!leak.recipients) {
    return null;
  }
  const shown = leak.recipients.slice(0, 5);
  const more = leak.recipients.length - shown.length;
  return el("div", { className: "to", textContent: `→ ${shown.join(", ")}${more ? ` and ${more} more` : ""}` });
}

function companyCard(group) {
  const facts = group.leaks.filter(l => l.kind !== "other").length;
  const card = el("article", { className: "company", id: `card-${group.company.replace(" ", "-")}` },
    el("h2", {},
      el("span", { className: `c-${group.company.replace(" ", "-")}`, textContent: group.company }),
      el("span", { className: "muted", textContent: facts ? `learned ${plural(facts, "thing")}` : "" })));
  for (const kind of Object.keys(KIND_TITLES)) {
    const leaks = group.leaks.filter(l => l.kind === kind);
    if (leaks.length) {
      card.append(el("h3", { textContent: KIND_TITLES[kind] }),
        el("ul", {}, ...leaks.map(l => el("li", { className: kind }, l.text, recipientsLine(l), techView(l)))));
    }
  }
  return card;
}

// 1. Who got information about you on this page: decoded companies (jump to their card), then the rest.
function renderRecipients(s) {
  const any = s.thisPage.length || s.otherTrackers.length;
  $("headline").textContent = !s.site ? "Open a website to see what it shares about you." :
    any ? "These companies got information about you on this page" : "Nothing sent to trackers on this page yet";
  $("recipients").replaceChildren(...s.thisPage.filter(g => g.company !== "Other trackers").map((g) => {
    const facts = g.leaks.filter(l => l.kind !== "other").length;
    const chip = el("button", { type: "button", className: "chip" },
      el("span", { className: `c-${g.company}`, textContent: g.company }),
      facts ? el("span", { className: "muted", textContent: ` · ${plural(facts, "thing")}` }) : null);
    chip.addEventListener("click", () => $(`card-${g.company}`)?.scrollIntoView({ behavior: "smooth" }));
    return chip;
  }));
  $("others").hidden = !s.otherTrackers.length;
  const preview = s.otherTrackers.slice(0, 3).join(", ");
  $("others-summary").textContent = `+ ${plural(s.otherTrackers.length, "other tracker")}` +
    ` (${preview}${s.otherTrackers.length > 3 ? ", …" : ""})`;
  $("others-list").textContent = `${s.otherTrackers.join(", ")}. We can't decode what these receive yet.`;
}

// 2. IDs shared between companies, named by what they are; per-event codes tucked away below.
function renderShared({ ids, events }) {
  $("shared").hidden = !ids.length && !events;
  $("shared-list").replaceChildren(...ids.map(l => el("li", {},
    el("strong", { textContent: l.label }),
    el("div", { className: "to", textContent: `→ ${l.companies.join(", ")}` }),
    techView(l))));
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

function render(s) {
  $("site").textContent = s.site || "";
  renderRecipients(s);
  renderShared(s.links);
  $("this-page").replaceChildren(...s.thisPage.map(companyCard));
  $("earlier").hidden = !s.earlier.length;
  $("earlier-list").replaceChildren(...s.earlier.map(companyCard));
}

async function refresh() {
  const summary = await browser.runtime.sendMessage({ type: "getSummary", tabId });
  const json = JSON.stringify(summary);
  if (json !== lastJson) {
    lastJson = json;
    render(summary);
  }
}

// Technical view preference (per browser; fine if storage is unavailable).
const technical = $("technical");
try {
  technical.checked = localStorage.getItem("technical") === "1";
} catch { /* ignore */ }
document.body.classList.toggle("technical", technical.checked);
technical.addEventListener("change", () => {
  document.body.classList.toggle("technical", technical.checked);
  try {
    localStorage.setItem("technical", technical.checked ? "1" : "0");
  } catch { /* ignore */ }
});

$("inspector").addEventListener("click", () => {
  browser.tabs.create({ url: browser.runtime.getURL(`inspector/inspector.html?tab=${tabId}`) });
  window.close();
});

// ?tab= lets tests open the popup for a specific tab.
const param = Number(new URLSearchParams(location.search).get("tab"));
tabId = param || (await browser.tabs.query({ active: true, currentWindow: true }))[0]?.id;
await refresh();
setInterval(refresh, REFRESH_MS);
