export const modules = [
  ['overview','◫','实验室概览'], ['purchase','↗','采购与经费'], ['cell','▦','液氮冻存'], ['antibody','▧','抗体定位'],
  ['instrument','⚖','仪器与预约'], ['project','⌘','科研项目'], ['sop','▤','SOP 知识库'],
  ['members','♧','人员与培养'], ['planning','⚙','数据与建设规划'],
];
export const labels = { task:'任务', notice:'公告', calendar:'组会',inventory:'旧库存',bench:'细胞台预约', ...Object.fromEntries(modules.map(([id,,name]) => [id,name])) };
export const statuses = { todo:'待处理', doing:'进行中', done:'已完成' };
export const detailFields = {
  task:[['owner','公共任务负责人','member']],
  purchase:[['brand','品牌'],['spec','规格'],['catalog_number','货号'],['quantity','数量','number'],['amount','金额（元）','number'],['supplier','供应商']],
  inventory:[['quantity','库存数量','number'],['unit','单位'],['location','存放位置']],
  instrument:[['location','位置'],['start','开始时间','time'],['end','结束时间','time']],
  cell:[['line','细胞系'],['passage','代次'],['batch','批次'],['owner','冻存人']],
  antibody:[['target','靶标'],['clone','克隆号'],['fluor','荧光标记'],['catalog','货号'],['lot','批号']],
  calendar:[['speaker','汇报主讲人'],['location','地点'],['start','开始时间','time'],['end','结束时间','time']],
  project:[['lead','负责人']], sop:[['category','分类']], planning:[['lead','负责人']],
};
export const canRead = (member, record) => Boolean(member?.enabled &&
  record && ((!record.assignee && record.kind !== 'project') || member.role === 'pi' || record.assignee === member.id));
export const progressOnly = (member, record) => Boolean(record.assignee && member.role !== 'pi');
export const escape = value => String(value ?? '').replace(/[&<>"']/g,
  char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export const stages = ['课题整体构思','Figure 1','Figure 2','Figure 3','Figure 4','Figure 5','Figure 6','Figure 7','文章初稿撰写','文章第一次修改','文章第二次修改','投稿'];
// Keep existing milestone keys stable so earlier article progress stays attached to its original stage.
export const stageKeys = [0,1,2,3,4,5,10,11,6,7,8,9];
export function antibodyBox(details) {
  return details.box ?? '1';
}
export function slotLabel(kind,slot,box) {
  if (!slot || kind !== 'antibody') return slot;
  const [temperature,position] = slot.split('/');
  return `${temperature} °C · ${box} 号盒 · ${position}`;
}
export function validateLab(row, old, member, rows) {
  const d = row.details;
  if (row.kind === 'sop' && old && d.archived !== old.details.archived && member.role !== 'pi') {
    throw Error('仅 PI 可以删除 SOP 文档。');
  }
  if (row.kind === 'project' && !row.assignee && !old) throw Error('请选择课题负责人。');
  if (row.kind === 'purchase') {
    if (!!d.approved !== !!old?.details.approved && member.role !== 'pi') throw Error('仅 PI 可以审批。');
    if (old?.details.paid && !d.paid) throw Error('已报销标记不可撤销。');
    if (!Number.isSafeInteger(Number(d.quantity ?? 1)) || Number(d.quantity ?? 1) < 1) throw Error('数量须为正整数。');
  }
  if (row.kind === 'antibody' && !['1','2','3'].includes(antibodyBox(d))) throw Error('请选择 1 至 3 号抗体盒。');
  if (d.archived) return;
  const others = rows.filter(r => r.kind === row.kind && r.id !== row.id && !r.details.archived);
  if (['cell','antibody'].includes(row.kind) && others.some(r => r.details.slot === d.slot &&
      (row.kind === 'cell' || antibodyBox(r.details) === antibodyBox(d)))) throw Error('此格已被占用，请刷新。');
  if (row.kind === 'bench' && others.some(r => r.due === row.due && r.details.bench === d.bench &&
      +r.details.start < +d.end && +r.details.end > +d.start)) throw Error('所选时间段已有预约。');
}
