// Run from the repository root with Playwright and a Chromium browser installed.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
(async () => {
  const options = { headless: true, args: ['--enable-unsafe-swiftshader'] };
  if (process.env.BROWSER_CHANNEL) options.channel = process.env.BROWSER_CHANNEL;
  const browser = await chromium.launch(options);
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    const failures = [];
    p.on('pageerror', (err) => failures.push(err.message));
    p.on('request', (req) => {
      if (/^https?:/.test(req.url())) failures.push('Unexpected request ' + req.url());
    });
    await p.goto(pathToFileURL(path.resolve(process.argv[2] || 'RotorLens.html')).href);
    await p.waitForSelector('#cross', { timeout: 15000 });
    const keys = await p.evaluate(() => Object.keys(D.runs));
    assert.equal(keys.length, 35);
    let rows = 0;
    for (const key of keys) {
      const f = key === 'normal' ? 'anomaly-free/anomaly-free' : key;
      const source = fs.readFileSync('data/' + f + '.csv', 'utf8');
      rows += await p.evaluate(
        ({ key, source }) => {
          const ref = D.runs[key],
            candidate = importCSV(source, key, D.channels, D.params);
          if (JSON.stringify(ref.q) !== JSON.stringify(candidate.q)) throw Error(key + ' quality');
          for (const mode of Object.keys(ref.methods)) {
            const a = ref.methods[mode],
              b = candidate.methods[mode];
            if (JSON.stringify(a.alarms) !== JSON.stringify(b.alarms))
              throw Error(key + ' ' + mode + ' alarms');
            for (let i = 0; i < ref.t.length; i++) {
              if (a.evidence[i].some((v, j) => Math.abs(v - b.evidence[i][j]) > 0.0000051))
                throw Error(
                  key +
                    ' ' +
                    mode +
                    ' evidence at ' +
                    i +
                    ' ' +
                    JSON.stringify([a.evidence[i], b.evidence[i]]),
                );
            }
          }
          return ref.t.length;
        },
        { key, source },
      );
    }
    console.log('Parity OK:', rows, 'frames x 3 methods,', keys.length, 'files.');
    await p.click('#jump');
    assert.equal(await p.textContent('#stamp'), '14:24:50');
    await p.click('#prev');
    assert.equal(await p.textContent('#state'), 'Наблюдение');
    await p.click('#next');
    assert.equal(await p.textContent('#state'), 'Тревога');
    await p.click('#play');
    await p.waitForFunction(() => index > 580);
    await p.click('#play');
    await p.selectOption('#run', 'other/2');
    await p.click('#gap');
    assert.match(await p.textContent('#quality'), /247/);
    await p.selectOption('#method', 'raw');
    await p.click('#jump');
    await p.click('#tag0');
    await p.click('#labels');
    await p.focus('#plot');
    await p.keyboard.press('Home');
    assert.equal(await p.textContent('#state'), 'Калибровка');
    await p.click('#help');
    await p.click('#close');
    await p.click('[data-page=lab]');
    for (const i of [1, 2, 3, 0]) {
      await p.click('[data-test="' + i + '"]');
      assert.equal(await p.textContent('#verdict'), 'Проверка пройдена');
    }
    await p.click('[data-page=results]');
    for (const [group, count] of Object.entries({ test: 23, dev: 11, all: 34, control: 1 })) {
      await p.selectOption('#split', group);
      assert.equal(await p.locator('#details tr').count(), count);
    }
    await p.click('#details button');
    await p.click('#open');
    await p.setInputFiles('#csv', {
      name: 'bad.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('bad'),
    });
    await p.click('#read');
    await p.waitForFunction(() => !!document.getElementById('bad').textContent);
    const [example] = await Promise.all([p.waitForEvent('download'), p.click('#example')]);
    const buffer = fs.readFileSync(await example.path());
    await p.setInputFiles('#csv', { name: 'demo.csv', mimeType: 'text/csv', buffer });
    await p.click('#read');
    await p.waitForFunction(() => key === 'local');
    await p.selectOption('#method', 'adaptive');
    await p.click('#jump');
    assert.equal(await p.textContent('#stamp'), '14:24:50');
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('#save')]);
    const parsed = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
    assert.equal(parsed.label, null);
    assert.equal(parsed.alarm, true);
    assert.equal(parsed.frame, 579);
    for (const width of [1440, 1024, 940, 768, 390, 360]) {
      await p.setViewportSize({ width, height: 820 });
      for (const name of ['lab', 'results', 'main']) {
        await p.click('[data-page=' + name + ']');
        const extra = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(extra <= 1, 'overflow at ' + width + ' ' + name + ' by ' + extra);
      }
    }
    assert.deepEqual(failures, []);
    console.log('Offline UI, CSV, controls, export and responsive layout OK.');
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
