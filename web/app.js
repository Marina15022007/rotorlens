'use strict';
const $ = (id) => document.getElementById(id);
const icons = {
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  shield: 'M12 2l9 4v5c0 5-4 9-9 11-5-2-9-6-9-11V6Z M8 12l3 3 5-6',
  bars: 'M4 20v-7m8 7V4m8 16V9',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  folder: 'M2 6q0-2 2-2h6l2 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z',
  layers: 'M12 2 2 7l10 5 10-5Z M2 12l10 5 10-5 M2 17l10 5 10-5',
  save: 'M12 3v12m-5-5 5 5 5-5 M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  cube: 'M3 7l9-5 9 5v10l-9 5-9-5Z M3 7l9 5 9-5 M12 12v10',
  reset: 'M4 11a8 8 0 1 1 2 7M4 4v7h7',
  rotate: 'M5 8C-5 14 6 19 13 17m3-9c9 2 8 7 1 8m-7-2 3 3-3 3 M12 3v7',
  clock: 'M12 3a9 9 0 1 1-.01 0M12 7v5l3 2',
  alert: 'M10.4 4q1.6-2.7 3.2 0l8 14q1.2 2.4-1.6 2.4H4Q1 20.4 2.4 18ZM12 9v4m0 4h.01',
  play: 'M7 4 20 12 7 20Z',
  pause: 'M8 5v14m8-14v14',
  prev: 'M6 5v14M19 5 9 12l10 7Z',
  next: 'M18 5v14M5 5l10 7-10 7Z',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  x: 'M5 5l14 14m0-14L5 19',
  check: 'M4 12l5 5L20 6',
};
const icon = (k) =>
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="' +
  (['play', 'prev', 'next'].includes(k) ? 'currentColor' : 'none') +
  '" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  icons[k] +
  '"/></svg>';
document.querySelectorAll('[data-i]').forEach((t) => (t.innerHTML = icon(t.dataset.i)));
const labels = [
  'Вибрация 1',
  'Вибрация 2',
  'Ток',
  'Давление',
  'Корпус',
  'Жидкость',
  'Напряжение',
  'Расход',
];
const units = ['g', 'g', 'А', 'бар', '°C', '°C', 'В', 'л/мин'];
const digits = [4, 4, 2, 3, 2, 2, 1, 2],
  methods = { adaptive: 'Адаптивный EWMA', fixed: 'EWMA', raw: 'Простой порог' };
const kinds = { gap: 'Разрыв', frozen: 'Замирание', repeat: 'Повтор', clean: 'Штатный поток' };
const experiments = [
  '',
  'Изменение объёма воды',
  'Изменение объёма воды',
  'Изменение объёма воды',
  'Изменение объёма воды',
  'Резкий дисбаланс ротора',
  'Линейный дисбаланс ротора',
  'Ступенчатый дисбаланс',
  'Импульсный дисбаланс',
  'Нарастающий дисбаланс',
  'Медленное заполнение',
  'Быстрое заполнение',
  'Слив до кавитации',
  'Двухфазный поток',
  'Нагрев воды',
];
const title = (k) =>
  k === 'normal'
    ? 'Штатный режим'
    : k.startsWith('valve1')
      ? 'Входной клапан'
      : k.startsWith('valve2')
        ? 'Выходной клапан'
        : experiments[Number(k.split('/')[1])];
const fmt = (n, d = 2) => Number(n).toFixed(d).replace('.', ',').replace('-', '−');
const pct = (n) => fmt(n * 100, 1) + ' %';
const pad = (n) => String(n).padStart(2, '0');
function time(s) {
  s = Math.round(s);
  return (
    (s >= 3600 ? pad(Math.floor(s / 3600)) + ':' : '') +
    pad(Math.floor(s / 60) % 60) +
    ':' +
    pad(s % 60)
  );
}
const measure = (j, n) => fmt(n, digits[j]) + ' ' + units[j];
let D,
  key,
  R,
  M,
  A,
  index = 0,
  channel = 7,
  coords,
  timer = null,
  scaleX,
  cursor,
  active = 'main';
function stamp(i) {
  return new Date(Date.parse(R.start.replace(' ', 'T') + 'Z') + R.t[i] * 1000)
    .toISOString()
    .slice(11, 19);
}
function page(name) {
  stop();
  active = name;
  for (const n of ['main', 'lab', 'results']) $(n).hidden = n !== name;
  document.querySelectorAll('nav button').forEach((b) => {
    b.classList.toggle('selected', b.dataset.page === name);
    b.setAttribute('aria-pressed', String(b.dataset.page === name));
  });
  if (name === 'main') {
    chart();
    update();
    linkSensors();
  }
  if (name === 'results') {
    $('detailMethod').value = M;
    results();
  }
  if (name === 'lab') lab();
  window.scrollTo(0, 0);
}
function leader(i) {
  const e = A.evidence[i];
  return Array.from(e.keys()).sort((a, b) => Math.abs(e[b]) - Math.abs(e[a]));
}
function firstHit() {
  return A.edges.find((i) => R.y[i]);
}
function load(k, method, keep = false) {
  stop();
  cursor = null;
  key = k;
  R = D.runs[k];
  M = method;
  A = R.methods[M];
  $('run').value = k;
  $('method').value = M;
  $('file').textContent = k === 'local' ? R.filename : k;
  $('file').previousElementSibling.previousElementSibling.textContent = k === 'local' ? 'CSV' : 'SKAB';
  $('labels').parentElement.hidden = k === 'local';
  const hit = firstHit(),
    intended = hit ?? R.y.indexOf(1);
  if (!keep) {
    index =
      k === 'local'
        ? (A.edges[0] ?? R.t.length - 1)
        : intended >= 0
          ? Math.min(R.t.length - 1, intended + 85)
          : Math.min(440, R.t.length - 1);
    channel = leader(hit ?? index)[0] ?? 7;
  }
  $('signal').value = channel;
  const gaps = Object.keys(R.q).filter((i) => R.q[i] === 'gap' || R.q[i - 1] !== R.q[i]);
  $('gap').textContent = gaps.every((i) => R.q[i] === 'gap') ? 'К разрыву' : 'К предупреждению';
  $('gap').hidden = !gaps.length;
  $('gap').onclick = () => seek(+(gaps.find((i) => +i > index) ?? gaps[0]));
  $('plot').setAttribute('aria-valuemax', R.t.length - 1);
  chart();
  update();
}
function choose(j) {
  channel = j;
  $('signal').value = j;
  chart();
  update();
}
function seek(i) {
  stop();
  index = Math.max(0, Math.min(R.t.length - 1, i));
  update();
}
function stop() {
  if (timer !== null) clearInterval(timer);
  timer = null;
  $('play').innerHTML = icon('play');
  $('play').setAttribute('aria-label', 'Воспроизвести');
}
function playback() {
  if (timer !== null) {
    stop();
    return;
  }
  if (index === R.t.length - 1) index = 0;
  $('play').innerHTML = icon('pause');
  $('play').setAttribute('aria-label', 'Пауза');
  let start = performance.now(),
    elapsed = R.t[index];
  timer = setInterval(() => {
    const t = elapsed + ((performance.now() - start) * parseInt($('speed').value, 10)) / 1000;
    let old = index;
    while (index + 1 < R.t.length && R.t[index + 1] <= t) index++;
    if (index !== old) update();
    if (index === R.t.length - 1) stop();
  }, 50);
}
function update() {
  const i = index,
    v = R.x[i],
    ev = A.evidence[i],
    order = leader(i),
    j = order[0],
    on = A.alarms[i],
    cal = !ev.length;
  const score = cal ? 0 : Math.abs(ev[j]),
    lim = D.params.limit,
    wait = !on && score >= lim;
  const state = cal ? 'Калибровка' : on ? 'Тревога' : wait ? 'Наблюдение' : 'Штатный режим';
  $('state').className = on ? 'crit' : wait ? 'watch' : '';
  $('state').innerHTML = icon(on ? 'alert' : cal || wait ? 'clock' : 'shield') + state;
  $('stamp').textContent = stamp(i);
  const names = [
    'вибрации · датчик 1',
    'вибрации · датчик 2',
    'тока',
    'давления',
    'температуры корпуса',
    'температуры воды',
    'напряжения',
    'расхода',
  ];
  $('finding').textContent = cal
    ? 'Сбор опорных значений'
    : on && score < lim
      ? 'Проверка восстановления'
      : on || wait
        ? (ev[j] > 0 ? 'Рост ' : 'Снижение ') + names[j]
        : 'Нет активной тревоги';
  const lead = cal ? channel : j;
  $('reading').innerHTML = cal
    ? 'Собрано ' + (i + 1) + ' из ' + D.params.warmup + ' начальных отсчётов'
    : labels[lead] +
      ' <b>' +
      measure(lead, v[lead]) +
      '</b> · в начале ' +
      measure(lead, R.center[lead]);
  $('threshold').textContent = 'Порог ' + fmt(lim);
  const scale = Math.max(lim * 1.35, score * 1.03);
  $('ranking').innerHTML = cal
    ? '<p>Оценка появится после калибровки.</p>'
    : order
        .slice(0, 3)
        .map((k) => {
          const val = Math.abs(ev[k]);
          return (
            '<button class="rank ' +
            (val >= lim ? 'crit' : '') +
            '" data-col="' +
            k +
            '"><span>' +
            labels[k] +
            '</span><span><i style="width:' +
            (100 * val) / scale +
            '%"></i><em style="left:' +
            (100 * lim) / scale +
            '%"></em></span><b>' +
            fmt(val) +
            '</b></button>'
          );
        })
        .join('');
  const delay = D.report.files[key]?.[M].delays[0];
  $('delay').textContent =
    key === 'local'
      ? 'Тревог за запись · ' + A.edges.length
      : key === 'normal'
        ? 'Контрольная запись'
        : delay == null
          ? 'Нет старта внутри события'
          : 'Задержка обнаружения · ' + delay + ' с';
  const target = firstHit() ?? A.edges[0] ?? R.y.indexOf(1);
  $('jump').hidden = target < 0;
  $('jump').innerHTML =
    (firstHit() != null ? 'К тревоге' : A.edges.length ? 'К сигналу' : 'К событию') + icon('arrow');
  $('jump').onclick = () => {
    seek(target);
    if (leader(index).length) choose(leader(index)[0]);
  };
  $('position').innerHTML = '<b>' + time(R.t[i]) + '</b> / ' + time(R.t.at(-1));
  const q = R.q[i],
    gaps = Object.keys(R.q).length;
  $('quality').innerHTML =
    icon(q ? 'alert' : 'shield') +
    (q
      ? kinds[q] + (q === 'gap' ? ' · ' + (R.t[i] - R.t[i - 1]) + ' с' : '')
      : gaps
        ? 'Предупреждения о данных · ' + gaps
        : 'Разрывов более 5 с нет');
  $('quality').className = q ? 'crit' : '';
  $('plot').setAttribute('aria-valuenow', String(i));
  $('plot').setAttribute('aria-valuetext', stamp(i));
  // Choose one physical channel for each callout. Include the selected input.
  const tags = [[0, 1], [3, 5], [2, 4, 6], [7]];
  tags.forEach((cols, n) => {
    const k = cols.includes(channel) ? channel : cols.includes(j) ? j : cols[0],
      tag = $('tag' + n);
    tag.dataset.col = k;
    tag.className = 'tag' + (k === channel ? ' chosen' : '') + (on && k === j ? ' warn' : '');
    tag.innerHTML = labels[k] + '<b>' + fmt(v[k], digits[k]) + ' <small>' + units[k] + '</small></b>';
  });
  linkSensors();
  if (cursor) cursor(i);
}
function linkSensors() {
  if (!coords || active !== 'main' || !R) return;
  const r = $('stage').getBoundingClientRect();
  $('wires').innerHTML = [0, 1, 2, 3]
    .map((n) => {
      const el = $('tag' + n),
        j = Number(el.dataset.col),
        box = el.getBoundingClientRect();
      if (!coords[j]) return '';
      const [x, y] = coords[j],
        tx = (n % 2 ? box.left : box.right) - r.left,
        ty = box.top - r.top + box.height * 0.52;
      const c = el.classList.contains('warn')
        ? '#ff8b5c'
        : el.classList.contains('chosen')
          ? '#72fce3'
          : '#a0e9e4';
      return (
        '<polyline points="' +
        tx +
        ',' +
        ty +
        ' ' +
        (x + tx) / 2 +
        ',' +
        ty +
        ' ' +
        x +
        ',' +
        y +
        '" stroke="' +
        c +
        '" stroke-width="1.2" fill="none" opacity=".84"/><circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="9" fill="' +
        c +
        '" fill-opacity=".26"/><circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="4" fill="' +
        c +
        '" stroke="#12313d" stroke-width="1.4"/>'
      );
    })
    .join('');
}
function setupModel() {
  const host = $('stage');
  host.addEventListener('coords', (e) => {
    coords = e.detail;
    linkSensors();
  });
  try {
    $('reset').onclick = assemble(host);
  } catch (err) {
    host.replaceChildren();
    host.classList.add('backup');
    host.setAttribute('aria-label', 'Схематичное изображение насоса');
    $('reset').hidden = true;
    $('rotate').hidden = true;
    const pt = [
      [210, 122],
      [436, 211],
      [274, 73],
      [473, 99],
      [276, 159],
      [481, 134],
      [285, 96],
      [511, 234],
    ];
    new ResizeObserver(() => {
      const w = host.clientWidth,
        h = host.clientHeight,
        r = Math.min(w / 720, h / 370);
      coords = pt.map(([x, y]) => [w / 2 + (x - 360) * r, h / 2 + (y - 185) * r]);
      linkSensors();
    }).observe(host);
  }
}
function spans(a) {
  let out = [];
  for (let i = 0; i < a.length; i++) {
    if (!a[i]) continue;
    const start = i;
    while (a[i + 1] && R.t[i + 1] - R.t[i] <= D.params.gap) i++;
    out.push([start, i]);
  }
  return out;
}
const line = (x, y, x2, y2, color, dash = '') =>
  '<line x1="' +
  x +
  '" x2="' +
  x2 +
  '" y1="' +
  y +
  '" y2="' +
  y2 +
  '" stroke="' +
  color +
  '" stroke-dasharray="' +
  dash +
  '"/>';
const txt = (x, y, t, cls = '', anchor = 'start') =>
  '<text x="' + x + '" y="' + y + '" class="' + cls + '" text-anchor="' + anchor + '">' + t + '</text>';
const rect = (x, y, w, h, c) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  Math.max(1, w) +
  '" height="' +
  h +
  '" fill="' +
  c +
  '"/>';
function trace(t, x, y, gap = 5) {
  let d = '';
  for (let i = 0; i < t.length; i++) {
    const h = y(i);
    if (h == null) continue;
    d += (i && t[i] - t[i - 1] <= gap && d ? 'L' : 'M') + x(i).toFixed(2) + ',' + h.toFixed(2);
  }
  return d;
}
function chart() {
  const w = $('plot').clientWidth,
    h = $('plot').clientHeight;
  if (!R || !w || active !== 'main') return;
  const l = w < 530 ? 48 : 68,
    end = w - 9,
    b = h - 25,
    mid = 22 + (b - 22) * 0.52,
    dur = R.t.at(-1),
    xx = (t) => l + ((end - l) * t) / dur,
    x = (i) => xx(R.t[i]);
  scaleX = (p) => Math.max(0, Math.min(1, (p - l) / (end - l))) * dur;
  const vals = R.x.map((v) => v[channel]),
    scores = A.evidence.map((v) => (v.length ? Math.max(...v.map(Math.abs)) : 0));
  const max = Math.max(...vals),
    min = Math.min(...vals),
    top = Math.max(D.params.limit * 1.25, Math.max(...scores)) * 1.12;
  const y = (i) => mid - 10 - ((vals[i] - min) / (max - min || 1)) * (mid - 42),
    z = (i) => b - 7 - (scores[i] / top) * (b - mid - 20);
  const colors = ['#008e7e', '#ee7642'];
  let s = '';
  if ($('labels').checked)
    for (const [a, c] of spans(R.y)) s += rect(x(a), 21, x(c) - x(a), b - 21, '#fff1e9');
  for (const [a, c] of spans(A.alarms)) s += rect(x(a), b - 3, x(c) - x(a), 4, '#e96c3e');
  const ticks = w < 500 ? 4 : 8;
  for (let j = 0; j <= ticks; j++) {
    const t = (dur * j) / ticks,
      p = xx(t);
    s +=
      line(p, 21, p, b, '#dfe8e9', '3 3') +
      txt(p, b + 18, time(t), '', j === 0 ? 'start' : j === ticks ? 'end' : 'middle');
  }
  for (const v of [22, mid, b]) s += line(l, v, end, v, '#d9e3e5');
  const d = digits[channel],
    threshold = b - 7 - (D.params.limit / top) * (b - mid - 20);
  s +=
    txt(0, 15, units[channel], 'unit') +
    txt(l - 10, 36, fmt(max, d), '', 'end') +
    txt(l - 10, mid - 10, fmt(min, d), '', 'end');
  s += txt(0, mid + 16, 'Оценка', 'unit') + txt(l - 10, b, 0, '', 'end');
  s +=
    line(l, threshold, end, threshold, '#e98b61', '5 4') +
    txt(l - 10, Math.min(b - 14, Math.max(mid + 31, threshold + 3)), fmt(D.params.limit, 1), '', 'end');
  for (const [idx, d] of [
    trace(R.t, x, y),
    trace(R.t, x, (i) => (A.evidence[i].length ? z(i) : null)),
  ].entries())
    s +=
      '<path d="' +
      d +
      '" stroke="' +
      colors[idx] +
      '" fill="none" stroke-width="1.45" stroke-linejoin="round"/>';
  s += '<g id="cross"></g>';
  $('plot').innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '">' + s + '</svg>';
  cursor = (i) => {
    const p = x(i),
      u = Math.min(end - 31, Math.max(l + 31, p));
    let m =
      line(p, 20, p, b, '#203d49') +
      '<rect rx="5" x="' +
      (u - 31) +
      '" width="62" height="20" fill="#162f3b"/>' +
      txt(u, 14, time(R.t[i]), 'badge', 'middle');
    for (const [k, v] of [y(i), z(i)].entries())
      if (!k || A.evidence[i].length)
        m +=
          '<circle cx="' +
          p +
          '" cy="' +
          v +
          '" fill="' +
          colors[k] +
          '" stroke="white" r="4.3" stroke-width="2"/>';
    $('cross').innerHTML = m;
  };
  cursor(index);
}
function point(e) {
  const t = scaleX(e.clientX - $('plot').getBoundingClientRect().left);
  let lo = 0,
    hi = R.t.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (R.t[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  seek(lo && t - R.t[lo - 1] < R.t[lo] - t ? lo - 1 : lo);
}

function results() {
  const group = $('split').value,
    m = $('detailMethod').value;
  const sets = D.report.groups[group],
    control = group === 'control';
  $('samples').textContent = sets.adaptive.points.toLocaleString('ru') + ' отсчётов после калибровки';
  $('summary').innerHTML = Object.entries(methods)
    .map(([k, name]) => {
      const a = sets[k];
      return (
        '<tr class="' +
        (k === m ? 'marked' : '') +
        '">' +
        [
          name,
          control ? '—' : fmt(a.f1, 3),
          control ? '—' : pct(a.precision),
          control ? '—' : pct(a.recall),
          pct(a.fpr),
          control ? '—' : a.detected + ' / ' + a.events,
          control ? '—' : a.within_60s,
          a.false_starts,
          a.median_delay == null ? '—' : fmt(a.median_delay, a.median_delay % 1 ? 1 : 0) + ' с',
        ]
          .map((t) => '<td>' + t + '</td>')
          .join('') +
        '</tr>'
      );
    })
    .join('');
  const a = sets[m];
  $('conclusion').textContent = control
    ? 'На записи без аномалий каждое срабатывание ложно. Длинный температурный дрейф особенно заметен при фиксированной опоре.'
    : methods[m] +
      ' · Тревога совпала с разметкой в ' +
      a.tp +
      ' отсчётах, вышла за её границы в ' +
      a.fp +
      '. Пропущено событий — ' +
      (a.events - a.detected) +
      '. Задержка учитывает только события с новой тревогой внутри разметки.';
  $('details').innerHTML = Object.entries(D.report.files)
    .filter(([k, v]) => (group === 'all' ? k !== 'normal' : v.group === group))
    .map(([k, v]) => {
      const r = v[m],
        delay = r.delays[0];
      return (
        '<tr><td>' +
        k +
        '</td><td>' +
        title(k) +
        '</td><td class="' +
        (control ? '' : delay == null ? 'crit' : 'good') +
        '">' +
        (control ? '—' : delay == null ? 'Пропущено' : '+' + delay + ' с') +
        '</td><td>' +
        (control ? '—' : fmt((2 * r.tp) / Math.max(1, 2 * r.tp + r.fp + r.fn), 3)) +
        '</td><td>' +
        r.false_starts +
        '</td><td>' +
        r.quality +
        '</td><td><button class="link" data-key="' +
        k +
        '">Открыть ' +
        icon('arrow') +
        '</button></td></tr>'
      );
    })
    .join('');
}
let check = 0;
const tests = [
  [
    'Повтор фрагмента',
    '24 кадра из предыдущего интервала',
    'Восемь каналов повторяют более ранний блок. Время продолжает идти. Для срабатывания нужны шесть подряд совпавших векторов.',
    'Проверьте буфер шлюза и журналы повторной доставки. По одному совпадению нельзя определить причину повтора.',
  ],
  [
    'Замирание датчиков',
    'Все восемь значений неизменны',
    'В 24 кадрах сохранены одни и те же показания. Детектор проверяет шесть подряд одинаковых полных векторов.',
    'Проверьте обновление данных на стороне источника. Постоянное значение одного датчика не вызывает этот сигнал.',
  ],
  [
    'Разрыв времени',
    'Добавлена пауза 20 секунд',
    'Время между соседними измерениями превысило 5 секунд. Быстрый фильтр и подтверждение тревоги сброшены.',
    'Сверьте время на источнике и приёмнике, проверьте потери при сборе данных. Пропуск нельзя считать штатным состоянием.',
  ],
  [
    'Без изменений',
    'Отрицательный контроль',
    'Исходный фрагмент той же записи. Данные не модифицировались. Детектор не должен выдавать предупреждений.',
    'Проверка относится к выбранному фрагменту. Здесь проверяется качество потока, отдельно от состояния насоса.',
  ],
];
function lab() {
  const c = D.checks[check],
    t = tests[check],
    rows = c.frames;
  $('examples').innerHTML = tests
    .map(
      (v, i) =>
        '<button data-test="' +
        i +
        '" class="' +
        (i === check ? 'selected' : '') +
        '">' +
        v[0] +
        '<small>' +
        v[1] +
        '</small></button>',
    )
    .join('');
  $('testName').textContent = t[0];
  $('testInfo').textContent = t[2];
  $('why').textContent = t[3];
  $('verdict').textContent = c.passed ? 'Проверка пройдена' : 'Ошибка';
  $('verdict').className = c.passed ? 'good' : 'crit';
  const width = $('labplot').clientWidth || 540,
    n = rows.length,
    ts = rows.map((r) => Date.parse(r.time.replace(' ', 'T') + 'Z') / 1000);
  const vals = rows.map((r) => r.x[2]),
    lo = Math.min(...vals),
    hi = Math.max(...vals);
  const x = (i) => 4 + ((width - 9) * (ts[i] - ts[0])) / (ts[n - 1] - ts[0]),
    y = (i) => 95 - (61 * (vals[i] - lo)) / (hi - lo || 1);
  const pos = c.start - rows[0].index,
    at = c.actual == null ? null : c.actual - rows[0].index;
  let svg = txt(4, 14, 'Ток, А', 'unit') + line(4, 100, width - 5, 100, '#dbe5e7');
  if (check === 0) svg += rect(x(pos - 70), 20, x(pos + c.length - 70) - x(pos - 70), 78, '#ddf5ef');
  if (check < 3)
    svg +=
      check === 2
        ? rect(x(pos - 1), 20, x(pos) - x(pos - 1), 78, '#fff2e7')
        : rect(x(pos), 20, x(pos + c.length) - x(pos), 78, '#fff2e7');
  svg += '<path stroke="#008b7b" fill="none" stroke-width="1.7" d="' + trace(ts, x, y) + '"/>';
  if (at != null)
    svg += line(x(at), 20, x(at), 100, '#df5f2d') + txt(x(at), 14, '#' + c.actual, '', 'middle');
  for (const i of [0, n - 1]) svg += txt(x(i), 116, rows[i].time.slice(-8), '', i ? 'end' : 'start');
  $('labplot').innerHTML = '<svg viewBox="0 0 ' + width + ' 120">' + svg + '</svg>';
  $('labkey').textContent =
    at == null
      ? 'Нет предупреждений о качестве данных.'
      : (check === 0 ? 'Зелёный фон — исходный блок, оранжевый — повтор. ' : '') +
        'Изменение с #' +
        c.start +
        ' · первое предупреждение на #' +
        c.actual +
        ' · ' +
        (ts[at] - ts[pos]) +
        ' с от начала изменения.';
  $('labrows').innerHTML = rows
    .slice(pos - 2, pos + 9)
    .map(
      (r) =>
        '<tr class="' +
        (r.index === c.actual ? 'marked' : '') +
        '"><td>#' +
        r.index +
        '</td><td>' +
        r.time.slice(-8) +
        '</td>' +
        [0, 2, 6, 7].map((j) => '<td>' + fmt(r.x[j], 5) + '</td>').join('') +
        '<td class="' +
        (r.quality ? 'crit' : '') +
        '">' +
        (kinds[r.quality] ?? 'В норме') +
        '</td></tr>',
    )
    .join('');
}
function save() {
  const local = key === 'local';
  const event = {
    project: 'RotorLens 1.0',
    source: local ? 'Local CSV' : 'SKAB v0.9',
    doi: local ? null : '10.34740/KAGGLE/DSV/1693952',
    recording: local ? R.filename : key,
    method: M,
    parameters: D.params,
    frame: index,
    timestamp: wholeStamp(R.start, R.t[index]),
    label: local ? null : R.y[index],
    calibrated: Boolean(A.evidence[index].length),
    alarm: !!A.alarms[index],
    quality: R.q[index] ?? null,
    channels: D.channels.map((name, j) => ({
      name,
      value: R.x[index][j],
      unit: units[j],
      initialMean: R.center[j],
      scale: R.scale[j],
      deviation: A.evidence[index][j] ?? null,
    })),
    alarmStarts: A.edges.map((i) => ({
      frame: i,
      time: wholeStamp(R.start, R.t[i]),
      label: local ? null : R.y[i],
    })),
    referenceStart: R.y.indexOf(1) < 0 ? null : stamp(R.y.indexOf(1)),
    metrics: D.report.files[key]?.[M] ?? null,
    note: 'Research demonstration. Signals do not establish cause.',
  };
  const a = document.createElement('a');
  a.download = 'RotorLens_' + key.replace('/', '_') + '_' + M + '_' + index + '.json';
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(event, null, 2)], { type: 'application/json' }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function connect() {
  $('run').innerHTML = Object.keys(D.runs)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((k) => '<option value="' + k + '">' + k + ' · ' + title(k) + '</option>')
    .join('');
  $('signal').innerHTML = labels
    .map((n, j) => '<option value="' + j + '">' + n + ', ' + units[j] + '</option>')
    .join('');
  $('detailMethod').innerHTML = $('method').innerHTML;
  $('tags').innerHTML = [0, 1, 2, 3]
    .map((n) => '<button class="tag" id="tag' + n + '"></button>')
    .join('');
  document.querySelectorAll('nav button').forEach((b) => (b.onclick = () => page(b.dataset.page)));
  $('load').hidden = true;
  $('main').hidden = false;
  $('run').onchange = () => load($('run').value, M);
  $('method').onchange = () => load(key, $('method').value, true);
  $('signal').onchange = () => choose(+$('signal').value);
  for (const id of ['ranking', 'tags'])
    $(id).onclick = (e) => {
      const el = e.target.closest('button');
      if (el) choose(+el.dataset.col);
    };
  $('labels').onchange = chart;
  $('speed').onchange = () => {
    if (timer !== null) {
      stop();
      playback();
    }
  };
  $('prev').onclick = () => seek(index - 1);
  $('next').onclick = () => seek(index + 1);
  $('play').onclick = playback;
  $('save').onclick = save;
  $('plot').onpointerdown = (e) => {
    $('plot').setPointerCapture(e.pointerId);
    point(e);
  };
  $('plot').onpointermove = (e) => {
    if ($('plot').hasPointerCapture(e.pointerId)) point(e);
  };
  $('plot').onkeydown = (e) => {
    const i = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: R.t.length - 1,
      PageUp: index + 60,
      PageDown: index - 60,
    }[e.key];
    if (i != null) {
      e.preventDefault();
      seek(i);
    }
  };
  $('help').onclick = () => {
    stop();
    $('guide').showModal();
  };
  $('close').onclick = () => $('guide').close();
  setupImport();
  $('split').onchange = $('detailMethod').onchange = results;
  $('details').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) {
      load(b.dataset.key, $('detailMethod').value);
      page('main');
    }
  };
  $('examples').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) {
      check = +b.dataset.test;
      lab();
    }
  };
  new ResizeObserver(() => {
    if (active === 'main') {
      chart();
      linkSensors();
    } else if (active === 'lab') lab();
  }).observe(document.querySelector('main'));
  document.fonts.ready.then(() => linkSensors());
  load('valve1/12', 'adaptive');
  setupModel();
}
(async () => {
  try {
    const bytes = Uint8Array.from(atob($('data').textContent.trim()), (c) => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    D = await new Response(stream).json();
    connect();
  } catch (e) {
    $('load').hidden = false;
    $('load').textContent =
      'Не удалось открыть демо. Используйте современную версию Chrome, Edge, Firefox или Safari.';
    console.error(e);
  }
})();
