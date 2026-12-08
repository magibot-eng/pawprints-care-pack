// Run from the built checkout. Set PAW_PLAYWRIGHT and PAW_CHROMIUM if needed.
// Public: npm run build && node tools/hero-rip-test.cjs
// Private, local only: node tools/build.mjs --private-photos && PAW_PRIVATE=1 node tools/hero-rip-test.cjs
// Optional arguments select desktop, mobile, or fallback. Screenshots from private
// runs contain private artwork and must stay local, outside the public build.
const { chromium } = require(process.env.PAW_PLAYWRIGHT || "playwright"), assert = require("node:assert/strict"), path = require("path");
const privateMode = process.env.PAW_PRIVATE === "1";
const root = path.resolve(privateMode ? "private-review" : "dist");
const evidence = require("fs").mkdtempSync(path.join(require("os").tmpdir(), privateMode ? "paw-private-rip-" : "paw-rip-"));
console.log("Screenshots", evidence);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.PAW_CHROMIUM || void 0, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  try {
    // Each browser must get a foreground paint before the timed fifth reveal.
    // Parallel software WebGL tabs can starve the mobile tap for several seconds.
    for (const mode of (process.argv.length > 2 ? process.argv.slice(2) : ["desktop", "mobile", "fallback"])) {
      const reduced = mode === "fallback", width = mode === "desktop" ? 1366 : 390, height = width === 390 ? 844 : 768, mobile = width === 390;
      const p = await b.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion: reduced ? "reduce" : "no-preference" });
      p.setDefaultTimeout(60e3);
      let errors = [];
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.log(mode, e.message);
      });
      await p.route("**/*", (r2) => {
        const u = new URL(r2.request().url());
        if (u.host !== "pawprints.test" || r2.request().method() !== "GET") return r2.abort();
        const file = path.resolve(root, u.pathname === "/" ? "index.html" : u.pathname.slice(1));
        if (!file.startsWith(root + path.sep)) return r2.abort();
        return r2.fulfill({ path: file });
      });
      await p.clock.setFixedTime(new Date("2026-12-09T00:00:00Z"));
      await p.goto("https://pawprints.test/?release=full-bleed");
      let click = (s) => p.locator(s).first().click(), wait = (n) => p.waitForTimeout(n), snap = async (n, t = 150) => {
        await wait(t);
        await p.screenshot({ path: path.join(evidence, mode + "-" + n + ".png") });
      }, count = () => p.evaluate(() => window.pawShop.remaining());
      assert.equal(await p.evaluate(() => JSON.parse(document.querySelector("#story-data").textContent).photoMode), privateMode);
      // Check the actual print, not just the source row. Return booleans only
      // so a failed assertion cannot include the private photograph.
      assert(await p.evaluate(expected=>{
        const rows=JSON.parse(document.querySelector('#story-data').textContent).rows;
        return rows.every((row,i)=>{
          const svg=decodeURIComponent(window.pawPrint(row,i).split(',').slice(1).join(','));
          return expected
            ? !!row.photo && svg.includes('<image ') && svg.includes(row.photo)
            : !row.photo && !svg.includes('<image ') && !svg.includes('Photograph unavailable') &&
              svg.includes('BC SPCA APPEAL') && svg.includes('>'+row.id+'</text>');
        });
      },privateMode), 'Each case must use its intended private photo or public appeal ID');
      // The confirmation should stage the first pack, still sealed.
      await click("#purchase-packs button[type=submit]");
      await click("#place-order");
      await p.waitForURL(/#rip$/);
      await p.locator("#rip-view").waitFor();
      assert.equal(await count(), 1);
      if (!reduced) await p.waitForFunction(() => !!window.pawRip3d?.getSeamBounds());
      await snap("sealed", 900);
      const c = await p.context().newCDPSession(p), m = p.mouse;
      const down = async (x2, y2) => {
        if (mobile) return c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x2, y: y2 }] });
        await m.move(x2, y2);
        await m.down();
      };
      const move = async (x2, y2) => mobile ? c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x2, y: y2 }] }) : m.move(x2, y2, { steps: 4 });
      const up = async (cancel = false) => mobile ? c.send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] }) : m.up();
      let bounds = () => p.evaluate(() => window.pawRip3d?.getSeamBounds() || document.querySelector("#pack .seal").getBoundingClientRect().toJSON());
      let r = await bounds();
      console.log(mode, r);
      assert(r.left > 0 && r.right < width);
      const grab = async () => {
        r = await bounds();
        let x2 = r.right - 18, y2 = (r.top + r.bottom) / 2;
        await down(x2, y2);
        return [x2, y2];
      };
      for (let [dx, dy, reverse] of [[0, 95], [-23, 0], [42, 0], [-175, 0, true]]) {
        let [x2, y2] = await grab();
        await move(x2 + dx, y2 + dy);
        if (reverse) await move(x2 - 10, y2);
        await up();
        await wait(260);
        assert.equal(await count(), 1);
      }
      if (mobile) {
        let [x2, y2] = await grab();
        await move(x2 - 192, y2);
        await up(true);
        await wait(300);
        assert.equal(await count(), 1);
      }
      if (reduced) {
        await p.locator("#action").focus();
        await p.keyboard.press("Enter");
      } else {
        let [x2, y2] = await grab(), w = r.right - r.left;
        await move(x2 - w * 0.37, y2 - 5);
        await snap("half");
        await move(x2 - w * 0.68, y2 - 7);
        await snap("release");
        await up();
      }
      const frontAt = i => p.locator(`.active-card[data-card="${i}"]`);
      // Compare fingerprints so assertion failures never dump private image bytes.
      const src = async s => {
        const url = await p.locator(s).first().getAttribute("src");
        assert(url, "Missing print on " + s);
        return require("node:crypto").createHash("sha256").update(url).digest("hex");
      };
      const inspect = p.locator("#inspect[open]");
      const recap = p.locator("#recap");
      const activate = async locator => mobile ? locator.tap() : locator.click();
      const closeOutside = async () => {
        const box = await inspect.boundingBox();
        assert(box.x > 1, "An outside margin must remain available for dismissal");
        const x = Math.max(1, Math.floor(box.x / 2)), y = height / 2;
        if (mobile) await p.touchscreen.tap(x, y);
        else await m.click(x, y);
        await inspect.waitFor({ state: "hidden" });
      };

      // The first deliberate tap on a playable front must inspect it. Do not
      // pre-flip, wait out an input suppression timer or retry a missed tap.
      await frontAt(0).waitFor();
      await activate(frontAt(0));
      await inspect.waitFor();
      const front = await src(".active-card .face img");
      assert(front && front === await src("#detail .printed img"));
      assert.equal(await count(), 0);
      await snap("inspect");
      await click("#inspect-flip");
      await snap("inspectback", 450);
      await p.keyboard.press("Escape");
      await inspect.waitFor({ state: "hidden" });
      await snap("figaro");
      await activate(frontAt(0));
      await inspect.waitFor();
      await closeOutside();
      await click("#flip");
      assert(await frontAt(0).evaluate(el => el.classList.contains("flipped")));
      await snap("back", 550);
      await click("#flip");
      await wait(480);

      // Both gestures begin on the print itself. The short peek must visibly
      // move the card, then restore the same front without inspecting it.
      const peek = async (fraction, capture) => {
        const a = await frontAt(0).boundingBox();
        const x = a.x + a.width / 2, y = a.y + a.height * .32;
        await down(x, y);
        await move(x, y + a.height * fraction);
        await p.waitForFunction(() => document.querySelector("#deck").classList.contains("dragging"));
        if (capture) await snap("peek");
        await up();
      };
      await peek(.10, false);
      await wait(400);
      assert(await frontAt(0).isVisible());
      assert(!await inspect.isVisible());
      assert.equal(await src(".active-card .face img"), front);
      assert(await p.locator("#deck").evaluate(el => !el.classList.contains("dragging") && !parseFloat(el.style.getPropertyValue("--pull"))));
      await peek(.48, true);
      await frontAt(1).waitFor();
      assert(!await inspect.isVisible());
      const prints = [front, await src(".active-card .face img")];
      for (let i = 2; i <= 4; i++) {
        // Exercise the accessible alternate even if its visual styling changes.
        await p.locator("#action").focus();
        await p.keyboard.press("Enter");
        await frontAt(i).waitFor();
        if (i < 4) prints.push(await src(".active-card .face img"));
      }
      // Inspect immediately, before screenshots can consume the fifth-card
      // dwell on software WebGL. Keep the modal open longer than that dwell.
      await activate(frontAt(4));
      await inspect.waitFor();
      prints.push(await src(".active-card .face img"));
      assert.equal(await src("#detail .printed img"), prints[4]);
      await snap("foilinspect");
      await wait(3100);
      assert(await inspect.isVisible(), "The fifth card must stay open while inspected");
      assert(!await recap.isVisible(), "Inspection must pause automatic recap");
      await closeOutside();
      // Closing inspection restarts the dwell. It must not skip straight to
      // the recap or require a sixth action. Capture the fifth face in that gap.
      assert(!await p.locator("#action").isVisible());
      assert(await frontAt(4).isVisible());
      await snap("foil", 350);
      await recap.waitFor({ timeout: 7500 });
      assert.equal(new Set(prints).size, 5);
      assert.equal(await p.locator("#grid .printed").count(), 5);
      for (let i = 0; i < prints.length; i++) {
        assert.equal(await src(`#grid [data-card="${i}"] img`), prints[i]);
      }
      await snap("recap");
      await activate(p.locator('#grid [data-card="2"]'));
      await inspect.waitFor();
      assert.equal(await src("#detail .printed img"), prints[2]);
      await p.keyboard.press("Escape");
      await inspect.waitFor({ state: "hidden" });
      assert(await recap.isVisible());
      await p.goto("https://pawprints.test/?release=full-bleed#collection");
      await snap("collection");
      assert.equal(await src("#grid .printed img"), front);
      assert.equal(await p.locator("#grid .printed").count(), 5);
      await activate(p.locator('#grid [data-card="4"]'));
      await inspect.waitFor();
      assert.equal(await src("#detail .printed img"), prints[4]);
      await click("#back");
      await inspect.waitFor({ state: "hidden" });
      assert.deepEqual(errors, []);
      await p.close();
      console.log(mode, "PASS");
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
