// Small DOM helpers shared by the popup and inspector.
// Page-derived data must go in as text (textContent or children), never as HTML.

export const $ = id => document.getElementById(id);

// el("li", { className: "x" }, "text", childNode): falsy children (except 0) are skipped.
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(c => c !== null && c !== undefined && c !== false && c !== ""));
  return node;
}

// CSS class for a company's color (see theme.css), e.g. "Known tracker" -> "c-Known-tracker".
export const companyClass = company => `c-${company.replace(/\W+/g, "-")}`;
