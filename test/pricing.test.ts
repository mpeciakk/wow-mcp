import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatMoney } from "../src/format.ts";
import { bonusKey, craftProfits, describePrice, findHouse, itemName, positionValue, priceRows, rowFor, type PriceRow } from "../src/pricing.ts";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`fixtures/umbral/${name}`, import.meta.url), "utf8"));
const byId = priceRows(fixture("items.json"));
const BELT = "|cnIQ2:|Hitem:9827::::::::34:1489::1:1:12753::::::|h[Scaled Leather Belt of the Champion]|h|r";

test("house from realm and faction, case-insensitive (spec 3.2)", () => {
  assert.deepEqual(findHouse(fixture("houses.json"), "pve", "Alliance"), { set: "B", label: "PvE", faction: "alliance", house: 111 });
  assert.throws(() => findHouse(fixture("houses.json"), "Nowhere", "Horde"), {
    message: 'No auction house for realm "Nowhere" (Horde). Houses: PvP, PvE, Reserved, Roleplay, Roleplay PvP.',
  });
});

test("bkey comes from the bonus IDs of the link (D19)", () => {
  assert.equal(bonusKey(BELT), "12753");
  assert.equal(bonusKey("|cnIQ1:|Hitem:1729::::::::34:1489:::::::::|h[Gunnysack of the Night Watch]|h|r"), "");
  assert.equal(bonusKey("|Hitem:12029::::::::33:1489:::2:12720:99::::|h[x]|h"), "12720:99");
  assert.equal(rowFor(byId, 9827, BELT)?.sfx, "of the Champion");
  assert.equal(rowFor(byId, 9827, BELT.replace("12753", "12722")), undefined);
  assert.equal(rowFor(byId, 12360, "|Hitem:12360::::::::34:1489:::::::::|h[Arcanite Bar]|h")?.mkt, 276753);
});

test("by name or id: the unsuffixed row, else up to 10 variants by mkt (D24)", () => {
  assert.equal(
    describePrice(byId, 12360, "Arcanite Bar"),
    "- [Arcanite Bar](https://umbralmarket.com/forever/item/12360) [12360]: minp 26g, mkt 27g 67s 53c, med 29g 35s 79c, qty 312, chg24 -0.3%, sold/day 305.934",
  );
  assert.equal(
    describePrice(byId, 9827, "Scaled Leather Belt"),
    [
      "- [Scaled Leather Belt](https://umbralmarket.com/forever/item/9827) [9827]: no unsuffixed listing",
      "  - of the Monkey: mkt 1g 60s",
      "  - of the Champion: mkt 50s",
      "  - of the Eagle: mkt 15s",
    ].join("\n"),
  );
  const many = new Map([[1, Array.from({ length: 12 }, (_, i) => ({ id: 1, bkey: String(i), sfx: `of ${i}`, mkt: i * 100 }) as PriceRow)]]);
  const lines = describePrice(many, 1, "X").split("\n");
  assert.equal(lines.length, 12);
  assert.equal(lines[1], "  - of 11: mkt 11s");
  assert.equal(lines[11], "  - +2 more");
  assert.equal(describePrice(byId, 1, "Nothing"), "- [Nothing](https://umbralmarket.com/forever/item/1) [1]: no listings");
});

test("position value: AH = mkt x count unless bound, vendor = sell x count (spec 3.2, D20)", () => {
  const potion = positionValue(5, false, 30, 1200);
  assert.equal(formatMoney(potion.ah!), "60s");
  assert.equal(formatMoney(potion.vendor!), "1s 50c");
  assert.deepEqual(positionValue(5, true, 30, 1200), { ah: undefined, vendor: 150 });
  assert.deepEqual(positionValue(2, undefined, undefined, 1200), { ah: 2400, vendor: undefined });
  assert.deepEqual(positionValue(2, false, 30, undefined), { ah: undefined, vendor: 60 });
});

test("craft profit: sorted by profit, missing prices last, enchants skipped", () => {
  const results = craftProfits(fixture("recipes.json").recipes, byId, (id) => itemName(byId, id));
  assert.deepEqual(results, [
    { name: "Blackmouth Oil", product: 6370, qty: 1, missing: [], skill: "-/80/100", cost: 99 * 2 + 6, value: 270, profit: 270 - 204 },
    { name: "Lesser Mana Potion", product: 3385, qty: 1, missing: ["item 3820"], skill: "-/145/185" },
  ]);
});
