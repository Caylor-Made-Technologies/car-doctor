// "Note for the mechanic": turns a diagnosis into a short, plain note you can text, email or
// read out at the counter. Pure function, no page access, tested in tests/js/share.test.js.
// It lists what you noticed in your own words, any codes, and the guesses with how sure
// the app was, so the shop starts from facts instead of a retelling.
(function (root) {
  "use strict";

  // Standard consumer advice (written estimate, old parts, recalls): true for any repair.
  const SHOP_QUESTIONS = [
    "Can I get a written estimate with parts and labor listed separately before any work starts?",
    "Can you show me the problem, and give me the old parts back after the repair?",
    "Is this covered by a recall or a warranty extension? (Free check: nhtsa.gov/recalls)",
    "Is it safe to drive until it's fixed, and what happens if I wait?",
  ];

  const line = (text) => String(text == null ? "" : text).replace(/\s+/g, " ").trim();

  /**
   * info = {
   *   vehicle: { year, make, model, engine, mileage }, // any may be missing
   *   said: ["grinding when I stop", ...],             // what the person typed or tapped
   *   codes: [{ code: "P0300", title: "Random misfire" }],
   *   best: { name, sure, drive, check },              // sure = whole percent
   *   others: [{ name, sure }],
   *   date: "Dec 23, 2026"
   * }
   */
  function mechanicNote(info) {
    const out = [];
    const v = info.vehicle || {};
    const car = [v.year, v.make, v.model].map(line).filter(Boolean).join(" ");
    const extra = [line(v.engine), v.mileage ? `${Number(String(v.mileage).replace(/\D/g, "")).toLocaleString("en-US")} miles` : ""].filter(Boolean).join(", ");
    out.push(`Car Doctor notes${info.date ? " · " + line(info.date) : ""}`);
    if (car || extra) out.push(`Vehicle: ${[car, extra].filter(Boolean).join(", ")}`);
    const said = (info.said || []).map(line).filter(Boolean);
    if (said.length) {
      out.push("", "What I noticed:");
      for (const s of said.slice(0, 8)) out.push(`- ${s}`);
    }
    const codes = (info.codes || []).filter((c) => c && c.code);
    if (codes.length) {
      out.push("", "Trouble codes:");
      for (const c of codes.slice(0, 10)) out.push(`- ${line(c.code)}${c.title ? ": " + line(c.title) : ""}`);
    }
    if (info.best && info.best.name) {
      out.push("", `Car Doctor's best guess: ${line(info.best.name)}${info.best.sure ? ` (app's confidence: ${info.best.sure}%)` : ""}`);
      const others = (info.others || []).filter((o) => o && o.name);
      if (others.length) out.push(`Also possible: ${others.map((o) => `${line(o.name)}${o.sure ? ` (${o.sure}%)` : ""}`).join(", ")}`);
      if (info.best.check) out.push(`Suggested first check: ${line(info.best.check)}`);
      if (info.best.drive) out.push(`Can I drive it? ${line(info.best.drive)}`);
    }
    out.push("", "Questions for the shop:");
    SHOP_QUESTIONS.forEach((q, i) => out.push(`${i + 1}. ${q}`));
    out.push("", "These are guesses from a free app, not an inspection. Please confirm before replacing parts.");
    return out.join("\n");
  }

  const api = { mechanicNote, SHOP_QUESTIONS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CarDoctorShare = api;
})(typeof self !== "undefined" ? self : this);
