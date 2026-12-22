import { canRead, progressOnly, validateLab } from './model.js';
import { seed } from './seed.js';

export const demoDbKey = 'wang-tianyi-lab-demo-v1';
export function demoStore(storage = localStorage, session = sessionStorage) {
  const read = () => JSON.parse(storage.getItem(demoDbKey)) ?? seed();
  const write = db => storage.setItem(demoDbKey, JSON.stringify(db));
  const me = db => db.members.find(m => m.id === session.getItem('lab-demo-user'));
  function active(db) {
    const member = me(db);
    if (!member?.enabled) throw Error('此账号已停用或尚未登录。');
    return member;
  }
  function recordFor(db, member, id) {
    const row = db.records.find(record => record.id === id);
    if (!row || !canRead(member,row)) throw Error('无权读取该记录。');
    return row;
  }
  function log(db, member, entity, row, previous = null) {
    db.history.unshift({ actor:member.id,entity,entity_id:row.id,action:previous ? 'UPDATE':'INSERT',
      before_data:previous,after_data:row,created_at:new Date().toISOString() });
  }
  return {
    demo:true,
    async identity() { return me(read()) ?? null; },
    async signIn(id) {
      if (!read().members.find(m => m.id === id && m.enabled)) throw Error('此演示账号已停用。');
      session.setItem('lab-demo-user',id);
    },
    async signOut() { session.removeItem('lab-demo-user'); },
    async list() {
      const db = read(), member = active(db);
      return { records:db.records.filter(row => canRead(member,row)),
        members:db.members.filter(m => m.enabled || member.role === 'pi') };
    },
    async save(values, previous) {
      const db = read(), member = active(db);
      const old = previous && recordFor(db,member,previous.id);
      if (old && old.revision !== previous.revision) throw Error('记录已更新，请刷新后重试。');
      if (!old && values.assignee && (member.role !== 'pi' ||
          !db.members.some(m => m.id === values.assignee && m.role === 'student' && m.enabled))) {
        throw Error('只有 PI 可以将私有任务指派给已启用的学生。');
      }
      const updates = old?.kind === 'project' && progressOnly(member,old) ? {details:{...old.details,steps:values.details.steps}} : old && progressOnly(member,old) ? {status:values.status} : {...values};
      if (old) { if (old.kind !== 'project' || old.assignee || member.role !== 'pi') delete updates.assignee; delete updates.kind; }
      const row = { id:crypto.randomUUID(),created_by:member.id,assignee:null,details:{},
        ...old,...updates,revision:(old?.revision ?? 0)+1,updated_at:new Date().toISOString() };
      validateLab(row,old,member,db.records);
      db.records = [row,...db.records.filter(item => item.id !== row.id)];
      log(db,member,'records',row,old);
      write(db);
      return row;
    },
    async comments(id) {
      const db = read();
      recordFor(db,active(db),id);
      return db.comments.filter(c => c.record_id === id);
    },
    async comment(id,body) {
      const db = read(), member = active(db);
      if (recordFor(db,member,id).kind !== 'task') throw Error('仅任务支持评论。');
      const row = {id:crypto.randomUUID(),record_id:id,author:member.id,body,created_at:new Date().toISOString()};
      db.comments.push(row);
      log(db,member,'comments',row);
      write(db);
    },
    async history(record) {
      const db = read(), member = active(db);
      if (record) recordFor(db,member,record.id);
      return db.history.filter(h => {
        if (record && (h.entity !== 'records' || h.entity_id !== record.id)) return false;
        if (h.entity === 'members') return member.role === 'pi';
        const id = h.entity === 'comments' ? h.after_data.record_id : h.entity_id;
        return canRead(member,db.records.find(row => row.id === id));
      }).slice(0, 50);
    },
    async position(id,position) {
      const db = read(), actor = active(db);
      const target = db.members.find(m => m.id === id && m.role !== 'pi');
      if (actor.role !== 'pi' || !target) throw Error('仅 PI 可以设置身份。');
      const before = {...target};
      target.position = position;
      log(db,actor,'members',target,before);
      write(db);
    },
    async enable(id,enabled) {
      const db = read(), member = active(db);
      const target = db.members.find(m => m.id === id && m.role === 'student');
      if (member.role !== 'pi' || !target) throw Error('只有 PI 可以管理学生账号。');
      const old = {...target};
      target.enabled = enabled;
      log(db,member,'members',target,old);
      write(db);
    },
  };
}

export async function cloudStore(config) {
  const { createClient } = await import('./supabase-2.95.3.js');
  const api = createClient(config.url,config.publishableKey);
  const checked = ({data,error}) => { if (error) throw Error(error.message); return data; };
  async function allRows(table) {
    const result = [];
    for (;;) {
      const page = checked(await api.from(table).select().order('id').range(result.length,result.length + 99));
      result.push(...page);
      if (page.length < 100) return result;
    }
  }
  return {
    demo:false,
    watch(callback) { api.auth.onAuthStateChange(event => setTimeout(() => callback(event),0)); },
    async identity() {
      const {data:{session}} = await api.auth.getSession();
      if (!session) return null;
      return checked(await api.from('members').select().eq('id',session.user.id).maybeSingle()) ??
        {enabled:false,name:session.user.email};
    },
    async register(name,email,password) {
      checked(await api.auth.signUp({email,password,options:{
        data:{name,lab_registration:'v1'},emailRedirectTo:new URL(location.pathname,location.origin).href
      }}));
    },
    async signIn(email,password) { checked(await api.auth.signInWithPassword({email,password})); },
    async signOut() { checked(await api.auth.signOut({scope:'local'})); },
    async weekBookings(bench,first,last) {
      return checked(await api.from('records').select().eq('kind','bench').eq('details->>bench',bench)
        .or('details->>archived.is.null,details->>archived.eq.false').gte('due',first).lte('due',last)
        .order('id').limit(336));
    },
    async setPassword(password) { checked(await api.auth.updateUser({password})); },
    async list() {
      const [records,members] = await Promise.all([
        allRows('records'),
        allRows('members'),
      ]);
      if (members.some(m=>m.join_pending)) {
        const emails=new Map(checked(await api.rpc('lab_pending_emails')).map(m=>[m.id,m.email]));
        for(const m of members) if(emails.has(m.id)) m.email=emails.get(m.id);
      }
      return {records,members};
    },
    async save(values,previous) {
      if (!previous) return checked(await api.from('records').insert(values).select().single());
      const {kind,...updates} = values;
      const row = checked(await api.from('records').update(updates).eq('id',previous.id)
        .eq('revision',previous.revision).select().maybeSingle());
      if (!row) throw Error('记录已更新或权限已变更，请刷新后重试。');
      return row;
    },
    async comments(id) {
      return checked(await api.from('comments').select().eq('record_id',id).order('created_at'));
    },
    async comment(id,body) { checked(await api.from('comments').insert({record_id:id,body})); },
    async history(record) {
      let query = api.from('history').select().order('id',{ascending:false}).limit(50);
      if (record) query = query.eq('entity','records').eq('entity_id',record.id);
      return checked(await query);
    },
    async position(id,position) {
      checked(await api.from('members').update({position}).eq('id',id).select().single());
    },
    async enable(id,enabled) {
      checked(await api.from('members').update({enabled}).eq('id',id).select().single());
    },
    async invite(name,email) {
      const {data:{session}} = await api.auth.getSession();
      if (!session) throw Error('请重新登录。');
      const response = await fetch(new URL('/functions/v1/invite',config.url), {
        method:'POST',
        headers:{'Content-Type':'application/json',apikey:config.publishableKey,Authorization:'Bearer '+session.access_token},
        body:JSON.stringify({name,email}),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(result.message ?? '发送邀请失败。');
    },
    async exportLab() {
      const {data:{session}} = await api.auth.getSession();
      if (!session) throw Error('请重新登录。');
      const response = await fetch(new URL('/functions/v1/export-lab',config.url), {
        method:'POST',
        headers:{apikey:config.publishableKey,Authorization:'Bearer '+session.access_token},
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw Error(result.message ?? '导出失败。');
      }
      return response.blob();
    },
  };
}
