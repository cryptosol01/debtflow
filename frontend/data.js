// Demo data and utilities
const AVATAR_COLORS = ['#6366f1','#8b5cf6','#ec4899','#f43f5e','#f97316','#14b8a6','#06b6d4','#3b82f6'];
const CATEGORIES = ['Personal','Business','Emergency','Travel','Shopping','Food','Other'];
const METHODS = ['UPI','Cash','Bank Transfer','Card'];

function generateId() { return '_' + Math.random().toString(36).substr(2, 9); }
function getInitials(name) { return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0,2); }
function pickColor(name) { let h=0; for(let i=0;i<name.length;i++) h=name.charCodeAt(i)+((h<<5)-h); return AVATAR_COLORS[Math.abs(h)%AVATAR_COLORS.length]; }
function formatCurrency(n, sym='₹') { return sym + Math.abs(n).toLocaleString('en-IN'); }
function daysBetween(a,b) { return Math.round((new Date(b)-new Date(a))/(1000*60*60*24)); }
function formatDate(d) { return new Date(d).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}); }
function today() { return new Date().toISOString().split('T')[0]; }

function getDefaultData() {
  const now = new Date();
  const m = (off) => { const d=new Date(now); d.setMonth(d.getMonth()+off); return d.toISOString().split('T')[0]; };
  const d = (off) => { const dt=new Date(now); dt.setDate(dt.getDate()+off); return dt.toISOString().split('T')[0]; };

  const people = [
    {id:'p1',name:'Rahul Sharma',color:'#6366f1',trustScore:72},
    {id:'p2',name:'Priya Patel',color:'#ec4899',trustScore:95},
    {id:'p3',name:'Arjun Mehta',color:'#f97316',trustScore:60},
    {id:'p4',name:'Neha Singh',color:'#14b8a6',trustScore:88},
    {id:'p5',name:'Vikram Joshi',color:'#8b5cf6',trustScore:45},
    {id:'p6',name:'Sneha Gupta',color:'#3b82f6',trustScore:92}
  ];

  const debts = [
    {id:'d1',personId:'p1',type:'lent',amount:5000,paidAmount:2000,category:'Personal',description:'Concert tickets',createdAt:m(-2),dueDate:d(12),status:'partial',method:'UPI'},
    {id:'d2',personId:'p2',type:'borrowed',amount:3000,paidAmount:3000,category:'Food',description:'Dinner party',createdAt:m(-1),dueDate:d(-5),status:'paid',method:'Cash'},
    {id:'d3',personId:'p3',type:'lent',amount:12000,paidAmount:0,category:'Emergency',description:'Medical emergency',createdAt:m(-3),dueDate:d(-10),status:'overdue',method:'Bank Transfer'},
    {id:'d4',personId:'p4',type:'borrowed',amount:8000,paidAmount:4000,category:'Travel',description:'Goa trip split',createdAt:m(-1),dueDate:d(20),status:'partial',method:'UPI'},
    {id:'d5',personId:'p5',type:'lent',amount:15000,paidAmount:0,category:'Business',description:'Project advance',createdAt:m(-4),dueDate:d(-30),status:'overdue',method:'Bank Transfer'},
    {id:'d6',personId:'p6',type:'lent',amount:2000,paidAmount:0,category:'Shopping',description:'Gift purchase',createdAt:d(-10),dueDate:d(5),status:'pending',method:'UPI'},
    {id:'d7',personId:'p1',type:'borrowed',amount:4000,paidAmount:4000,category:'Personal',description:'Birthday gift',createdAt:m(-2),dueDate:m(-1),status:'paid',method:'Cash'},
    {id:'d8',personId:'p4',type:'lent',amount:6000,paidAmount:2000,category:'Food',description:'Party expenses',createdAt:d(-20),dueDate:d(15),status:'partial',method:'UPI'}
  ];

  const transactions = [
    {id:'t1',debtId:'d1',personId:'p1',type:'repayment',amount:2000,method:'UPI',date:d(-5),note:'Partial payment'},
    {id:'t2',debtId:'d2',personId:'p2',type:'repayment',amount:3000,method:'Cash',date:d(-3),note:'Full payment'},
    {id:'t3',debtId:'d4',personId:'p4',type:'repayment',amount:4000,method:'UPI',date:d(-7),note:'Half paid'},
    {id:'t4',debtId:'d7',personId:'p1',type:'repayment',amount:4000,method:'Cash',date:m(-1),note:'Settled'},
    {id:'t5',debtId:'d8',personId:'p4',type:'repayment',amount:2000,method:'UPI',date:d(-2),note:'Partial'},
    {id:'t6',debtId:'d1',personId:'p1',type:'new_debt',amount:5000,method:'UPI',date:m(-2),note:'Lent for concert'},
    {id:'t7',debtId:'d3',personId:'p3',type:'new_debt',amount:12000,method:'Bank Transfer',date:m(-3),note:'Emergency loan'},
    {id:'t8',debtId:'d5',personId:'p5',type:'new_debt',amount:15000,method:'Bank Transfer',date:m(-4),note:'Business advance'}
  ];

  return {people, debts, transactions, currency:'₹'};
}

const AI_TEMPLATES = [
  (d) => {const o=d.debts.filter(x=>x.status==='overdue'); return o.length?{emoji:'⚠️',text:`${o.length} debt${o.length>1?'s':''} overdue. Total: ${formatCurrency(o.reduce((s,x)=>s+x.amount-x.paidAmount,0),d.currency)}`}:null},
  (d) => {const p=d.debts.filter(x=>x.status==='paid'); const t=d.debts.length; return t?{emoji:'📊',text:`Recovery rate: ${Math.round(p.length/t*100)}%. ${p.length} of ${t} debts fully settled.`}:null},
  (d) => {const dd=d.debts.filter(x=>{const days=daysBetween(today(),x.dueDate);return days>0&&days<=7&&x.status!=='paid';}); return dd.length?{emoji:'🔔',text:`${dd.length} repayment${dd.length>1?'s':''} due within 7 days. Stay on track!`}:null},
  (d) => {const lent=d.debts.filter(x=>x.type==='lent').reduce((s,x)=>s+x.amount,0); return lent?{emoji:'💡',text:`You've lent ${formatCurrency(lent,d.currency)} total. Diversify risk across fewer people.`}:null},
  (d) => {const top=d.people.reduce((best,p)=>{const amt=d.debts.filter(x=>x.personId===p.id&&x.type==='lent'&&x.status!=='paid').reduce((s,x)=>s+x.amount-x.paidAmount,0);return amt>best.amt?{name:p.name,amt}:best},{name:'',amt:0}); return top.amt?{emoji:'👤',text:`${top.name} owes the most: ${formatCurrency(top.amt,d.currency)}. Consider a follow-up.`}:null},
  (d) => ({emoji:'✨',text:'Tip: Regular small reminders improve repayment rates by up to 40%.'}),
  (d) => {const b=d.debts.filter(x=>x.type==='borrowed'&&x.status!=='paid'); return b.length?{emoji:'🤝',text:`You have ${b.length} active borrowing${b.length>1?'s':''}. Prioritize clearing them.`}:null}
];
