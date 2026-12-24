const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM,VirtualConsole} = require('jsdom');
const JSZip = require('../assets/vendor/jszip.min.js');
function environment(html = '<div id="editor" class="a4-page"></div>') {
  const dom = new JSDOM('<!doctype html><html><head></head><body>'+html+'</body></html>', {url:'http://localhost:8080',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole()});
  const w = dom.window; w.JSZip = JSZip; w.Blob = Blob; w.TextDecoder = TextDecoder; w.TextEncoder = TextEncoder;
  w.document.queryCommandState = () => false; w.document.queryCommandValue = () => '';
  w.document.execCommand = () => true;
  return {w,load(name){w.eval(fs.readFileSync('assets/js/'+name+'.js','utf8'));},close:()=>w.close()};
}
test('Örnek karar UDF üç sayfalı PDF ile aynı belge ölçülerini, sekmeleri ve üstbilgiyi taşır', async () => {
  const e=environment(); e.load('uki-core');
  const model=await e.w.UkiCore.parseUdf(fs.readFileSync('examples/örnek karar.udf'));
  assert.ok(Math.abs(model.pageProperties.leftMargin-56.692913)<.001);
  assert.equal(model.headerElement.startPage,2);
  assert.ok(model.elements.some(p => p.tabSet));
  const dom=e.w.document.createElement('div'); dom.innerHTML=e.w.UkiCore.udfModelToHtml(model);
  assert.ok(dom.querySelectorAll('.udf-tab').length>5);
  assert.equal(dom.querySelectorAll('.pb-header,.pb-footer').length,0);
  e.close();
});
test('UDF dışa aktarma: üstbilgi, altbilgi, sayfa numarası ve sekmeler yeniden açılır; eski imza taşınmaz',async()=>{
  const e=environment('<div id="editor"><p data-tabset="90:0:0" style="text-indent:28pt"><span style="font-weight:bold;color:#123456">Başlık</span><span class="udf-tab" data-tab="1"></span><span>Değer</span></p><div class="pb-spacer" contenteditable="false">GİZLİ KATMAN</div></div>');
  e.load('uki-core');
  const blob=await e.w.UkiCore.exportUdfBlob(e.w.document.getElementById('editor'), {headerInfo:{left:'Mahkeme',right:'2026/1',startPage:2},footerInfo:{showFooter:false,showPageNumber:false,webId:'A&B"',qrCode:''}});
  const bytes=Buffer.from(await blob.arrayBuffer());
  const zip=await JSZip.loadAsync(bytes), xml=await zip.file('content.xml').async('string');
  assert.ok(!xml.includes('GİZLİ KATMAN')); assert.ok(!zip.file('sign.sgn'));
  const model=await e.w.UkiCore.parseUdf(bytes);
  assert.equal(model.editorSettings.showPageNumber,false);
  assert.equal(model.webId,'A&B"');
  assert.equal(model.headerElement.startPage,2);
  assert.equal(model.elements[0].tabSet,'90:0:0');
  e.close();
});
test('Baskı görüntüsü CSSOM erişimi olmadan hesaplanan katman konumlarını korur ve filigranı çıkarır',()=>{
  const e=environment('<div id="editor" class="a4-page"><div class="a4-watermark-layer">139329</div><p style="font-size:12pt">Belge</p><div class="page-boundaries-layer" style="position:absolute;top:0"><div class="pb-header" style="position:absolute;top:1100px">Üstbilgi</div></div><div class="udf-seal-stamp">İmza</div></div>');
  e.load('uki-print-snapshot'); const snapshot=e.w.UkiPrintSnapshot.snapshot(e.w.document.getElementById('editor'));
  assert.equal(snapshot.querySelector('.pb-header').style.position,'absolute');
  assert.equal(snapshot.querySelector('.pb-header').style.top,'1100px');
  assert.ok(!snapshot.textContent.includes('139329')); assert.ok(!snapshot.textContent.includes('İmza'));
  assert.ok(snapshot.textContent.includes('Belge'));
  e.close();
});
test('Paragraf ortasında tablo ekleme, imlecin iki tarafındaki metni korur',()=>{
  const e=environment('<div id="editor"><p>Önce sonra</p></div>');e.load('uki-table');
  const d=e.w.document, ed=d.getElementById('editor'), p=ed.querySelector('p');
  const range=d.createRange();range.setStart(p.firstChild,5);range.collapse(true);e.w.getSelection().addRange(range);
  const table=e.w.UkiTable.parseTsvToTable('A\tB\n1\t2');
  e.w.UkiTable.insertTableAtSelection(table,ed,range);
  assert.equal(ed.children[1].tagName,'TABLE');
  assert.equal(ed.firstElementChild.textContent,'Önce ');assert.equal(ed.lastElementChild.textContent,'sonra');
  e.close();
});
test('TDK kuralları Türkçe kelime sınırlarını korur; belirsiz ekleri otomatik bölmez',()=>{
  const e=environment();e.load('uki-writing-rules');e.load('uki-spellcheck');
  assert.equal(e.w.UkiSpellCheck.isWordValid('yalnış'),false);
  assert.equal(e.w.UkiWritingRules.suggest('HERKEZ'),'herkes');
  const result=e.w.UkiWritingRules.inspect('Yanlız bir kaç kişi ,geldi. Evdeki kitap.');
  assert.ok(result.some(f=>f.replacement==='yalnız'));
  assert.ok(result.some(f=>f.replacement==='birkaç'));
  assert.ok(!result.some(f=>f.text.includes('Evdeki')));
  e.close();
});
test('OCR yerleşimi: paragraf, imza sütunları, tablo ve HTML güvenliği',()=>{
  const e=environment();e.load('uki-ocr-motor');
  const M=e.w.UkiOcrMotor._,w=2000,h=2828,g=new Uint8ClampedArray(w*h).fill(255);
  const satir=(y,...l)=>({words:l.map(([text,x0,x1])=>({text,confidence:95,bbox:{x0,x1,y0:y,y1:y+30}}))});
  const veri=l=>({blocks:[{paragraphs:[{lines:l}]}]});
  const y=M.yerlestir(veri([satir(100,['<script>',860,1140]),satir(200,['Birinci',300,900],['satır',920,1800]),satir(245,['devam',200,700],['bitti.',720,900]),satir(290,['1-',300,330],['Madde',345,600]),
    satir(500,['Kâtip',300,420],['Hâkim',1500,1640]),satir(545,['imza',330,400],['imza',1540,1600])]),g,w,h,[]);
  const d=e.w.document.createElement('div');d.innerHTML=y.html;
  assert.equal(d.querySelector('script'),null);
  const p=[...d.querySelectorAll('p')].filter(x=>!x.closest('table')&&x.textContent.trim());
  assert.deepEqual(p.map(x=>x.textContent),['<script>','Birinci satır devam bitti.','1- Madde']);
  assert.equal(p[0].style.textAlign,'center');assert.equal(p[1].style.textAlign,'justify');
  const s=d.querySelector('table');assert.equal(s.rows[0].cells.length,2);assert.equal(s.rows[0].cells[1].querySelectorAll('p').length,2);
  // Izgara: 2 satır × 2 sütun
  const ciz=(x0,y0,x1,y1)=>{for(let a=y0;a<=y1;a++)for(let b=x0;b<=x1;b++)g[a*w+b]=0;};
  [900,980,1060].forEach(v=>ciz(200,v,1800,v+3));[200,1000,1797].forEach(v=>ciz(v,900,v+3,1063));ciz(400,1400,403,1436);
  const t=M.tablolariAyikla(g,w,h);assert.equal(t.length,1);assert.equal(t[0].hucre.length,2);assert.equal(t[0].hucre[0].length,2);
  assert.equal(g[901*w+500],255,'tablo çizgisi silinir');assert.equal(g[1410*w+401],0,'harf gövdesi kalır');
  const z=M.yerlestir(veri([satir(925,['Adet',220,300],['12',1020,1060]),satir(1005,['Tutar',220,320],['l',1020,1030])]),g,w,h,t);
  assert.deepEqual(z.metin.split('\n').map(x=>x.split('\t')),[['Adet','12'],['Tutar','1']]);
  e.close();
});
test('OCR eğik ve yan duran sayfanın yönünü bulur',()=>{
  const e=environment();e.load('uki-ocr-motor');const w=1100,h=1500,yap=(f)=>{const g=new Uint8ClampedArray(w*h).fill(255);for(let y=100;y<1400;y++)for(let x=100;x<1000;x++)if(f(x,y))g[y*w+x]=0;return g;};
  const yazi=(a,b)=>{const s=Math.floor(b/40);return ((b%40)+40)%40<14&&Math.abs(Math.sin(Math.floor((a+s*17)/9)*12.9898+s*78.233)*43758.5453)%1<0.6;}; // satır satır düzensiz harfler
  const t=Math.tan(3*Math.PI/180),b=e.w.UkiOcrMotor._.yonBul(yap((x,y)=>yazi(x+y*t,y-x*t)),w,h),c=e.w.UkiOcrMotor._.yonBul(yap((x,y)=>yazi(y,x)),w,h);
  assert.equal(b.yan,false);assert.ok(Math.abs(b.aci-3)<0.2,String(b.aci));assert.equal(c.yan,true);assert.ok(Math.abs(c.aci)<0.2);
  e.close();
});
test('Baskı kopyası koyu görünümün rengini taşımaz',()=>{
  const e=environment();e.load('uki-print-snapshot');const k=e.w.document.documentElement;k.setAttribute('data-theme','dark');
  const s=e.w.document.createElement('div');s.innerHTML='<p>yazı</p>';e.w.document.body.append(s);let tema;const asil=e.w.getComputedStyle;e.w.getComputedStyle=(...a)=>{tema=k.getAttribute('data-theme');return asil.apply(e.w,a);};
  const c=e.w.UkiPrintSnapshot.snapshot(s);assert.equal(tema,'light');assert.equal(k.getAttribute('data-theme'),'dark');assert.equal(k.getAttribute('data-doc-theme'),null);assert.equal(c.querySelector('p').style.color,'rgb(0, 0, 0)');
  e.close();
});
test('QR ve belge anahtarları bir belgeden diğerine sızmaz',()=>{
  const e=environment();e.load('uki-pages');
  e.w.UkiPages.configure({footerElement:{},editorSettings:{showPageNumber:false,showFooter:false}});
  assert.equal(e.w.UkiPages.getConfig().showPageNumber,false);
  e.w.UkiPages.reset();e.w.UkiPages.configure({footerElement:{}});
  assert.equal(e.w.UkiPages.getConfig().showPageNumber,true);
  assert.equal(e.w.UkiPages.getConfig().showFooter,true);
  e.close();
});
test('DOCX sekmeleri sabit konum yerine paragraf ayarından gelir ve yeniden açılır',async()=>{
  const e=environment('<div id="editor"><p data-tabset="110:0:0,240:1:0" style="text-indent:20pt;margin-left:10pt"><span style="font-family:Arial;font-size:11pt">Alan</span><span class="udf-tab" data-tab="1"></span><span>Değer</span></p></div>');
  e.load('uki-core'); e.load('uki-donusum');
  const blob=await e.w.UkiCore.exportDocxBlob(e.w.document.getElementById('editor'),{leftMarginCm:'2',rightMarginCm:'2.5',topMarginCm:'2.5',bottomMarginCm:'2.5'},{});
  const data=Buffer.from(await blob.arrayBuffer()), zip=await JSZip.loadAsync(data);
  const xml=await zip.file('word/document.xml').async('string');
  assert.ok(xml.includes('w:pos="2200"'));assert.ok(xml.includes('w:pos="4800"'));
  assert.ok(xml.includes('<w:tab/>')); assert.ok(!xml.includes('w:pos="3685"'));
  const model=await e.w.UkiCore.parseDocx(data);
  assert.equal(model.elements[0].tabSet,'110.0:0:0,240.0:1:0');
  assert.equal(model.elements[0].alignment,'left');
  assert.ok(model.elements.length);assert.ok(model.elements.some(p=>p.runs.some(r=>r.text.includes('Değer'))));
  e.close();
});
test('UDF 1:1 tipografi ölçeklemesi: 12pt -> 12pt (Swing JTextPane) ve UDF dışa aktarırken 12pt geri kazanılır', async () => {
  const e=environment(); e.load('uki-core');
  const model=await e.w.UkiCore.parseUdf(fs.readFileSync('examples/örnek karar.udf'));
  const html=e.w.UkiCore.udfModelToHtml(model);
  const div=e.w.document.createElement('div'); div.innerHTML=html;
  const pWith12 = div.querySelector('[data-size="12"]');
  assert.ok(pWith12, 'data-size="12" span bulunmalı');
  assert.equal(pWith12.style.fontSize, '12pt');
  
  // Dışa aktarım testi: data-size="12" UDF XML'e size="12" olarak döner
  const exportedBlob=await e.w.UkiCore.exportUdfBlob(div, {headerInfo:{}, footerInfo:{}});
  const bytes=Buffer.from(await exportedBlob.arrayBuffer());
  const exportedModel=await e.w.UkiCore.parseUdf(bytes);
  assert.ok(exportedModel.elements.some(p => p.runs.some(r => r.size === 12)), 'UDF dışa aktarımında size=12 korunmalı');
  e.close();
});
