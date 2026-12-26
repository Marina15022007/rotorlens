/* Browser-side streaming recurrence for a local, unlabelled CSV.
   Compare against the Python oracle with tests/browser.cjs. */
function wholeStamp(start, seconds) {
  return new Date(Date.parse(start.replace(' ', 'T') + 'Z') + seconds * 1000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');
}
function importCSV(text, name, fields, p) {
  const rows = text
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/);
  const keys = rows.shift().split(';');
  const columns = ['datetime', ...fields].map((k) => keys.indexOf(k));
  if (columns.includes(-1) || new Set(keys).size !== keys.length)
    throw Error('Проверьте названия столбцов и разделитель в первой строке.');
  if (rows.length <= p.warmup || rows.length > 20000)
    throw Error('Нужно от 91 до 20 000 строк измерений.');
  const rec = { t: [], x: [], q: {}, y: Array(rows.length).fill(0), filename: name, methods: {} };
  const stamps = [],
    recent = new Map(),
    queue = [],
    tail = [];
  for (const [i, row] of rows.entries()) {
    const data = row.split(';'),
      time = data[columns[0]],
      num = Date.parse(String(time).replace(' ', 'T') + 'Z');
    if (
      data.length !== keys.length ||
      !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(time) ||
      !Number.isFinite(num) ||
      wholeStamp(time, 0) !== time ||
      num <= stamps[i - 1]
    )
      throw Error('Строка ' + (i + 2) + '. Проверьте столбцы и возрастание времени.');
    const x = columns.slice(1).map((j) => {
      const s = data[j].trim(),
        v = Number(s);
      if (
        !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) ||
        !Number.isFinite(v) ||
        Math.abs(v) > 1e9
      )
        throw Error('Строка ' + (i + 2) + '. Ожидается конечное число.');
      return v;
    });
    if (!i) rec.start = time;
    stamps.push(num);
    rec.t.push((num - stamps[0]) / 1000);
    rec.x.push(x);
    if (i && rec.t[i] - rec.t[i - 1] > p.gap) {
      rec.q[i] = 'gap';
      tail.length = 0;
    }
    tail.push(x.join(','));
    if (tail.length > p.window) tail.shift();
    if (tail.length === p.window) {
      const fingerprint = tail.join('|');
      if (new Set(tail).size === 1) rec.q[i] = 'frozen';
      else if (recent.has(fingerprint)) rec.q[i] = 'repeat';
      recent.set(fingerprint, i);
      queue.push([fingerprint, i]);
      if (queue.length > p.memory) {
        const [key, old] = queue.shift();
        if (recent.get(key) === old) recent.delete(key);
      }
    }
  }
  const initial = rec.x.slice(0, p.warmup);
  rec.center = fields.map((_, j) => initial.reduce((sum, v) => sum + v[j], 0) / initial.length);
  rec.scale = rec.center.map((c, j) =>
    Math.max(
      p.floors[j],
      Math.abs(c) * p.relative[j],
      Math.sqrt(initial.reduce((sum, v) => sum + (v[j] - c) ** 2, 0) / (p.warmup - 1)),
    ),
  );
  for (const mode of ['adaptive', 'raw', 'fixed']) {
    let fast = fields.map(() => 0),
      slow = fields.map(() => 0),
      above = 0,
      below = 0,
      on = 0;
    const a = (rec.methods[mode] = { evidence: [], alarms: [], edges: [] });
    for (let i = 0; i < rec.t.length; i++) {
      if (i < p.warmup) {
        a.alarms.push(0);
        a.evidence.push([]);
        continue;
      }
      let dt = rec.t[i] - rec.t[i - 1];
      if (dt > p.gap) {
        fast = fields.map(() => 0);
        above = below = on = 0;
        dt = 1;
      }
      const alpha = mode === 'raw' ? 1 : 1 - 2 ** (-dt / p.half);
      const z = rec.x[i].map((v, j) => (v - rec.center[j]) / rec.scale[j] - slow[j]);
      fast = fast.map((v, j) => v + alpha * (z[j] - v));
      const score = Math.max(...fast.map(Math.abs));
      above = score >= p.limit ? above + 1 : 0;
      below = score < p.limit * p.clear ? below + 1 : 0;
      if (above >= p.on) on = 1;
      if (below >= p.off) on = 0;
      if (mode === 'adaptive' && !rec.q[i] && !on && score < p.limit) {
        const beta = 1 - 2 ** (-dt / p.slow);
        slow = slow.map((v, j) => v + beta * Math.min(3, Math.max(-3, z[j])));
      }
      if (on && !a.alarms.at(-1)) a.edges.push(i);
      a.alarms.push(on);
      a.evidence.push(fast);
    }
  }
  return rec;
}
function setupImport() {
  $('open').onclick = () => {
    stop();
    $('bad').textContent = '';
    $('upload').showModal();
  };
  $('dismiss').onclick = () => $('upload').close();
  $('example').onclick = () => {
    const r = D.runs['valve1/12'];
    const content = [
      ['datetime', ...D.channels].join(';'),
      ...r.x.map((v, i) => [wholeStamp(r.start, r.t[i]), ...v].join(';')),
    ].join('\n');
    const a = document.createElement('a');
    a.download = 'SKAB_valve1_12_unlabelled.csv';
    a.href = URL.createObjectURL(new Blob([content], { type: 'text/csv' }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('read').onclick = async () => {
    const file = $('csv').files[0];
    try {
      if (!file) throw Error('Выберите файл CSV.');
      if (file.size > 5000000) throw Error('Файл больше 5 МБ.');
      const rec = importCSV(await file.text(), file.name, D.channels, D.params);
      D.runs.local = rec;
      let option = $('run').querySelector('[value=local]');
      if (!option) {
        option = new Option('', 'local');
        $('run').prepend(option);
      }
      option.textContent = 'CSV · ' + file.name;
      $('upload').close();
      load('local', M);
      page('main');
    } catch (error) {
      $('bad').textContent = error.message;
    }
  };
}
