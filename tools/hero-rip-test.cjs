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
      const openDate = new Date("2026-12-09T00:00:00Z");
      await p.clock.setFixedTime(openDate);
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
          const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
          if(doc.querySelector('parsererror'))return false;
          const images=[...doc.querySelectorAll('image')];
          if(expected){
            const photo=images[0];
            return images.length===1 && /^data:image\/(webp|jpeg|png);base64,/.test(row.photo||'') &&
              (photo.getAttribute('href')||photo.getAttribute('xlink:href'))===row.photo;
          }
          const labels=[...doc.querySelectorAll('text')].map(el=>el.textContent.trim());
          return !row.photo && !images.length && !/Photograph unavailable|data:image\/(webp|jpeg|png)/i.test(svg) &&
            labels.some(t=>t.replace(/\s+/g,'').toUpperCase()==='BCSPCAAPPEAL') && labels.includes(String(row.id));
        });
      },privateMode), 'Each case must use its intended private photo or public appeal ID');
      const catalog = await p.evaluate(() => JSON.parse(document.querySelector("#story-data").textContent).rows.map(row => String(row.id)));
      assert(catalog.length > 5 && new Set(catalog).size === catalog.length, "Need a larger catalog of distinct cases");
      const draw = async () => {
        const ids = await p.evaluate(() => window.pawGetPackDraw().map(String));
        assert.equal(ids.length, 5);
        assert.equal(new Set(ids).size, 5, "No duplicate case within a draw");
        assert(ids.every(id => catalog.includes(id)));
        return ids;
      };
      const tally = async n => assert.equal((await p.locator("#tally").textContent()).trim(), n + " of " + catalog.length);
      const verifyFace = async (ids, i) => {
        const face = p.locator(`.active-card[data-card="${i}"]`);
        await face.waitFor();
        assert.equal(await face.getAttribute("data-case"), ids[i]);
        assert(await face.evaluate((el,id) => {
          const rows=JSON.parse(document.querySelector("#story-data").textContent).rows;
          const index=rows.findIndex(row=>String(row.id)===id);
          return String(window.pawCurrentStory()?.id)===id && index>=0 &&
            el.querySelector(".face img").src===window.pawPrint(rows[index],index);
        },ids[i]), "The print and story must match the drawn case at its permanent catalog number");
      };
      const tile = id => `#grid button[data-case="${id}"]`;
      await tally(0);
      const summary = () => p.evaluate(() => {
        const {points,cardCount}=window.pawCampaign.getSummary();
        return {points,cardCount,sealed:window.pawShop.remaining(),owned:document.querySelector("#tally").textContent};
      });
      const staged = async () => {
        await p.waitForURL(/#rip$/);
        await p.locator("#action:enabled").waitFor();
        assert(await p.locator("#action").evaluate(el=>document.activeElement===el), "Opening action needs initial focus");
        assert(!await p.locator(".active-card").isVisible(), "Staging must leave the pack sealed");
        if (!reduced) await p.waitForFunction(() => !!window.pawRip3d?.getSeamBounds());
        else assert(await p.locator("#pack .seal").isVisible());
      };
      // The confirmation should stage the first pack, still sealed.
      await click("#purchase-packs button[type=submit]");
      await click("#place-order");
      await staged();
      assert.equal(await count(), 1);
      const c = await p.context().newCDPSession(p), m = p.mouse;
      const down = async (x2, y2) => {
        if (mobile) return c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x2, y: y2 }] });
        await m.move(x2, y2);
        await m.down();
      };
      const move = async (x2, y2) => mobile ? c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x2, y: y2 }] }) : m.move(x2, y2, { steps: 4 });
      const up = async (cancel = false) => mobile ? c.send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] }) : m.up();
      let bounds = () => p.evaluate(() => window.pawRip3d?.getSeamBounds() || document.querySelector("#pack .seal").getBoundingClientRect().toJSON());
      let r;
      const grab = async () => {
        r = await bounds();
        let x2 = r.right - 18, y2 = (r.top + r.bottom) / 2;
        await down(x2, y2);
        return [x2, y2];
      };
      // Launch practice through the shop while an actual paid pack is held.
      // Use the closed campaign when practice is only offered after the event.
      await p.goBack();
      await p.locator("#shop-view").waitFor();
      if (!await p.locator("#shop-practice").isVisible()) {
        await p.clock.setFixedTime(new Date("2027-01-18T20:00:00Z"));
        await p.reload();
      }
      await p.locator("#shop-practice").waitFor();
      const beforePractice = await summary();
      assert.equal(beforePractice.sealed, 1);
      await click("#shop-practice");
      await staged();
      assert.deepEqual(await summary(), beforePractice);
      await snap("practice-sealed", 350);
      if (reduced) {
        // No programmatic focus here. Enter must work immediately on arrival.
        await p.keyboard.press("Enter");
      } else {
        const [x,y]=await grab();
        await move(x-(r.right-r.left)*.70,y-5);
        await up();
      }
      await p.locator('.active-card[data-card="0"]').waitFor();
      const practiceDraw = await draw();
      // Independent draws can overlap, including a chance identical ordering.
      // Test membership and isolation without probabilistic equality assertions.
      for (let i=0;i<5;i++) {
        if (i) await click("#action");
        await verifyFace(practiceDraw,i);
        assert.deepEqual(await summary(), beforePractice, "Practice must preserve inventory, collection and score");
      }
      // Reload the local app to discard the unsaved practice session, then
      // explicitly choose the still-sealed paid pack from the real rail.
      await p.clock.setFixedTime(openDate);
      await p.reload();
      await click("#rail-items button");
      await staged();
      const beforePaid = await summary();
      assert.deepEqual(beforePaid, beforePractice);
      await snap("sealed", 900);
      r = await bounds();
      assert(r.left > 0 && r.right < width);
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
      const paidDraw = await draw();
      await verifyFace(paidDraw,0);
      await tally(1);
      // Capture locally. No OS share sheet, clipboard or external recipient.
      assert(await p.evaluate(async expectedId=>{
        const original=Object.getOwnPropertyDescriptor(navigator,'share');
        let payload;
        Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{payload=data;}});
        try{
          await window.pawCampaign.share();
          const row=window.pawCurrentStory(),url=new URL(payload.url);
          return String(row.id)===expectedId && payload.title.includes(row.name) &&
            (url.href===row.url||url.searchParams.get('pet')===expectedId);
        }finally{
          if(original)Object.defineProperty(navigator,'share',original);
          else delete navigator.share;
        }
      },paidDraw[0]),"Profile sharing must select the current appeal");
      const front = await src(".active-card .face img");
      assert(front && front === await src("#detail .printed img"));
      assert.equal(await count(), 0);
      const scored = await summary();
      assert.equal(scored.cardCount, beforePaid.cardCount + 1);
      assert(scored.points > beforePaid.points, "An owned pack must score its first discovery");
      assert.equal(await p.evaluate(()=>document.activeElement.id), "close", "Inspector should initially focus its close button");
      assert(await p.locator("#detail").evaluate(async el => {
        const row=JSON.parse(document.querySelector("#story-data").textContent).rows.find(r=>String(r.id)===document.querySelector(".active-card").dataset.case);
        const image=el.querySelector(".printed img");
        await image.decode();
        return image.complete && image.naturalWidth>0 &&
          [...el.querySelectorAll("a")].some(a=>a.href===row.url);
      }), "The first inspection needs a decoded print and the matching source appeal");
      await snap("inspect");
      await click("#inspect-flip");
      await snap("inspectback", 450);
      await p.keyboard.press("Escape");
      await inspect.waitFor({ state: "hidden" });
      await snap("first");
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
      await verifyFace(paidDraw,1);
      await tally(2);
      const prints = [front, await src(".active-card .face img")];
      const progress = await summary();
      await p.reload();
      await verifyFace(paidDraw,1);
      assert.deepEqual(await draw(),paidDraw,"Reload must preserve all five IDs in the same order");
      assert.equal(await src(".active-card .face img"),prints[1]);
      assert.deepEqual(await summary(),progress,"Resuming cannot spend or score again");
      if (!reduced) await p.locator("[data-rip3d=ready] canvas").waitFor();
      for (let i = 2; i <= 4; i++) {
        // Exercise the accessible alternate even if its visual styling changes.
        await p.locator("#action").focus();
        await p.keyboard.press("Enter");
        await frontAt(i).waitFor();
        if (i < 4) {
          await verifyFace(paidDraw,i);
          await tally(i+1);
          prints.push(await src(".active-card .face img"));
        }
      }
      // Inspect immediately, before screenshots can consume the fifth-card
      // dwell on software WebGL. Keep the modal open longer than that dwell.
      await activate(frontAt(4));
      await inspect.waitFor();
      await verifyFace(paidDraw,4);
      await tally(5);
      prints.push(await src(".active-card .face img"));
      assert.equal(await src("#detail .printed img"), prints[4]);
      await snap("fifth-inspect");
      await wait(4900);
      assert(await inspect.isVisible(), "The fifth card must stay open while inspected");
      assert(!await recap.isVisible(), "Inspection must pause automatic recap");
      // Measure in the page to exclude screenshot and test-driver latency.
      await p.evaluate(() => {
        const dialog=document.querySelector("#inspect"), recap=document.querySelector("#recap");
        dialog.addEventListener("close",()=>{
          const start=performance.now();
          const watch=new MutationObserver(()=>{
            if(recap.hidden)return;
            window.recapDelay=performance.now()-start;
            watch.disconnect();
          });
          watch.observe(recap,{attributes:true,attributeFilter:["hidden"]});
        },{once:true});
      });
      await closeOutside();
      // Closing inspection restarts the dwell. It must not skip straight to
      // the recap or require a sixth action. Capture the fifth face in that gap.
      assert(!await p.locator("#action").isVisible());
      assert(await frontAt(4).isVisible());
      await snap("fifth", 350);
      await recap.waitFor({ timeout: 15000 });
      assert(await p.evaluate(()=>window.recapDelay>=4400), "Closing inspection must restart the full 4.5-second dwell");
      assert.equal(new Set(prints).size, 5);
      const unlocked = p.locator("#grid button[data-case][data-card]");
      assert.deepEqual(await unlocked.evaluateAll(nodes=>nodes.map(el=>el.dataset.case)),paidDraw,"Recap follows draw order");
      for (const [i,id] of paidDraw.entries()) {
        assert.equal(await p.locator(tile(id)).getAttribute("data-card"),String(i));
        assert.equal(await src(tile(id)+" img"),prints[i]);
      }
      await snap("recap");
      await activate(p.locator(tile(paidDraw[2])));
      await inspect.waitFor();
      assert.equal(await src("#detail .printed img"), prints[2]);
      await p.keyboard.press("Escape");
      await inspect.waitFor({ state: "hidden" });
      assert(await recap.isVisible());
      await p.goto("https://pawprints.test/?release=full-bleed#collection");
      await snap("collection");
      await tally(5);
      assert.equal(await unlocked.count(),5);
      assert.equal(await p.locator("#grid .locked-print").count(),catalog.length-5);
      assert.equal(await p.locator("#grid .locked-print:is([data-case],[data-card])").count(),0);
      for (const [i,id] of paidDraw.entries()) {
        assert.equal(await p.locator(tile(id)).getAttribute("data-card"),String(catalog.indexOf(id)));
        assert.equal(await src(tile(id)+" img"),prints[i]);
      }
      await activate(p.locator(tile(paidDraw[4])));
      await inspect.waitFor();
      assert.equal(await src("#detail .printed img"), prints[4]);
      await click("#close");
      await inspect.waitFor({ state: "hidden" });
      if(reduced){
        // Make a repeated case deterministic without constraining production
        // randomness. Only this disposable browser receives a known second draw.
        const previous=await summary();
        await p.goto("https://pawprints.test/?release=full-bleed#shop");
        await click("#purchase-packs button[type=submit]");
        await click("#place-order");
        await staged();
        await p.evaluate(ids=>{
          const key="pawprints-demo-packs-v1", state=JSON.parse(localStorage.getItem(key));
          state.inventory.find(item=>item.id===state.staged).caseIds=ids;
          localStorage.setItem(key,JSON.stringify(state));
        },paidDraw);
        await p.reload();
        await click("#action");
        await verifyFace(paidDraw,0);
        await p.reload();
        await verifyFace(paidDraw,0);
        const repeated=await summary();
        assert.equal(repeated.points,previous.points);
        assert.equal(repeated.cardCount,previous.cardCount);
        await tally(5);
        await p.goto("https://pawprints.test/?release=full-bleed#collection");
        assert.equal(await p.locator(tile(paidDraw[0])).count(),1);
        assert.equal(await p.locator(tile(paidDraw[0])).locator("..").innerText(),"2 copies");
      }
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
