const OTA_SITE = 'https://operatingtheatreassistant.com.au';
const STORAGE_Q = 'otaGame.questions.v1';
const STORAGE_PROGRESS = 'otaGame.progress.v1';
const STORAGE_SESSION = 'otaGame.session.v1';
let defaultQuestions = [];
let questions = [];
let session = null;
let timer = null;
let remaining = 0;
let answerLocked = false;

const $ = (id) => document.getElementById(id);
const panels = ['menu','setup','game','pause','results','review'];

function shuffle(array){
  const a = [...array];
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
function saveQuestions(){ localStorage.setItem(STORAGE_Q, JSON.stringify(questions)); }
function loadProgress(){ return JSON.parse(localStorage.getItem(STORAGE_PROGRESS) || '{"answered":0,"correct":0,"score":0,"streakBest":0,"missed":[],"history":[]}'); }
function saveProgress(p){ localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(p)); updateMenuRating(); }
function showPanel(id){ panels.forEach(p=>$(p).classList.toggle('active',p===id)); if(id==='review') renderReview(); if(id==='menu') updateMenuRating(); }
function ratingFrom(percent, answered){
  if(answered === 0) return {label:'Not rated yet', tone:'Complete questions to build a performance profile.'};
  if(percent >= 90) return {label:'Expert Ready', tone:'Excellent surgical setup knowledge and recall.'};
  if(percent >= 80) return {label:'Advanced', tone:'Strong readiness with minor gaps to refine.'};
  if(percent >= 65) return {label:'Developing Competence', tone:'Good foundation; keep targeting missed topics.'};
  if(percent >= 50) return {label:'Foundation Level', tone:'Core knowledge is building. Repeat missed questions.'};
  return {label:'Needs Focused Practice', tone:'Use short rounds and review incorrect answers.'};
}
function updateMenuRating(){
  const p=loadProgress(); const percent=p.answered?Math.round(p.correct/p.answered*100):0; const r=ratingFrom(percent,p.answered);
  $('ratingBig').textContent = p.answered ? `${r.label} (${percent}%)` : r.label;
  $('ratingSummary').textContent = p.answered ? `${p.correct}/${p.answered} correct. Lifetime score ${p.score}. ${r.tone}` : r.tone;
}

async function boot(){
  defaultQuestions = await fetch('questions.json').then(r=>r.json());
  const stored = localStorage.getItem(STORAGE_Q);
  questions = stored ? JSON.parse(stored) : defaultQuestions;
  updateMenuRating();
  bindEvents();
  if('serviceWorker' in navigator){ navigator.serviceWorker.register('./sw.js').catch(()=>{}); }
}

function bindEvents(){
  $('startBtn').onclick=()=>showPanel('setup');
  $('resumeBtn').onclick=()=>resumeSaved();
  $('reviewBtn').onclick=()=>showPanel('review');
  $('beginRoundBtn').onclick=startRound;
  $('pauseBtn').onclick=pauseGame;
  $('homeBtn').onclick=()=>{saveSession(); stopTimer(); showPanel('menu');};
  $('siteBtn').onclick=()=>window.open(OTA_SITE,'_blank','noopener');
  document.querySelectorAll('.siteLink').forEach(b=>b.onclick=()=>window.open(OTA_SITE,'_blank','noopener'));
  document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>showPanel(b.dataset.goto));
  $('backBtn').onclick=()=>moveQuestion(-1);
  $('forwardBtn').onclick=()=>moveQuestion(1);
  $('nextBtn').onclick=()=>moveQuestion(1);
  $('resumePausedBtn').onclick=()=>{ showPanel('game'); renderQuestion(); startTimer(); };
  $('restartBtn').onclick=()=>showPanel('setup');
  $('resetProgressBtn').onclick=()=>{ if(confirm('Reset all saved progress and history?')){ localStorage.removeItem(STORAGE_PROGRESS); renderReview(); updateMenuRating(); }};
}

function chooseQuestionIds(size, mode){
  const p=loadProgress(); let pool=[...questions];
  if(mode==='missed' && p.missed?.length){ pool=questions.filter(q=>p.missed.includes(q.id)); }
  if(mode==='unseen'){
    const seen=new Set((p.history||[]).map(h=>h.id));
    const unseen=questions.filter(q=>!seen.has(q.id));
    pool = unseen.length ? unseen : questions;
  }
  return shuffle(pool).slice(0, Math.min(size, pool.length)).map(q=>q.id);
}
function startRound(){
  const size=parseInt($('roundSize').value,10)||20; const seconds=parseInt($('secondsPerQuestion').value,10)||30;
  session={ids:chooseQuestionIds(size,$('modeSelect').value), index:0, answers:{}, score:0, streak:0, startedAt:Date.now(), seconds};
  saveSession(); showPanel('game'); renderQuestion(); startTimer();
}
function resumeSaved(){
  const s=localStorage.getItem(STORAGE_SESSION); if(!s){ alert('No saved round found.'); return; }
  session=JSON.parse(s); showPanel('game'); renderQuestion(); startTimer();
}
function saveSession(){ if(session) localStorage.setItem(STORAGE_SESSION, JSON.stringify(session)); }
function stopTimer(){ if(timer) clearInterval(timer); timer=null; }
function startTimer(){
  stopTimer(); if(!session) return; const qid=session.ids[session.index]; const answered=session.answers[qid];
  remaining = answered ? answered.remaining : session.seconds;
  $('timerText').textContent = Math.max(0, remaining);
  if(answered) return;
  timer=setInterval(()=>{ remaining--; $('timerText').textContent=Math.max(0,remaining); if(remaining<=0){ timeoutQuestion(); } },1000);
}
function getCurrentQuestion(){ return questions.find(q=>q.id===session.ids[session.index]); }
function renderQuestion(){
  stopTimer(); answerLocked=false; const q=getCurrentQuestion(); if(!q){finishRound(); return;}
  const total=session.ids.length; const answered=session.answers[q.id];
  $('questionCounter').textContent=`Question ${session.index+1} of ${total}`;
  $('scorePill').textContent=`Score: ${session.score}`; $('streakPill').textContent=`Streak: ${session.streak}`;
  $('progressBar').value=(session.index/total)*100;
  $('questionText').textContent=q.question;
  let display = answered?.order || shuffle(q.answers.map((answer,idx)=>({answer,idx})));
  const answersDiv=$('answers'); answersDiv.innerHTML='';
  display.forEach((item,displayIndex)=>{
    const btn=document.createElement('button'); btn.className='answer-btn'; btn.innerHTML=`<strong>${String.fromCharCode(65+displayIndex)}.</strong> ${escapeHtml(item.answer)}`;
    btn.onclick=()=>selectAnswer(q,item.idx,display);
    if(answered){ btn.disabled=true; if(item.idx===q.correctIndex) btn.classList.add('correct'); if(item.idx===answered.chosen && !answered.correct) btn.classList.add('wrong'); }
    answersDiv.appendChild(btn);
  });
  const fb=$('feedback'); fb.className='feedback'; fb.textContent='';
  if(answered){ fb.classList.add(answered.correct?'good':'bad'); fb.textContent = answered.correct ? `Correct. ${answered.points > 10 ? 'Streak bonus applied.' : '+10 reward earned.'}` : `Incorrect. Correct answer: ${q.answers[q.correctIndex]}`; }
  $('backBtn').disabled=session.index===0; $('forwardBtn').disabled=session.index===total-1; $('nextBtn').textContent=session.index===total-1?'Finish Round':'Next';
  startTimer(); saveSession();
}
function selectAnswer(q, chosen, order){
  if(answerLocked || session.answers[q.id]) return; answerLocked=true; stopTimer();
  const correct=chosen===q.correctIndex; let points=0;
  if(correct){ session.streak++; points=10 + (session.streak>0 && session.streak%3===0 ? 2 : 0); }
  else { session.streak=0; points=-5; }
  session.score += points;
  session.answers[q.id]={chosen, correct, points, order, remaining};
  updateLifetime(q, correct, points, chosen);
  renderQuestion();
}
function timeoutQuestion(){
  stopTimer(); const q=getCurrentQuestion(); if(!q || session.answers[q.id]) return;
  session.streak=0; session.score-=8; const order=shuffle(q.answers.map((answer,idx)=>({answer,idx})));
  session.answers[q.id]={chosen:null, correct:false, points:-8, order, remaining:0, timeout:true};
  updateLifetime(q,false,-8,null,true); renderQuestion();
}
function updateLifetime(q,correct,points,chosen,timeout=false){
  const p=loadProgress(); p.answered++; if(correct) p.correct++; p.score+=points; p.streakBest=Math.max(p.streakBest||0, session.streak||0);
  p.missed = p.missed || []; if(!correct && !p.missed.includes(q.id)) p.missed.push(q.id); if(correct) p.missed=p.missed.filter(id=>id!==q.id);
  p.history = p.history || []; p.history.unshift({id:q.id, question:q.question, correct, points, chosen, correctAnswer:q.answers[q.correctIndex], at:new Date().toISOString(), timeout}); p.history=p.history.slice(0,100);
  saveProgress(p);
}
function moveQuestion(delta){
  if(!session) return; if(delta>0 && session.index===session.ids.length-1){ finishRound(); return; }
  session.index=Math.max(0,Math.min(session.ids.length-1,session.index+delta)); renderQuestion();
}
function pauseGame(){ if(!session){showPanel('menu'); return;} saveSession(); stopTimer(); showPanel('pause'); }
function finishRound(){
  stopTimer(); $('progressBar').value=100; const answered=Object.values(session.answers); const correct=answered.filter(a=>a.correct).length; const total=session.ids.length; const percent= total?Math.round(correct/total*100):0; const r=ratingFrom(percent,total);
  $('resultsGrid').innerHTML = card('Score',session.score)+card('Correct',`${correct}/${total}`)+card('Accuracy',`${percent}%`)+card('Rating',r.label);
  localStorage.removeItem(STORAGE_SESSION); session=null; showPanel('results');
}
function card(label,value){ return `<div class="result-card"><span>${label}</span><b>${value}</b></div>`; }
function renderReview(){
  const p=loadProgress(); const percent=p.answered?Math.round(p.correct/p.answered*100):0; const r=ratingFrom(percent,p.answered);
  $('reviewStats').innerHTML=card('Knowledge Rating',r.label)+card('Lifetime Accuracy',`${percent}%`)+card('Answered',p.answered)+card('Lifetime Score',p.score)+card('Best Streak',p.streakBest||0)+card('Questions to Revisit',(p.missed||[]).length);
  const list=$('historyList'); list.innerHTML='';
  (p.history||[]).slice(0,30).forEach(h=>{ const d=document.createElement('div'); d.className='history-item'; d.innerHTML=`<strong>${h.correct?'✅':'❌'} ${escapeHtml(h.question)}</strong><br><span>${h.timeout?'Timed out. ':''}${h.correct?'Correct':'Correct answer: '+escapeHtml(h.correctAnswer)} (${h.points} points)</span>`; list.appendChild(d); });
  if(!(p.history||[]).length) list.innerHTML='<p>No answers recorded yet.</p>';
}
function renderAdmin(){
  const term=($('adminSearch').value||'').toLowerCase(); const list=$('adminList'); list.innerHTML='';
  const filtered=questions.filter(q=> !term || JSON.stringify(q).toLowerCase().includes(term)).slice(0,80);
  filtered.forEach(q=>list.appendChild(adminItem(q)));
  if(filtered.length===0) list.innerHTML='<p>No matching questions found.</p>';
  if(questions.length>80 && !term){ const note=document.createElement('p'); note.textContent='Showing first 80 questions. Use search to find and edit any question in the bank.'; list.appendChild(note); }
}
function adminItem(q){
  const wrap=document.createElement('div'); wrap.className='admin-item';
  wrap.innerHTML=`<h3>Question ${q.id}</h3><label>Question text<textarea data-field="question">${escapeHtml(q.question)}</textarea></label><div class="admin-grid"></div><label>Source / notes<input data-field="source" value="${escapeAttr(q.source||'')}"></label><div class="menu-buttons"><button class="secondary save-one">Save Question</button><button class="danger delete-one">Delete</button></div>`;
  const grid=wrap.querySelector('.admin-grid');
  q.answers.forEach((a,i)=>{ const row=document.createElement('div'); row.className='correct-row'; row.innerHTML=`<input data-answer="${i}" value="${escapeAttr(a)}"><label class="mini"><input type="radio" name="correct-${q.id}" value="${i}" ${i===q.correctIndex?'checked':''}> Correct</label>`; grid.appendChild(row); });
  wrap.querySelector('.save-one').onclick=()=>{ q.question=wrap.querySelector('[data-field=question]').value.trim(); q.source=wrap.querySelector('[data-field=source]').value.trim(); q.answers=[...wrap.querySelectorAll('[data-answer]')].map(i=>i.value.trim()); q.correctIndex=parseInt(wrap.querySelector(`input[name="correct-${q.id}"]:checked`).value,10); saveQuestions(); alert('Question saved.'); };
  wrap.querySelector('.delete-one').onclick=()=>{ if(confirm('Delete this question?')){ questions=questions.filter(x=>x.id!==q.id); saveQuestions(); renderAdmin(); }};
  return wrap;
}
function addQuestion(){
  const maxId=Math.max(0,...questions.map(q=>q.id)); questions.unshift({id:maxId+1, question:'New OTA setup question', answers:['Correct answer','Option two','Option three','Option four'], correctIndex:0, source:'Manual administrator entry', category:''}); saveQuestions(); $('adminSearch').value=''; renderAdmin();
}
function exportQuestions(){
  const blob=new Blob([JSON.stringify(questions,null,2)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='ota-question-bank-edited.json'; a.click(); URL.revokeObjectURL(a.href);
}
function importQuestions(e){
  const file=e.target.files[0]; if(!file) return; const reader=new FileReader(); reader.onload=()=>{ try{ const data=JSON.parse(reader.result); if(!Array.isArray(data)) throw new Error('JSON must be an array'); questions=data; saveQuestions(); renderAdmin(); alert('Question bank imported.'); }catch(err){ alert('Import failed: '+err.message); } }; reader.readAsText(file);
}
function escapeHtml(str){ return String(str).replace(/[&<>"]/g, s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[s])); }
function escapeAttr(str){ return escapeHtml(str).replace(/'/g,'&#039;'); }

boot();
