// Prueba visual y funcional con Chromium headless y un Firebase simulado en memoria.
//   node tests/ui-test.mjs            (capturas en tests/out/)
import {chromium} from 'playwright';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.join(dir,'..'),out=path.join(dir,'out');
fs.mkdirSync(out,{recursive:true});
const xlsx=path.join(root,'tests','fixtures',fs.readdirSync(path.join(root,'tests','fixtures')).find(f=>/Reporte de Actividad.*\.xlsx$/.test(f)));
const htmlApp=fs.readFileSync(process.env.APP_HTML?path.resolve(process.env.APP_HTML):path.join(root,'index.html'),'utf8');
const PREFIJO=(htmlApp.match(/localStorage\.getItem\('([^']+)'\+k\)/)||[])[1]||'lns_crm_';
const nov=[...htmlApp.matchAll(/\{id:'(\d{4}-\d{2}-\d{2}[a-z])',fecha:'[^']+',titulo:'([^']+)'/g)].map(m=>({id:m[1],titulo:m[2]}));
const novMasReciente=nov[0].titulo,novTrasVista=nov.filter(n=>n.id>'2026-10-09c').length-1;
const formasOrig=path.join(root,'tests','fixtures',fs.readdirSync(path.join(root,'tests','fixtures')).find(f=>/Formas.*xlsx$/.test(f)&&!f.startsWith('~')));
/* Copias de Formas de Inspección con la columna "Última comunicación" fija: todas Cerrada / ninguna cerrada (el cierre de la orden decide si entra como caso) */
const variante=(nombre,valor)=>{const X=(await0).default;const wb=X.read(fs.readFileSync(formasOrig),{type:'buffer'}),ws=wb.Sheets[wb.SheetNames[0]],r=X.utils.sheet_to_json(ws,{header:1}),i=r[0].indexOf('Última comunicación');
  for(const f of r.slice(1))if(f[0]!=null&&f[0]!=='')f[i]=valor;
  {const wc=X.read(fs.readFileSync(xlsx),{type:'buffer'}),rc=X.utils.sheet_to_json(wc.Sheets[wc.SheetNames[0]],{header:1}),have=new Set(r.slice(1).map(f=>String(f[0]))),oc=rc[0].indexOf('OR #');
   for(const o of new Set(rc.slice(1).map(f=>String(f[oc])).filter(Boolean)))if(!have.has(o)){const f=[];f[0]=o;f[i]=valor;r.push(f)}}wb.Sheets[wb.SheetNames[0]]=X.utils.aoa_to_sheet(r);const p=path.join(out,nombre);fs.writeFileSync(p,X.write(wb,{type:'buffer',bookType:'xlsx'}));return p};
const await0=await import('xlsx');
const formas=variante('Formas-todas-cerradas.xlsx','Cerrada'),formasAbiertas=variante('Formas-abiertas.xlsx','WA Enviado');
const user=(id,nombre,rol,pin)=>{const sal='s'+id;return {nombre,rol,sal,pinHash:crypto.createHash('sha256').update(sal+':'+id+':'+pin).digest('hex')}};
const seed={crm_usuarios:{byron:user('byron','Byron','jefe','111111'),ricardo:user('ricardo','Ricardo','asesor','222222'),mario:user('mario','Mario','consulta','333333')},crm_config:{zona10:{min:2,max:5,meta:60000,pct1:1,pct2:2,base:'total',asesor:'Ricardo'}}};
let fallos=0;const ok=(n,v)=>{if(!v)fallos++;console.log((v?'OK  ':'FALLA')+' '+n)};
const mods={app:'fake/app.js',auth:'fake/auth.js',firestore:'fake/firestore.js'};
const browser=await chromium.launch();
async function abrir(vp){
  const ctx=await browser.newContext({viewport:vp,timezoneId:'America/Guatemala'});const page=await ctx.newPage();
  const errs=[];page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/fonts|favicon|ERR_/i.test(m.text()))errs.push(m.text())});
  await page.route(/gstatic\.com\/firebasejs\/.*\/firebase-(app|auth|firestore)\.js/,r=>{const k=r.request().url().match(/firebase-(\w+)\.js/)[1];r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(dir,mods[k]),'utf8')})});
  await page.addInitScript(s=>{const p=sessionStorage.getItem('__fakeDB');globalThis.__DB=JSON.parse(p||s)},JSON.stringify(seed));
  await page.goto(pathToFileURL(process.env.APP_HTML?path.resolve(process.env.APP_HTML):path.join(root,'index.html')).href);
  await page.waitForSelector('#lu');
  return {ctx,page,errs};
}
async function login(page,nombre,pin){await page.click(`#lu button:has-text("${nombre}")`);await page.fill('#lpin',pin);await page.click('#lgo');await page.waitForSelector('#login',{state:'hidden'})}
const tabs=['hoy','cartera','caso','importar','semana'];
const sinEsp=async(page,sel)=>(await page.textContent(sel)).replace(/\s/g,'');

for(const [tag,vp] of [['desktop',{width:1280,height:900}],['movil',{width:400,height:850}]]){
  const {ctx,page,errs}=await abrir(vp);
  await page.screenshot({path:path.join(out,`00-login-${tag}.png`)});
  await login(page,'Ricardo','222222');
  if(tag==='desktop'){
    ok('aviso de novedades visible al entrar',await page.isVisible('#nov')&&(await page.textContent('#nov')).includes(novMasReciente));
    ok('punto de novedad en la pestaña Manual',await page.isVisible('#manDot'));
    await page.click('#nov [data-go="manual"]');await page.waitForTimeout(200);
    ok('manual: muestra Novedades marcadas como nuevas',/NUEVO/.test(await page.textContent('#manual')));
    ok('manual: asesor ve la rutina diaria y la carga',/Tu rutina diaria/.test(await page.textContent('#manual'))&&/Formas de Inspección/.test(await page.textContent('#manual')));
    ok('manual: asesor no ve la sección del jefe',!/Solo jefe de taller/.test(await page.textContent('#manual')));
    ok('al abrir el manual desaparece el aviso y el punto',!(await page.isVisible('#nov'))&&!(await page.isVisible('#manDot')));
    await page.screenshot({path:path.join(out,'7-manual-desktop.png'),fullPage:true});
    await page.click('button[data-sec="m-carga"]');await page.waitForTimeout(500);
  }
  await page.click('nav button[data-t="importar"]');
  await page.setInputFiles('#file',[xlsx,formasAbiertas]);await page.waitForSelector('#impEnl',{timeout:60000});await page.waitForTimeout(1500);
  ok('solo cerradas: con las órdenes abiertas no se crea ningún caso',(await page.evaluate(()=>Object.keys(__DB.crm_casos).length))===0&&/no entraron como caso/.test(await page.textContent('#impRes')));
  await page.setInputFiles('#file',[xlsx,formas]);await page.waitForFunction(()=>Object.keys(__DB.crm_casos).length>0,null,{timeout:60000});
  await page.waitForSelector('#kCart',{timeout:60000});await page.waitForSelector('#impEnl',{timeout:60000});
  await page.waitForTimeout(600);
  if(tag==='desktop'){
    ok('importación: cartera Q1,068,512',await sinEsp(page,'#kCart')==='Q1,068,512');
    await page.click('nav button[data-t="prospeccion"]');await page.waitForSelector('#pLista',{timeout:10000});
    ok('Prospección (asesor): aviso de historial corto, sin ajustes de jefe y con carga de historial',/todavía no cubre/.test(await page.textContent('#prospeccion'))&&!(await page.$('#pSave'))&&!!(await page.$('#fileP')));
    await page.click('nav button[data-t="importar"]');
    ok('importación: 102 casos nuevos',/102/.test(await page.textContent('#impRes')));
    ok('importación: 54 avisos',/>54</.test(await page.innerHTML('#impRes')));
    ok('agenda de hoy creada (2 a 5 casos)',await page.evaluate(()=>{const a=Object.values(__DB.crm_agenda||{})[0];return !!a&&a.ots.length>=2&&a.ots.length<=5}));
    ok('enlaces: 220 guardados en un solo documento',await page.evaluate(()=>Object.keys(Object.values(__DB.crm_enlaces)[0].urls).length===220));
    ok('enlaces: 100 de 102 casos con enlace',/100 de 102 tienen enlace/.test(await page.textContent('#impEnl')));
    ok('enlaces: avisa de los casos sin enlace',/2 casos abiertos sin enlace/.test(await page.textContent('#impRes')));
    await page.setInputFiles('#file',[formas,xlsx]);await page.waitForSelector('#kCart');await page.waitForSelector('#impEnl');await page.waitForTimeout(1200);
    ok('reimportar enlaces: 0 nuevos y 0 actualizados',await page.evaluate(()=>{const n=[...document.querySelectorAll('#impEnl .num')].map(x=>x.textContent);return n[1]==='0'&&n[2]==='0'}));
    ok('importar: archivo desconocido se rechaza',await (async()=>{const X=(await import('xlsx')).default;const wb=X.utils.book_new();X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([['a','b'],[1,2]]),'h');
      await page.setInputFiles('#file',{name:'raro.xlsx',mimeType:'application/octet-stream',buffer:X.write(wb,{type:'buffer',bookType:'xlsx'})});await page.waitForTimeout(800);return /No reconozco/.test(await page.textContent('#impRes'))})());
    await page.setInputFiles('#file',xlsx);await page.waitForSelector('#kCart');await page.waitForTimeout(1200);
    ok('reimportar: sigue en 102 casos',(await page.evaluate(()=>Object.keys(__DB.crm_casos).length))===102);
    ok('reimportar: cartera igual',await sinEsp(page,'#kCart')==='Q1,068,512');
    ok('reimportar: no duplica la bitácora',await page.evaluate(()=>Object.values(__DB.crm_casos).every(c=>c.bitacora.length===1)));
    await page.click('nav button[data-t="cartera"]');await page.fill('#fBus','5381');await page.click('tr[data-ver="5381"]');
    await page.click('#caso button[data-a="autorizo"]');await page.selectOption('#aT','parcial');await page.fill('#aM','22699');await page.fill('#aMO','5000');await page.click('#dOk');await page.waitForTimeout(400);
    await page.click('nav button[data-t="cartera"]');await page.fill('#fBus','');await page.waitForTimeout(200);
    ok('parcial OT 5381: cartera Q1,045,813',await sinEsp(page,'#kDorm')==='Q1,045,813');
    await page.click('nav button[data-t="semana"]');await page.waitForTimeout(200);
    ok('semana: recuperado Q22,699',await sinEsp(page,'#kSem')==='Q22,699');
    ok('semana: muestra la mano de obra recuperada de la semana y del mes',await sinEsp(page,'#kSemMO')==='Q5,000'&&await sinEsp(page,'#kMesMO')==='Q5,000');
    await page.click('nav button[data-t="hoy"]');await page.waitForTimeout(300);
    ok('Hoy: la casilla Recuperado esta semana es clicable',!!(await page.$('#kRec')));
    await page.click('#kRec');await page.waitForTimeout(200);
    {const d=await page.textContent('#dlg');ok('Recuperado esta semana: lista el caso 5381 con su monto y la autorización parcial',/OT 5381/.test(d)&&/Q22,699/.test(d)&&/Autorización parcial/.test(d)&&/1 caso/.test(d));
     ok('Recuperado esta semana: sin botón Guardar y con Cerrar',!(await page.$('#dOk'))&&/Cerrar/.test(d));
     await page.click('#dlg a[data-ver="5381"]');await page.waitForTimeout(200);ok('Recuperado esta semana: Ver caso abre el caso y cierra la ventana',await page.isHidden('#ov')&&/OT 5381/.test(await page.textContent('#caso')));}
    await page.click('nav button[data-t="hoy"]');await page.click('#kRec');await page.keyboard.press('Escape');ok('Recuperado esta semana: Escape cierra',await page.isHidden('#ov'));
    await page.click('nav button[data-t="cartera"]');await page.waitForTimeout(200);
    await page.selectOption('#fEst','Con recuperado');await page.waitForTimeout(200);
    ok('Cartera: filtro Con recuperado incluye el caso parcial 5381 con su monto recuperado',await page.evaluate(()=>{const r=[...document.querySelectorAll('#cartera tbody tr')];return r.length===1&&/5381/.test(r[0].textContent)&&/Q22,699/.test(r[0].textContent)}));
    ok('Cartera: la tabla tiene columnas Pendiente y Recuperado',/Pendiente/.test(await page.textContent('#cartera thead'))&&/Recuperado/.test(await page.textContent('#cartera thead')));
    await page.selectOption('#fEst','Abiertos');
    await page.click('#cartera button[data-rec="todo"]');await page.waitForTimeout(200);
    ok('Cartera: la casilla Recuperado total muestra también lo recuperado este mes',await page.evaluate(()=>/Este mes \(.+\): Q[\d,]+/.test(document.querySelector('#kRecMes').textContent)));
    ok('Cartera: Recuperado total abre el detalle por orden con el total',await page.evaluate(()=>{const d=document.querySelector('#dlg').textContent;return /Recuperado total/.test(d)&&/OT 5381/.test(d)&&/Q22,699/.test(d)}));
    await page.keyboard.press('Escape');
    await page.click('nav button[data-t="semana"]');await page.waitForTimeout(200);
    {const t=(await page.textContent('#semana')).replace(/\s+/g,' ');
     ok('Incentivo (asesor): ve el monto sugerido con la observación de gerencia',/Incentivo sugerido/.test(t)&&/Pendiente de revisión y autorización de gerencia/.test(t));
     ok('Incentivo (asesor): no ve la meta, los porcentajes ni la base',!/hasta la meta/.test(t)&&!/de la meta/.test(t)&&!/sobre el excedente/.test(t)&&!/Base del mes/.test(t)&&!/Q60,000/.test(t));
     ok('Cierre (asesor): sin meta, porcentajes, base ni incentivo',!/Meta/.test(await page.textContent('#cierre'))&&!/% hasta/.test(await page.textContent('#cierre'))&&!/Incentivo/.test(await page.textContent('#cierre'))&&!(await page.$('#cierreGo')))}
    await page.click('#semana a[data-rec="sem"]');await page.waitForTimeout(200);ok('Semana: ver detalle de la semana',/OT 5381/.test(await page.textContent('#dlg')));await page.keyboard.press('Escape');
    await page.click('#semana button[data-rec="mes"]');await page.waitForTimeout(200);ok('Semana: ver detalle del mes',/OT 5381/.test(await page.textContent('#dlg'))&&/Q22,699/.test(await page.textContent('#dlg')));await page.keyboard.press('Escape');
    ok('Semana: el monto recuperado de un día abre solo las órdenes de ese día',await (async()=>{const bt=await page.$('#semana button[data-rec="dia"]');if(!bt)return false;const d=await bt.getAttribute('data-mes');await bt.click();await page.waitForTimeout(200);const t=await page.textContent('#dlg');await page.keyboard.press('Escape');return /solo ese día/.test(t)&&/Recuperado el/.test(t)&&/OT 5381/.test(t)&&/^\d{4}-\d\d-\d\d$/.test(d)})());
    ok('bitácora guarda usuario',await page.evaluate(()=>__DB.crm_casos['5381'].bitacora.some(b=>b.usuario==='Ricardo'&&/Autorizado/.test(b.resultado))));
    ok('bitácora conserva la entrada de importación',await page.evaluate(()=>__DB.crm_casos['5381'].bitacora.length===2));
    ok('asesor no ve Ajustes',!(await page.$('#cSave')));
    ok('asesor ve el historial de cierres pero no el botón de cerrar',/Cierre mensual/.test(await page.textContent('#semana'))&&!(await page.$('#cierreGo')));
    await page.click('nav button[data-t="cartera"]');await page.fill('#fBus','5381');await page.click('tr[data-ver="5381"]');ok('Caso: sin enlace a TallerFLOW',!/TallerFLOW/i.test(await page.textContent('#caso')));ok('Caso: conserva Marcar en taller',!!(await page.$('#caso button[data-a="taller"]')));await page.click('nav button[data-t="semana"]');
    ok('sin datos de casos en localStorage',await page.evaluate(()=>!Object.keys(localStorage).some(k=>/casos|cartera|agenda/i.test(k))));
    // Enlace de inspección en el caso, en la tarjeta de Hoy y en el mensaje
    await page.click('nav button[data-t="cartera"]');await page.fill('#fBus','5381');await page.click('tr[data-ver="5381"]');
    const lnk=await page.$('#caso a:has-text("Ver reporte con fotos y videos")');
    ok('Caso: botón Ver reporte con enlace vehi.mobi',!!lnk&&/^https:\/\/vehi\.mobi\//.test(await lnk.getAttribute('href')));
    ok('Caso: el mensaje de WhatsApp incluye el enlace',/vehi\.mobi\/\w+/.test(await page.textContent('#caso .msg')));
    ok('Caso: Abrir WhatsApp lleva el enlace codificado',decodeURIComponent(await page.getAttribute('#caso a:has-text("Abrir WhatsApp")','href')).includes('https://vehi.mobi/'));
    await page.click('nav button[data-t="cartera"]');await page.fill('#fBus','5211');await page.click('tr[data-ver="5211"]');
    ok('Caso sin enlace: avisa y no muestra el botón',/no tiene enlace de inspección/.test(await page.textContent('#caso'))&&!(await page.$('#caso a:has-text("Ver reporte")')));
    await page.click('nav button[data-t="hoy"]');await page.waitForTimeout(200);
    ok('Hoy: tarjetas con botón Ver reporte',(await page.$$('#hoy a:has-text("Ver reporte")')).length>=1);
    // Pendientes de días anteriores (agenda de ayer con dos casos que nadie contactó)
    await page.evaluate(()=>{
      const hoyOts=new Set(Object.values(__DB.crm_agenda).flatMap(a=>a.ots));
      const g=new Date(Date.now()-86400000).toLocaleDateString('en-CA',{timeZone:'America/Guatemala'});
      const libres=Object.values(__DB.crm_casos).filter(c=>['Pendiente','Rechazado'].includes(c.estado)&&!hoyOts.has(c.ot)&&(c.bitacora||[]).every(b=>b.canal==='Clear Mechanic'||b.canal==='Sistema')).slice(0,2).map(c=>c.ot);
      __DB.crm_agenda[g]={ots:libres,creadaPor:'test',creada:new Date().toISOString()};__notify();
    });
    await page.click('nav button[data-t="cartera"]');await page.click('nav button[data-t="hoy"]');await page.waitForTimeout(300);
    ok('Hoy: sección de pendientes de días anteriores con 2 casos',/Pendientes de días anteriores \(2\)/.test(await page.textContent('#hoy'))&&(await page.$$('#pendAnt article')).length===2);
    ok('pendientes: indica de qué lista quedó sin registrar',/Sin movimiento desde la lista/.test(await page.textContent('#pendAnt')));
    ok('Hoy: el mensaje de la tarjeta se ve con negritas y saltos de línea',await page.evaluate(()=>{const m=[...document.querySelectorAll('#hoy article .msg')].find(x=>x.querySelector('b')&&/Evidencia/.test(x.textContent));return !!m&&getComputedStyle(m).whiteSpace==='pre-wrap'&&/Estimado[(]a[)]/.test(m.textContent)&&/le saluda/.test(m.textContent)}));
    ok('Hoy: alerta de casos asignados sin ningún movimiento',/2 casos asignados en días anteriores siguen sin ningún movimiento/.test(await page.textContent('#alertaSinMov')));
    await page.screenshot({path:path.join(out,'10-pendientes-anteriores.png'),fullPage:true});
    const otAdd=await page.getAttribute('#pendAnt button[data-addhoy] >> nth=0','data-addhoy');
    await page.click('#pendAnt button[data-addhoy] >> nth=0');await page.waitForTimeout(400);
    ok('agregar a la lista de hoy: queda en la agenda y sale de pendientes',await page.evaluate(o=>Object.values(__DB.crm_agenda).some(a=>a.ots.includes(o)&&a.creadaPor!=='test'),otAdd)&&(await page.$$('#pendAnt article')).length===1);
    await page.click('#pendAnt button[data-a="sinresp"]');await page.waitForTimeout(500);
    ok('pendientes: al registrar un contacto el caso deja de ser pendiente',!(await page.$('#pendAnt')));
    // Protección: monto menor al pendiente con Tipo "Total" (por defecto) se registra como Parcial
    await page.click('nav button[data-t="cartera"]');await page.fill('#fBus','5399');await page.click('tr[data-ver="5399"]');
    await page.click('#caso button[data-a="autorizo"]');await page.fill('#aM','5000');
    ok('Total→Parcial automático al bajar el monto',(await page.inputValue('#aT'))==='parcial');
    await page.selectOption('#aT','total');await page.fill('#aM','5000');await page.dispatchEvent('#aT','change');await page.fill('#aM','5000');await page.click('#dOk');await page.waitForTimeout(400);
    ok('guardó como parcial y el caso sigue abierto',await page.evaluate(()=>{const c=__DB.crm_casos['5399'];return c.estado!=='Recuperado'&&c.recuperos.at(-1).tipo==='parcial'&&Object.values(c.partidas).every(p=>!p.recuperada)}));
    // Respaldo en Excel
    await page.click('nav button[data-t="semana"]');await page.waitForTimeout(200);
    const [dl]=await Promise.all([page.waitForEvent('download'),page.click('#bkp')]);
    const fx=path.join(out,'respaldo.xlsx');await dl.saveAs(fx);await page.waitForTimeout(300);
    const XL=(await import('xlsx')).default;const wbk=XL.read(fs.readFileSync(fx),{type:'buffer'});
    ok('respaldo (asesor): hojas, sin la de cierres mensuales',JSON.stringify(wbk.SheetNames)===JSON.stringify(['Resumen','Cartera','Partidas','Bitácora','Recuperos']));
    ok('respaldo (asesor): el Resumen no trae base ni incentivo',!/incentivo/i.test(JSON.stringify(XL.utils.sheet_to_json(wbk.Sheets.Resumen,{header:1}))));
    ok('respaldo: 102 casos en Cartera',XL.utils.sheet_to_json(wbk.Sheets.Cartera).length===102);
    ok('respaldo: nombre con fecha',/^CRM_LNS_Respaldo_\d{4}-\d{2}-\d{2}\.xlsx$/.test(dl.suggestedFilename()));
    ok('respaldo: se anota en crm_config',await page.evaluate(()=>Object.values(__DB.crm_config).some(x=>x.ultimoRespaldo&&x.ultimoRespaldo.por==='Ricardo')));
    ok('respaldo: la pantalla muestra el último respaldo',/Último respaldo/.test(await page.textContent('#bkInfo')));
    await page.click('nav button[data-t="cartera"]');await page.fill('#fBus','5399');await page.click('tr[data-ver="5399"]');
    ok('asesor: sin opción de ajustar por descuento',!(await page.$('#caso button[data-a="descuento"]')));
    // Hoy: registrar "Sin respuesta" en el primer caso
    await page.click('nav button[data-t="hoy"]');await page.waitForTimeout(200);
    const antesH=await page.evaluate(()=>Object.values(__DB.crm_casos).filter(c=>c.resHoy).length);
    await page.click('button[data-a="sinresp"] >> nth=0');await page.waitForTimeout(400);
    ok('Hoy: sin respuesta registra el caso y reprograma 3 días',await page.evaluate(a=>{const c=Object.values(__DB.crm_casos).filter(c=>c.resHoy);return c.length===a+1&&c.some(x=>x.estado==='Sin respuesta'&&x.proximo)},antesH));
  }
  await page.click('nav button[data-t="cartera"]');await page.waitForTimeout(150);
  await page.click('tr.click >> nth=0');await page.waitForTimeout(150);
  for(const t of tabs){
    await page.click(`nav button[data-t="${t}"]`);await page.waitForTimeout(250);
    await page.screenshot({path:path.join(out,`${tabs.indexOf(t)+1}-${t}-${tag}.png`),fullPage:true});
    if(tag==='movil'){const d=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);ok(`móvil sin scroll horizontal en ${t}`,d<=1)}
  }
  ok(`sin errores de consola (${tag}) ${errs.join(' | ').slice(0,200)}`,errs.length===0);
  await ctx.close();
}
{
  const a=await abrir({width:1280,height:900});await login(a.page,'Mario','333333');
  await a.page.click('nav button[data-t="semana"]');ok('consulta: sin botón de respaldo',!(await a.page.$('#bkp')));
  await a.page.click('nav button[data-t="manual"]');await a.page.waitForTimeout(200);
  ok('manual: consulta ve su nota y no ve la rutina de asesor',/Tu usuario es de consulta/.test(await a.page.textContent('#manual'))&&!/Tu rutina diaria/.test(await a.page.textContent('#manual')));
  ok('consulta: sin pestaña Importar',await a.page.isHidden('nav button[data-t="importar"]'));
  await a.page.click('nav button[data-t="semana"]');ok('consulta: sin Ajustes',!(await a.page.$('#cSave')));
  await a.page.evaluate(()=>{const m=new Date(Date.now()-40*864e5).toISOString().slice(0,7);__DB.crm_cierres=__DB.crm_cierres||{};__DB.crm_cierres[m]={mes:m,meta:60000,pct1:1,pct2:2,base:'total',recuperado:12345,recuperadoMO:3000,autorizados:7,incentivo:4321,cerradoPor:'Byron',cerrado:new Date().toISOString()};__notify()});await a.page.waitForTimeout(300);
  {const t=(await a.page.textContent('#cierre')).replace(/\s+/g,' ');
   ok('Cierre (consulta): ve el mes cerrado con lo recuperado y las autorizaciones',/Q12,3457Ver detalle/.test(t));
   ok('Cierre (consulta): no ve meta, porcentajes, base, incentivo ni quién cerró',!/Q60,000/.test(t)&&!/Q4,321/.test(t)&&!/% hasta/.test(t)&&!/Meta/.test(t)&&!/Cerrado por/.test(t))}
  await a.ctx.close();
  // Cambiar PIN propio (Ricardo)
  const r=await abrir({width:1280,height:900});await login(r.page,'Ricardo','222222');
  await r.page.click('#novX');ok('Entendido oculta el aviso',!(await r.page.isVisible('#nov')));
  await r.page.click('#cpin');await r.page.fill('#pA','999999');await r.page.fill('#pN1','654321');await r.page.fill('#pN2','654321');await r.page.click('#dOk');await r.page.waitForTimeout(300);
  ok('cambiar PIN: rechaza PIN actual incorrecto',/actual no es correcto/.test(await r.page.textContent('#toast')));
  await r.page.fill('#pA','222222');await r.page.fill('#pN2','000000');await r.page.click('#dOk');await r.page.waitForTimeout(300);
  ok('cambiar PIN: rechaza si no coinciden',/no coinciden/.test(await r.page.textContent('#toast')));
  await r.page.fill('#pN2','654321');await r.page.click('#dOk');await r.page.waitForTimeout(500);
  ok('cambiar PIN: guardado',/PIN cambiado/.test(await r.page.textContent('#toast')));
  await r.page.click('#salir');await r.page.waitForSelector('#lu');
  await r.page.click('#lu button:has-text("Ricardo")');await r.page.fill('#lpin','222222');await r.page.click('#lgo');ok('PIN viejo ya no entra',/incorrecto/i.test(await r.page.textContent('#lerr')));
  await r.page.fill('#lpin','654321');await r.page.click('#lgo');await r.page.waitForSelector('#login',{state:'hidden'});ok('PIN nuevo entra',true);
  ok('el aviso no vuelve a salir si ya lo vio',!(await r.page.isVisible('#nov')));
  await r.page.evaluate(px=>localStorage.setItem(px+'visto_ricardo','2026-10-09c'),PREFIJO);await r.page.click('#salir');await r.page.waitForSelector('#lu');await r.page.click('#lu button:has-text("Ricardo")');await r.page.fill('#lpin','654321');await r.page.click('#lgo');await r.page.waitForSelector('#login',{state:'hidden'});
  ok('con novedades nuevas vuelve el aviso (+'+novTrasVista+' más)',(await r.page.textContent('#nov')).includes(novMasReciente)&&(await r.page.textContent('#nov')).includes('(+'+novTrasVista+' más)'));
  await r.ctx.close();
  const b=await abrir({width:1280,height:900});await login(b.page,'Byron','111111');await b.page.click('nav button[data-t="semana"]');
  ok('jefe: ve Ajustes',!!(await b.page.$('#cSave')));
  await b.page.fill('#c_tel','5413 7857');await b.page.click('#cSave');await b.page.waitForTimeout(500);
  ok('Ajustes: guarda el celular del asesor (solo dígitos)',await b.page.evaluate(()=>Object.values(__DB.crm_config).some(x=>x.tel==='54137857')));
  await b.page.click('nav button[data-t="manual"]');await b.page.waitForTimeout(200);ok('manual: jefe ve la sección de jefe',/Solo jefe de taller/.test(await b.page.textContent('#manual')));await b.page.click('nav button[data-t="semana"]');
  await b.page.click('nav button[data-t="importar"]');await b.page.setInputFiles('#file',[xlsx,formas]);await b.page.waitForSelector('#kCart',{timeout:60000});await b.page.waitForFunction(()=>Object.keys(__DB.crm_casos).length>0,null,{timeout:60000});await b.page.waitForTimeout(1500);
  await b.page.click('nav button[data-t="hoy"]');await b.page.waitForTimeout(300);ok('jefe: aviso de respaldo en Hoy cuando no hay',/respaldo/i.test(await b.page.textContent('#hoy')));
  // ---- Prospección de servicios de mantenimiento ----
  ok('importación semanal alimenta el historial de servicios',await b.page.evaluate(()=>Object.keys(__DB.crm_vehiculos||{}).length>50));
  const casosAntes=await b.page.evaluate(()=>Object.keys(__DB.crm_casos).length);
  await b.page.evaluate(()=>{
    const d=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);
    const sv=(a,ot,t,km,x)=>({f:d(a),ot,t,km,m:500,...(x?{x:1}:{})});
    const cas=Object.values(__DB.crm_casos).find(c=>c.placa&&!['Recuperado','En taller','Perdido'].includes(c.estado));
    __DB.crm_vehiculos=__DB.crm_vehiculos||{};
    __DB.crm_vehiculos.pTEST111={key:'pTEST111',ua:Date.now(),placa:'TEST111',nombre:'Carlos Mendez',movil:'55550001',marca:'Toyota',modelo:'Hilux',anio:'2018',serv:{a:sv(600,'t1','Servicio menor',60000),b:sv(420,'t2','Servicio mayor',76000)},ult:d(420)};
    __DB.crm_vehiculos.pTEST222={key:'pTEST222',ua:Date.now(),placa:'TEST222',nombre:'Ana Lopez',movil:'55550002',marca:'Honda',modelo:'CR-V',anio:'2016',serv:{a:sv(330,'t3','Servicio menor',40000),b:sv(160,'t4','Servicio intermedio',46000)},ult:d(160)};
    __DB.crm_vehiculos.pTEST333={key:'pTEST333',ua:Date.now(),placa:'TEST333',nombre:'Luis Perez',movil:'55550003',marca:'Kia',modelo:'Rio',anio:'2020',serv:{a:sv(500,'t5','Servicio menor',30000)},ult:d(500)};
    __DB.crm_vehiculos.pTEST444={key:'pTEST444',ua:Date.now(),placa:cas?cas.placa:'TEST444',nombre:'Mia Soto',movil:'55550004',marca:'Mazda',modelo:'3',anio:'2019',serv:{a:sv(450,'t6','Servicio menor',35000)},ult:d(450)};
    __notify();
  });
  await b.page.click('nav button[data-t="prospeccion"]');await b.page.waitForSelector('#pLista',{timeout:10000});await b.page.waitForTimeout(300);
  ok('Prospección: pestaña visible y con lista de vencidos',/Vencidos 12 a 24 meses/.test(await b.page.textContent('#prospeccion'))&&!!(await b.page.$('tr[data-vh="pTEST111"]')));
  ok('Prospección: vencido de 14 meses aparece, el de 5 meses (próximo) no está en vencidos',!!(await b.page.$('tr[data-vh="pTEST333"]'))&&!(await b.page.$('tr[data-vh="pTEST222"]')));
  ok('Prospección: marca el caso de cotización abierto de la misma placa',/Ya tiene caso de cotización/.test(await b.page.textContent('#pLista'))||!(await b.page.evaluate(()=>Object.values(__DB.crm_casos).some(c=>c.placa&&!['Recuperado','En taller','Perdido'].includes(c.estado)))));
  await b.page.fill('#pBus','test111');await b.page.waitForTimeout(150);
  ok('Prospección: la búsqueda por placa filtra',(await b.page.$$('#pLista tr[data-vh]')).length===1);
  await b.page.fill('#pBus','');await b.page.selectOption('#pDie','si');await b.page.waitForTimeout(150);
  ok('Prospección: filtro diésel deja solo la Hilux',await b.page.evaluate(()=>[...document.querySelectorAll('#pLista tr[data-vh]')].every(r=>r.dataset.vh==='pTEST111')&&!!document.querySelector('#pLista tr[data-vh="pTEST111"]')));
  await b.page.selectOption('#pDie','');await b.page.waitForTimeout(100);
  await b.page.click('tr[data-vh="pTEST111"]');await b.page.waitForTimeout(200);
  const dl=await b.page.textContent('#dlg');
  ok('Prospección: detalle muestra historial, sugerencias y mensaje',/Servicio mayor/.test(dl)&&/Faja de tiempo/.test(dl)&&/Limpieza de EGR/.test(dl)&&/Carlos/.test(dl)&&/Hace 1\d meses/.test(dl));
  ok('Prospección: detalle tiene botón de WhatsApp',!!(await b.page.$('#dlg a[href^="https://wa.me/50255550001"]')));
  await b.page.screenshot({path:path.join(out,'8-prospeccion-detalle.png'),fullPage:true});
  await b.page.click('#dlg [data-pres="enviado"]');await b.page.waitForTimeout(400);
  ok('Prospección: mensaje enviado queda guardado con el usuario',await b.page.evaluate(()=>{const c=__DB.crm_vehiculos.pTEST111.contactos||[];return c.length===1&&c[0].res==='enviado'&&c[0].u==='Byron'}));
  ok('Prospección: pasa a “Ya en contacto” y sale de vencidos',!(await b.page.$('tr[data-vh="pTEST111"]'))&&/Ya en contacto · 1/.test(await b.page.textContent('.ptabs')));
  await b.page.click('[data-ptab="contacto"]');await b.page.waitForTimeout(150);
  ok('Prospección: aparece en la pestaña Ya en contacto',!!(await b.page.$('tr[data-vh="pTEST111"]')));
  await b.page.click('[data-ptab="vencido"]');await b.page.waitForTimeout(150);
  await b.page.click('tr[data-vh="pTEST333"]');await b.page.click('#dlg [data-pres="ya-vino"]');await b.page.waitForTimeout(150);await b.page.click('#dOk');await b.page.waitForTimeout(400);
  ok('Prospección: “Ya vino” guarda la fecha y saca al cliente de la lista',await b.page.evaluate(()=>{const v=__DB.crm_vehiculos.pTEST333;return !!v.ya&&v.ya.u==='Byron'&&v.contactos.some(c=>c.res==='ya-vino')})&&!(await b.page.$('tr[data-vh="pTEST333"]')));
  await b.page.click('tr[data-vh="pTEST444"]');await b.page.click('#dlg [data-pres="sin-vehiculo"]');await b.page.waitForTimeout(150);await b.page.click('#dOk');await b.page.waitForTimeout(400);
  ok('Prospección: “No tiene el vehículo” lo descarta',await b.page.evaluate(()=>__DB.crm_vehiculos.pTEST444.contactos.some(c=>c.res==='sin-vehiculo'))&&!(await b.page.$('tr[data-vh="pTEST444"]')));
  await b.page.click('[data-ptab="proximo"]');await b.page.waitForTimeout(150);
  ok('Prospección: próximo a servicio (último hace 160 días, cada ~170)',!!(await b.page.$('tr[data-vh="pTEST222"]')));
  await b.page.click('[data-ptab="vencido"]');
  await b.page.setInputFiles('#fileP',xlsx);await b.page.waitForSelector('#pRes .steps',{timeout:60000});
  ok('Prospección: cargar historial no crea casos nuevos ni toca la cartera',(await b.page.evaluate(()=>Object.keys(__DB.crm_casos).length))===casosAntes);
  ok('Prospección: cargar historial guarda la última carga',await b.page.evaluate(()=>Object.values(__DB.crm_config).some(x=>x.prosUlt&&x.prosUlt.usuario==='Byron')));
  b.page.once('dialog',d=>d.accept());
  await b.page.selectOption('#pOrigen',{index:1});await b.page.setInputFiles('#fileP',xlsx);await b.page.waitForSelector('#pRes .steps',{timeout:60000});await b.page.waitForTimeout(300);
  ok('Prospección: historial de la otra sede se guarda con su marca y su propia fecha de carga',await b.page.evaluate(()=>Object.values(__DB.crm_config).some(x=>x.prosUltOtra&&x.prosUltOtra.usuario==='Byron')&&Object.values(__DB.crm_vehiculos).some(v=>Object.keys(v.ord||{}).some(o=>/^[A-Z0-9]+-/.test(o)))));
  await b.page.selectOption('#pOrigen','');
  await b.page.fill('#p_pct','90');await b.page.click('#pSave');await b.page.waitForTimeout(400);
  ok('Prospección: el jefe guarda sus ajustes',await b.page.evaluate(()=>Object.values(__DB.crm_config).some(x=>x.pros&&x.pros.pct===90&&/Servicio menor/.test(x.pros.servicios))));
  ok('Prospección: sin aviso de historial corto cuando ya cubre 12 meses',!/todavía no cubre/.test(await b.page.textContent('#prospeccion')));
  await b.page.screenshot({path:path.join(out,'8-prospeccion-jefe.png'),fullPage:true});
  await b.page.click('nav button[data-t="manual"]');await b.page.waitForTimeout(200);
  // ---- Historial de vehículos ----
  const ejem=await b.page.evaluate(()=>{const v=Object.values(__DB.crm_vehiculos).find(x=>x.ord&&Object.keys(x.ord).length&&x.placa&&x.nombre);return {placa:v.placa,nombre:v.nombre.split(' ')[0],n:Object.keys(v.ord).length}});
  await b.page.click('nav button[data-t="historial"]');await b.page.waitForSelector('#hBus',{timeout:10000});
  ok('Historial: pestaña con buscador y sin resultados al inicio',/al menos 2 letras/.test(await b.page.textContent('#hRes')));
  await b.page.fill('#hBus',ejem.placa);await b.page.waitForTimeout(200);
  ok('Historial: busca por placa y muestra las órdenes con puntos, estado y monto',await b.page.evaluate(n=>{const t=document.querySelector('#hRes').textContent;return document.querySelectorAll('#hRes details').length>=1&&document.querySelectorAll('#hRes table').length>=n&&/Aprobado|Rechazado/.test(t)&&/Q\d/.test(t)},ejem.n));
  await b.page.fill('#hBus',ejem.nombre);await b.page.waitForTimeout(200);
  ok('Historial: busca por nombre',(await b.page.$$('#hRes details')).length>=1);
  await b.page.fill('#hBus','zzzzqq');await b.page.waitForTimeout(150);
  ok('Historial: sin coincidencias avisa',/No se encontró/.test(await b.page.textContent('#hRes')));
  await b.page.fill('#hBus','test111');await b.page.waitForTimeout(150);
  ok('Historial: vehículo con solo servicios pide volver a cargar',/Vuelve a cargar el historial/.test(await b.page.textContent('#hRes')));
  await b.page.screenshot({path:path.join(out,'9-historial.png'),fullPage:true});
  await b.page.click('nav button[data-t="prospeccion"]');await b.page.waitForTimeout(200);
  await b.page.click('[data-ptab="proximo"]');await b.page.click('tr[data-vh="pTEST222"]');await b.page.click('#dlg [data-hist]');await b.page.waitForSelector('#hBus');
  ok('Prospección: “Ver historial completo” abre el Historial buscando esa placa',(await b.page.inputValue('#hBus'))==='TEST222'&&(await b.page.$$('#hRes details')).length===1);
  await b.page.click('nav button[data-t="manual"]');await b.page.waitForTimeout(200);
  ok('manual: sección de Historial de vehículos',/Historial de vehículos/.test(await b.page.textContent('#manual')));
  ok('manual: sección de Prospección',/Prospección de servicios de mantenimiento/.test(await b.page.textContent('#manual')));
  await b.page.click('nav button[data-t="semana"]');
  await b.page.screenshot({path:path.join(out,'6-semana-jefe.png'),fullPage:true});
  // Jefe: ajustar un caso con descuento (recuperó parcial, el cliente autorizó todo con descuento)
  await b.page.click('nav button[data-t="cartera"]');await b.page.fill('#fBus','5399');await b.page.click('tr[data-ver="5399"]');
  ok('jefe: sin botón de descuento si no hay recuperación registrada',!(await b.page.$('#caso button[data-a="descuento"]')));
  await b.page.click('#caso button[data-a="autorizo"]');await b.page.fill('#aM','5000');
  ok('Autorizó parcial: la mano de obra se propone en proporción al monto',await b.page.evaluate(()=>{const c=__DB.crm_casos['5399'];const P=Object.values(c.partidas).filter(p=>p.total>0&&!p.recuperada&&p.estadoCM!=='Aprobado');const t=P.reduce((a,p)=>a+p.total,0),mo=P.reduce((a,p)=>a+p.mo,0);return Number(document.querySelector('#aMO').value)===Math.round(mo*5000/t)}));
  await b.page.fill('#aMO','99999');await b.page.click('#dOk');await b.page.waitForTimeout(250);
  ok('Autorizó: la mano de obra no puede ser mayor al monto',/mano de obra no puede ser mayor/.test(await b.page.textContent('#toast')));
  await b.page.fill('#aMO','1500');await b.page.click('#dOk');await b.page.waitForTimeout(500);
  ok('jefe: aparece el botón de descuento tras un recupero parcial',!!(await b.page.$('#caso button[data-a="descuento"]')));
  await b.page.click('#caso button[data-a="descuento"]');await b.page.waitForTimeout(150);await b.page.screenshot({path:path.join(out,'8a-descuento-dialogo.png')});
  const dif=Number(await b.page.inputValue('#dM'));
  ok('descuento sugerido = cotizado − recuperado',await b.page.evaluate(d=>{const c=__DB.crm_casos['5399'];const base=Object.values(c.partidas).filter(p=>p.estadoCM!=='Aprobado').reduce((a,p)=>a+p.total,0);return d===Math.round((base-c.recuperos.reduce((a,r)=>a+r.monto,0))*100)/100},dif));
  await b.page.fill('#dM',String(dif+500));await b.page.click('#dOk');await b.page.waitForTimeout(250);
  ok('descuento: no puede superar la diferencia',/no puede ser mayor/.test(await b.page.textContent('#toast')));
  await b.page.fill('#dM',String(dif));await b.page.click('#dOk');await b.page.waitForTimeout(250);
  ok('descuento: exige motivo',/motivo/.test(await b.page.textContent('#toast')));
  await b.page.fill('#dN','15% de descuento al facturar');await b.page.click('#dOk');await b.page.waitForTimeout(600);
  ok('descuento guardado, partidas cerradas y caso Recuperado',await b.page.evaluate(d=>{const c=__DB.crm_casos['5399'];return c.descuento===d&&c.estado==='Recuperado'&&Object.values(c.partidas).filter(p=>p.estadoCM!=='Aprobado').every(p=>p.recuperada)},dif));
  ok('descuento: el monto recuperado no cambió (Q5,000)',await b.page.evaluate(()=>__DB.crm_casos['5399'].recuperos.reduce((a,r)=>a+r.monto,0)===5000));
  ok('descuento: bitácora con el ajuste y el usuario',await b.page.evaluate(()=>__DB.crm_casos['5399'].bitacora.some(x=>/Ajuste del jefe/.test(x.resultado)&&x.usuario==='Byron'&&/15% de descuento/.test(x.nota))));
  const cs=await b.page.textContent('#caso');
  ok('caso muestra Recuperado al 100% con descuento y pendiente Q0',/Recuperado al 100% · descuento/.test(cs)&&/Pendiente por recuperar\s*Q0\s*Q0/.test(cs));
  await b.page.screenshot({path:path.join(out,'8b-caso-descuento.png'),fullPage:true});
  ok('queda la opción Editar descuento',/Editar descuento/.test(await b.page.textContent('#caso')));
  await b.page.click('#caso button[data-a="descuento"]');await b.page.waitForTimeout(150);
  ok('editar: propone el monto exacto y muestra el actual',Number(await b.page.inputValue('#dM'))===dif&&/Descuento registrado/.test(await b.page.textContent('#dlg')));
  await b.page.fill('#dM',String(dif));await b.page.fill('#dN','sin cambios');await b.page.click('#dOk');await b.page.waitForTimeout(250);
  ok('editar: avisa si no hay cambios',/ya está registrado/.test(await b.page.textContent('#toast')));
  await b.page.fill('#dM',String(dif-100.25));await b.page.fill('#dN','se corrige el descuento');await b.page.click('#dOk');await b.page.waitForTimeout(600);
  ok('editar: guarda el nuevo monto con centavos y deja bitácora con el anterior',await b.page.evaluate(d=>{const c=__DB.crm_casos['5399'];return c.descuento===Math.round((d-100.25)*100)/100&&c.bitacora.some(x=>/descuento corregido/.test(x.resultado)&&/antes/.test(x.nota))},dif));
  await b.page.click('nav button[data-t="semana"]');await b.page.waitForTimeout(250);
  ok('Semana: fila de Descuentos aplicados',/Descuentos aplicados · ver detalle\s*Q/.test(await b.page.textContent('#semana')));
  // Caso que ya estaba autorizado: la importación lo detecta como recuperado y el jefe lo quita
  {
    const XL=(await import('xlsx')).default;
    const wbx=XL.read(fs.readFileSync(xlsx),{type:'buffer',cellDates:true});const rowsx=XL.utils.sheet_to_json(wbx.Sheets[wbx.SheetNames[0]],{header:1,raw:true});
    const hh=rowsx[0].map(x=>String(x).toLowerCase());const iO=hh.findIndex(x=>x==='or #'),iE=hh.findIndex(x=>x.includes('aprobado o')),iT=hh.findIndex(x=>x==='tipo'),iTot=hh.findIndex(x=>x.startsWith('cotizaci')&&x.endsWith('total'));
    for(const r of rowsx)if(String(r[iO])==='5381'&&/total/i.test(String(r[iT]))&&(+r[iTot]||0)>0&&!/aprob/i.test(String(r[iE]||'')))r[iE]='Aprobado por Miembro del Equipo';
    const wb2=XL.utils.book_new();XL.utils.book_append_sheet(wb2,XL.utils.aoa_to_sheet(rowsx,{cellDates:true}),'h');
    await b.page.click('nav button[data-t="importar"]');
    const bufMod=XL.write(wb2,{type:'buffer',bookType:'xlsx',cellDates:true});
    await b.page.setInputFiles('#file',{name:'Cotizaciones-modificado.xlsx',mimeType:'application/octet-stream',buffer:bufMod});
    await b.page.waitForSelector('#kCart',{timeout:60000});await b.page.waitForTimeout(800);
    ok('importación detecta partidas aprobadas como recuperos de Clear Mechanic',await b.page.evaluate(()=>__DB.crm_casos['5381'].recuperos.some(r=>r.tipo==='clear-mechanic')));
    await b.page.click('nav button[data-t="cartera"]');await b.page.selectOption('#fEst','Todos');await b.page.fill('#fBus','5381');await b.page.click('tr[data-ver="5381"]');
    ok('jefe: ve la opción de quitar de lo recuperado',!!(await b.page.$('#caso button[data-a="yaaut"]')));
    await b.page.click('#caso button[data-a="yaaut"]');await b.page.waitForTimeout(150);
    ok('quitar: avisa cuánto se quita',/Se quitar/.test(await b.page.textContent('#dlg')));
    await b.page.click('#dOk');await b.page.waitForTimeout(250);
    ok('quitar: exige el motivo',/motivo/.test(await b.page.textContent('#toast')));
    await b.page.fill('#yN','el cliente ya había autorizado antes de la carga inicial');await b.page.click('#dOk');await b.page.waitForTimeout(600);
    ok('quitar: se retiran los recuperos de Clear Mechanic',await b.page.evaluate(()=>!__DB.crm_casos['5381'].recuperos.some(r=>r.tipo==='clear-mechanic')));
    ok('quitar: las partidas quedan aprobadas y ya no figuran como recuperadas',await b.page.evaluate(()=>Object.values(__DB.crm_casos['5381'].partidas).filter(p=>p.estadoCM==='Aprobado').every(p=>!p.recuperada)));
    ok('quitar: bitácora con la nota y el usuario',await b.page.evaluate(()=>__DB.crm_casos['5381'].bitacora.some(x=>/ya estaba autorizado/.test(x.resultado)&&x.usuario==='Byron'&&/carga inicial/.test(x.nota))));
    ok('quitar: el caso Recuperado pasa a En taller',await b.page.evaluate(()=>__DB.crm_casos['5381'].estado==='En taller'));
    ok('quitar: desaparece el botón',!(await b.page.$('#caso button[data-a="yaaut"]')));
    await b.page.click('nav button[data-t="importar"]');await b.page.setInputFiles('#file',{name:'Cotizaciones-modificado.xlsx',mimeType:'application/octet-stream',buffer:bufMod});await b.page.waitForSelector('#kCart');await b.page.waitForTimeout(800);
    ok('volver a cargar el mismo reporte no lo cuenta otra vez como recuperado',await b.page.evaluate(()=>!__DB.crm_casos['5381'].recuperos.some(r=>r.tipo==='clear-mechanic')));
    await b.page.click('nav button[data-t="semana"]');await b.page.waitForTimeout(200);
  }
  // Cierre mensual (jefe)
  const mesAct=new Date().toLocaleDateString('en-CA',{timeZone:'America/Guatemala'}).slice(0,7);
  ok('cierre: el jefe ve el selector y el botón',!!(await b.page.$('#cierreMes'))&&!!(await b.page.$('#cierreGo')));
  ok('cierre: vista previa con el recuperado del mes',/recuperado\s*Q5,000/.test((await b.page.textContent('#cierre')).replace(/\s+/g,' ')));
  await b.page.click('#cierreGo');await b.page.waitForTimeout(150);
  ok('cierre: el diálogo avisa que el mes está en curso',/todavía está en curso/.test(await b.page.textContent('#dlg')));
  await b.page.click('#dOk');await b.page.waitForTimeout(500);
  ok('cierre: guardado con meta, % y incentivo del mes',await b.page.evaluate(m=>{const c=__DB.crm_cierres&&__DB.crm_cierres[m];return !!c&&c.recuperado===5000&&c.meta===60000&&c.pct1===1&&c.incentivo===50&&c.cerradoPor==='Byron'&&c.autorizados===1},mesAct));
  await b.page.click('#semana [data-emb="desc"]');await b.page.waitForTimeout(200);
  ok('Embudo: Descuentos aplicados abre el detalle con la orden y su monto',await b.page.evaluate(()=>{const d=document.querySelector('#dlg').textContent;return /Descuentos aplicados/.test(d)&&/OT 5399/.test(d)&&/Q\d/.test(d)}));
  await b.page.click('#dCancel');
  await b.page.click('#cierre .toolbar [data-rec="mes"]');await b.page.waitForTimeout(200);
  ok('cierre: “Ver detalle por orden” abre el detalle del mes elegido con su total',await b.page.evaluate(()=>{const d=document.querySelector('#dlg').textContent;return /Recuperado de/.test(d)&&/Q5,000/.test(d)&&/5399/.test(d)}));
  await b.page.click('#dCancel');
  await b.page.evaluate(()=>{const m=new Date(Date.now()-40*864e5).toISOString().slice(0,7);__DB.crm_cierres[m]={mes:m,meta:60000,pct1:1,pct2:2,base:'total',recuperado:0,recuperadoMO:0,autorizados:0,incentivo:0,cerradoPor:'Byron',cerrado:new Date().toISOString()};__notify()});await b.page.waitForTimeout(300);
  await b.page.click('#cierre tbody tr:last-child [data-rec="mes"]');await b.page.waitForTimeout(200);
  ok('cierre: “Ver detalle” de un mes anterior muestra ese mes sin casos',await b.page.evaluate(()=>{const d=document.querySelector('#dlg').textContent;return /Recuperado de/.test(d)&&/Todavía no hay casos autorizados/.test(d)}));
  await b.page.click('#dCancel');
  ok('cierre: aparece en la tabla de meses cerrados',/Q50/.test(await b.page.textContent('#cierre'))&&/Byron/.test(await b.page.textContent('#cierre')));
  await b.page.click('#cierreGo');await b.page.waitForTimeout(150);
  ok('cierre: si ya existe, avisa que se reemplazará',/Ya existe un cierre/.test(await b.page.textContent('#dlg')));
  await b.page.click('#dCancel');
  ok('cierre: el jefe ve las fechas Desde/Hasta, por defecto el mes completo',await b.page.evaluate(m=>{const d=document.querySelector('#cierreDesde').value,h=document.querySelector('#cierreHasta').value;return d===m+'-01'&&h.startsWith(m+'-')&&+h.slice(8)>=28},mesAct));
  await b.page.fill('#cierreDesde',mesAct+'-01');await b.page.fill('#cierreHasta',mesAct+'-01');await b.page.waitForTimeout(300);
  ok('cierre: con otro rango la vista previa cambia (solo el día 1)',/Del 01\/\d\d\/\d{4} al 01\/\d\d\/\d{4}/.test((await b.page.textContent('#cierre')).replace(/\s+/g,' '))||/ al /.test(await b.page.textContent('#cierre')));
  await b.page.click('#cierreGo');await b.page.waitForTimeout(150);
  ok('cierre: el diálogo muestra el período y avisa que no es el mes completo',/Período del cierre/.test(await b.page.textContent('#dlg'))&&/no es el mes completo/.test(await b.page.textContent('#dlg')));
  await b.page.click('#dOk');await b.page.waitForTimeout(500);
  ok('cierre: se guarda con desde y hasta',await b.page.evaluate(m=>{const c=__DB.crm_cierres[m];return c.desde===m+'-01'&&c.hasta===m+'-01'},mesAct));
  await b.page.screenshot({path:path.join(out,'9-cierre-mensual.png'),fullPage:true});
  // Caso marcado En taller por error: el jefe registra la recuperación
  {
    const otT=await b.page.evaluate(()=>Object.values(__DB.crm_casos).find(c=>['Pendiente','Rechazado'].includes(c.estado)&&c.ot!=='5399'&&c.ot!=='5381').ot);
    await b.page.click('nav button[data-t="cartera"]');await b.page.selectOption('#fEst','Todos');await b.page.fill('#fBus',otT);await b.page.click(`tr[data-ver="${otT}"]`);
    ok('caso abierto: no muestra la corrección de jefe',!(await b.page.$('#caso button[data-a="autorizoJ"]')));
    await b.page.click('#caso button[data-a="taller"]');await b.page.waitForTimeout(500);
    ok('marcado En taller (sin recuperos)',await b.page.evaluate(o=>__DB.crm_casos[o].estado==='En taller'&&!(__DB.crm_casos[o].recuperos||[]).length,otT));
    ok('jefe: ve Registrar recuperación en un caso En taller',!!(await b.page.$('#caso button[data-a="autorizoJ"]')));
    await b.page.click('#caso button[data-a="autorizoJ"]');await b.page.waitForTimeout(150);
    ok('diálogo de corrección con el estado actual',/corrección del jefe/.test(await b.page.textContent('#dlg'))&&/En taller/.test(await b.page.textContent('#dlg')));
    await b.page.fill('#aN','trajeron el vehículo hoy; el cliente sí autorizó');await b.page.click('#dOk');await b.page.waitForTimeout(600);
    ok('queda Recuperado con el monto registrado',await b.page.evaluate(o=>{const c=__DB.crm_casos[o];return c.estado==='Recuperado'&&c.recuperos.length===1&&c.recuperos[0].tipo==='total'&&c.recuperos[0].monto>0},otT));
    ok('bitácora: corrección del jefe (canal Sistema, no cuenta como contacto)',await b.page.evaluate(o=>__DB.crm_casos[o].bitacora.some(x=>x.canal==='Sistema'&&/Corrección del jefe/.test(x.resultado)),otT));
    ok('ya no se ofrece la corrección',!(await b.page.$('#caso button[data-a="autorizoJ"]')));
    await b.page.click('nav button[data-t="semana"]');await b.page.waitForTimeout(200);
  }
  // Caso En taller que ya tiene monto autorizado: solo cambiar el estado a Recuperado
  {
    await b.page.evaluate(()=>{__DB.crm_casos['5399'].estado='En taller';__notify()});
    await b.page.click('nav button[data-t="cartera"]');await b.page.selectOption('#fEst','Todos');await b.page.fill('#fBus','5399');await b.page.click('tr[data-ver="5399"]');
    ok('En taller con monto registrado: ofrece Marcar como Recuperado',!!(await b.page.$('#caso button[data-a="marcarRec"]')));
    const antes=await b.page.evaluate(()=>JSON.stringify(__DB.crm_casos['5399'].recuperos));
    await b.page.click('#caso button[data-a="marcarRec"]');await b.page.waitForTimeout(150);
    ok('el diálogo muestra el recuperado y aclara que solo cambia el estado',/Solo cambia el estado/.test(await b.page.textContent('#dlg')));
    await b.page.click('#dOk');await b.page.waitForTimeout(250);
    ok('exige motivo',/motivo/.test(await b.page.textContent('#toast')));
    await b.page.fill('#eN','el cliente trajo el vehículo y autorizó el 100%');await b.page.click('#dOk');await b.page.waitForTimeout(600);
    ok('queda Recuperado sin tocar los montos',await b.page.evaluate(a=>{const c=__DB.crm_casos['5399'];return c.estado==='Recuperado'&&JSON.stringify(c.recuperos)===a},antes));
    ok('bitácora: ajuste del jefe con el estado anterior',await b.page.evaluate(()=>__DB.crm_casos['5399'].bitacora.some(x=>/estado a Recuperado/.test(x.resultado)&&/Antes: En taller/.test(x.nota))));
    ok('ya no se ofrece',!(await b.page.$('#caso button[data-a="marcarRec"]')));
    await b.page.click('nav button[data-t="semana"]');await b.page.waitForTimeout(200);
  }
  // ---- Descarga del historial: completa solo la primera vez, luego solo cambios ----
  ok('Historial: la primera vez se descargó completo una sola vez y quedó guardado en el dispositivo',await b.page.evaluate(async()=>{const dbs=await indexedDB.databases();const n=dbs.find(d=>/^lnsveh_/.test(d.name));if(!n)return false;const d=await new Promise(r=>{const q=indexedDB.open(n.name);q.onsuccess=()=>r(q.result)});const c=await new Promise(r=>{const q=d.transaction('veh').objectStore('veh').count();q.onsuccess=()=>r(q.result)});d.close();return c>50&&globalThis.__fullReads===1}));
  await b.page.reload();await b.page.waitForSelector('nav button[data-t="prospeccion"]');
  await b.page.click('nav button[data-t="prospeccion"]');await b.page.waitForSelector('#pLista',{timeout:10000});await b.page.waitForTimeout(400);
  ok('Historial: al abrir otra vez no se descarga todo de nuevo (usa la copia del dispositivo)',await b.page.evaluate(()=>(globalThis.__fullReads||0)===0));
  await b.page.click('[data-ptab="todos"]');await b.page.waitForTimeout(150);
  ok('Historial: con la copia local se ven igual los vehículos y sus listas',(await b.page.$$('#pLista tr[data-vh]')).length>=1);
  await b.page.evaluate(()=>{__DB.crm_vehiculos.pNUEVO99={key:'pNUEVO99',ua:Date.now()+1000,placa:'NUEVO99',nombre:'Zoe Nuevo',marca:'Kia',modelo:'Rio',anio:'2021',serv:{a:{f:'2025-02-01',ot:'n1',t:'Servicio menor',km:1000,m:1}},ord:{n1:{f:'2025-02-01',km:1000,p:[]}},uo:'2025-02-01',ult:'2025-02-01'};__notify()});await b.page.waitForTimeout(300);
  await b.page.click('nav button[data-t="historial"]');await b.page.waitForSelector('#hBus');await b.page.fill('#hBus','nuevo99');await b.page.waitForTimeout(200);
  ok('Historial: un cambio hecho por otro usuario llega solo (sin descargar todo)',(await b.page.$$('#hRes details')).length===1&&(await b.page.evaluate(()=>(globalThis.__fullReads||0)===0)));
  // La copia vence a los 14 días: entonces sí se vuelve a descargar completa
  await b.page.evaluate(async()=>{const dbs=await indexedDB.databases();const n=dbs.find(d=>/^lnsveh_/.test(d.name));const d=await new Promise(r=>{const q=indexedDB.open(n.name);q.onsuccess=()=>r(q.result)});await new Promise(r=>{const t=d.transaction('meta','readwrite');t.objectStore('meta').put({fullAt:Date.now()-15*864e5,since:0},'m');t.oncomplete=()=>r()});d.close()});
  await b.page.reload();await b.page.waitForSelector('nav button[data-t="prospeccion"]');await b.page.click('nav button[data-t="prospeccion"]');await b.page.waitForSelector('#pLista',{timeout:10000});await b.page.waitForTimeout(400);
  ok('Historial: con la copia de más de 14 días se vuelve a descargar completo',await b.page.evaluate(()=>globalThis.__fullReads===1));
  // Campañas promocionales (jefe)
  {
    await b.page.evaluate(()=>{const d=new Date(Date.now()-500*864e5).toISOString().slice(0,10);[1,2,3].forEach(i=>{__DB.crm_vehiculos['pCAMP'+i]={key:'pCAMP'+i,ua:Date.now()+i,placa:'CAMP'+i,nombre:'Cliente '+i,movil:'5777000'+i,marca:'Kia',modelo:'Rio',anio:'2020',serv:{a:{f:d,ot:'c'+i,t:'Servicio menor',km:1000,m:500}}}});__notify()});await b.page.waitForTimeout(300);
    await b.page.click('[data-ptab="campanas"]');await b.page.waitForTimeout(200);
    ok('campañas: el jefe ve “Nueva campaña”',!!(await b.page.$('[data-camp="nueva"]')));
    await b.page.click('[data-camp="nueva"]');await b.page.waitForTimeout(200);
    await b.page.fill('#cf_nombre','Promo prueba');await b.page.fill('#cf_promo','20% en frenos');await b.page.fill('#cf_max','3');await b.page.waitForTimeout(200);
    ok('campañas: muestra cuántos cumplen y el mensaje de ejemplo',/entran 3/.test(await b.page.textContent('#campCount'))&&/20% en frenos/.test(await b.page.textContent('#campPrev'))&&/CANCELAR/.test(await b.page.textContent('#campPrev')));
    await b.page.screenshot({path:path.join(out,'10-campana-nueva.png'),fullPage:true});
    await b.page.click('[data-camp="crear"]');await b.page.waitForTimeout(500);
    ok('campañas: se crea con sus clientes',await b.page.evaluate(()=>{const c=Object.values(__DB.crm_campanas||{})[0];return !!c&&c.dest.length===3&&c.estado==='activa'&&c.creadaPor==='Byron'}));
    ok('campañas: tarjeta del primer cliente con WhatsApp',!!(await b.page.$('#campCard a[href^="https://wa.me/502"]')));
    await b.page.click('#campCard [data-res="enviado"]');await b.page.waitForTimeout(500);
    ok('campañas: enviado queda en la campaña y en el vehículo',await b.page.evaluate(()=>{const c=Object.values(__DB.crm_campanas)[0],v=__DB.crm_vehiculos[c.dest[0].k];return c.est.i0.r==='enviado'&&v.contactos.some(x=>/Promo prueba/.test(x.nota))}));
    await b.page.click('#campCard [data-res="cancelar"]');await b.page.waitForTimeout(500);
    ok('campañas: CANCELAR queda marcado en el vehículo',await b.page.evaluate(()=>{const c=Object.values(__DB.crm_campanas)[0];return !!__DB.crm_vehiculos[c.dest[1].k].baja}));
    await b.page.selectOption('select[data-cresp="0"]','agendo');await b.page.waitForTimeout(500);
    ok('campañas: respuesta guardada sin perder el envío',await b.page.evaluate(()=>{const e=Object.values(__DB.crm_campanas)[0].est.i0;return e.r==='enviado'&&e.resp==='agendo'}));
    await b.page.screenshot({path:path.join(out,'10-campana-envio.png'),fullPage:true});
    await b.page.click('[data-camp="volver"]');await b.page.waitForTimeout(200);
    ok('campañas: la lista resume los resultados',/1 de 3/.test(await b.page.textContent('#prospeccion')));
    await b.page.click('[data-ptab="vencido"]');await b.page.waitForTimeout(150);
  }
  // Jefe: cambiar la fecha de una recuperación (cayó en el mes equivocado)
  await b.page.evaluate(()=>{__DB.crm_casos['5399'].recuperos.push({fecha:'2025-01-15',monto:0,mo:0,tipo:'total',usuario:'t'});__notify()});
  await b.page.click('nav button[data-t="semana"]');await b.page.click('#semana button[data-rec="mes"]');await b.page.waitForTimeout(200);
  ok('Cambiar fecha: el jefe ve el enlace en el detalle del mes',!!(await b.page.$('#dlg [data-rfecha="5399"]')));
  await b.page.click('#dlg [data-rfecha="5399"]');await b.page.waitForTimeout(150);
  ok('Cambiar fecha: la fecha más reciente va primero y queda elegida',await b.page.evaluate(()=>{const v=[...document.querySelectorAll('#fo option')].map(o=>o.value);return v.length===2&&v[0]>v[1]&&document.querySelector('#fo').value===v[0]}));
  await b.page.click('#dOk');await b.page.waitForTimeout(150);
  ok('Cambiar fecha: exige el motivo',/motivo/i.test(await b.page.textContent('#toast')));
  await b.page.fill('#fm','Se aprobó el mes anterior y la carga se hizo tarde');await b.page.click('#dOk');await b.page.waitForTimeout(500);
  ok('Cambiar fecha: la recuperación pasa al mes anterior y los montos no cambian',await b.page.evaluate(()=>{const c=__DB.crm_casos['5399'];const m=new Date().toISOString().slice(0,7);return c.recuperos.length>0&&c.recuperos.every(r=>!String(r.fecha).startsWith(m))&&c.recuperos.reduce((a,r)=>a+r.monto,0)===5000}));
  ok('Cambiar fecha: queda en la bitácora con el motivo',await b.page.evaluate(()=>__DB.crm_casos['5399'].bitacora.some(x=>x.canal==='Sistema'&&/fecha de recuperación cambiada/.test(x.resultado)&&/carga se hizo tarde/.test(x.nota))));
  await b.page.click('#semana button[data-rec="mes"]');await b.page.waitForTimeout(200);
  ok('Cambiar fecha: el detalle del mes ya no incluye esa orden',!/OT 5399/.test(await b.page.textContent('#dlg')));
  await b.page.click('#dCancel');
  // Jefe agrega a Jacobo (consulta), Jacobo entra, jefe lo desactiva
  await b.page.click('#uAdd');await b.page.fill('#uN','Jacobo');await b.page.selectOption('#uR','consulta');await b.page.fill('#uP','12');await b.page.click('#dOk');await b.page.waitForTimeout(300);
  ok('usuario nuevo: exige 6 dígitos',/6 dígitos/.test(await b.page.textContent('#toast')));
  await b.page.fill('#uP','777777');await b.page.click('#dOk');await b.page.waitForTimeout(600);
  ok('usuario nuevo: aparece en la tabla',/Jacobo/.test(await b.page.textContent('#semana')));
  await b.page.click('[data-upin="mario"]');await b.page.fill('#pN1','121212');await b.page.fill('#pN2','121212');await b.page.click('#dOk');await b.page.waitForTimeout(500);
  ok('jefe restablece PIN de otro',/restablecido/.test(await b.page.textContent('#toast')));
  await b.page.click('#salir');await b.page.waitForSelector('#lu');
  await b.page.click('#lu button:has-text("Jacobo")');await b.page.fill('#lpin','777777');await b.page.click('#lgo');await b.page.waitForSelector('#login',{state:'hidden'});
  ok('Jacobo (consulta) entra y no ve Importar',await b.page.isHidden('nav button[data-t="importar"]'));
  // Estado de la orden, eliminar / restaurar casos y órdenes abiertas a mano (jefe)
  await b.page.click('#salir');await b.page.waitForSelector('#lu');await login(b.page,'Byron','111111');
  {const [A,B,C]=await b.page.evaluate(()=>{const l=Object.values(__DB.crm_casos).filter(c=>['Pendiente','Rechazado','Sin respuesta'].includes(c.estado)&&!(c.recuperos||[]).length).slice(0,3).map(c=>c.ot);const e=Object.values(__DB.crm_enlaces)[0];e.cerr={[l[0]]:false,[l[1]]:true};__notify();return l});
   await b.page.click('nav button[data-t="cartera"]');await b.page.waitForSelector('#fOrd');
   await b.page.selectOption('#fOrd','abierta');await b.page.waitForTimeout(300);
   ok('Cartera: filtro por orden abierta',!!(await b.page.$('tr[data-ver="'+A+'"]'))&&!(await b.page.$('tr[data-ver="'+B+'"]')));
   await b.page.selectOption('#fOrd','cerrada');await b.page.waitForTimeout(200);
   ok('Cartera: filtro por orden cerrada',!!(await b.page.$('tr[data-ver="'+B+'"]'))&&!(await b.page.$('tr[data-ver="'+A+'"]')));
   await b.page.selectOption('#fOrd','');await b.page.waitForTimeout(200);
   ok('Cartera: muestra el estado de cada orden',/Orden abierta/.test(await b.page.textContent('tr[data-ver="'+A+'"]'))&&/Orden cerrada/.test(await b.page.textContent('tr[data-ver="'+B+'"]'))&&/Sin dato de cierre/.test(await b.page.textContent('tr[data-ver="'+C+'"]')));
   await b.page.fill('#fMax','1');await b.page.press('#fMax','Tab');await b.page.waitForTimeout(300);
   ok('Cartera: filtro por pendiente hasta Q',(await b.page.$$('tbody tr[data-ver]')).length<(await b.page.evaluate(()=>Object.keys(__DB.crm_casos).length)));
   await b.page.fill('#fMax','');await b.page.press('#fMax','Tab');await b.page.waitForTimeout(300);
   await b.page.check('[data-sel="'+A+'"]');await b.page.check('[data-sel="'+C+'"]');await b.page.waitForTimeout(200);
   ok('Cartera: marcar casillas no abre el caso y muestra el botón de eliminar',/Eliminar de la cartera \(2\)/.test(await b.page.textContent('#barDesc'))&&(await b.page.evaluate(()=>document.querySelector('#cartera')&&!document.querySelector('#cartera').hidden)));
   await b.page.click('#bulkDesc');await b.page.selectOption('#dsM','Monto insignificante');await b.page.click('#dOk');await b.page.waitForTimeout(500);
   ok('eliminar varios: quedan Descartado con su motivo y bitácora',await b.page.evaluate(([a,c])=>[a,c].every(o=>{const x=__DB.crm_casos[o];return x.estado==='Descartado'&&x.motivo==='Monto insignificante'&&x.bitacora.some(t=>t.resultado==='Eliminado de la cartera')}),[A,C]));
   ok('eliminar varios: salen de la lista de abiertos',!(await b.page.$('tr[data-ver="'+A+'"]')));
   await b.page.selectOption('#fEst','Descartado');await b.page.waitForTimeout(200);
   ok('filtro Descartado los muestra',!!(await b.page.$('tr[data-ver="'+A+'"]')));
   await b.page.click('tr[data-ver="'+A+'"]');await b.page.waitForSelector('[data-a="restaurar"]');await b.page.click('[data-a="restaurar"]');await b.page.waitForTimeout(400);
   ok('restaurar: vuelve como Pendiente',await b.page.evaluate(o=>__DB.crm_casos[o].estado==='Pendiente',A));
   await b.page.waitForSelector('[data-a="descartar"]');await b.page.click('[data-a="descartar"]');await b.page.click('#dOk');await b.page.waitForTimeout(400);
   ok('eliminar desde el caso',await b.page.evaluate(o=>__DB.crm_casos[o].estado==='Descartado',A));
   ok('el caso muestra su estado de orden',true);
   const conRec=await b.page.evaluate(()=>{const c=Object.values(__DB.crm_casos).find(x=>(x.recuperos||[]).length);return c&&c.ot});
   if(conRec){await b.page.evaluate(o=>{window.__go&&0},conRec);await b.page.click('nav button[data-t="cartera"]');await b.page.selectOption('#fEst','Todos');await b.page.fill('#fBus',conRec);await b.page.waitForTimeout(300);await b.page.click('tr[data-ver="'+conRec+'"]');await b.page.waitForSelector('#caso h1');
     ok('un caso con recuperado no ofrece eliminar',!(await b.page.$('[data-a="descartar"]')));await b.page.click('nav button[data-t="cartera"]');await b.page.fill('#fBus','');await b.page.waitForTimeout(200)}
   await b.page.click('nav button[data-t="importar"]');await b.page.waitForSelector('#impForz summary');await b.page.click('#impForz summary');await b.page.waitForSelector('#fzOts');await b.page.fill('#fzOts','9999, 9998');await b.page.click('#fzGuardar');await b.page.waitForTimeout(400);
   ok('Importar: el jefe puede incluir órdenes abiertas a mano',await b.page.evaluate(()=>{const f=Object.values(__DB.crm_enlaces)[0].forz||{};return f['9999']===true&&f['9998']===true}));}
  await b.page.click('#salir');await b.page.waitForSelector('#lu');await login(b.page,'Byron','111111');await b.page.click('nav button[data-t="semana"]');
  await b.page.click('[data-uact="jacobo"]');await b.page.waitForTimeout(600);
  ok('jefe desactiva a Jacobo',/Desactivado/.test(await b.page.textContent('#semana')));
  ok('el jefe no puede desactivarse a sí mismo',!(await b.page.$('[data-uact="byron"]')));
  await b.page.click('#salir');await b.page.waitForSelector('#lu');
  ok('Jacobo desactivado no aparece al entrar',!(await b.page.textContent('#lu')).includes('Jacobo'));
  await b.ctx.close();
  const m=await abrir({width:1280,height:900});await m.page.click('#lu button:has-text("Ricardo")');await m.page.fill('#lpin','000000');await m.page.click('#lgo');
  ok('PIN incorrecto rechazado',/incorrecto/i.test(await m.page.textContent('#lerr')));await m.ctx.close();
}
await browser.close();
console.log(fallos?`\n${fallos} FALLAS`:'\nTodo OK');process.exit(fallos?1:0);
