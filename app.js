import {config} from './config.js';
import {cloudStore,demoStore,demoDbKey} from './data.js';
import {modules,labels,statuses,stages,stageKeys,antibodyBox,slotLabel,detailFields,progressOnly,escape as e} from './model.js';

const $ = selector => document.querySelector(selector);
const main = $('#main'), dialog = $('#editor');
const brand = $('aside .brand').outerHTML;
const state = {member:null,members:[],records:[],page:'overview',query:''};
const dateTime = new Intl.DateTimeFormat('zh-CN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Hong_Kong'});
const when = time => dateTime.format(new Date(time));
let store, toastTimer, generation = 0;
let needsPassword = /(?:^#|&)type=(?:invite|recovery)(?:&|$)/.test(location.hash);
const name = id => state.members.find(member => member.id === id)?.name ?? (id ? '成员' : '系统');
const privateTag = row => row.assignee ? '私有 · '+name(row.assignee) : '全员共享';

function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'),3500);
}
function open(title,html) {
  $('#dialog-title').textContent = title;
  $('#dialog-body').innerHTML = html;
  if (!dialog.open) dialog.showModal();
}
function bindForm(form,submit) {
  form.addEventListener('submit',async event => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]'), error = form.querySelector('.error');
    button.disabled = true;
    error.textContent = '';
    try { await submit(new FormData(form)); }
    catch (err) { error.textContent = err.message; }
    finally { button.disabled = false; }
  });
}
function formContent(fields,submit) {
  return `<form class="stack">${fields}<p class="error" role="alert"></p><button type="submit" class="primary">${submit}</button></form>`;
}
function shell(visible) {
  $('header').hidden = $('aside').hidden = !visible;
  main.classList.toggle('signed-out',!visible);
  if (!visible) {
    purchaseEntry={values:{},saving:false};
    dialog.close();
    $('#dialog-body').replaceChildren();
    document.body.classList.remove('nav-open');
    $('#menu').setAttribute('aria-expanded','false');
    state.records = [];
    state.members = [];
    $('#identity').replaceChildren();
  }
}
const registrationUrl = () => {
  const url = new URL(location.pathname,location.origin);
  url.searchParams.set('register','1');
  return url.href;
};
async function showRegistrationCode() {
  const {qrcode} = await import('./qrcode-2.0.4.js');
  const code = qrcode(0,'M');
  code.addData(registrationUrl());
  code.make();
  open('微信扫码注册',`<div class="registration-code"><img alt="实验室成员注册二维码" src="${code.createDataURL(6)}">
    <p>用微信扫一扫，填写姓名、邮箱和自己的密码。</p><a href="${e(registrationUrl())}">打开注册页面</a></div>`);
}
function registerScreen() {
  shell(false);
  main.innerHTML = `${brand}<section class="panel"><h1>注册实验室账号</h1>
    <p>验证邮箱后，PI 可在人员名录中核对并启用你的账号。</p>
    ${formContent('<label>姓名<input name="name" autocomplete="name" maxlength="100" required></label><label>邮箱<input name="email" type="email" autocomplete="email" required></label><label>设置密码（至少 12 字符）<input name="password" type="password" autocomplete="new-password" minlength="12" required></label><label>确认密码<input name="confirm" type="password" autocomplete="new-password" required></label>','注册')}
    <button id="login-link">已有账号，去登录</button></section>`;
  $('#login-link').onclick=()=>{window.history.replaceState(null,'',location.pathname);signIn(null);};
  bindForm($('main form'),async data=>{
    const name=data.get('name').trim();
    if(!name) throw Error('请填写姓名。');
    if(data.get('password')!==data.get('confirm')) throw Error('两次密码输入不一致。');
    await store.register(name,data.get('email').trim(),data.get('password'));
    window.history.replaceState(null,'',location.pathname);
    main.innerHTML=`${brand}<section class="panel stack"><h1>请检查注册邮箱</h1>
      <p>新账号请打开确认邮件，验证后等待 PI 启用。已注册的成员可直接登录。</p><button id="login-link">返回登录</button></section>`;
    $('#login-link').onclick=()=>refresh();
  });
}
function signIn(member) {
  shell(false);
  if (member && !member.enabled) {
    main.innerHTML = `${brand}<section class="panel stack"><h1>工作空间尚未开放</h1><p>此账号尚未加入实验室或已被停用。请联系 PI。</p><button id="exit">返回登录</button></section>`;
    $('#exit').onclick = logout;
    return;
  }
  if(!store.demo && new URLSearchParams(location.search).get('register')==='1') return registerScreen();
  const fields = store.demo
    ? '<label>体验身份<select name="account"><option value="pi">王天一 · PI</option><option value="lin">林晓 · 学生</option><option value="zhang">张晨 · 学生</option></select></label>'
    : '<label>邮箱<input type="email" name="email" autocomplete="username" required></label><label>密码<input type="password" name="password" autocomplete="current-password" required></label>';
  main.innerHTML = `${brand}<section class="panel"><h1>登录实验室工作台</h1>
    <p class="subtitle">${store.demo ? '本机演示 · 使用样例数据' : '使用实验室邮箱和自己的密码'}</p>
    ${formContent(fields,store.demo ? '进入演示' : '登录')}${store.demo?'':`<div class="registration-actions"><a href="${e(registrationUrl())}">注册个人账号</a><button data-register-code>微信扫码注册</button></div>`}</section>`;
  bindForm($('main form'),async data => {
    await store.signIn(data.get(store.demo ? 'account':'email'),data.get('password'));
    await refresh();
  });
}
function passwordScreen() {
  shell(false);
  main.innerHTML = `${brand}<section class="panel"><h1>设置账号密码</h1>
    ${formContent('<label>新密码（至少 12 字符）<input type="password" name="password" required minlength="12" autocomplete="new-password"></label>','保存并进入')}
    <button id="exit">退出</button></section>`;
  $('#exit').onclick = logout;
  bindForm($('main form'),async data => {
    await store.setPassword(data.get('password'));
    needsPassword = false;
    await refresh();
  });
}
async function refresh() {
  const request = ++generation;
  const member = await store.identity();
  if (request !== generation) return;
  state.member = member;
  if (!member?.enabled) return signIn(member);
  if (needsPassword) return passwordScreen();
  const data = await store.list();
  if (request !== generation) return;
  Object.assign(state,data);
  shell(true);
  $('#identity').innerHTML = `${e(member.name)}<small>${member.role === 'pi' ? 'PI 工作台' : (member.position || '学生')+'工作台'}</small>`;
  $('#mode').textContent = store.demo ? '本机演示' : '云端工作区';
  render();
}
async function logout() {
  ++generation;
  needsPassword = false;
  shell(false);
  state.member = null;
  state.page = 'overview';
  state.query = $('#search').value = '';
  try { await store.signOut(); await refresh(); }
  catch (error) { signIn(null); toast(error.message); }
}
function go(page) {
  state.page = page;
  state.query = $('#search').value = '';
  document.body.classList.remove('nav-open');
  $('#menu').setAttribute('aria-expanded','false');
  render();
}
function matches(row) {
  return [row.title,row.body,...Object.entries(row.details).filter(([key])=>key!=='images').map(([,v])=>v)].join(' ').toLowerCase().includes(state.query);
}
function rowHTML(row) {
  const meta = [row.kind === 'task' ? privateTag(row) : '',row.due,statuses[row.status]].filter(Boolean).join(' · ');
  return `<article class="task ${row.status === 'done' && row.kind === 'task' ? 'done' : ''}">
    <div><h3><button class="link card-title" data-open="${e(row.id)}">${e(row.title)}</button></h3>
    <div class="meta">${e(meta)}</div></div>
    <button data-edit="${e(row.id)}">${progressOnly(state.member,row) ? '更新进度' : '编辑'}</button></article>`;
}
function panel(title,rows,kind) {
  return `<section class="panel"><div class="panel-head"><h2>${title}</h2>
    ${kind ? `<button class="primary" data-new="${kind}">新增</button>` : ''}</div>
    ${rows.length ? rows.map(rowHTML).join('') : '<p class="empty">暂无记录</p>'}</section>`;
}
const view = {bucket:'1',layer:'1',temperature:'4',box:'1',week:0,bench:'左'};
const liveRows = kind => state.records.filter(r => r.kind === kind && !r.details.archived);
const listRows = kind => liveRows(kind).filter(matches);
const button = (label,attr) => `<button ${attr}>${e(label)}</button>`;
const newButton = (kind,label='新增') => button(label,`class="primary" data-new="${kind}"`);
const rowButton = row => button(row.title,`class="link card-title" data-open="${e(row.id)}"`);
const editButton = row => button('编辑',`data-edit="${e(row.id)}"`);
function table(head,rows) {
  return `<div class="table-wrap"><table><thead><tr>${head.map(h=>`<th>${e(h)}</th>`).join('')}</tr></thead><tbody>
  ${rows.map(cells=>`<tr>${cells.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}" class="empty">暂无记录</td></tr>`}</tbody></table></div>`;
}
function section(title,action,body) {
  return `<section class="panel"><div class="panel-head"><h2>${e(title)}</h2><div class="task-actions">${action}</div></div>${body}</section>`;
}
function tick(row,key,checked,label,disabled=false) {
  return `<button class="tick" data-change="${e(key)}" data-id="${e(row.id)}" aria-label="${e(row.title+' · '+label)}" aria-pressed="${!!checked}" ${disabled?'disabled':''}>${checked?'✓':'□'}</button>`;
}
function overview() {
  const tasks=listRows('task');
  const taskHeaders=['任务名称','学生 / 负责人','截止日期','状态','完成',''];
  const taskCells=r=>[
    rowButton(r)+(r.assignee?' <small>私有</small>':''),e(r.assignee || r.details.owner ? name(r.assignee || r.details.owner) : '待认领'),
    e(r.due || '—'),`<span class="pill ${e(r.status)}">${e(statuses[r.status])}</span>`,tick(r,'done',r.status==='done','完成'),editButton(r)];
  const activeTasks=tasks.filter(r=>r.status!=='done');
  const completedTasks=tasks.filter(r=>r.status==='done');
  const tasksTable=table(taskHeaders,activeTasks.map(taskCells))+
    (completedTasks.length ? `<details class="completed-tasks"><summary>已完成（${completedTasks.length}）</summary>${table(taskHeaders,completedTasks.map(taskCells))}</details>` : '');
  const meetings=table(['组会','日期','时间','地点','汇报主讲人','具体说明',''],listRows('calendar').map(r=>[rowButton(r),e(r.due),e([r.details.start,r.details.end].filter(Boolean).join('–')),e(r.details.location),e(r.details.speaker),e(r.body),editButton(r)]));
  return section('任务',newButton('task','公共任务')+(state.member.role==='pi'?newButton('private','分配私有任务'):''),tasksTable)
    +section('组会',newButton('calendar','安排组会'),meetings)+panel('实验室公告',listRows('notice'),'notice');
}
function legacy(kind,title) {
  const rows=listRows(kind);
  return rows.length?`<details class="panel"><summary>${title}（${rows.length}）</summary>${rows.map(r=>`<p>${rowButton(r)}</p>`).join('')}</details>`:'';
}
let purchaseEntry = {values:{},saving:false};
function purchaseEntryCells() {
  const values = purchaseEntry.values;
  const disabled = purchaseEntry.saving ? 'disabled' : '';
  const field = (key,label,attrs='') => `<input form="purchase-entry" name="${key}" aria-label="${label}" placeholder="${label}" value="${e(values[key] ?? (key==='quantity' ? 1 : ''))}" ${attrs} ${disabled}>`;
  const check = (key,label,locked=false) => `<input type="checkbox" form="purchase-entry" name="${key}" aria-label="${label}" ${values[key]?'checked':''} ${locked?'disabled':disabled}>`;
  return [
    field('title','新增物品名称','required maxlength="200"'),
    field('brand','品牌','maxlength="200"'),field('spec','规格','maxlength="200"'),field('catalog_number','货号','maxlength="200"'),
    field('quantity','数量','type="number" min="1" step="1" required'),
    field('amount','金额','type="number" min="0" step="any"'),
    e(state.member.name),check('approved','新增采购已审批',state.member.role!=='pi'),check('ordered','新增采购已下单'),check('paid','新增采购已报销'),
    `<button form="purchase-entry" type="submit" class="primary" ${disabled}>${purchaseEntry.saving?'保存中…':'保存此行'}</button>`
  ];
}
function purchases() {
  const rows=listRows('purchase').map(r=>{
    const d=r.details;
    return [rowButton(r),e(d.brand),e(d.spec),e(d.catalog_number || '—'),e(d.quantity ?? 1),e(d.amount),e(name(r.created_by)),
      tick(r,'approved',d.approved,'审批',state.member.role!=='pi'),tick(r,'ordered',d.ordered,'下单'),tick(r,'paid',d.paid,'报销',d.paid),
      editButton(r)+button('删除',`data-retire="${e(r.id)}"`)];
  });
  rows.push(purchaseEntryCells());
  const grid=table(['物品','品牌','规格','货号','数量','金额（元）','购买人','已审批','已下单','已报销','操作'],rows);
  return section('采购明细','',`<p class="meta">在末行直接填写，按回车保存并继续录入。</p><form id="purchase-entry"></form>${grid}<p id="purchase-error" role="alert"></p>`)+legacy('inventory','旧版库存记录');
}
main.addEventListener('input',event=>{
  const input=event.target;
  if(input.form?.id!=='purchase-entry') return;
  purchaseEntry.values[input.name]=input.type==='checkbox'?input.checked:input.value;
  $('#purchase-error').textContent='';
});
main.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id!=='purchase-entry') return;
  event.preventDefault();
  const entry=purchaseEntry;
  if(entry.saving) return;
  const data=new FormData(form);
  const title=data.get('title').trim();
  const details=Object.fromEntries(['brand','spec','catalog_number','amount'].map(key=>[key,data.get(key).trim()]));
  details.quantity=Number(data.get('quantity'));
  if(!title || !Number.isSafeInteger(details.quantity) || details.quantity < 1) {
    $('#purchase-error').textContent=!title?'请填写物品名称。':'数量须为正整数。';
    (!title?form.elements.title:form.elements.quantity).focus();
    return;
  }
  details.approved=state.member.role==='pi' && data.has('approved');
  details.ordered=data.has('ordered');
  details.paid=data.has('paid');
  entry.saving=true;
  for(const control of form.elements) control.disabled=true;
  try {
    const saved=await store.save({kind:'purchase',title,body:'',due:null,status:'todo',details});
    if(entry!==purchaseEntry) return;
    entry.values={};
    state.records=state.records.filter(r=>r.id!==saved.id).concat(saved);
    if(state.page==='purchase') {
      state.query=$('#search').value='';
    }
    toast('采购已保存');
  } catch(error) {
    entry.error=error.message;
  } finally {
    entry.saving=false;
    if(entry===purchaseEntry && state.page==='purchase' && state.member?.enabled) {
      render();
      $('#purchase-error').textContent=entry.error || '';
      $('#purchase-entry').elements.title.focus();
      entry.error='';
    }
  }
});
function projects() {
  return section('课题进度',state.member.role==='pi'?newButton('project','分配课题'):'',table(['课题名称','负责人',...stages,'操作'],listRows('project').map(r=>[
    rowButton(r),e(r.assignee?name(r.assignee):'待 PI 指派'),...stages.map((s,i)=>tick(r,'step'+stageKeys[i],r.details.steps?.[stageKeys[i]],s,!r.assignee)),state.member.role==='pi'?editButton(r):'—'])));
}
const option = (v,label,current) => `<option value="${e(v)}" ${String(v)===String(current)?'selected':''}>${e(label)}</option>`;
const range = n => Array.from({length:n},(_,i)=>i+1);
function chooser(key,caption,options) {
  return `<label>${caption} <select data-view="${key}">${options.map(([v,label])=>option(v,label,view[key])).join('')}</select></label>`;
}
function storageMap(kind) {
  const cell=kind==='cell', size=cell?9:10;
  const prefix=cell?`${view.bucket}/${view.layer}/`:`${view.temperature}/`;
  const records=liveRows(kind);
  const boxRecords=records.filter(r=>r.details.slot?.startsWith(prefix) && (cell || antibodyBox(r.details)===view.box));
  const slots=new Map(boxRecords.map(r=>[r.details.slot,r]));
  const tools=cell?chooser('bucket','提桶',range(6).map(i=>[i,'提桶 '+i]))+chooser('layer','层盒',range(7).map(i=>[i,'第 '+i+' 层'])):
    chooser('temperature','冰箱',[['4','4 °C'],['-20','−20 °C']])+chooser('box','抗体盒',range(3).map(i=>[i,i+' 号盒']));
  const tiles=range(size).map(y=>range(size).map(x=>{
    const coord=String.fromCharCode(64+y)+x, slot=prefix+coord, row=slots.get(slot);
    return `<button class="slot ${row?'filled':''}" ${row?'data-open="'+e(row.id)+'"':'data-slot="'+slot+'"'} title="${e(row?.title || '空位')}"><b>${coord}</b><small>${e(row?.title || '空位')}</small></button>`;
  }).join('')).join('');
  const list=state.query?records.filter(matches):boxRecords;
  return section(cell?'液氮冻存盒':'抗体盒',tools,`<p class="meta">蓝色为已登记，白色为空位。点击格位查看或登记。</p><div class="box-scroll"><div class="box-grid" style="--cols:${size}">${tiles}</div></div>`)
    +section(state.query?'全部盒子中的搜索结果':'本盒登记','',table(['位置','名称','登记人','操作'],list.map(r=>[e(slotLabel(kind,r.details.slot,antibodyBox(r.details))),rowButton(r),e(name(r.created_by)),button('取出',`data-retire="${e(r.id)}"`)])));
}
function weekDate(offset) {
  const now=new Date(), monday=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  monday.setDate(monday.getDate()-(monday.getDay()+6)%7+view.week*7+offset);
  return [monday.getFullYear(),String(monday.getMonth()+1).padStart(2,'0'),String(monday.getDate()).padStart(2,'0')].join('-');
}
const clockTime = n => String(Math.floor(n/2)).padStart(2,'0')+':'+(n%2?'30':'00');
function benches() {
  const dates = range(7).map(i => weekDate(i-1));
  const occupied = new Map();
  for (const row of liveRows('bench')) {
    if (row.details.bench !== view.bench || !dates.includes(row.due)) continue;
    for (let slot=Number(row.details.start); slot<Number(row.details.end); slot++) {
      occupied.set(row.due+'/'+slot,row);
    }
  }
  const headers = dates.map((date,i)=>`<th scope="col">星期${'一二三四五六日'[i]}<small>${date.slice(5)}</small></th>`).join('');
  const rows = range(48).map(i=>{
    const start=i-1, period=clockTime(start)+'–'+clockTime(i);
    const cells=dates.map(date=>{
      const row=occupied.get(date+'/'+start);
      const attr=row ? `data-booking="${e(row.id)}" class="reserved"` : 'class="available"';
      const label=row ? name(row.created_by) : '空闲';
      return `<td><button type="button" ${attr} data-day="${date}" data-period="${start}" aria-label="${date} ${period} · ${e(label)}">${e(label)}</button></td>`;
    }).join('');
    return `<tr><th scope="row">${period}</th>${cells}</tr>`;
  }).join('');
  const grid=`<div class="booking-scroll"><table class="booking-week"><thead><tr><th scope="col">时间段</th>${headers}</tr></thead><tbody>${rows}</tbody></table></div>`;
  return section('细胞台预约',chooser('bench','细胞台',[['左','左'],['右','右']]),
    `<div class="weekbar">${button('上一周','data-week="-1"')}<b>${dates[0]} — ${dates[6]}</b>${button('下一周','data-week="1"')}</div>
    <p class="meta">沿同一天的空格上下拖选，松开后确认预约。也可点选起始格，再选择结束时间。</p>${grid}`)+legacy('instrument','旧版仪器登记');
}
function book(date,start,end) {
  const bench=view.bench;
  const later=liveRows('bench').filter(row=>row.due===date && row.details.bench===bench && Number(row.details.end)>start);
  const freeUntil=Math.min(48,...later.map(row=>Number(row.details.start)));
  if(end>freeUntil) return toast('所选时段包含已占用的格子，请重新选择。');
  const options=range(freeUntil-start).map(i=>option(start+i,clockTime(start+i),end)).join('');
  open('确认预约细胞台（'+bench+'）',formContent(
    `<p>${date} · ${e(state.member.name)}</p><p>开始时间　<strong>${clockTime(start)}</strong></p>
    <label>结束时间<select name="end">${options}</select></label>`,'确认预约'));
  bindForm($('#dialog-body form'),async data=>{
    const finish=Number(data.get('end'));
    try {
      await store.save({kind:'bench',title:'细胞台（'+bench+'）',due:date,body:'',status:'todo',details:{bench,start,end:finish}});
    } catch(error) {
      if (!error.message.includes('已有预约')) throw error;
      dialog.close(); await refresh(); toast('该时段已被预约，请从周表重新选择。'); return;
    }
    dialog.close(); await refresh(); toast('预约已确认');
  });
}

let drag=null;
function clearDrag() {
  document.querySelectorAll('.booking-week .selecting').forEach(cell=>cell.classList.remove('selecting'));
  drag=null;
}
function highlightDrag(target) {
  const cell=target?.closest('[data-period]');
  document.querySelectorAll('.booking-week .selecting').forEach(el=>el.classList.remove('selecting'));
  if(!cell || cell.dataset.day!==drag.day) return null;
  const endpoint=Number(cell.dataset.period);
  const start=Math.min(drag.start,endpoint), end=Math.max(drag.start,endpoint)+1;
  const cells=[...document.querySelectorAll('.booking-week [data-day="'+drag.day+'"]')]
    .filter(el=>Number(el.dataset.period)>=start && Number(el.dataset.period)<end);
  if(cells.some(el=>el.hasAttribute('data-booking'))) return null;
  cells.forEach(el=>el.classList.add('selecting'));
  return {start,end};
}
document.addEventListener('pointerdown',event=>{
  const cell=event.target.closest('.booking-week .available');
  if(!cell || event.pointerType!=='mouse' || event.button!==0) return;
  event.preventDefault();
  drag={day:cell.dataset.day,start:Number(cell.dataset.period),id:event.pointerId};
  highlightDrag(cell);
});
document.addEventListener('pointermove',event=>{
  if(drag?.id===event.pointerId) highlightDrag(document.elementFromPoint(event.clientX,event.clientY));
});
document.addEventListener('pointerup',event=>{
  if(drag?.id!==event.pointerId) return;
  const day=drag.day;
  const target=document.elementFromPoint(event.clientX,event.clientY);
  const interval=highlightDrag(target);
  clearDrag();
  if(interval) book(day,interval.start,interval.end);
  else if(target?.closest('.booking-week')) toast('请选择同一天内连续的空闲格。');
});
document.addEventListener('pointercancel',clearDrag);
window.addEventListener('blur',clearDrag);
function documents() {
  return section('共享实验文档',newButton('sop','新建文档'),table(['实验名称','创建人','最近修改','操作'],listRows('sop').map(r=>[
    rowButton(r),e(name(r.created_by)),when(r.updated_at),
    editButton(r)+(state.member.role==='pi' ? button('删除',`data-retire="${e(r.id)}"`) : '')
  ])));
}
function documentBody(text) {
  return String(text || '').split('\n').map(line=>{
    if(line.startsWith('## ')) return `<h3>${e(line.slice(3))}</h3>`;
    if(line.startsWith('- ')) return `<p>• ${e(line.slice(2))}</p>`;
    return `<p>${e(line) || '<br>'}</p>`;
  }).join('');
}
function formatDocument(prefix) {
  const field=$('#dialog-body textarea[name=body]');
  const start=field.value.lastIndexOf('\n',Math.max(0,field.selectionStart-1))+1;
  field.setRangeText(prefix,start,start,'end');
  field.focus();
}
async function pictures(files) {
  const result=[];
  for(const file of files) {
    const bitmap=await createImageBitmap(file), scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale)); canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d'); ctx.fillStyle='white'; ctx.fillRect(0,0,canvas.width,canvas.height); ctx.drawImage(bitmap,0,0,canvas.width,canvas.height); bitmap.close();
    result.push(canvas.toDataURL('image/jpeg',0.72));
  }
  return result;
}
function imageEditor(row) {
  return (row?.details.images || []).map((src,i)=>`<figure>${images({details:{images:[src]}})}<label><input type="checkbox" name="remove-image-${i}"> 移除此图</label></figure>`).join('');
}
function images(row) {
  return (row?.details.images || []).filter(src=>typeof src==='string' && src.startsWith('data:image/jpeg;base64,')).map((src,i)=>`<img class="sop-img" alt="实验配图 ${i+1}" src="${e(src)}">`).join('');
}
function membersPage() {
  return `<section class="panel"><div class="panel-head"><h2>成员账号</h2>
    ${state.member.role==='pi' && !store.demo ? '<button data-register-code>成员注册二维码</button>':''}
    ${state.member.role === 'pi' ? '<button class="primary" data-invite>邀请学生</button>' : ''}</div>
    ${state.members.filter(m => m.name.toLowerCase().includes(state.query)).map(m => `<article class="task"><div>
    <h3>${e(m.name)}</h3><div class="meta">${m.role === 'pi' ? 'PI' : e(m.position || '学生')} · ${m.enabled ? '已启用' : m.join_pending ? '待核对 · '+e(m.email || '') : '已停用'}</div></div>
    ${state.member.role === 'pi' && m.role === 'student' ? `<select aria-label="人员身份" data-position="${e(m.id)}">${['学生','RAP','博后'].map(v=>option(v,v,m.position || '学生')).join('')}</select><button data-member="${e(m.id)}">${m.enabled ? '停用' : '启用'}</button>` : ''}</article>`).join('')}</section>`;
}
function render() {
  if (!state.member?.enabled) return;
  clearDrag();
  const previousGrid=$('.booking-scroll');
  const scrollTop=previousGrid?.scrollTop, scrollLeft=previousGrid?.scrollLeft;
  const heading = labels[state.page];
  $('#crumb').textContent = heading;
  $('#nav').innerHTML = modules.map(([id,icon,title]) =>
    `<a href="#${id}" data-page="${id}" ${id === state.page ? 'class="active" aria-current="page"' : ''}><span aria-hidden="true">${icon}</span>${title}</a>`).join('');
  main.innerHTML = `<h1>${heading}</h1><div class="toolbar"><button data-refresh>刷新</button><button data-history>活动日志</button>${state.member.role==='pi' && !store.demo ? '<button data-export>导出实验室数据</button>' : ''}</div>
    ${state.page === 'overview' ? overview() : state.page === 'members' ? membersPage() :
      state.page==='purchase'?purchases():state.page==='project'?projects():state.page==='instrument'?benches():
      state.page==='sop'?documents():['antibody','cell'].includes(state.page)?storageMap(state.page):panel(heading,listRows(state.page),state.page)}`;
  const grid=$('.booking-scroll');
  if(grid) {
    grid.scrollTop=scrollTop ?? (grid.querySelector('tbody tr').offsetHeight*16);
    grid.scrollLeft=scrollLeft ?? 0;
  }
}
const statusesField = status => `<label>状态<select name="status">${Object.entries(statuses).map(([key,label]) =>
  `<option value="${key}" ${key === status ? 'selected' : ''}>${label}</option>`).join('')}</select></label>`;
function edit(row,kind = row?.kind,slot = row?.details.slot) {
  const box = row ? antibodyBox(row.details) : view.box;
  const assignment = kind === 'private' || (kind === 'project' && !row?.assignee);
  const selected = kind === 'private' ? 'task' : kind;
  const limited = row && progressOnly(state.member,row);
  const fieldsForKind = (detailFields[selected] ?? []).filter(([key])=> !(key==='owner' && selected==='task' && (assignment || row?.assignee)) && !(key==='lead' && selected==='project'));
  const detailInputs = fieldsForKind.map(([key,label,type='text']) =>
    type==='member' ? `<label>${label}<select name="detail-${key}">${option('','待认领',row?.details[key])}${state.members.filter(m=>m.enabled).map(m=>option(m.id,m.name,row?.details[key])).join('')}</select></label>` :
    `<label>${label}<input name="detail-${key}" type="${type}" value="${e(key==='quantity' ? row?.details[key] ?? 1 : row?.details[key])}" ${key==='quantity' ? 'min="1" step="1" required' : type === 'number' ? 'min="0" step="any"' : 'maxlength="200"'}></label>`).join('');
  const fields = (limited ? '' : `${slot?`<b>格位 · ${e(slotLabel(kind,slot,box))}</b>`:''}
    ${selected==='sop'?`<p>创建人 · ${e(name(row?.created_by || state.member.id))}</p>`:''}
    <label>${selected==='sop'?'实验名称':'名称'}<input name="title" required maxlength="200" value="${e(row?.title)}"></label>
    ${selected==='sop'?`<div class="doc-tools"><button type="button" data-format="heading">小标题</button><button type="button" data-format="list">列表</button><button type="button" data-doc-preview>预览正文</button></div><article id="draft-preview" class="paper" hidden></article>`:''}
    <label>${selected==='sop'?'文档正文':'说明'}<textarea name="body" maxlength="20000">${e(row?.body)}</textarea></label>
    <label>${selected==='task'?'截止日期':'日期'}<input type="date" name="due" value="${e(row?.due)}"></label>${detailInputs}
    ${selected==='sop' ? imageEditor(row)+'<label>添加配图<input name="images" type="file" accept="image/*" multiple></label>' : ''}
    ${assignment ? `<label>指派给<select name="assignee" required><option value="">选择学生</option>
      ${state.members.filter(m => m.enabled && m.role === 'student').map(m => `<option value="${e(m.id)}">${e(m.name)}</option>`).join('')}</select></label>` : ''}`)
    + (['task','planning','notice'].includes(selected) ? statusesField(row?.status ?? 'todo') : '');
  open(row ? '编辑 · '+row.title : '新增'+(kind==='private' ? '私有任务' : labels[selected]),formContent(fields,'保存'));
  bindForm($('#dialog-body form'),async data => {
    const values = { status:data.get('status') || row?.status || 'todo' };
    if (!limited) {
      const title = data.get('title').trim();
      if (!title) throw Error('请填写标题。');
      const details = {...row?.details,...Object.fromEntries(fieldsForKind.map(([key]) => [key,data.get('detail-'+key)]))};
      if(slot) details.slot=slot;
      if(selected==='antibody') details.box=box;
      if(selected==='sop') {
        details.images=[...(details.images || []).filter((_,i)=>!data.has('remove-image-'+i)),...await pictures(data.getAll('images').filter(f=>f.size))];
        if(JSON.stringify(details.images).length>880000) throw Error('配图总量过大，请选择较小的图片。');
      }
      if(selected==='purchase') {
        details.quantity=Number(details.quantity);
        if(!Number.isSafeInteger(details.quantity) || details.quantity < 1) throw Error('数量须为正整数。');
      }
      if (details.start && details.end && details.end <= details.start) throw Error('结束时间必须晚于开始时间。');
      Object.assign(values,{title,body:data.get('body'),due:data.get('due') || null,details});
    }
    if (!row) Object.assign(values,{kind:selected,assignee:data.get('assignee') || null});
    if(assignment) values.assignee=data.get('assignee');
    await store.save(values,row);
    dialog.close();
    await refresh();
    toast('已保存');
  });
}
async function details(row) {
  const member = state.member;
  const comments = row.kind === 'task' ? await store.comments(row.id) : [];
  if (state.member !== member) return;
  open(row.title,`<p class="meta">${e(privateTag(row))} · ${e(statuses[row.status])}${row.due ? ' · '+e(row.due) : ''}</p>
    ${row.kind==='sop'?`<p>创建人 · ${e(name(row.created_by))}</p>`:''}
    ${row.details.slot?`<p>格位 · ${e(slotLabel(row.kind,row.details.slot,antibodyBox(row.details)))}</p>`:''}
    ${row.kind==='sop'?`<article class="paper">${documentBody(row.body)}${images(row)}</article>`:`<p class="record-body">${e(row.body || '暂无说明')}</p>`}
    ${(detailFields[row.kind] ?? []).filter(([key]) => row.details[key]).map(([key,label]) =>
      `<p class="meta">${label} · ${e(row.details[key])}</p>`).join('')}
    <div class="task-actions"><button ${row.kind==='project' && state.member.role!=='pi'?'hidden':''} data-edit="${e(row.id)}">${progressOnly(state.member,row) ? '更新进度' : '编辑'}</button>
    <button data-history="${e(row.id)}">变更历史</button></div>
    ${row.kind === 'task' ? `<hr><h3>任务评论</h3>${comments.map(item => `<article><p class="meta">${e(name(item.author))} · ${when(item.created_at)}</p>
    <p class="record-body">${e(item.body)}</p></article>`).join('') || '<p class="meta">暂无评论</p>'}
    ${formContent('<label>添加评论<textarea name="body" required maxlength="4000"></textarea></label>','发表评论')}` : ''}`);
  const form = $('#dialog-body form');
  if (form) bindForm(form,async data => {
    const body = data.get('body').trim();
    if (!body) throw Error('请填写评论。');
    await store.comment(row.id,body);
    await details(row);
  });
}
async function history(row) {
  const member = state.member;
  const entries = await store.history(row);
  if (state.member !== member) return;
  const fields = {title:'标题',body:'内容',status:'状态',due:'日期',assignee:'指派对象',details:'详情',enabled:'账号状态',name:'姓名',role:'角色'};
  const value = (key,v) => key === 'status' ? statuses[v] : key === 'assignee' ? (v ? name(v) : '全员共享') :
    key === 'enabled' ? (v ? '已启用':'已停用') : v && typeof v === 'object' ? Object.entries(v).filter(([k])=>k!=='images').map(([k,x])=>k==='steps'?stages.filter((_,i)=>x[stageKeys[i]]).join('、'):String(x)).join(' / ')+(v.images?' · 配图 '+v.images.length+' 张':'') : v;
  open(row ? '变更历史 · '+row.title : '活动日志',`<div class="history">${entries.map(entry => {
    const after = entry.after_data, before = entry.before_data;
    const keys = Object.keys(fields).filter(k => k in after && (!before || JSON.stringify(before[k]) !== JSON.stringify(after[k])));
    const changes = keys.map(k => fields[k]+' · '+(before ? (value(k,before[k]) ?? '—')+' → ' : '')+(value(k,after[k]) ?? '—')).join('\n');
    return `<article><div>${e(name(entry.actor))} · ${entry.action === 'UPDATE' ? '更新' : '新增'}${e(labels[after.kind] ?? (entry.entity === 'comments' ? '评论' : '成员'))}</div>
      <div class="meta">${when(entry.created_at)}</div><pre>${e(changes || '无字段变化')}</pre></article>`;
  }).join('') || '<p>暂无变更记录。</p>'}</div>`);
}
function invite() {
  if (store.demo) return open('邀请学生','<p>本机演示已内置两位学生。连接 Supabase 并设置邮件服务后，PI 可在此发送真实邀请。</p>');
  open('邀请学生',formContent('<label>姓名<input name="name" required maxlength="100"></label><label>邮箱<input name="email" required type="email" maxlength="254"></label>','发送邀请'));
  bindForm($('#dialog-body form'),async data => {
    await store.invite(data.get('name').trim(),data.get('email').trim());
    dialog.close();
    await refresh();
    toast('邀请已发送');
  });
}
async function action(event) {
  const element = event.target.closest('button,a[data-page]');
  if (!element) return;
  const data = element.dataset;
  const row = state.records.find(item => item.id === (data.open ?? data.edit ?? data.history));
  if ('page' in data) { event.preventDefault(); go(data.page); }
  if (data.open && row) await details(row);
  if (data.edit && row) edit(row);
  if (data.new) edit(null,data.new);
  if(data.format) formatDocument(data.format==='heading'?'## ':'- ');
  if('docPreview' in data) {
    const preview=$('#draft-preview');
    preview.hidden=!preview.hidden;
    preview.innerHTML=documentBody($('#dialog-body textarea[name=body]').value);
    element.textContent=preview.hidden?'预览正文':'收起预览';
  }
  if(data.slot) {
    edit(null,state.page,data.slot);
  }
  if(data.change) {
    const item=state.records.find(r=>r.id===data.id);
    let patch;
    if(data.change==='done') patch={status:item.status==='done'?'todo':'done'};
    else if(data.change.startsWith('step')) {
      const steps={...item.details.steps}, index=Number(data.change.slice(4));
      steps[index]=!steps[index]; patch={details:{...item.details,steps}};
    } else patch={details:{...item.details,[data.change]:!item.details[data.change]}};
    element.disabled=true;
    try { await store.save(patch,item); await refresh(); } finally {element.disabled=false;}
  }
  if(data.week) {view.week+=Number(data.week);render();}
  if(element.matches('.booking-week .available') && !dialog.open && (event.detail===0 || event.pointerType!=='mouse')) {
    const start=Number(data.period);
    book(data.day,start,start+1);
  }
  if(data.booking) {
    const item=liveRows('bench').find(r=>r.id===data.booking);
    open(item.title,`<p>${e(item.due)} · ${clockTime(+item.details.start)}–${clockTime(+item.details.end)} · ${e(name(item.created_by))}</p>`+
      (state.member.role==='pi'||item.created_by===state.member.id?button('取消预约',`data-retire="${e(item.id)}"`):''));
  }
  if(data.retire) {
    const item=state.records.find(r=>r.id===data.retire);
    if(!item) return;
    if(item.kind==='sop' && state.member.role!=='pi') throw Error('仅 PI 可以删除 SOP 文档。');
    open('确认'+element.textContent,formContent(`<p>${e(item.title)} · ${e(slotLabel(item.kind,item.details.slot,antibodyBox(item.details)) || item.due || '')}</p>`,'确认'));
    bindForm($('#dialog-body form'),async ()=>{
      await store.save({details:{...item.details,archived:true}},item);
      dialog.close(); await refresh();
    });
  }
  if ('history' in data) await history(row);
  if ('export' in data && state.member.role === 'pi' && !store.demo) {
    element.disabled = true;
    try {
      const blob = await store.exportLab();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `wang-tianyi-lab-backup-${new Date().toISOString().slice(0,10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast('实验室数据已导出');
    } finally { element.disabled = false; }
  }
  if ('registerCode' in data && !store.demo) await showRegistrationCode();
  if ('invite' in data) invite();
  if ('refresh' in data) { await refresh(); toast('已刷新'); }
  if (data.member) {
    const target = state.members.find(m => m.id === data.member);
    open((target.enabled ? '停用' : '启用')+' · '+target.name,formContent(
      target.enabled ? '<p>停用后，该学生的现有会话也无法继续读取或编辑实验室数据。</p>' : '<p>启用后，该学生可以再次访问工作空间。</p>','确认'));
    bindForm($('#dialog-body form'),async () => {
      await store.enable(target.id,!target.enabled);
      dialog.close();
      await refresh();
      toast('账号状态已更新');
    });
  }
}
document.addEventListener('change',async event=>{
  const {view:key,position}=event.target.dataset;
  if(key) {view[key]=event.target.value; render();}
  if(position) {try {await store.position(position,event.target.value);await refresh();} catch(error){toast(error.message);render();}}
});
document.addEventListener('click',event => action(event).catch(error => toast(error.message)));
$('#close').onclick = () => dialog.close();
dialog.addEventListener('close',() => { if (!dialog.open) $('#dialog-body').replaceChildren(); });
$('#logout').onclick = logout;
$('#search').oninput = event => { state.query = event.target.value.trim().toLowerCase(); render(); };
$('#menu').onclick = () => $('#menu').setAttribute('aria-expanded',String(document.body.classList.toggle('nav-open')));

try {
  if (Boolean(config.url) !== Boolean(config.publishableKey)) throw Error('云端配置不完整。');
  if(!config.url && ['http:','https:'].includes(location.protocol) && !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) {
    throw Error('正式注册暂未开放，正在连接实验室云数据库。');
  }
  store = config.url ? await cloudStore(config) : demoStore();
  const synchronize = () => refresh().catch(error => { shell(false); signIn(null); toast(error.message); });
  store.watch?.(event => {
    if (event === 'PASSWORD_RECOVERY') needsPassword = true;
    if (['SIGNED_OUT','PASSWORD_RECOVERY'].includes(event)) synchronize();
  });
  window.addEventListener('focus',() => { if (state.member && !dialog.open) synchronize(); });
  window.addEventListener('storage',event => { if (event.key === demoDbKey && state.member && !dialog.open) synchronize(); });
  await refresh();
  if (store.weekBookings) {
    let polling=false;
    const canSync=()=>!document.hidden && state.member?.enabled && state.page==='instrument' && !dialog.open && !drag;
    setInterval(async ()=>{
      if(polling || !canSync()) return;
      const token=generation, bench=view.bench, first=weekDate(0), last=weekDate(6);
      polling=true;
      try {
        const latest=await store.weekBookings(bench,first,last);
        if(token!==generation || !canSync() || bench!==view.bench || first!==weekDate(0)) return;
        const inWeek=row=>row.kind==='bench' && row.details.bench===bench && row.due>=first && row.due<=last && !row.details.archived;
        const current=new Map(state.records.filter(inWeek).map(row=>[row.id,row.revision]));
        if(current.size!==latest.length || latest.some(row=>current.get(row.id)!==row.revision)) {
          state.records=state.records.filter(row=>!inWeek(row)).concat(latest);
          render();
        }
      } catch(error) { console.warn('预约表同步失败',error.message); }
      finally { polling=false; }
    },5000);
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.error);
} catch (error) {
  shell(false);
  main.innerHTML = `${brand}<section class="panel"><h1>无法打开工作台</h1><p role="alert">${e(error.message)}</p><button id="retry">重试</button></section>`;
  $('#retry').onclick = () => location.reload();
}
