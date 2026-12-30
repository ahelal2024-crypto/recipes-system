// التشغيل: node --test tests/calc.test.js   (بدون أي مكتبات)
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const src = html.split('//CALC-START')[1].split('//CALC-END')[0];
const C = new Function(src + 'return {reaches,findCycle,analyzeImport,applyImport,localize,remapTr,recipeLangs,langCode,langDir,XL,parseNum,norm,netPrice,lineCost,costRecipe,checkBackup,demoData}')();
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
  const breakers = [x => x.app = 'x', x => x.version = 3, x => x.materials[0].waste = 100, x => x.materials[0].price = '18', x => x.materials[0].cat = 'toString',
    x => x.recipes[0].ings[0].mid = 'none', x => x.recipes[0].portions = 0, x => x.materials.push(x.materials[0]), x => x.recipes = null];
  for(const b of breakers){ const x = C.demoData(); b(x); assert.throws(() => C.checkBackup(x), b.toString()); }
  assert.throws(() => C.checkBackup(null));
});

/* ===== استيراد Excel والترجمات (كل البيانات هنا وهمية) ===== */
// عناوين القالب الأول (قبل الوحدات والوصفات الفرعية): لازم تفضل مقبولة
const H = {recipes:['الصنف','المطعم','عدد الحصص','سعر بيع الحصة (قبل الضريبة)'], ings:['الصنف','المطعم','القسم','الخامة','الوزن بالجرام'], steps:['الصنف','المطعم','رقم الخطوة','الخطوة'],
  mats:['الخامة','القسم','سعر الكيلو','نسبة الهدر %'], trs:['اللغة','النوع','الصنف','المطعم','الخامة','رقم الخطوة','الترجمة']};
const H2 = Object.fromEntries(Object.entries(C.XL).map(([k, d]) => [k, Object.values(d.cols).map(n => n[0])]));
const book = (o, heads = H) => Object.entries(o).map(([k, rows]) => ({name:C.XL[k].name, rows:[heads[k], ...rows].map((c, i) => ({n:i + 1, c}))}));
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

/* ===== الوحدات والوصفات الفرعية ===== */
test('الوحدات: كيلو ولتر وحبة، مع الهدر', () => {
  near(C.lineCost({price:30, waste:0, unit:'ml'}, 50), 1.5);
  near(C.lineCost({price:.5, waste:0, unit:'pc'}, 4), 2);
  near(C.lineCost({price:.9, waste:10, unit:'pc'}, 3), 3);
  near(C.lineCost({price:18, waste:25}, 500), 12);
});
// صوص: 1 كيلو طماطم بـ 5 + 100 ملي زيت بـ 30 للتر = 8، وزنه بعد الطبخ 800 جم → 0.01 للجرام
// تتبيلة: 200 جم صوص (2) + 1 حبة ليمون (1) = 3، وزنها 150 → 0.02 | الصنف: 300 صوص (3) + 50 تتبيلة (1) + 2 علبة (1) = 5
const nested = () => ({app:'recipes-system', version:2, currency:'ر.س',
  materials:[['t','طماطم','veg',5], ['o','زيت','grocery',30,'ml'], ['l','ليمون','veg',1,'pc'], ['b','علبة','pack',.5,'pc']].map(([id, name, cat, price, unit]) => ({id, name, cat, price, waste:0, demo:false, ...(unit ? {unit} : {})})),
  recipes:[
    {id:'dish', dish:'صنف', rest:'م', portions:2, price:10, ings:[{rid:'sauce', g:300}, {rid:'mar', g:50}, {mid:'b', g:2}], steps:[], demo:false},
    {id:'mar', dish:'تتبيلة', rest:'م', portions:1, price:null, ings:[{rid:'sauce', g:200}, {mid:'l', g:1}], steps:[], demo:false, sub:true, net:150},
    {id:'sauce', dish:'صوص', rest:'م', portions:1, price:null, ings:[{mid:'t', g:1000}, {mid:'o', g:100}], steps:[], demo:false, sub:true, net:800, tr:{en:{dish:'Sauce', steps:[]}}}]});
test('تكلفة جرام الفرعية = تكلفة المكونات ÷ الوزن الصافي، وفرعية داخل فرعية', () => {
  const d = nested(), c = id => C.costRecipe(d.recipes.find(r => r.id === id), d.materials, d.recipes);
  near(c('sauce').total, 8); near(c('sauce').perGram, .01); near(c('mar').perGram, .02);
  near(c('dish').total, 5); near(c('dish').portion, 2.5); near(c('dish').foodCost, 25);
  assert.deepEqual(c('dish').lines.map(l => +l.cost.toFixed(9)), [3,1,1]);
  d.materials[0].price = 13; near(c('dish').total, 300 * .02 + 50 * (200 * .02 + 1) / 150 + 1); // تغيير السعر يوصل لكل المستويات
  d.materials[0].price = null; assert.deepEqual(c('dish').missing, ['طماطم']);
  assert.deepEqual(C.localize(d.recipes[0], 'en', d.materials, d.recipes).ings, ['Sauce','تتبيلة','علبة']);
});
test('منع الدوران', () => {
  const d = nested(); assert.equal(C.findCycle(d.recipes), null);
  assert.ok(C.reaches(d.recipes, 'mar', 'sauce')); assert.ok(!C.reaches(d.recipes, 'sauce', 'mar'));
  assert.deepEqual(C.checkBackup(JSON.parse(JSON.stringify(d))), d);
  d.recipes[2].ings.push({rid:'mar', g:1}); assert.ok(C.findCycle(d.recipes));
  assert.ok(C.costRecipe(d.recipes[0], d.materials, d.recipes).missing.length, 'الحساب لا يعلق');
  assert.throws(() => C.checkBackup(d), /دوران/);
  for(const f of [x => x.recipes[1].net = 0, x => x.recipes[1].sub = false, x => x.recipes[0].ings[0].rid = 'zz', x => x.recipes[0].ings[0].mid = 't', x => x.materials[1].unit = 'kg']){ const x = nested(); f(x); assert.throws(() => C.checkBackup(x), f.toString()); }
});
test('نسخة احتياطية من الإصدار الأول ترجع بنفس البيانات', () => {
  const v1 = {...C.demoData(), version:1}; assert.deepEqual(C.checkBackup(v1), C.demoData());
});
const sheet2 = () => ({
  recipes:[['صنف','م','صنف',2,10,''], ['تتبيلة','م','وصفة فرعية','','',150], ['صوص','م','فرعية','','',800]],
  ings:[['صنف','م','وصفة فرعية','صوص',300,'جرام'], ['صنف','م','وصفة فرعية','تتبيلة',50,''], ['صنف','م','تغليف','علبة',2,'حبة'], ['تتبيلة','م','وصفة فرعية','صوص',200,'جرام'], ['تتبيلة','م','خضار','ليمون',1,''], ['صوص','م','خضار','طماطم جديدة',1000,'جرام'], ['صوص','م','بقالة','زيت',100,'ملي']],
  steps:[], mats:[['طماطم جديدة','خضار',5,'كيلو',0], ['زيت','بقالة',30,'لتر',0], ['ليمون','خضار',1,'حبة',0], ['علبة','تغليف',.5,'حبة',0]], trs:[]});
const go2 = (o, db, ch = {}, pre) => { const p = C.analyzeImport(book(o, H2), db); return {p, r:C.applyImport(p, ch, db, mk, pre)}; };
test('استيراد الفرعية والوحدات يعطي نفس الحساب اليدوي', () => {
  const {p, r} = go2(sheet2(), C.demoData()); assert.deepEqual(p.errors, []);
  const c = C.costRecipe(r.db.recipes[1], r.db.materials, r.db.recipes); near(c.total, 5); near(c.foodCost, 25);
  assert.equal(r.db.materials.find(m => m.name === 'زيت').unit, 'ml'); assert.equal(r.db.recipes[0].id, 'demo');
});
test('استيراد: أخطاء الوحدات والفرعية والدوران', () => {
  const errs = f => { const o = sheet2(); f(o); const {p, r} = go2(o, C.demoData()); return {e:p.errors.map(x => x.sheet + x.row), ok:p.recipes.filter(x => x.ok).map(x => x.dish), r}; };
  const u = errs(o => o.ings[6][5] = 'جرام'); assert.deepEqual(u.e.sort(), ['المكونات8','الوصفات2','الوصفات3'].sort()); assert.deepEqual(u.ok, []);
  assert.ok(errs(o => o.ings[2][5] = 'كرتونة').e.includes('المكونات4'));
  assert.ok(errs(o => o.recipes[2][5] = '').ok.length === 0);
  assert.ok(errs(o => o.ings[0][3] = 'مجهولة').e.includes('المكونات2'));
  assert.ok(errs(o => o.mats.push(['بصل','خضار',5,'حبة',0])).e.includes('أسعار الخامات6'));
  const loop = errs(o => o.ings.push(['صوص','م','وصفة فرعية','تتبيلة',5,'جرام'])); assert.deepEqual(loop.ok, []); assert.equal(loop.r.db.recipes.length, 1);
});
test('استيراد: تحديث يعمل دوراناً مع وصفات محفوظة يُرفض، ونسخة جديدة تُقبل', () => {
  const o = {recipes:[['صوص','م','وصفة فرعية','','',500]], ings:[['صوص','م','وصفة فرعية','تتبيلة',10,'جرام']]}, db = nested();
  const p = C.analyzeImport(book(o, H2), db), id = p.asks[0].id;
  assert.throws(() => C.applyImport(p, {[id]:'u:sauce'}, db, mk), /مكونات نفسها/);
  assert.ok(C.applyImport(p, {[id]:'u:sauce'}, db, mk, true).problem);
  assert.equal(C.applyImport(p, {[id]:'copy'}, db, mk).db.recipes.length, 4);
  assert.deepEqual(db, nested());
});
test('استيراد: الفرعية المستخدمة لا تتحول لصنف، وتحديثها يصل لتكلفة الوصفات', () => {
  const bad = go2({recipes:[['صوص','م','صنف',1,5,'']], ings:[['صوص','م','خضار','طماطم',10,'جرام']]}, nested(), {}, true); assert.ok(!bad.p.recipes[0].ok);
  const o = {recipes:[['صوص','م','','','',1000]], ings:[['صوص','م','خضار','طماطم',4000,'جرام']]}, db = nested(), p = C.analyzeImport(book(o, H2), db);
  const d = C.applyImport(p, {[p.asks[0].id]:'u:sauce'}, db, mk).db; near(C.costRecipe(d.recipes[2], d.materials, d.recipes).perGram, .02);
  near(C.costRecipe(d.recipes[0], d.materials, d.recipes).lines[0].cost, 6);
});
