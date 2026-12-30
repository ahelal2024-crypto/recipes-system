// التشغيل: node --test tests/calc.test.js   (بدون أي مكتبات)
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const src = html.split('//CALC-START')[1].split('//CALC-END')[0];
const C = new Function(src + 'return {analyzeImport,applyImport,localize,remapTr,recipeLangs,langCode,langDir,XL,parseNum,norm,netPrice,lineCost,costRecipe,checkBackup,demoData}')();
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('الهدر: 18 للكيلو بهدر 25% = 24 فعلي', () => {
  near(C.netPrice({price:18, waste:25}), 24);
  near(C.lineCost({price:18, waste:25}, 500), 12);
  near(C.lineCost({price:10, waste:0}, 250), 2.5);
});
test('الوصفة التجريبية مقابل حساب يدوي', () => {
  const d = C.demoData(), c = C.costRecipe(d.recipes[0], d.materials);
  // دجاج 1.2×24=28.8 | بصل .27×4÷.9=1.2 | طماطم .19×5÷.95=1 | رز 8 | زيت .9 | بهارات 1 | ملح .04
  near(c.total, 40.94); near(c.portion, 10.235); near(c.foodCost, 10.235 / 28 * 100);
  assert.deepEqual(c.missing, []);
});
test('خامة بدون سعر تظهر كناقصة، والسعر صفر مقبول', () => {
  const ms = [{id:'a', name:'أ', price:null, waste:0}, {id:'b', name:'ب', price:0, waste:0}];
  const c = C.costRecipe({ings:[{mid:'a', g:5}, {mid:'b', g:5}], portions:1, price:10}, ms);
  assert.deepEqual(c.missing, ['أ']);
});
test('بدون سعر بيع لا توجد نسبة فود كوست', () => {
  const d = C.demoData();
  assert.equal(C.costRecipe({...d.recipes[0], price:null}, d.materials).foodCost, null);
});
test('قراءة الأرقام', () => {
  for(const [s, n] of [['١٥٠٠',1500], ['١٢٫٥',12.5], ['١٬٥٠٠',1500], ['1,500',1500], ['0,125',.125], ['12,5',12.5], [' 7 ',7], ['0',0], ['.5',.5]]) assert.equal(C.parseNum(s), n, s);
  for(const s of ['', '-5', 'abc', '1.2.3', '1e5', null]) assert.equal(C.parseNum(s), null, String(s));
});
test('البحث يتجاهل الهمزات والتشكيل والتاء المربوطة', () => {
  assert.equal(C.norm('كَبْسة  أرز'), C.norm('كبسه ارز'));
});
test('النسخة الاحتياطية: السليمة ترجع كما هي والتالفة تُرفض', () => {
  const d = C.demoData();
  assert.deepEqual(C.checkBackup(JSON.parse(JSON.stringify(d))), d);
  const breakers = [x => x.app = 'x', x => x.version = 2, x => x.materials[0].waste = 100, x => x.materials[0].price = '18', x => x.materials[0].cat = 'toString',
    x => x.recipes[0].ings[0].mid = 'none', x => x.recipes[0].portions = 0, x => x.materials.push(x.materials[0]), x => x.recipes = null];
  for(const b of breakers){ const x = C.demoData(); b(x); assert.throws(() => C.checkBackup(x), b.toString()); }
  assert.throws(() => C.checkBackup(null));
});

/* ===== استيراد Excel والترجمات (كل البيانات هنا وهمية) ===== */
const H = Object.fromEntries(Object.entries(C.XL).map(([k, d]) => [k, Object.values(d.cols).map(n => n[0])]));
const book = o => Object.entries(o).map(([k, rows]) => ({name:C.XL[k].name, rows:[H[k], ...rows].map((c, i) => ({n:i + 1, c}))}));
let seq = 0; const mk = () => 'new' + ++seq;
const sample = () => ({
  recipes:[['صنف أ','مطعم ١',2,20], ['صنف ب','مطعم ١','٤','']],
  ings:[['صنف أ','مطعم ١','بروتين','خامة س',500], ['صنف أ','مطعم ١','خضار','بصل',90], ['صنف ب','مطعم ١','بهارات','خامة ص','١٢٫٥']],
  steps:[['صنف أ','مطعم ١',2,'الخطوة الثانية'], ['صنف أ','مطعم ١',1,'الخطوة الأولى'], ['صنف ب','مطعم ١','','خطوة']],
  mats:[['خامة س','بروتين',18,'25%']],
  trs:[['English','الاسم','صنف أ','مطعم ١','','','Dish A'], ['bn','خطوة','صنف أ','مطعم ١','',1,'প্রথম ধাপ'], ['البنغالية','خامة','','','بصل','','পেঁয়াজ'], ['English','الاسم','كبسة دجاج','','','','Chicken Kabsa']]
});
const run = (o, db = C.demoData(), ch = {}) => { const p = C.analyzeImport(book(o), db); return {p, r:C.applyImport(p, ch, db, mk), db}; };

test('الاستيراد يضيف ولا يمسح، والتكلفة مطابقة لحساب يدوي', () => {
  const db = C.demoData(), before = JSON.stringify(db), {p, r} = run(sample(), db);
  assert.deepEqual(p.errors, []); assert.deepEqual(p.asks, []);
  assert.equal(JSON.stringify(db), before, 'البيانات الحالية لا تتغير أثناء التحليل');
  const kept = C.demoData().recipes[0]; kept.tr = {en:{dish:'Chicken Kabsa', steps:kept.steps.map(() => '')}};
  assert.deepEqual(r.db.recipes[0], kept);
  assert.equal(r.db.recipes.length, 3); assert.equal(r.db.materials.length, 9);
  const a = r.db.recipes[1], c = C.costRecipe(a, r.db.materials);
  near(c.total, 12 + .4); near(c.portion, 6.2); near(c.foodCost, 31); // .5×18÷.75=12 | بصل .09×4÷.9=.4
  assert.deepEqual(a.steps, ['الخطوة الأولى','الخطوة الثانية']);
  assert.deepEqual(a.tr.bn.steps, ['প্রথম ধাপ','']); assert.equal(a.tr.en.dish, 'Dish A');
  assert.equal(r.db.recipes[2].ings[0].g, 12.5);
  assert.deepEqual(C.costRecipe(r.db.recipes[2], r.db.materials).missing, ['خامة ص']);
});
test('وصفة موجودة: لازم اختيار، والتحديث يحافظ على الرقم والترجمات', () => {
  const db = run(sample()).r.db, o = sample();
  o.recipes = [['صنف أ','مطعم ١',5,'']]; o.ings = [['صنف أ','مطعم ١','خضار','بصل',100]]; o.steps = [['صنف أ','مطعم ١',1,'الخطوة الأولى']]; o.mats = []; o.trs = [];
  const p = C.analyzeImport(book(o), db), id = p.asks[0].id, old = db.recipes[1];
  assert.equal(p.asks.length, 1);
  assert.throws(() => C.applyImport(p, {}, db, mk));
  const u = C.applyImport(p, {[id]:'u:' + old.id}, db, mk).db;
  assert.equal(u.recipes.length, 3); assert.equal(u.recipes[1].id, old.id); assert.equal(u.recipes[1].portions, 5);
  assert.equal(u.recipes[1].price, 20, 'السعر الفارغ لا يمسح الموجود');
  assert.equal(u.recipes[1].tr.en.dish, 'Dish A'); assert.deepEqual(u.recipes[1].tr.bn.steps, ['প্রথম ধাপ']);
  const n = C.applyImport(p, {[id]:'copy'}, db, mk).db;
  assert.equal(n.recipes.length, 4); assert.deepEqual(n.recipes[1], old);
  assert.equal(C.applyImport(p, {[id]:'skip'}, db, mk).db.recipes.length, 3);
});
test('سعر أو ترجمة مختلفة لخامة موجودة لا تتغير إلا بموافقة', () => {
  const db = run(sample()).r.db, o = {mats:[['بصل','خضار',9,'']], trs:[['bn','خامة','','','بصل','','অন্য']]};
  const p = C.analyzeImport(book(o), db); assert.equal(p.asks.length, 1); assert.equal(p.asks[0].lines.length, 2);
  const get = v => C.applyImport(p, {[p.asks[0].id]:v}, db, mk).db.materials.find(m => m.name === 'بصل');
  assert.equal(get('keep').price, 4); assert.equal(get('keep').tr.bn, 'পেঁয়াজ');
  assert.equal(get('update').price, 9); assert.equal(get('update').waste, 10); assert.equal(get('update').tr.bn, 'অন্য');
});
test('الأخطاء تظهر برقم الصف والوصفة الخاطئة لا تُستورد', () => {
  const o = sample();
  o.recipes.push(['صنف ج','مطعم ١',0,10], ['صنف أ','مطعم ١',3,5], ['صنف د','',1,1], ['صنف هـ','مطعم ١',1,1]);
  o.ings.push(['صنف ب','مطعم ١','خضار','بصل',-5], ['مش موجود','مطعم ١','خضار','بصل',5], ['صنف ج','مطعم ١','حاجة','بصل',5]);
  o.steps.push(['صنف أ','مطعم ١',1,'رقم مكرر']); o.mats.push(['خامة ع','بقالة','abc',0], ['خامة غ','بقالة',1,100]); o.trs.push(['en','خطوة','صنف ب','مطعم ١','',9,'x'], ['en','خامة','','','مجهولة','','x']);
  const {p, r} = run(o), at = p.errors.map(e => e.sheet + e.row);
  for(const x of ['الوصفات4','الوصفات5','الوصفات6','الوصفات7','المكونات5','المكونات6','المكونات7','الخطوات5','أسعار الخامات3','أسعار الخامات4','الترجمات6','الترجمات7']) assert.ok(at.includes(x), x);
  assert.equal(r.db.recipes.length, 1); assert.equal(r.n.added, 0);
});
test('خلية خطأ من Excel في السعر أو الهدر تظهر كخطأ وليست كفراغ', () => {
  const o = sample(); o.recipes[0][3] = '#REF!'; o.mats.push(['خامة ع','بقالة','#N/A',0], ['خامة غ','بقالة',5,'#DIV/0!']);
  assert.deepEqual(run(o).p.errors.map(e => e.sheet + e.row), ['أسعار الخامات3','أسعار الخامات4','الوصفات2']);
});
test('ملف بشكل مختلف يُرفض، وعمود ناقص يظهر كخطأ واحد', () => {
  assert.throws(() => C.analyzeImport([{name:'Sheet1', rows:[{n:1, c:['a']}]}], C.demoData()));
  const b = book(sample()); b[1].rows[0].c = H.ings.slice(0, 4);
  assert.equal(C.analyzeImport(b, C.demoData()).errors.filter(e => e.sheet === 'المكونات').length, 1);
});
test('اللغات والاتجاه والرجوع للأصل', () => {
  assert.deepEqual(['English','বাংলা','بنغالي','الأردية','EN'].map(C.langCode), ['en','bn','bn','ur','en']);
  assert.deepEqual(['','ar','ur','en','bn'].map(l => C.langDir(l)), ['rtl','rtl','rtl','ltr','ltr']);
  assert.equal(C.langCode('ייִדיש'), 'x-ייִדיש'); assert.equal(C.langDir('x-a', 'שלום'), 'rtl'); assert.equal(C.langDir('x-b', 'Hallo'), 'ltr');
  const d = run(sample()).r.db, a = d.recipes[1], bn = C.localize(a, 'bn', d.materials);
  assert.equal(bn.dish, 'صنف أ'); assert.deepEqual(bn.ings, ['خامة س','পেঁয়াজ']); assert.equal(bn.missing, 3); assert.equal(bn.dir, 'ltr');
  assert.deepEqual(C.recipeLangs(a, d.materials), ['bn','en']);
});
test('تعديل نص خطوة يُسقط ترجمتها فقط', () => {
  const tr = C.remapTr({dish:'أ', steps:['١','٢'], tr:{en:{dish:'A', steps:['one','two']}}}, 'أ', ['٢','جديدة']);
  assert.deepEqual(tr, {en:{dish:'A', steps:['two','']}});
});
test('النسخ الاحتياطية: القديمة بدون ترجمات تعمل، والجديدة تحافظ على الترجمات', () => {
  const old = C.demoData(); assert.ok(!('tr' in C.checkBackup(old).recipes[0]));
  const d = run(sample()).r.db; assert.deepEqual(C.checkBackup(JSON.parse(JSON.stringify(d))), d);
  d.recipes[1].tr.en.steps = []; assert.throws(() => C.checkBackup(d));
});
