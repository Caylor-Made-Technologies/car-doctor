// "Show my mechanic" note (app/share.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const { mechanicNote, SHOP_QUESTIONS } = require("../../app/share.js");

test("a full note lists the vehicle, what was noticed, codes and guesses", () => {
  const text = mechanicNote({
    vehicle: { year: "2005", make: "Chevrolet", model: "Silverado 2500HD", engine: "6.0L V8", mileage: "185000" },
    said: ["Grinding noise", "  when I   brake "],
    codes: [{ code: "P0300", title: "Random misfire" }],
    best: { name: "Worn brake pads", sure: 92, drive: "Yes, but get it checked soon.", check: "Look at the pads through the wheel." },
    others: [{ name: "Warped rotors", sure: 6 }],
    date: "Dec 23, 2026",
  });
  assert.match(text, /^Car Doctor notes · Dec 23, 2026/);
  assert.match(text, /Vehicle: 2005 Chevrolet Silverado 2500HD, 6\.0L V8, 185,000 miles/);
  assert.match(text, /- when I brake\n/); // spaces tidied
  assert.match(text, /- P0300: Random misfire/);
  assert.match(text, /best guess: Worn brake pads \(app's confidence: 92%\)/);
  assert.match(text, /Also possible: Warped rotors \(6%\)/);
  assert.match(text, /Suggested first check: Look at the pads/);
  for (const q of SHOP_QUESTIONS) assert.ok(text.includes(q));
  assert.match(text, /not an inspection/);
});

test("missing pieces are left out, never printed as blanks", () => {
  const text = mechanicNote({ vehicle: {}, said: [], codes: [], best: { name: "Low tire pressure" }, others: [] });
  assert.doesNotMatch(text, /undefined|null|NaN|Vehicle:|What I noticed|Trouble codes|Also possible/);
  assert.match(text, /best guess: Low tire pressure\n/);
});
