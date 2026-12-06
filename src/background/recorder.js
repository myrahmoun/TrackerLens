// Recorder: observes (never blocks) every third-party request, decodes it, and adds it to the tab store.

import { getBaseDomain, identify, isThirdPartyRequest, uncloak } from "../analysis/companies.js";
import { decode } from "../analysis/decoders/index.js";
import { sendsData } from "../analysis/request.js";
import { addRecord, navigateWithinSite, removeTab, startPage, touch } from "./tabs.js";

const MAX_BODY_CHARS = 100000;
const URL_FILTER = { urls: ["http://*/*", "https://*/*"] };

// requestId -> latest record, while the request is in flight
const inFlight = new Map();
let nextId = 0;

function hostOf(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname : null;
  } catch {
    return null;
  }
}

function joinBytes(chunks) {
  const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.length;
  }
  return bytes;
}

// { kind: "form" | "text" | "binary" | "error", value, truncated? } or null.
function readBody(requestBody) {
  if (requestBody?.error) {
    return { kind: "error", value: requestBody.error };
  }
  if (requestBody?.formData) {
    return { kind: "form", value: Object.entries(requestBody.formData) };
  }
  if (!requestBody?.raw) {
    return null;
  }
  const bytes = joinBytes(requestBody.raw.filter(p => p.bytes).map(p => new Uint8Array(p.bytes)));
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { kind: "text", value: text.slice(0, MAX_BODY_CHARS), truncated: text.length > MAX_BODY_CHARS };
  } catch {
    return { kind: "binary", value: `${bytes.length} bytes` };
  }
}

function parseCookieHeader(header) {
  return header.split(/;\s*/).filter(Boolean).map((pair) => {
    const i = pair.indexOf("=");
    return i < 0 ? [pair, ""] : [pair.slice(0, i), pair.slice(i + 1)];
  });
}

// The top-level page: the last frame ancestor for iframes, otherwise the document itself.
function topUrlOf(details) {
  const ancestors = details.frameAncestors;
  return ancestors?.length ? ancestors[ancestors.length - 1].url : details.documentUrl;
}

function onBeforeRequest(details) {
  if (details.tabId < 0) {
    return; // not from a tab (e.g. a service worker or the browser itself)
  }
  // Firefox sometimes redirects a request internally to the same URL; that is not a new request.
  if (inFlight.get(details.requestId)?.url === details.url) {
    return;
  }
  const host = hostOf(details.url);
  if (!host) {
    return;
  }
  if (details.type === "main_frame") {
    startPage(details.tabId, getBaseDomain(host), details.timeStamp);
    return;
  }

  const topUrl = topUrlOf(details);
  const siteHost = hostOf(topUrl);
  if (!siteHost) {
    return;
  }
  // Looks first-party: record it only if it is a disguised (CNAME-cloaked) tracker.
  const trackerHost = isThirdPartyRequest(host, siteHost) ? host : uncloak(host);
  if (!trackerHost) {
    return;
  }

  const record = {
    id: ++nextId,
    requestId: details.requestId, // the browser's ID; tells a repeated request from one recorded twice
    time: details.timeStamp,
    method: details.method,
    type: details.type,
    url: details.url,
    host,
    trackerHost,
    cloaked: trackerHost !== host,
    company: identify(trackerHost),
    topUrl,
    frameUrl: details.documentUrl,
    params: [...new URL(details.url).searchParams],
    body: readBody(details.requestBody),
    cookies: [],
    status: null,
  };
  record.leaks = decode(record);
  record.sendsData = sendsData(record); // false for plain downloads; cookies (below) make it true
  addRecord(details.tabId, getBaseDomain(siteHost), record);
  // Redirects reuse the requestId; the newest hop becomes the in-flight record.
  inFlight.set(details.requestId, record);
}

// In-page navigations (e.g. pushState) change the address without a page load.
function onTabUpdated(tabId, changeInfo) {
  const host = changeInfo.url && hostOf(changeInfo.url);
  if (host) {
    navigateWithinSite(tabId, getBaseDomain(host), Date.now());
  }
}

function onSendHeaders(details) {
  const record = inFlight.get(details.requestId);
  const cookie = record && details.requestHeaders.find(h => h.name.toLowerCase() === "cookie");
  if (cookie) {
    record.cookies = parseCookieHeader(cookie.value);
    record.sendsData = true;
    touch(record);
  }
}

function onBeforeRedirect(details) {
  const record = inFlight.get(details.requestId);
  if (record) {
    record.status = `${details.statusCode} → ${details.redirectUrl}`;
    touch(record);
  }
}

function onDone(details) {
  const record = inFlight.get(details.requestId);
  if (record) {
    record.status = details.error || String(details.statusCode);
    touch(record);
    inFlight.delete(details.requestId);
  }
}

export function startRecording() {
  browser.webRequest.onBeforeRequest.addListener(onBeforeRequest, URL_FILTER, ["requestBody"]);
  browser.webRequest.onSendHeaders.addListener(onSendHeaders, URL_FILTER, ["requestHeaders"]);
  browser.webRequest.onBeforeRedirect.addListener(onBeforeRedirect, URL_FILTER);
  browser.webRequest.onCompleted.addListener(onDone, URL_FILTER);
  browser.webRequest.onErrorOccurred.addListener(onDone, URL_FILTER);
  browser.tabs.onUpdated.addListener(onTabUpdated);
  browser.tabs.onRemoved.addListener(removeTab);
}
