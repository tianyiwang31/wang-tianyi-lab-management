const members = [
  { id:'pi', name:'王天一', role:'pi', enabled:true },
  { id:'lin', name:'林晓', role:'student', enabled:true },
  { id:'zhang', name:'张晨', role:'student', enabled:true },
];
export function seed() {
  const examples = [
    ['task','盘点公共耗材','核对库存数量并更新库存与资源。','doing'],
    ['task','上传本周组会材料','请在组会前汇总报告。','todo'],
    ['task','整理阶段性结果','请在下次一对一讨论前整理图表。','doing','lin'],
    ['task','提交本周阅读笔记','列出讨论问题和下一步计划。','todo','zhang'],
    ['notice','实验室共享工作台开放','成员可以在这里更新公共任务、日程和实验室资料。','todo'],
    ['purchase','补充无菌离心管','核对规格和供应商报价。','todo',null,{amount:'260',supplier:'演示供应商'}],
    ['inventory','无菌离心管','15 mL / 包','doing',null,{quantity:'18',unit:'包',location:'耗材柜 B1'}],
    ['instrument','共聚焦显微镜预约','成像平台使用登记。','todo',null,{location:'成像室',start:'10:00',end:'11:00'}],
    ['project','肿瘤微环境与免疫代谢','整理阶段性里程碑和数据交付。','doing','lin',{steps:{0:true}}],
    ['sop','仪器使用登记规范','预约前确认培训记录。使用后登记时段及异常。','done',null,{category:'仪器管理'}],
    ['calendar','实验室周会','共享本周进展与下周安排。','todo',null,{speaker:'林晓',location:'会议室',start:'14:00',end:'15:00'}],
    ['cell','示例细胞 A','演示冻存记录','todo',null,{slot:'1/1/B3',line:'细胞 A',passage:'P3',owner:'林晓'}],
    ['antibody','示例抗体','演示抗体记录','todo',null,{slot:'4/C4',target:'示例靶标',lot:'DEMO-01'}],
    ['planning','实验室数据归档规范','确定共享文件夹结构与命名规则。','doing',null,{lead:'王天一'}],
  ];
  const now = new Date();
  const due = new Intl.DateTimeFormat('sv-SE', { timeZone:'Asia/Hong_Kong' }).format(now);
  const records = examples.map(([kind,title,body,status,assignee=null,details={}], i) =>
    ({ id:String(i+1),kind,title,body,status,assignee,details,due,created_by:'pi',revision:1,updated_at:now.toISOString() }));
  return { members:structuredClone(members), records, comments:[
    {id:'demo-comment',record_id:'3',author:'lin',body:'已开始整理，完成后会更新任务状态。',created_at:now.toISOString()},
  ], history:[] };
}
