// التشغيل: node --test tests/calc.test.js   (بدون أي مكتبات)
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const src = html.split('//CALC-START')[1].split('//CALC-END')[0];
const C = new Function(src + 'return {parseNum,norm,netPrice,lineCost,costRecipe,checkBackup,demoData}')();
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
