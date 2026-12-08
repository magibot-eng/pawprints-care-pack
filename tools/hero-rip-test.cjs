// Run from the built checkout. Set PAW_PLAYWRIGHT and PAW_CHROMIUM if needed.
// Optional arguments select desktop, mobile, or fallback. Only local build files are served.
const { chromium } = require(process.env.PAW_PLAYWRIGHT || "playwright"), assert = require("node:assert/strict"), path = require("path");
const evidence = require("fs").mkdtempSync(path.join(require("os").tmpdir(), "paw-rip-"));
console.log("Screenshots", evidence);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.PAW_CHROMIUM || void 0, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  try {
    await Promise.all((process.argv.length > 2 ? process.argv.slice(2) : ["desktop", "mobile", "fallback"]).map(async (mode) => {
      const reduced = mode === "fallback", width = mode === "desktop" ? 1366 : 390, height = width === 390 ? 844 : 768, mobile = width === 390;
      const p = await b.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion: reduced ? "reduce" : "no-preference" });
      p.setDefaultTimeout(35e3);
      let errors = [];
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.log(mode, e.message);
      });
      await p.route("**/*", (r2) => {
        const u = new URL(r2.request().url());
        if (u.host !== "pawprints.test" || r2.request().method() !== "GET") return r2.abort();
        return r2.fulfill({ path: path.resolve("dist", u.pathname === "/" ? "index.html" : u.pathname.slice(1)) });
      });
      await p.clock.setFixedTime(/* @__PURE__ */ new Date("2026-12-09T00:00:00Z"));
      await p.goto("https://pawprints.test/?release=full-bleed");
      let click = (s) => p.locator(s).first().click(), wait = (n) => p.waitForTimeout(n), snap = async (n, t = 150) => {
        await wait(t);
        await p.screenshot({ path: path.join(evidence, mode + "-" + n + ".png") });
      }, count = () => p.evaluate(() => window.pawShop.remaining());
      for (let s of ["#purchase-packs button[type=submit]", "#place-order", "#order-tray-link", ".tray-pack"]) await click(s);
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
      await p.waitForSelector(".active-card");
      await p.waitForFunction(() => !document.querySelector("#deck").inert);
      await snap("figaro", 450);
      assert.equal(await count(), 0);
      let src = (s) => p.locator(s).first().getAttribute("src"), front = await src(".active-card .face img");
      await click("#flip");
      await snap("back", 550);
      await click("#flip");
      await wait(480);
      await click(".active-card");
      assert.equal(await src("#detail .printed img"), front);
      await snap("inspect");
      await click("#inspect-flip");
      await snap("inspectback", 450);
      await p.keyboard.press("Escape");
      await wait(250);
      let a = await p.locator(".active-card").boundingBox(), cue = await p.locator(".pull-cue").boundingBox(), x = a.x + a.width / 2, y = mobile ? cue.y + cue.height / 2 : a.y + a.height * 0.35;
      await down(x, y);
      await move(x, y + a.height * 0.25);
      await snap("peek");
      await up();
      await p.waitForSelector('.active-card[data-card="1"]');
      for (let i = 2; i < 5; i++) {
        await click(i === 2 ? ".pull-cue" : "#action");
        await p.waitForSelector('.active-card[data-card="' + i + '"]');
      }
      await snap("foil", 450);
      await click("#action");
      await snap("recap");
      assert.equal(await src("#grid .printed img"), front);
      await p.goto("https://pawprints.test/?release=full-bleed#collection");
      await snap("collection");
      assert.equal(await src("#grid .printed img"), front);
      assert.equal(await p.locator("#grid .printed").count(), 5);
      await click('#grid [data-card="4"]');
      await snap("foilinspect");
      await click("#back");
      assert.deepEqual(errors, []);
      console.log(mode, "PASS");
    }));
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
