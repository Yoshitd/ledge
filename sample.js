// Sample pages for the browser preview. Invented content, kept in memory only.
import { newPage, pathFor, toFile } from './pages.js';

const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const day = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const col = (id, name, type, options) => ({ id, name, type, ...(options && { options }) });
const make = (id, title, hours, more) => newPage({ id, title, created: ago(hours + 30), updated: ago(hours), ...more });
const entry = (id, h, more) => { const d = new Date(ago(h)); return make(id, `${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`, h, more); };

function pages() {
  const st = col('stat01', 'Статус', 'select', ['За снимане', 'Заснето', 'Монтирано']);
  const shot = (id, title, order, status, scene, size, light, h) => make(id, title, h, { parent: 'shots1', order, cells: { stat01: status, scen01: scene, size01: size, lite01: light } });
  const task = (id, title, order, status, due, subj, h) => make(id, title, h, { parent: 'exams1', order, cells: { es0001: status, ed0001: day(due), et0001: subj } });
  return [
    make('study1', 'Изпитна сесия', 5, { order: 1, body: 'Всичко за сесията на едно място. Планът е по [Изпити и задачи](ledge:exams1).\n\n- [x] Да принтирам конспекта по анализ\n- [x] Да събера старите контролни\n- [ ] Да реша задачите от лекция 9\n- [ ] Да питам за формулите, които са позволени' }),
    make('eigen1', 'Собствени стойности', 2, { parent: 'study1', order: 1, tags: ['алгебра', 'изпит'], body: `Лекция 9. Свързана с [Изпитна сесия](ledge:study1).

## Основната идея

Собственият вектор *не променя посоката си*, когато матрицата действа върху него. Променя се само дължината, и то точно **λ** пъти.

$$
A v = \\lambda v
$$

| Матрица | Собствени стойности | Какво прави |
| --- | --- | --- |
| Отражение | 1 и −1 | Обръща едната посока |
| Проекция | 0 и 1 | Маха едната посока |
| Завъртане на 90° | няма реални | Няма посока, която остава |

## Проверка с код

\`\`\`python
import numpy as np
A = np.array([[2, 1], [1, 2]])
print(np.linalg.eig(A).eigenvalues)  # [3. 1.]
\`\`\`

> Ако детерминантата на A − λI е нула, значи има вектор, който матрицата изпраща в нула.

- [x] Да преговоря детерминанти
- [ ] Да реша 3 задачи с матрици 3 на 3
- [ ] Защо симетричните матрици винаги имат реални стойности?` }),
    make('exams1', 'Изпити и задачи', 7, { parent: 'study1', order: 2, kind: 'list', view: 'table', columns: [col('es0001', 'Статус', 'select', ['Предстои', 'Уча', 'Готово']), col('ed0001', 'Дата', 'date'), col('et0001', 'Предмет', 'text')] }),
    task('extsk1', 'Писмен изпит', 1, 'Уча', 12, 'Линейна алгебра', 20), task('extsk2', 'Курсова работа', 2, 'Предстои', 19, 'Операционни системи', 30), task('extsk3', 'Устен изпит', 3, 'Предстои', 26, 'Анализ', 31), task('extsk4', 'Домашно 4', 4, 'Готово', -3, 'Дискретна математика', 60),
    make('code01', 'Tiny HTTP Server', 26, { order: 2, tags: ['code', 'rust'], body: `A server small enough to understand completely. No framework.

## What Works

- [x] Parse the request line
- [x] Serve files from one folder
- [ ] Keep-alive
- [ ] Limit the header size

## The Part That Took A Day

\`..\` in a path must never leave the folder. Resolve first, compare second:

\`\`\`rust
let full = root.join(path).canonicalize()?;
if !full.starts_with(&root) { return Err(Forbidden); }
\`\`\`

Next: read about [HTTP pipelining](https://developer.mozilla.org/) and decide if it is worth it.` }),
    make('film01', 'Късометражен филм', 9, { order: 3, tags: ['филм'], body: `Един човек намира чужд бележник в трамвая и започва да изпълнява задачите в него.

## Настроение

Зима, ранна вечер, жълти прозорци. Камерата е **винаги от едната страна** на героя, докато не върне бележника.

![Скица на кадъра в трамвая](../Assets/tram-sketch.png)

## Какво липсва

1. Разрешение за снимане в депото
2. Втори микрофон
3. Бележник, който изглежда използван` }),
    make('shots1', 'Кадри', 3, { parent: 'film01', order: 1, kind: 'list', view: 'board', columns: [st, col('scen01', 'Сцена', 'number'), col('size01', 'План', 'text'), col('lite01', 'Нощ', 'check')] }),
    shot('shot01', 'Трамваят идва', 1, 'Заснето', 1, 'Общ', true, 40), shot('shot02', 'Бележникът на седалката', 2, 'Заснето', 1, 'Детайл', undefined, 41), shot('shot03', 'Ръката спира', 3, 'За снимане', 2, 'Едър', undefined, 3), shot('shot04', 'Прозорецът отвън', 4, 'За снимане', 2, 'Среден', true, 44), shot('shot05', 'Депото', 5, 'За снимане', 4, 'Общ', true, 45), shot('shot06', 'Първата страница', 6, 'Монтирано', 1, 'Детайл', undefined, 80),
    make('home01', 'Неща за вкъщи', 50, { order: 4, body: '- [ ] Крушка за коридора, E27\n- [ ] Да върна книгата в библиотеката\n- [x] Да поправя колелото\n\n## Супа от леща\n\nЛеща, морков, лук, *много* чубрица. Около 35 минути.' }),
    make('week01', 'Week Plan', 15, { order: 5, body: '## This Week\n\n- [x] Finish the file server\n- [ ] Edit the tram scene\n- [ ] Two problem sets\n\n## Friday\n\nNothing planned on purpose.' }),
    make('read01', 'Why Text Files Outlive Apps', 4, { kind: 'saved', url: 'https://example.com/text-files', body: 'A plain file has one great habit: it does not care which program opens it.\n\nMost notes from twenty years ago are gone because the program that wrote them is gone. The ones that stayed are the ones anybody can open.\n\n## Three Small Rules\n\n1. One note, one file.\n2. Names a person can read.\n3. Nothing important hidden in a database.' }),
    make('read02', 'Как се снима на слаба светлина', 28, { kind: 'saved', url: 'https://example.com/slaba-svetlina', body: 'Отворете блендата, преди да вдигате ISO. Един прозорец отстрани често е по-добър от три лампи.\n\n**Правилото:** първо преместете човека към светлината, после светлината към човека.' }),
    make('read03', 'Allocators From Scratch', 90, { kind: 'saved', url: 'https://example.com/allocators', done: true, body: 'A bump allocator is ten lines long and faster than anything else, as long as you never free one thing at a time.' }),
    entry('jour01', 1, { kind: 'journal', created: ago(1), body: 'Днес най-после ми стана ясно защо собствените вектори са важни. Не е заради формулата, а защото показват посоките, които системата пази.' }),
    entry('jour02', 25, { kind: 'journal', created: ago(25), body: 'Идея за последния кадър: бележникът е отново на седалката, но вече с една нова задача, написана с друг почерк.' }),
    entry('jour03', 50, { kind: 'journal', created: ago(50), body: 'The path check works. I wrote the test first this time and it caught the encoded dots.' }),
    make('gone01', 'Стар план', 200, { order: 9, trashed: ago(48), body: 'Вече не важи.' }),
  ];
}

const css = (n) => getComputedStyle(document.body).getPropertyValue(n).trim();
function canvas(w, h, draw) { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); draw(c.getContext('2d'), w, h); return c; }

/** A drawn frame: tram, window, figure. */
const sketch = () => canvas(900, 420, (g, w, h) => {
  g.fillStyle = css('--scrap'); g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = css('--on-scrap'); g.lineWidth = 5; g.lineJoin = g.lineCap = 'round';
  g.strokeRect(24, 24, w - 48, h - 48); g.beginPath(); g.roundRect(120, 90, 620, 220, 26); g.stroke();
  for (let i = 0; i < 4; i++) { g.beginPath(); g.roundRect(150 + i * 146, 120, 118, 90, 8); if (i === 2) { g.save(); g.fillStyle = css('--accent'); g.fill(); g.restore(); } g.stroke(); }
  g.beginPath(); g.moveTo(60, 340); g.lineTo(840, 340); g.moveTo(400, 90); g.lineTo(430, 50); g.lineTo(470, 90); g.stroke();
  for (const x of [220, 620]) { g.beginPath(); g.arc(x, 322, 20, 0, 7); g.stroke(); }
  g.beginPath(); g.arc(501, 158, 15, 0, 7); g.fill(); g.fillRect(480, 178, 42, 32);
});

export async function sampleFiles() {
  const files = Object.fromEntries(pages().map((p) => [pathFor(p), toFile(p)]));
  const blob = await new Promise((r) => sketch().toBlob(r));
  files['~/Ledge/Assets/tram-sketch.png'] = new Uint8Array(await blob.arrayBuffer());
  return files;
}

const SHOTS = [
  ['Screenshot', 5, 'cargo test\nrunning 14 tests\ntest path::rejects_encoded_dots ... ok\ntest result: ok. 14 passed'],
  ['Екранна снимка', 34, 'Разписание на трамваите\nЛиния 5\n17:42 17:57 18:12\nДепо Красно село'],
  ['Screenshot', 60, 'Lecture 9\nEigenvalues and eigenvectors\ndet(A - λI) = 0'],
  ['Екранна снимка', 110, 'Рецепта\nСупа от леща\n250 г леща\n1 морков\nчубрица'],
  ['Screenshot', 150, 'error: borrowed value does not live long enough\n--> src/main.rs:41:18'],
  ['Screenshot', 230, 'Library\nYour book is due in 3 days\nRenew online'],
];
export const sampleShots = {
  langs: ['bg-BG', 'en-US'],
  items: SHOTS.map(([kind, h, text]) => { const mtime = Date.now() - h * 3600e3, d = new Date(mtime + 7.2e6).toISOString(), name = `${kind} ${d.slice(0, 10)} ${kind === 'Screenshot' ? 'at' : 'в'} ${d.slice(11, 19).replaceAll(':', '.')}.png`; return { path: `~/Desktop/${name}`, name, mtime, text, failed: false }; }),
  thumb: async (item) => canvas(480, 300, (g, w, h) => {
    g.fillStyle = css('--scrap-edge'); g.fillRect(0, 0, w, h); g.fillStyle = css('--scrap'); g.fillRect(0, 0, w, 34); g.fillStyle = css('--on-scrap');
    for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(20 + i * 20, 17, 5, 0, 7); g.fill(); }
    g.font = `600 22px ${css('--font-mono')}`; item.text.split('\n').forEach((l, i) => g.fillText(l.slice(0, 34), 22, 80 + i * 38));
  }).toDataURL(),
};
