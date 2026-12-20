/* Browser tests: npm install && npx playwright install chromium && npm test
   Usage: node tests/run.cjs [part of a test name]   CHROME=/path/to/chrome uses your own browser
   SHOTS=folder also saves screenshots. Loads Bootstrap and Boxicons from jsDelivr. */
'use strict';
const { chromium } = require('playwright');
const http = require('http'),
  fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
const shot = async (p, name) => {
  if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, name) });
};

(async () => {
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const B = `http://127.0.0.1:${server.address().port}/`;
  const card = (t) =>
    `<div class="col-lg-4 col-md-6 mb-4"><div class="h-100 p-4 card${t}" style="border:1px solid #c7d2fe;border-radius:12px;background:#fff"><p style="line-height:1"><i class="bx bxs-graduation" style="font-size:40px;color:#4f46e5">&nbsp;</i></p><h4 style="color:#312e81;font-size:20px">Card ${t}</h4><p>Some text of card ${t}.</p><ul><li>One</li><li>Two</li></ul></div></div>`;
  const html = `<h2 id="h">Main heading</h2><p id="p1">First paragraph with <a id="lk" href="https://old.example/">old link</a> and a long sentence so that the text has enough length to wrap around a floating picture, which needs several lines of words to look right on the screen of a desktop computer.</p>
<div class="row" id="row1"><div class="col-md-6" id="c1"><p><img id="im1" src="${B}assets/photo-1.svg" alt="one" style="width:100%;border-radius:12px"></p></div><div class="col-md-6" id="c2"><h3>Side</h3><p id="p2">Side text with words to fill up the column and to make it longer than a single line of text in this place.</p></div></div>
<div class="row">${card('A')}${card('B')}</div>
<p><img id="im2" src="${B}assets/photo-2.svg" alt="two" style="width:40%" class="hk-img-center"></p>
<table class="table table-bordered" id="tb"><tbody><tr><td id="td1">a1</td><td>b1</td></tr><tr><td>a2</td><td>b2</td></tr></tbody></table><p id="last">Last paragraph.</p>`;
  const page = `<!DOCTYPE html><meta charset="utf-8"><body style="margin:0;padding:170px 20px 20px"><textarea id="ed">${html.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</textarea>
<script src="/vendor/tinymce/tinymce.min.js"></script><script src="/src/hoverkit.js"></script>
<script>HoverKit.init('#ed', { height: location.hash ? 700 : 1900, tinymce: { toolbar_sticky: true, toolbar_sticky_offset: 145 } }).then(list => { window.ed = list[0]; window.ok = 1; })</script>`;
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  let fail = 0;
  const ck = (n, v, x) => {
    if (!v) fail++;
    console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : (x ?? ''));
  };
  const run = async (name, fn) => {
    const p = await b.newPage({ viewport: { width: 1400, height: name.includes('scroll') ? 1000 : 2250 } });
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => m.type() === 'error' && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    await p.route('**/__test.html*', (r) => r.fulfill({ contentType: 'text/html', body: page }));
    try {
      await p.goto(B + '__test.html' + (name.includes('scroll') ? '#s' : ''));
      await p.waitForFunction(() => window.ok, null, { timeout: 60000 });
      const f = p.frames().find((x) => x !== p.mainFrame());
      await f.waitForFunction(() => [...document.images].every((i) => i.complete));
      const get = () => p.evaluate(() => ed.getContent());
      const at = async (sel, fx = 0.5, fy = 0.5) => {
        const l = f.locator(sel).first();
        await l.scrollIntoViewIfNeeded();
        const r = await l.boundingBox();
        return [r.x + r.width * fx, r.y + r.height * fy];
      };
      const hover = async (...a) => {
        const [x, y] = await at(...a);
        await p.mouse.move(x - 3, y - 2);
        await p.mouse.move(x, y);
        await p.waitForTimeout(300);
      };
      const bar = (i) => p.locator('.hk-bar').nth(i);
      const click = async (i, t) => {
        const c = bar(i);
        if (/hk-chip/.test(await c.getAttribute('class'))) {
          const r = await c.boundingBox();
          await p.mouse.move(r.x + r.width - 6, r.y + r.height / 2, { steps: 6 });
          await p.waitForTimeout(200);
        }
        await c.getByRole('button', { name: t }).first().click({ timeout: 4000 });
      };
      const drag = async (s, d, fx, fy, file) => {
        const [x, y] = await at(s, 0.5, 0.4);
        let [u, v] = await at(d, fx, fy);
        const [x2, y2] = await at(s, 0.5, 0.4);
        [u, v] = (() => [u, v])();
        const r = await f.locator(d).first().boundingBox();
        u = r.x + r.width * fx;
        v = r.y + r.height * fy;
        await p.mouse.move(x2, y2);
        await p.mouse.down();
        await p.mouse.move(x2 + 10, y2 + 10, { steps: 3 });
        await p.mouse.move(u, v, { steps: 8 });
        await p.waitForTimeout(60);
        if (file) await shot(p, file);
        await p.mouse.up();
        await p.waitForTimeout(150);
      };
      await fn({ p, f, get, hover, bar, click, drag, at });
      const g = await get();
      ck(name + ': nothing extra saved', !/hk-(?!img-)|data-mce|bogus/.test(g));
    } catch (e) {
      ck(name, false, e.message.slice(0, 300));
    }
    ck(name + ': no js errors', !errs.length, errs);
    await p.close();
  };
  const grip = async (p, f, i, d, fx, fy, file) => {
    const g = await p.locator('.hk-bar').nth(i).locator('b').boundingBox();
    const x = g.x + g.width / 2,
      y = g.y + g.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + 12, y + 12, { steps: 3 });
    const r = await f.locator(d).first().boundingBox();
    await p.mouse.move(r.x + r.width * fx, r.y + r.height * fy, { steps: 8 });
    await p.waitForTimeout(80);
    if (file) await shot(p, file);
    await p.mouse.up();
    await p.waitForTimeout(200);
  };
  const spans = (f) =>
    f.evaluate(() =>
      [...document.querySelectorAll('.row')]
        .map((r) => [...r.children].map((c) => (c.className.match(/col-(?:md|lg)-(\d+)/) || [])[1]).join('-'))
        .join('|'),
    );
  const jobs = [
    [
      'icons: Bootstrap Icons',
      async ({ p, f, hover, click }) => {
        await p.evaluate(() => {
          HoverKit.defaults.iconCss.push('https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css');
        });
        await p.evaluate(() => ed.remove());
        await p.evaluate(async () => {
          window.ed = (await HoverKit.init('#ed', { height: 1900 }))[0];
        });
        const f2 = p.frames().find((x) => x !== p.mainFrame());
        const l = f2.locator('.cardA i');
        await l.waitFor();
        const r = await l.boundingBox();
        await p.mouse.move(r.x + 8, r.y + 8);
        await p.mouse.move(r.x + 12, r.y + 12);
        await p.locator('.hk-bar').nth(0).getByRole('button', { name: 'Change icon, color' }).click();
        await p.waitForFunction(() => document.querySelectorAll('.hk-grid button').length > 100);
        await p.locator('.hk-panel input[type=search]').fill('bi-airplane');
        await p.locator('.hk-grid button').first().click();
        ck('bi icon', /class="bi bi-airplane/.test(await p.evaluate(() => ed.getContent())));
      },
    ],
    [
      'mobile image + upload',
      async ({ p, f, hover, click, get }) => {
        await p.route('**/up', (r) => r.fulfill({ contentType: 'application/json', body: '{"url":"/assets/photo-3.svg"}' }));
        await p.evaluate(() => {
          ed.options.set('hoverkit', { uploadUrl: '/up', uploadFields: { token: 'x' } });
        });
        await hover('#im1');
        const file = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgo=', 'base64') };
        let [c] = await Promise.all([p.waitForEvent('filechooser'), click(0, 'Another picture for phones')]);
        await c.setFiles(file);
        await p.waitForFunction(() => /data-mobile-src="\/assets\/photo-3/.test(ed.getContent()));
        ck('mobile image saved', true);
        await hover('#h', 0.05);
        await hover('#im1');
        await click(0, 'Another picture for phones');
        await p.locator('.hk-panel .hk-preview').waitFor();
        await p.getByRole('button', { name: 'Show the desktop picture' }).click();
        ck('mobile image removed', !/data-mobile-src/.test(await get()));
        await hover('#h', 0.05);
        await hover('#im1');
        [c] = await Promise.all([p.waitForEvent('filechooser'), click(0, 'Choose another picture')]);
        await c.setFiles(file);
        await p.waitForFunction(() => /src="\/assets\/photo-3/.test(ed.getContent()));
        ck('replaced', true);
        await hover('#h', 0.05);
        await hover('#im1');
        [c] = await Promise.all([p.waitForEvent('filechooser'), click(0, 'Choose another picture')]);
        await c.setFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
        await p.locator('.tox-notification--error').waitFor();
        ck('wrong file type refused', true);
      },
    ],
    [
      'near its element',
      async ({ p, f, hover, bar }) => {
        await hover('#p1', 0.5);
        await hover('#c2 h3', 0.1);
        const r = await f.locator('#c2 h3').boundingBox(),
          b = await bar(0).boundingBox();
        ck('heading bar beside heading', Math.abs(b.x - r.x) < 5 && Math.abs(b.y + b.height - r.y) < 12, [b, r]);
        await hover('#p2');
        await hover('.cardB h4', 0.1);
        const q = await f.locator('.cardB h4').boundingBox(),
          c = await bar(0).boundingBox();
        ck('again', Math.abs(c.x - q.x) < 5, [c.x, q.x]);
      },
    ],
    [
      'resize image',
      async ({ p, f, at, bar, hover }) => {
        const [x, y] = await at('#im1', 0.5, 0.5);
        await p.mouse.move(x, y);
        await p.waitForTimeout(400);
        await p.mouse.click(x, y);
        await p.waitForTimeout(300);
        const r = await f.locator('#im1').boundingBox();
        for (const [a, b] of [
          [r.x + r.width - 2, r.y + 2],
          [r.x + 3, r.y + 3],
          [r.x + r.width / 2, r.y + 10],
        ]) {
          await p.mouse.move(a, b, { steps: 5 });
          await p.waitForTimeout(350);
          ck(
            'no bars on selected image',
            !(await bar(0).isVisible()) && !(await bar(1).isVisible()) && !(await bar(2).isVisible()),
          );
        }
        await shot(p, 'r_img.png');
        const h = await f.locator('#mceResizeHandlese').boundingBox();
        await p.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
        await p.mouse.down();
        await p.mouse.move(h.x - 200, h.y - 200, { steps: 8 });
        await p.mouse.up();
        await p.waitForTimeout(200);
        const w = await f.evaluate(() => document.querySelector('#im1').style.width);
        ck('resized', parseInt(w) < 85 && /%/.test(w), w);
        const t = await f.locator('#mceResizeHandlene').boundingBox();
        await p.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
        await p.mouse.down();
        await p.mouse.move(t.x - 90, t.y + 90, { steps: 8 });
        await p.mouse.up();
        const w2 = await f.evaluate(() => document.querySelector('#im1').style.width);
        ck('top corner resizes', parseInt(w2) < parseInt(w), w2);
        await hover('#h', 0.05);
        ck('bars elsewhere still work', await bar(0).isVisible());
        await shot(p, 'r_first.png');
      },
    ],
    [
      'col sections',
      async ({ p, f, hover, click, bar }) => {
        const order = () =>
          f.evaluate(() =>
            [...document.body.children].map((e) => e.id || (e.querySelector('[id^=im2]') ? 'im2' : e.className)).join(','),
          );
        await hover('.cardA h4', 0.1);
        await shot(p, 'c_sec.png');
        await click(2, 'Move up');
        ck('cards row above row1', (await order()).startsWith('h,p1,row,row1,'), await order());
        await click(2, 'Move up');
        ck('again up, bar stayed', (await order()).startsWith('h,row,p1,row1,'), await order());
        await click(2, 'Move down');
        ck('down', (await order()).startsWith('h,p1,row,row1,'), await order());
        await hover('#h', 0.05);
        await click(0, 'Move down');
        ck('heading down', (await order()).startsWith('p1,h,row'), await order());
      },
    ],
    [
      'col copy to',
      async ({ p, f, hover, click }) => {
        await hover('.cardA h4', 0.1);
        await click(1, 'Then click the place where the copy');
        const r = await f.locator('#p2').boundingBox();
        await p.mouse.move(r.x + r.width / 2, r.y + r.height - 3, { steps: 6 });
        await p.waitForTimeout(80);
        await shot(p, 'c_copy.png');
        await p.mouse.down();
        await p.mouse.up();
        await p.waitForTimeout(200);
        ck(
          'copied, original stays',
          await f.evaluate(
            () =>
              document.querySelectorAll('.cardA').length === 2 &&
              !!document.querySelector('#c2 .cardA') &&
              document.querySelectorAll('.col-lg-4').length === 2,
          ),
        );
        await hover('.cardB h4', 0.1);
        await click(1, 'Then click the place where it');
        await p.keyboard.press('Escape');
        ck('esc', (await f.locator('.cardB').count()) === 1 && (await p.locator('.hk-shield').count()) === 0);
        await hover('.cardB h4', 0.1);
        await click(1, 'Then click the place where it');
        const q = await f.locator('#c1').boundingBox();
        await p.mouse.move(q.x + q.width / 2, q.y + q.height - 8, { steps: 6 });
        await p.mouse.down();
        await p.mouse.up();
        await p.waitForTimeout(200);
        ck('moved to c1', await f.evaluate(() => !!document.querySelector('#c1 .cardB')));
      },
    ],
    [
      'col ctrl drag',
      async ({ p, f, hover, get }) => {
        await hover('.cardA h4', 0.1);
        await p.keyboard.down('Control');
        await hover('.cardA h4', 0.12);
        await grip(p, f, 1, '#td1', 0.5, 0.5);
        await p.keyboard.up('Control');
        ck(
          'ctrl = copy into cell',
          await f.evaluate(() => document.querySelectorAll('.cardA').length === 2 && !!document.querySelector('#td1 .cardA')),
        );
      },
    ],
    [
      'col toolbar',
      async ({ p, f, get }) => {
        const l = await f.locator('#last').boundingBox();
        await p.mouse.click(l.x + 20, l.y + 10);
        await p.locator('.tox-tbtn--select', { hasText: 'Columns' }).click();
        await p.waitForTimeout(200);
        await shot(p, 'c_menu.png');
        await p.locator('.tox-collection__item', { hasText: '3 columns' }).click();
        ck(
          'row of 3 after last',
          /<p id="last">Last paragraph\.<\/p>\s*<div class="row">\s*<div class="col-md-4 mb-4">/.test(await get()),
          (await get()).slice(-500),
        );
        await p.keyboard.type('Hello');
        ck('typing replaces sample', (await get()).includes('<p>Hello</p>'));
      },
    ],
    [
      'col layout',
      async ({ p, f, hover, click, bar, get }) => {
        const b = await get();
        await hover('#c2 h3', 0.1);
        await shot(p, 'c_dbg.png');
        await click(1, 'Width, order');
        await p.waitForTimeout(100);
        await shot(p, 'c_layout.png');
        await click(1, 'Column width 1/3');
        ck('6-4', (await spans(f)).startsWith('6-4|'), await spans(f));
        await click(1, 'Give all');
        ck('6-6', (await spans(f)).startsWith('6-6|'));
        await click(1, 'Add an empty column');
        ck('4-4-4', (await spans(f)).startsWith('4-4-4|'), await spans(f));
        await click(1, 'Move this column to the left');
        ck('moved left', await f.evaluate(() => document.querySelector('#row1').children[0].id === 'c2'));
        await click(1, 'Add an empty row');
        ck('row added', (await spans(f)).startsWith('4-4-4|4-4-4|'), await spans(f));
        await click(1, 'Move the whole row down');
        ck('row down', await f.evaluate(() => document.querySelector('#row1').previousElementSibling.className === 'row'));
      },
    ],
    [
      'col card into column',
      async ({ p, f, hover, get }) => {
        const b = await get();
        await hover('.cardA h4', 0.1);
        await grip(p, f, 1, '#p2', 0.5, 0.9, 'c_card.png');
        ck(
          'card in c2, old column gone',
          await f.evaluate(
            () =>
              !!document.querySelector('#c2 .cardA') &&
              document.querySelectorAll('.col-lg-4').length === 1 &&
              !document.querySelector('#c2 .cardA').classList.contains('h-100'),
          ),
        );
        await shot(p, 'c_card2.png');
        await p.evaluate(() => tinymce.activeEditor.undoManager.undo());
        ck('one undo', (await get()) === b);
      },
    ],
    [
      'col card stack',
      async ({ p, f, hover }) => {
        await hover('.cardA h4', 0.1);
        await grip(p, f, 1, '.cardB', 0.5, 0.9);
        ck(
          'stacked under B',
          await f.evaluate(() => document.querySelector('.cardB').nextElementSibling?.classList.contains('cardA')),
        );
        const o = await f.evaluate(() => {
          const a = document.querySelector('.cardA').getBoundingClientRect(),
            b = document.querySelector('.cardB').getBoundingClientRect(),
            c = document.querySelector('.cardB').parentNode.getBoundingClientRect();
          return [a.top >= b.bottom, a.bottom <= c.bottom + 1];
        });
        ck('fits', o + '' === 'true,true', o);
      },
    ],
    [
      'col card beside',
      async ({ p, f, hover }) => {
        await hover('.cardA h4', 0.1);
        await grip(p, f, 1, '#c1', 0.03, 0.5, 'c_beside.png');
        ck('new first column', await f.evaluate(() => !!document.querySelector('#row1').children[0].querySelector('.cardA')));
        ck('4-4-4', (await spans(f)).startsWith('4-4-4|'), await spans(f));
      },
    ],
    [
      'col reorder',
      async ({ p, f, hover }) => {
        await hover('.cardA h4', 0.1);
        await grip(p, f, 1, '.cardB', 0.97, 0.5);
        ck(
          'B then A, same widths',
          (await f.evaluate(
            () => [...document.querySelectorAll('[class*=card]')].map((c) => c.className.slice(-1)).join('') === 'BA',
          )) && (await spans(f)).endsWith('4-4'),
          await spans(f),
        );
      },
    ],
    [
      'col heading into card',
      async ({ p, f, hover, bar }) => {
        await hover('#h', 0.1);
        await grip(p, f, 0, '.cardB ul', 0.5, 0.9);
        ck('heading in card', await f.evaluate(() => document.querySelector('.cardB ul').nextElementSibling?.id === 'h'));
      },
    ],
    [
      'select bar',
      async ({ p, f, get, at, bar, hover }) => {
        const pop = p.locator('.tox-pop');
        const sel = async () => {
          const r = await f.locator('#last').boundingBox();
          await p.mouse.move(r.x + 2, r.y + 12);
          await p.mouse.down();
          await p.mouse.move(r.x + 60, r.y + 12, { steps: 6 });
          await p.mouse.up();
          await pop.waitFor({ timeout: 4000 });
          await p.waitForTimeout(400);
        };
        await at('#last');
        await sel();
        await shot(p, 's_bar.png');
        for (const n of ['Bold', 'Italic', 'Underline', 'Strikethrough'])
          await pop.locator(`button[aria-label="${n}"],button[title="${n}"]`).first().click();
        let g = await get();
        ck('b i u s', /<strong>/.test(g) && /<em>/.test(g) && /underline/.test(g) && /<s>|line-through/.test(g), g.slice(-400));
        const b = pop.locator('button.tox-tbtn--select');
        await b.nth(1).click();
        await p.waitForTimeout(300);
        await shot(p, 's_size.png');
        await p.locator('.tox-collection__item', { hasText: '24px' }).first().click();
        await b.nth(0).click();
        await p.locator('.tox-collection__item', { hasText: 'Georgia' }).first().click();
        const c = pop.locator('.tox-split-button__chevron');
        await c.nth(0).click();
        await p.waitForTimeout(300);
        await shot(p, 's_color.png');
        await p.locator('.tox-swatch[title="Red"],.tox-swatch[aria-label="Red"]').first().click();
        await c.nth(1).click();
        await p.locator('.tox-swatch[title="Yellow"],.tox-swatch[aria-label="Yellow"]').first().click();
        g = (await get()).slice(-500);
        ck('size', /font-size: 24px/.test(g), g);
        ck('font', /georgia/i.test(g), g);
        ck('color + bg', /; color: rgb\(224, 62, 45\)/.test(g) && /background-color: rgb\(241, 196, 15\)/.test(g), g);
        ck('bar still open', await pop.isVisible());
        await shot(p, 's_done.png');
        const [x, y] = await at('#last', 0.5);
        await p.mouse.move(x, y, { steps: 3 });
        await p.waitForTimeout(400);
        ck('no hover bar over it', !(await bar(0).isVisible()));
        await p.mouse.click(x + 300, y);
        await p.waitForTimeout(300);
        ck('closes on click', !(await pop.isVisible()));
      },
    ],
    [
      'autoscroll drag',
      async ({ p, f, at }) => {
        const [x, y] = await at('#im2', 0.5, 0.5);
        const fr = await p.locator('iframe').boundingBox();
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.mouse.move(x + 9, y - 9, { steps: 3 });
        await p.mouse.move(fr.x + 500, fr.y + 15, { steps: 5 });
        await f.waitForFunction(() => scrollY === 0, null, { timeout: 15000 });
        const r = await f.locator('#p1').boundingBox();
        await p.mouse.move(r.x + r.width * 0.95, r.y + r.height / 2, { steps: 4 });
        await p.mouse.up();
        ck(
          'scrolled up and dropped right',
          await f.evaluate(
            () =>
              document.querySelector('#im2').parentNode.id === 'p1' &&
              getComputedStyle(document.querySelector('#im2')).float === 'right',
          ),
        );
      },
    ],
    [
      'sticky scroll',
      async ({ p, f, hover }) => {
        await p.evaluate(() => {
          document.body.style.paddingBottom = '2000px';
          scrollTo(0, 410);
        });
        await p.waitForTimeout(400);
        const r = await f.locator('#im1').boundingBox();
        await p.mouse.move(r.x + 90, 370);
        await p.mouse.move(r.x + 95, 374);
        await p.waitForTimeout(400);
        await shot(p, 'h_sticky.png');
        const o = await p.evaluate(() => [
          document.querySelector('.hk-bar').getBoundingClientRect().top,
          document.querySelector('.tox-editor-header').getBoundingClientRect().bottom,
        ]);
        ck('bar below toolbar', o[0] >= o[1] - 1, o);
      },
    ],
    [
      'repeat copy scroll',
      async ({ p, f, hover, click, bar }) => {
        await hover('.cardA h4', 0.1);
        await click(1, 'Make a copy');
        await p.waitForTimeout(600);
        await bar(1).getByRole('button', { name: 'Make a copy' }).click();
        ck('two copies in a row', (await f.locator('.col-lg-4').count()) === 4);
      },
    ],
    [
      'heading',
      async ({ p, f, get, hover, click }) => {
        await hover('#h', 0.05);
        await shot(p, 'h_head.png');
        await click(0, 'Change to heading 4');
        ck('h2->h4', /<h4 id="h">Main/.test(await get()));
        await click(0, 'Change to normal text');
        ck('->p', /<p id="h">Main/.test(await get()));
        await p.evaluate(() => tinymce.activeEditor.undoManager.undo());
        ck('undo', /<h4 id="h">/.test(await get()));
      },
    ],
    [
      'link',
      async ({ p, get, hover, click }) => {
        await hover('#lk');
        await shot(p, 'h_link.png');
        await click(0, 'Change the address');
        await p.locator('.hk-panel input').nth(0).fill('New text');
        await p.locator('.hk-panel input').nth(1).fill('javascript:alert(1)');
        await p.getByRole('button', { name: 'Save the link' }).click();
        ck('js url refused', (await p.locator('.hk-panel').count()) === 1);
        await p.locator('.hk-panel input').nth(1).fill('www.new.example');
        await p.locator('.hk-panel input[type=checkbox]').check();
        await shot(p, 'h_linkp.png');
        await p.keyboard.press('Tab');
        await p.getByRole('button', { name: 'Save the link' }).click();
        const g = await get();
        ck(
          'link changed',
          /href="https:\/\/www\.new\.example"[^>]*>New text<\/a>/.test(g) && /target="_blank"/.test(g),
          g.slice(0, 400),
        );
        await hover('#lk');
        await click(0, 'Keep the text');
        ck('unlink', !/<a /.test(await get()));
      },
    ],
    [
      'icon',
      async ({ p, f, get, hover, click }) => {
        await hover('.cardA i');
        await shot(p, 'h_icon.png');
        await click(0, 'Change icon, color');
        await p.waitForFunction(() => document.querySelectorAll('.hk-grid button').length > 100);
        await p.locator('.hk-panel input[type=search]').fill('rocket');
        await p.locator('.hk-grid button').first().click();
        await p.locator('.hk-swatch').nth(6).click();
        await p.locator('.hk-panel input[type=number]').fill('64');
        await p.locator('.hk-panel input[type=number]').blur();
        await shot(p, 'h_iconp.png');
        const g = await get();
        const i = g.match(/<i [^>]*>/)[0];
        ck('icon', /rocket/.test(i) && !/graduation/.test(i) && /64px/.test(i) && /(#dc2626|220, 38, 38)/i.test(i), i);
        const gl = await f.evaluate(() => {
          const s = getComputedStyle(document.querySelector('.cardA i'), '::before');
          return s.content;
        });
        ck('glyph shown', gl !== 'none');
      },
    ],
    [
      'card',
      async ({ p, f, get, hover, click, bar }) => {
        await hover('.cardA h4', 0.1);
        await shot(p, 'h_card.png');
        ck('card bar visible with heading', (await bar(1).isVisible()) && (await bar(0).isVisible()));
        await click(1, 'Make a copy');
        ck('3 cards', (await f.locator('.col-lg-4').count()) === 3);
        await click(1, 'Delete');
        ck('2 cards', (await f.locator('.col-lg-4').count()) === 2);
      },
    ],
    [
      'text',
      async ({ p, f, get, hover, click }) => {
        await hover('#p1', 0.5, 0.8);
        await shot(p, 'h_text.png');
        await click(0, 'Make a copy');
        ck('paragraph copied, id unique', (await f.locator('p[id^=p1]').count()) === 2 && (await f.locator('#p1').count()) === 1);
      },
    ],
    [
      'image',
      async ({ p, f, get, hover, click }) => {
        await hover('#im2');
        await shot(p, 'h_img.png');
        await click(0, 'Image Left');
        ck('left', /id="im2"[^>]*hk-img-left|hk-img-left[^>]*id="im2"/.test(await get()));
        await click(0, 'Width 25%');
        ck('25%', /width: 25%/.test(await get()));
        await click(0, 'Make a copy');
        ck('img copied', (await f.locator('img[id^=im2]').count()) === 2);
        await hover('#im1');
        await click(0, 'Open a page');
        await p.locator('.hk-panel input').first().fill('/contact');
        await p.keyboard.press('Enter');
        ck('img link', /<a href="\/contact"><img/.test(await get()));
      },
    ],
    [
      'table',
      async ({ p, f, get, hover, click, bar }) => {
        await hover('#td1', 0.3);
        const cb = await p.locator('.hk-bar').nth(1).boundingBox();
        await p.mouse.move(cb.x + cb.width - 6, cb.y + 8, { steps: 5 });
        await p.waitForTimeout(200);
        ck(
          'label under mouse',
          await p.evaluate(([x, y]) => document.elementFromPoint(x, y).nodeName === 'B', [cb.x + cb.width - 6, cb.y + 8]),
        );
        await hover('#td1', 0.3);
        await click(1, 'Add row below');
        ck('3 rows', (await f.locator('#tb tr').count()) === 3);
        await shot(p, 'h_tab1.png');
        await hover('#td1', 0.3);
        await click(1, 'Add column on the right');
        ck('3 cols', (await f.locator('#tb tr').first().locator('td').count()) === 3);
        await hover('#td1', 0.3);
        await click(1, 'Duplicate this row');
        ck('4 rows', (await f.locator('#tb tr').count()) === 4);
        await hover('#td1', 0.3);
        await click(1, 'Duplicate the whole');
        ck('2 tables', (await f.locator('table').count()) === 2);
        await hover('#td1', 0.3, 0.15);
        const lb = await bar(1).boundingBox(),
          tc = await f.locator('#td1').boundingBox();
        ck('label back at its cell', Math.abs(lb.y - tc.y) < 5, [lb.y, tc.y]);
        await click(1, 'Delete this column');
        ck('2 cols', (await f.locator('#tb tr').first().locator('td').count()) === 2);
        await hover('#tb td', 0.3);
        await click(1, 'Table width');
        ck('props dialog', await p.locator('.tox-dialog').isVisible());
      },
    ],
    [
      'drag left',
      async ({ p, f, get, drag }) => {
        await drag('#im2', '#p1', 0.1, 0.5, 'd_left.png');
        const o = await f.evaluate(() => {
          const i = document.querySelector('#im2');
          return [i.parentNode.id, getComputedStyle(i).float, document.querySelectorAll('img').length];
        });
        ck('floats left in p1', o + '' === 'p1,left,2', o);
      },
    ],
    [
      'drag right + undo',
      async ({ p, f, get, drag }) => {
        const b = await get();
        await drag('#im1', '#p2', 0.95, 0.5);
        const o = await f.evaluate(() => {
          const i = document.querySelector('#im1');
          return [i.parentNode.id, getComputedStyle(i).float, i.style.width, !!document.querySelector('#c1')];
        });
        ck('right in p2, 40%', o + '' === 'p2,right,40%,true', o);
        await p.evaluate(() => tinymce.activeEditor.undoManager.undo());
        ck('one undo restores', (await get()) === b);
      },
    ],
    [
      'drag before',
      async ({ f, drag }) => {
        await drag('#im2', '#h', 0.5, 0.2);
        ck('first in page', await f.evaluate(() => document.body.firstElementChild.querySelector('img')?.id === 'im2'));
      },
    ],
    [
      'drag into card',
      async ({ p, f, drag }) => {
        await drag('#im2', '.cardB h4', 0.5, 0.9, 'd_card.png');
        ck(
          'in card after h4',
          await f.evaluate(() => document.querySelector('.cardB h4').nextElementSibling.querySelector('img')?.id === 'im2'),
        );
      },
    ],
    [
      'drag into cell',
      async ({ p, f, drag }) => {
        await drag('#im2', '#td1', 0.5, 0.5);
        ck(
          'in cell',
          await f.evaluate(
            () => !!document.querySelector('#td1 img') && document.querySelector('#td1').textContent.includes('a1'),
          ),
        );
      },
    ],
    [
      'drag swap',
      async ({ f, drag }) => {
        await drag('#im2', '#im1', 0.5, 0.5);
        ck(
          'swapped',
          await f.evaluate(
            () =>
              /photo-2/.test(document.querySelector('#im1').src) &&
              /photo-1/.test(document.querySelector('#im2').src) &&
              document.querySelector('#im1').style.width === '100%',
          ),
        );
      },
    ],
    [
      'drag esc + typing',
      async ({ p, f, get, at, hover, bar }) => {
        const b = await get();
        const [x, y] = await at('#im1', 0.5, 0.4);
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.mouse.move(x + 20, y - 60, { steps: 4 });
        await p.keyboard.press('Escape');
        await p.mouse.up();
        ck('esc keeps', (await get()) === b);
        const [q, w] = await at('#last', 0.02);
        await p.mouse.click(q, w);
        await p.keyboard.press('End');
        await p.keyboard.type(' typed');
        ck('typing', /Last paragraph\. typed/.test(await get()));
        ck('bars hidden while typing', !(await bar(0).isVisible()));
        await p.mouse.click(...(await at('#im1')));
        await p.waitForTimeout(300);
        ck('click toolbar', await p.locator('.tox-pop').isVisible());
        await shot(p, 'h_click.png');
      },
    ],
  ];
  const want = process.argv[2];
  const q = jobs.filter((j) => !want || j[0].includes(want));
  await Promise.all(
    [0, 1, 2].map(async () => {
      let j;
      while ((j = q.shift())) await run(...j);
    }),
  );
  await b.close();
  server.close();
  console.log(fail ? `${fail} FAILED` : 'All passed');
  process.exitCode = fail ? 1 : 0;
})();
