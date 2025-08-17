/* ===== Utils ===== */
const q = (s)=>document.querySelector(s);
const bind = (el, ev, fn)=>{ if(el) el.addEventListener(ev, fn); };
const setTxt = (el, v)=>{ if(el) el.textContent = v; };
const setHtml = (el, v)=>{ if(el) el.innerHTML = v; };
const show = (el)=>{ if(el) el.style.display=''; };
const hide = (el)=>{ if(el) el.style.display='none'; };

/* ===== DOM ===== */
const els = {
  startScreen:q('#startScreen'), playScreen:q('#playScreen'), resultScreen:q('#resultScreen'),
  freeCat:q('#freeCat'),
  btnStart:q('#btnStart'), btnIgnoreCat:q('#btnIgnoreCat'),
  btnHome:q('#btnHome'), btnNext:q('#btnNext'), btnPause:q('#btnPause'),
  btnReadMore:q('#btnReadMore'), btnGiveUp:q('#btnGiveUp'),
  btnHint:q('#btnHint'), btnHint2:q('#btnHint2'),
  btnResultToHome:q('#btnResultToHome'), btnResultPlayAgain:q('#btnResultPlayAgain'),
  btnClearHistory:q('#btnClearHistory'),
  maskedWrap:q('#maskedWrap'), masked:q('#masked'),
  result:q('#result'), credit:q('#credit'),
  catMsg:q('#catMsg'), status:q('#status'), hintArea:q('#hintArea'),
  easyBox:q('#easyBox'), catWarn:q('#catWarn'),
  qNow:q('#qNow'),
  historyList:q('#historyList'),
  finalScore:q('#finalScore'), detailList:q('#detailList'),
  resumePanel:q('#resumePanel'), btnResume:q('#btnResume'), btnRestart:q('#btnRestart'),
  resumeCat:q('#resumeCat'), resumeProg:q('#resumeProg')
};

/* ===== State ===== */
let state = {
  title:'', pageId:null, url:'',
  originalIntro:'', maskedIntro:'',
  revealIdx:0, timer:null, paused:false, startedAt:0,
  sections:[], nextSectionPos:0, sectionTimer:null,
  sectionText:'', sectionRevealIdx:0, sectionPrintedLen:0,
  setting: { freeCat:'', speed:40 },
  usedCategoryTitle:null,
  isPerson:false,
  questionOver:false,
  allChoices:[],
  enabledTitles:new Set(),
  hintLevel:0,
  readMoreClicks:0,
  // ★ 追加
  pendingResult:false,
  resultTimer:null
};

/* ===== Session ===== */
const SESSION_LEN = 10;
let session = { active:false, qNow:0, details:[] };

/* ===== Storage Keys ===== */
const SESS_HIST_KEY = 'wikiQuizSessionHistoryV1';
const SEEN_KEY='wikiQuizSeenV1';
const INPROG_KEY = 'wikiQuizInProgressV3';         // ←バージョン更新（禁止リスト保存対応）
const BAN_TITLES_KEY = 'wikiQuizBannedChoicesV1';  // ←禁止タイトル保存

/* ===== JSON helpers ===== */
const loadJSON=(k,d)=>{ try{const s=localStorage.getItem(k);return s?JSON.parse(s):d;}catch{return d;} };
const saveJSON=(k,v)=>localStorage.setItem(k,JSON.stringify(v));

/* ===== History ===== */
function loadSessionHistory(){ return loadJSON(SESS_HIST_KEY,[]); }
function saveSessionHistory(arr){ saveJSON(SESS_HIST_KEY,arr); }
function renderSessionHistory(){
  const list=els.historyList; if(!list) return;
  const hist=loadSessionHistory();
  if(!hist.length){ setHtml(list,'<li>（まだ記録はありません）</li>'); return; }
  setHtml(list,'');
  hist.slice().reverse().forEach(h=>{
    const li=document.createElement('li');
    li.textContent=`${h.date} ｜ ${h.category||'カテゴリなし'} ｜ ${h.score}点`;
    list.appendChild(li);
  });
}

/* ===== In-progress ===== */
function loadInProg(){ return loadJSON(INPROG_KEY,null); }
function saveInProg(){
  if(!session.active) return;
  if(session.qNow>=SESSION_LEN){ localStorage.removeItem(INPROG_KEY); return; }
  const payload = {
    category: state.setting.freeCat || '',
    qNow: session.qNow,
    details: session.details,
    banned: [...loadBanTitles()]              // ★禁止リストも保存
  };
  saveJSON(INPROG_KEY, payload);
}
function clearInProg(){ localStorage.removeItem(INPROG_KEY); }
function showResumePanelIfAny(){
  const p = loadInProg();
  if(!p || p.qNow>=SESSION_LEN){ hide(els.resumePanel); return; }
  setTxt(els.resumeCat, p.category || '（なし）');
  setTxt(els.resumeProg, `${p.qNow}/10`);
  show(els.resumePanel);
}

/* ===== Seen ===== */
function loadSeen(){ return new Set(loadJSON(SEEN_KEY,[])); }
function saveSeenSet(s){ saveJSON(SEEN_KEY,[...s]); }
function addSeen(id){ const s=loadSeen(); s.add(String(id)); saveSeenSet(s); }
function hasSeen(id){ const s=loadSeen(); return s.has(String(id)); }

/* ===== 禁止タイトル（正解済みのタイトルは次回以降の選択肢に出さない） ===== */
function normalizeTitle(s){
  if(!s) return '';
  s=s.replace(/\s+/g,'').replace(/[　]+/g,'');
  s=s.replace(/（[^）]*）/g,'').replace(/\([^)]*\)/g,'');
  s=s.replace(/[・･·•‧\-−—‐~〜、。，．『』「」]/g,'');
  return s;
}
function loadBanTitles(){ return new Set(loadJSON(BAN_TITLES_KEY,[])); }
function saveBanTitles(set){ saveJSON(BAN_TITLES_KEY,[...set]); }
function addBanTitle(title){
  const set = loadBanTitles();
  set.add(normalizeTitle(title));
  saveBanTitles(set);
}
function clearBanTitles(){ localStorage.removeItem(BAN_TITLES_KEY); }

/* ===== Text masking ===== */
const DOT_BLOCK='□□□';
const LEAD_SPACE_RE = /[\s\u3000\u00A0\u2000-\u200B\u202F\uFEFF]/;
const SEP_RE = /[\s\u3000\u00A0\u2000-\u200B\u202F\uFEFF・･·•‧♥♡★☆♪♫_＿‐-–—―\-−=＝~〜/／\\|｜:：;；,，｡。､、!！\?？"'“”‘’`｀\^＾\[\]\{\}（）\(\)《》〈〉«»…]/;

function stripRefMarks(text){ return text.replace(/\[[^\]]*\]/g,'').replace(/https?:\/\/\S+/g,'').replace(/[※†‡]/g,''); }
function removeLeadingParenRun(text){
  if(!text) return text; let s=text;
  while(true){
    let i=0; while(i<s.length && LEAD_SPACE_RE.test(s[i])) i++;
    const ch=s[i]; if(ch!=='（' && ch!=='(') break;
    const open=ch, close=(open==='（')?'）':')'; let d=0,j=i;
    for(; j<s.length; j++){ const c=s[j]; if(c===open)d++; else if(c===close){ d--; if(d===0){ j++; break; } } }
    if(d!==0) break; s=s.slice(0,i)+s.slice(j);
  }
  return s.replace(/^[\s\u3000\u00A0\u2000-\u200B\u202F\uFEFF]+/, '');
}
function removeAllParentheticals(text){
  let out=''; let d1=0,d2=0;
  for(const ch of text){
    if(ch==='('){ d1++; continue; } if(ch===')'){ if(d1>0){ d1--; continue; } }
    if(ch==='（'){ d2++; continue; } if(ch==='）'){ if(d2>0){ d2--; continue; } }
    if(d1>0||d2>0) continue; out+=ch;
  }
  return out.replace(/[ \u3000\u00A0\u2000-\u200B\u202F\uFEFF]+/g,' ')
            .replace(/\s+\n/g,'\n').replace(/\n\s+/g,'\n');
}
function removeLeadNameClause(text){
  if(!text) return text;
  let s=removeLeadingParenRun(text);
  const firstPeriod=s.indexOf('。'); const head=firstPeriod>=0?s.slice(0,firstPeriod):s.slice(0,160);
  const m=head.match(/^(.*?)(?:とは|は)[、，]\s*/); if(!m) return s;
  return s.slice(m[0].length);
}
function buildBaseForFlexibleMatch(title){
  const noParen=title.replace(/（[^）]*）/g,'').replace(/\([^)]*\)/g,'');
  return [...noParen].filter(ch=>!SEP_RE.test(ch)).join('');
}
function maskFlexibleOccurrences(text, title){
  const base=buildBaseForFlexibleMatch(title); if(!base) return text;
  const chars=[...text]; const n=chars.length; let out='', i=0;
  while(i<n){
    let j=0, k=i;
    while(k<n && j<base.length){
      const ch=chars[k]; if(SEP_RE.test(ch)){ k++; continue; }
      if(ch===base[j]){ k++; j++; continue; } break;
    }
    if(j===base.length){ out += DOT_BLOCK; i = k; }
    else{ out+=chars[i]; i+=1; }
  }
  return out;
}
function flexifyTitleForRegex(title){
  let s=title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const WHITE_OPT="[\\s\\u3000\\u00A0\\u2000-\\u200B\\u202F\\uFEFF]*";
  s=s.replace(/\\\(/g,'(?:\\(|（)').replace(/\\\)/g,'(?:\\)|）)');
  s=s.replace(/[・･·•‧]/g,WHITE_OPT).replace(/\\\s+/g,WHITE_OPT);
  return s;
}
function makeMasker(title){
  const t=title; const flexTitle=flexifyTitleForRegex(title);
  const WHITE_OPT="[\\s\\u3000\\u00A0\\u2000-\\u200B\\u202F\\uFEFF]*";
  const reReadingAfterTitleAtStart = new RegExp('^'+flexTitle+WHITE_OPT+'[』」]?'+WHITE_OPT+'(（[^）]*）|\\([^)]*\\))');
  return function mask(text){
    let out=stripRefMarks(text);
    out=removeLeadingParenRun(out);
    out=out.replace(reReadingAfterTitleAtStart,(m)=>{ const again=new RegExp('^'+flexTitle).exec(m); return again?again[0]:m; });
    out=removeAllParentheticals(out);
    if(state.isPerson) out=removeLeadNameClause(out);
    out=maskFlexibleOccurrences(out,t);
    return out;
  };
}

/* ===== HTML→Text ===== */
function htmlToText(html){
  const div=document.createElement('div'); div.innerHTML=html;
  div.querySelectorAll('sup.reference, .mw-ext-cite-error').forEach(e=>e.remove());
  return stripRefMarks(div.textContent||div.innerText||'');
}
function shuffle(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function pickRandom(arr){ return arr[Math.floor(Math.random()*arr.length)]; }

/* ===== Wikipedia API ===== */
async function fetchRandomIntroUnseen(tries=12){
  for(let i=0;i<tries;i++){
    const item = await fetchRandomIntro();
    if(!hasSeen(item.pageId)) return item;
  }
  throw new Error('未出題のランダム記事が見つかりません');
}
async function fetchRandomIntro(){
  const url=new URL('https://ja.wikipedia.org/w/api.php');
  url.search=new URLSearchParams({
    action:'query',format:'json',prop:'extracts',explaintext:'1',exintro:'1',
    generator:'random',grnnamespace:'0',grnlimit:'1',origin:'*'
  }).toString();
  const res=await fetch(url); const data=await res.json();
  const page=Object.values(data?.query?.pages||{})[0];
  if(!page||!page.title||!page.extract) throw new Error('記事取得失敗');
  const reject=['曖昧さ回避','一覧','の一覧','テンプレート','カテゴリ'];
  if(reject.some(k=>page.title.includes(k))||/曖昧さ回避/.test(page.extract)) return fetchRandomIntro();
  return {title:page.title,pageId:page.pageid,url:`https://ja.wikipedia.org/?curid=${page.pageid}`,extract:page.extract.replace(/\n{2,}/g,'\n')};
}
async function fetchCategoryMembersOnce(categoryTitle){
  async function once(prefix){
    const url=new URL('https://ja.wikipedia.org/w/api.php');
    url.search=new URLSearchParams({
      action:'query',format:'json',list:'categorymembers',
      cmtitle:prefix+categoryTitle,cmnamespace:'0',cmlimit:'500',origin:'*'
    }).toString();
    const res=await fetch(url); return await res.json();
  }
  let data=await once('Category:');
  if(data?.error||!data?.query?.categorymembers) data=await once('カテゴリ:');
  return data?.query?.categorymembers||[];
}
async function fetchIntroByPageId(pageid){
  const url=new URL('https://ja.wikipedia.org/w/api.php');
  url.search=new URLSearchParams({
    action:'query',format:'json',prop:'extracts',explaintext:'1',exintro:'1',
    pageids:String(pageid),origin:'*'
  }).toString();
  const res=await fetch(url); const data=await res.json();
  const page=Object.values(data?.query?.pages||{})[0];
  if(!page||!page.title||!page.extract) throw new Error('記事取得失敗');
  const reject=['曖昧さ回避','一覧','の一覧','テンプレート','カテゴリ'];
  if(reject.some(k=>page.title.includes(k))||/曖昧さ回避/.test(page.extract)) throw new Error('不適記事');
  return {title:page.title,pageId:page.pageid,url:`https://ja.wikipedia.org/?curid=${page.pageid}`,extract:page.extract.replace(/\n{2,}/g,'\n')};
}
async function fetchIntroByFreeCategory(term,retry=6){
  const cleaned=term.trim(); if(!cleaned) throw new Error('empty');
  const url=new URL('https://ja.wikipedia.org/w/api.php');
  url.search=new URLSearchParams({
    action:'query',format:'json',list:'search',srsearch:cleaned,srnamespace:'14',srlimit:'10',origin:'*'
  }).toString();
  const res=await fetch(url); const data=await res.json();
  const cands=(data?.query?.search||[]).map(h=>h.title)||[];
  const tryTitles=[]; const dropNs=(t)=>t.replace(/^Category:/,'').replace(/^カテゴリ:/,'');
  const exact=cands.find(t=>dropNs(t)===cleaned); if(exact) tryTitles.push(exact);
  for(const t of cands){ if(!tryTitles.includes(t)) tryTitles.push(t); }
  tryTitles.push('Category:'+cleaned); tryTitles.push('カテゴリ:'+cleaned);

  for(const fullTitle of tryTitles){
    const short=dropNs(fullTitle);
    try{
      const members=await fetchCategoryMembersOnce(short);
      const pagesOnly=members.filter(m=>m.ns===0 && !hasSeen(m.pageid));
      if(!pagesOnly.length) continue;
      for(let i=0;i<retry;i++){
        const picked=pickRandom(pagesOnly);
        try{ const intro=await fetchIntroByPageId(picked.pageid); return {intro,usedCategory:fullTitle}; }catch(e){}
      }
    }catch(e){}
  }
  throw new Error('no category');
}
async function fetchPageCategories(pageId){
  const url=new URL('https://ja.wikipedia.org/w/api.php');
  url.search=new URLSearchParams({action:'query',format:'json',prop:'categories',cllimit:'50',pageids:String(pageId),origin:'*'}).toString();
  const res=await fetch(url); const data=await res.json();
  const page=Object.values(data?.query?.pages||{})[0];
  const cats=page?.categories?.map(c=>c.title)||[];
  const ng=['曖昧','テンプレ','スタブ','記事','出典','メンテ','ウィキ','言語','Portal'];
  return cats.filter(t=> !ng.some(x=>t.includes(x)));
}

/* ===== Typing & auto-scroll ===== */
function resetIntroTimer(){ clearInterval(state.timer); state.timer=null; }
function resetSectionTimer(){ clearInterval(state.sectionTimer); state.sectionTimer=null; }
function autoscrollMasked(){
  if(els.maskedWrap) els.maskedWrap.scrollTop = els.maskedWrap.scrollHeight;
}
function startRevealIntro(){
  resetIntroTimer(); state.revealIdx=0; state.startedAt=performance.now();
  els.btnPause.disabled=false; setHtml(els.result,''); els.hintArea.style.display='none'; els.hintArea.textContent='';
  setTxt(els.status,'導入表示中…');
  const tick=()=>{ if(state.paused) return;
    state.revealIdx=Math.min(state.revealIdx+1, state.maskedIntro.length);
    setTxt(els.masked, state.maskedIntro.slice(0, state.revealIdx));
    autoscrollMasked();
    if(state.revealIdx>=state.maskedIntro.length){ resetIntroTimer(); setTxt(els.status,'導入の全文表示'); els.btnPause.disabled=true; }
  };
  state.timer=setInterval(tick, 40);
}
function appendSectionHeader(line){
  const header=['\n','――――――――――――――――――――',`【${line}】`,''].join('\n');
  els.masked.textContent = (els.masked.textContent||'') + '\n' + header;
  autoscrollMasked();
}
function startRevealSection(maskedText){
  resetSectionTimer();
  state.sectionText=maskedText; state.sectionRevealIdx=0; state.sectionPrintedLen=0;

  // タイピング開始：ボタンは「表示中…」で無効化
  els.btnReadMore.disabled=true;
  els.btnReadMore.textContent='表示中…';

  const tick=()=>{
    state.sectionRevealIdx=Math.min(state.sectionRevealIdx+1, state.sectionText.length);
    const shown=state.sectionText.slice(0, state.sectionRevealIdx);
    const delta=shown.slice(state.sectionPrintedLen);
    if(delta && els.masked){ els.masked.textContent = (els.masked.textContent||'') + delta; state.sectionPrintedLen += delta.length; }
    autoscrollMasked();

    if(state.sectionRevealIdx>=state.sectionText.length){
      resetSectionTimer();
      // ★ 完了後の文言切替はこの関数に一元化
      updateReadMoreState();
    }
  };
  state.sectionTimer=setInterval(tick, 40);
}


/* ===== Question flow ===== */
async function nextQuestion(){
  disableAllChoices();
  setTxt(els.masked,'読み込み中…'); setHtml(els.result,'');
  els.credit.style.display='none'; els.credit.textContent='';
  setTxt(els.catMsg,''); setTxt(els.status,'');
  els.btnReadMore.disabled=true;
  state.paused=false; els.btnPause.textContent='一時停止';
  els.hintArea.style.display='none'; els.hintArea.textContent='';
  state.questionOver=false; state.hintLevel=0; state.readMoreClicks=0;
  resetIntroTimer(); resetSectionTimer();

  setTxt(els.qNow, session.qNow);

  try{
    let intro, usedCategoryTitle = null;

    if(state.setting.freeCat){
      try{
        const res = await fetchIntroByFreeCategory(state.setting.freeCat);
        intro=res.intro; usedCategoryTitle=res.usedCategory;
        state.usedCategoryTitle = usedCategoryTitle;
        setTxt(els.catMsg, `自由カテゴリから出題：${usedCategoryTitle}`);
      }catch(e){
        setTxt(els.catMsg, `「${state.setting.freeCat}」は見つからず、ランダム（未出題）に切替えます。`);
        intro = await fetchRandomIntroUnseen();
        state.usedCategoryTitle = null;
      }
    }else{
      intro = await fetchRandomIntroUnseen();
      state.usedCategoryTitle = null;
    }

    if(hasSeen(intro.pageId)) throw new Error('既出題');

    state.title=intro.title; state.pageId=intro.pageId; state.url=intro.url; state.originalIntro=intro.extract;
    try{
      const cats = await fetchPageCategories(state.pageId);
      state.isPerson = cats.some(t=> /人物|俳優|女優|歌手|声優|選手|作家|政治家|研究者|教授|\d{3,4}年生|\d{3,4}年没/.test(t));
    }catch{ state.isPerson=false; }

    const mask=makeMasker(state.title);
    state.maskedIntro=mask(state.originalIntro);

    addSeen(state.pageId);

    els.credit.innerHTML = `出典：Wikipedia「${state.title}」 <a href="${state.url}" target="_blank" rel="noopener">記事リンク</a>（CC BY-SA 4.0）。`;

    state.sections = await fetchSections(state.pageId);
    state.nextSectionPos = 0; updateReadMoreState();

    // 10択生成（★正解済みタイトルは候補から除外）
    state.allChoices = await buildChoicesN(state.title, 10);
    state.enabledTitles = new Set(state.allChoices); // 初期は10全部を有効
    renderChoicesPersistent();

    document.body.classList.remove('bg-start'); document.body.classList.add('bg-play');

    els.btnHint.disabled=false; els.btnHint2.disabled=true;

    startRevealIntro();
  }catch(e){
    setTxt(els.masked,'未出題の記事を探しています…');
  }
}
function updateReadMoreState(){
  const hasMore = state.sections && state.nextSectionPos < state.sections.length;
  const typing  = !!state.sectionTimer;            // セクションのタイピング中か

  if (state.questionOver) {
    els.btnReadMore.disabled = true;
    els.btnReadMore.textContent = '（終了）';
    return;
  }

  if (typing) {
    // タイピング表示中は押せず「表示中…」
    els.btnReadMore.disabled = true;
    els.btnReadMore.textContent = '表示中…';
  } else if (hasMore) {
    // 表示が完了し、まだ次のセクションがある → 「次を表示」
    els.btnReadMore.disabled = false;
    els.btnReadMore.textContent = '次を表示';
  } else {
    // もう表示できるセクションなし → グレーアウト
    els.btnReadMore.disabled = true;
    els.btnReadMore.textContent = '（これ以上ありません）';
  }
}


/* ===== Sections ===== */
async function fetchSections(pageId){
  const url=new URL('https://ja.wikipedia.org/w/api.php');
  url.search=new URLSearchParams({action:'parse',pageid:String(pageId),prop:'sections',format:'json',origin:'*'}).toString();
  const res=await fetch(url); const data=await res.json();
  const secs=data?.parse?.sections||[];
  const ban=['脚注','注釈','出典','参考文献','関連項目','外部リンク','関連資料','ギャラリー'];
  return secs.filter(s=>s.index&&s.toclevel>=1&&!ban.some(b=>s.line.includes(b))).map(s=>({index:s.index,line:s.line}));
}
async function fetchSectionText(pageId,sectionIndex){
  const url=new URL('https://ja.wikipedia.org/w/api.php');
  url.search=new URLSearchParams({action:'parse',pageid:String(pageId),prop:'text',section:String(sectionIndex),format:'json',origin:'*'}).toString();
  const res=await fetch(url); const data=await res.json();
  const html=data?.parse?.text?.['*']||'';
  return htmlToText(html).trim();
}
async function readNextSection(){
  if(state.questionOver) return;
  if(!state.sections || state.nextSectionPos>=state.sections.length || state.sectionTimer) return;

  const sec = state.sections[state.nextSectionPos];
  const ban=['脚注','注釈','出典','参考文献','関連項目','外部リンク','関連資料','ギャラリー'];
  if(ban.some(b=>sec.line.includes(b))){ state.nextSectionPos+=1; updateReadMoreState(); return; }

  // 取得中の表示
  els.btnReadMore.disabled=true;
  els.btnReadMore.textContent='読込中…';

  try{
    const raw=await fetchSectionText(state.pageId, sec.index);
    const mask=makeMasker(state.title);
    const masked=mask(raw);
    appendSectionHeader(sec.line);
    state.nextSectionPos+=1;
    startRevealSection('\n'+masked);     // ここで「表示中…」→ 完了後に「次を表示」に切替
    state.readMoreClicks += 1;
  }catch(e){
    console.error(e);
    // ★ 直書きしていた '続けて読む' を削除し、関数に任せる
    updateReadMoreState();
  }
}


/* ===== Choices persistent ===== */
async function buildChoicesN(correctTitle, N){
  const banned = loadBanTitles();             // ★禁止集合（正規化）
  const nCorrect = normalizeTitle(correctTitle);

  let titlesSet=new Set([correctTitle]);
  let catTitle = state.usedCategoryTitle;
  if(!catTitle){
    try{ const pageCats = await fetchPageCategories(state.pageId); catTitle = pageCats[0] || null; }catch(e){}
  }
  // 同カテゴリから候補
  if(catTitle){
    const short = catTitle.replace(/^Category:/,'').replace(/^カテゴリ:/,'');
    try{
      const members = await fetchCategoryMembersOnce(short);
      const names = members
        .filter(m=>m.ns===0)
        .map(m=>m.title)
        .filter(t=> normalizeTitle(t)!==nCorrect ) // 自身除外
        .filter(t=> !banned.has(normalizeTitle(t)) ); // ★禁止除外
      shuffle(names);
      for(const t of names){ titlesSet.add(t); if(titlesSet.size>=N) break; }
    }catch(e){}
  }
  // 埋まらなければランダムから
  while(titlesSet.size<N){
    try{
      const r=await fetchRandomIntro();
      const nt=normalizeTitle(r.title);
      if(nt!==nCorrect && !banned.has(nt)) titlesSet.add(r.title);
    }catch(e){ break; }
  }
  const arr = [...titlesSet];
  return shuffle(arr).slice(0,N);
}

/* 10個のボタンを常時表示、enabledTitles で活性/非活性 */
function renderChoicesPersistent(){
  // 初回は生成、以降はテキストや状態だけ更新
  if(els.easyBox.childElementCount !== 10){
    els.easyBox.innerHTML = '';
    for(let idx=0; idx<10; idx++){
      const btn = document.createElement('button');
      btn.className = 'choice';
      btn.dataset.idx = String(idx);
      // ★ クリック時に「いまのインデックス」から最新タイトルを参照
      btn.addEventListener('click', (e)=>{
        const i = Number(e.currentTarget.dataset.idx);
        const currentTitle = state.allChoices[i];   // ←毎回最新を取得
        onChoiceClick(e.currentTarget, currentTitle);
      });
      els.easyBox.appendChild(btn);
    }
  }

  // 表示・活性/非活性・装飾を更新
  Array.from(els.easyBox.children).forEach((btn,i)=>{
    const title = state.allChoices[i] || '（候補なし）';
    btn.textContent = title;
    btn.title = title;
    btn.classList.remove('dim','correct','wrong','reveal-correct');

    const enabled = state.enabledTitles.has(title) && !state.questionOver;
    btn.disabled = !enabled;
    if(!enabled) btn.classList.add('dim');
  });
}

function disableAllChoices(){
  Array.from(els.easyBox.children).forEach(btn=>{
    btn.disabled = true;
    btn.classList.add('dim');
  });
}
function markAnswer(btn, isCorrect){
  if(isCorrect){ btn.classList.add('correct'); }
  else{ btn.classList.add('wrong'); }
}

/* ===== Scoring ===== */
const basePointByHintLevel = (h)=> h===0?10 : h===1?5 : 1;
const timeBonusTens = (sec)=> Math.floor(Math.max(0, 60 - (isFinite(sec)?sec:60)) / 10);
const penaltyPerClick = (raw)=> Math.floor(raw * 0.10);

/* ===== Answer / Hint / GiveUp ===== */
function onChoiceClick(btn, selectedTitle){
  if(state.questionOver) return;
  const isCorrect = normalizeTitle(selectedTitle) === normalizeTitle(state.title)
                 || normalizeTitle(selectedTitle) === normalizeTitle(state.title.replace(/（[^）]*）/g,'').replace(/\([^)]*\)/g,''));

  markAnswer(btn, isCorrect);

  const sec = (Math.round(performance.now()-state.startedAt)/1000);

  // ★正解したタイトルは以降の選択肢から除外
  if(isCorrect){ addBanTitle(state.title); }

  endQuestion(isCorrect, sec);
}
function useHintTo5(){
  if(state.questionOver || state.hintLevel>=1) return;
  const correct = state.title;
  const others = state.allChoices.filter(t=>t!==correct);
  shuffle(others);
  state.enabledTitles = new Set([correct, ...others.slice(0,4)]);
  state.hintLevel = 1;
  renderChoicesPersistent();
  els.hintArea.textContent='ヒント適用：10択 → 5択'; els.hintArea.style.display='block';
  els.btnHint.disabled = true; els.btnHint2.disabled = false;
}
function useHintTo2(){
  if(state.questionOver || state.hintLevel!==1) return;
  const correct = state.title;
  const enabledNow = state.allChoices.filter(t=> state.enabledTitles.has(t) && t!==correct);
  const keepOther = enabledNow.length ? enabledNow[Math.floor(Math.random()*enabledNow.length)] : null;
  state.enabledTitles = new Set( keepOther ? [correct, keepOther] : [correct] );
  state.hintLevel = 2;
  renderChoicesPersistent();
  els.hintArea.textContent='ヒント適用：5択 → 2択'; els.hintArea.style.display='block';
  els.btnHint2.disabled = true;
}
function giveUp(){
  if(state.questionOver) return;
  endQuestion(false, Infinity);
}

/* ===== End question & finalize ===== */
function endQuestion(isCorrect, sec){
  if(state.questionOver) return;
  state.questionOver = true;

  // 全ボタン無効（見た目は残す）
  disableAllChoices();
  els.credit.style.display = 'block';

  // 正解位置をうっすら表示（不正解でも表示）
  revealCorrectGlow();

  // ★ スコア計算の内訳
  let base = 0, bonus = 0, penalty = 0, gained = 0;
  if(isCorrect){
    base   = basePointByHintLevel(state.hintLevel);             // 10 / 5 / 1
    bonus  = timeBonusTens(sec);                                 // 60s-経過の十の位
    const raw = base + bonus;
    penalty = penaltyPerClick(raw) * state.readMoreClicks;       // 続けて読む 1回につき 10% 減点
    gained  = Math.max(1, raw - penalty);                        // 最低1点
  }else{
    base = 0; bonus = 0; penalty = 0; gained = 0;
  }

  // セッション進行
  if(session.active){
    session.qNow += 1;
    session.details.push({
      title: state.title,
      correct: isCorrect,
      sec: isFinite(sec)? Number(sec.toFixed(2)) : null,
      hintLevel: state.hintLevel,
      readMore: state.readMoreClicks,
      // ★ 内訳を保存
      base, bonus, penalty, gained
    });
    setTxt(els.qNow, session.qNow);
  }

  // 結果テキスト
  els.result.innerHTML = isCorrect
    ? `<span style="color:#10b981;font-weight:700">正解！</span> ${state.title}　（${(Math.round(sec*100)/100).toFixed(2)}秒）<br>記事URL：<a href="${state.url}" target="_blank" rel="noopener">${state.url}</a>`
    : `<span style="color:#ef4444;font-weight:700">不正解</span>… この問題は終了です。`;

  // --- 10問目だけ「リザルト待ち」 ---
  if(session.qNow < SESSION_LEN){
    saveInProg();
    els.btnNext.disabled = false;
    els.btnNext.textContent = '次の問題';
  }else{
    state.pendingResult = true;
    els.btnNext.disabled = false;
    els.btnNext.textContent = 'リザルトへ';
    if(state.resultTimer){ clearTimeout(state.resultTimer); }
    state.resultTimer = setTimeout(()=>{
      if(state.pendingResult){
        state.pendingResult = false;
        finalizeSession();
      }
    }, 5000);
  }
}




/* ===== Navigation ===== */
function startNewSession(withCat){
  clearInProg();
  clearBanTitles();                               // ★新規開始でクリア
  session.active=true; session.qNow=0; session.details=[];
  state.setting.freeCat = withCat || '';
  document.body.classList.remove('bg-start'); document.body.classList.add('bg-play');
  hide(els.startScreen); hide(els.resultScreen); show(els.playScreen);
  nextQuestion();
}
function resumeSession(){
  const p = loadInProg(); if(!p) return startNewSession(state.setting.freeCat||'');
  session.active=true; session.qNow=p.qNow||0; session.details=p.details||[];
  state.setting.freeCat = p.category || '';
  // ★再開時に禁止タイトルを復元
  if(p.banned && Array.isArray(p.banned)){ saveBanTitles(new Set(p.banned)); }
  document.body.classList.remove('bg-start'); document.body.classList.add('bg-play');
  hide(els.startScreen); hide(els.resultScreen); show(els.playScreen);
  setTxt(els.qNow, session.qNow);
  nextQuestion();
}
function startWithCategoryFlow(){
  const inprog = loadInProg();
  if(inprog && inprog.qNow<SESSION_LEN){
    alert('中断中のセッションがあります。「再開する」か「削除」を選んでください。');
    return;
  }
  const term = (els.freeCat?.value||'').trim();
  if(!term){ startNewSession(''); return; }
  els.btnStart.disabled = true; els.catWarn.style.display='none';
  (async ()=>{
    try{
      const url=new URL('https://ja.wikipedia.org/w/api.php');
      url.search=new URLSearchParams({action:'query',format:'json',list:'search',srsearch:term,srnamespace:'14',srlimit:'10',origin:'*'}).toString();
      const res=await fetch(url); const data=await res.json();
      const cand=(data?.query?.search||[]).map(h=>h.title)||[];
      if(!cand.length){
        els.catWarn.style.display='block';
        const handler = ()=>{
          els.btnIgnoreCat.removeEventListener('click', handler);
          els.catWarn.style.display='none';
          startNewSession('');
        };
        els.btnIgnoreCat.addEventListener('click', handler);
      }else{
        startNewSession(term);
      }
    }catch(e){
      els.catWarn.style.display='block';
      const handler = ()=>{
        els.btnIgnoreCat.removeEventListener('click', handler);
        els.catWarn.style.display='none';
        startNewSession('');
      };
      els.btnIgnoreCat.addEventListener('click', handler);
    }finally{
      els.btnStart.disabled = false;
    }
  })();
}
function goHome(){
  if(session.active && session.qNow<SESSION_LEN){ saveInProg(); }
  resetIntroTimer(); resetSectionTimer();
  state.paused=false; els.btnPause.textContent='一時停止';
  session.active=false;
  hide(els.playScreen); hide(els.resultScreen); show(els.startScreen);
  document.body.classList.remove('bg-play'); document.body.classList.add('bg-start');
  showResumePanelIfAny();
  renderSessionHistory();
}

/* ===== Result ===== */
function finalizeSession(){
  if(!session.active) return;

  // 合計
  const total = session.details.reduce((s,d)=>s+(d.gained||0),0);
  const totalBase   = session.details.reduce((s,d)=>s+(d.base||0),0);
  const totalBonus  = session.details.reduce((s,d)=>s+(d.bonus||0),0);
  const totalPen    = session.details.reduce((s,d)=>s+(d.penalty||0),0);

  setTxt(els.finalScore, total);

  // 明細（1行に内訳を載せる）
  const lines = session.details.map((d,i)=>{
    const h   = d.hintLevel===0?'なし' : d.hintLevel===1?'1回' : '2回';
    const r   = d.readMore || 0;
    const t   = d.correct ? '○' : '×';
    const sec = d.sec!=null ? `${d.sec}秒` : '—';
    const tip = d.correct
      ? `内訳: 基本${d.base} + 時間${d.bonus} − 減点${d.penalty} = ${d.gained}`
      : `内訳: 0（不正解）`;
    return `Q${i+1}: ${t}  得点 ${d.gained}点  [ヒント:${h} / 続けて:${r}回]  (${sec})  /  ${d.title}\n   → ${tip}`;
  }).join('\n');

  els.detailList.textContent =
`【合計】${total}点（基本${totalBase} + 時間${totalBonus} − 減点${totalPen}）
------------------------------------------------------------
${lines}`;

  // 履歴に保存
  const hist = loadSessionHistory();
  hist.push({ date:new Date().toLocaleString(), category:(state.setting?.freeCat)||'', score:total });
  saveSessionHistory(hist);
  renderSessionHistory();

  hide(els.playScreen); show(els.resultScreen);
  document.body.classList.remove('bg-start'); document.body.classList.add('bg-play');

  session.active=false;
  // 中断データと禁止タイトルは結果確定後にクリア
  clearInProg();
  clearBanTitles();
}


// ★不正解時に正解の選択肢を控えめに発光させる
function revealCorrectGlow(){
  const nTarget = normalizeTitle(state.title);
  let idx = -1;
  for(let i=0; i<state.allChoices.length; i++){
    const t = state.allChoices[i];
    const n = normalizeTitle(t);
    if(n === nTarget){
      idx = i;
      break;
    }
  }
  if(idx >= 0 && els.easyBox && els.easyBox.children[idx]){
    const btn = els.easyBox.children[idx];
    // .dim が box-shadow を消してしまうため、正解ボタンだけは dim を外す
    btn.classList.remove('dim');
    // 押せない状態は維持
    btn.disabled = true;
    // うっすら緑の発光
    btn.classList.add('reveal-correct');
  }
}



/* ===== Events ===== */
bind(els.btnStart,'click', startWithCategoryFlow);
bind(els.btnHome,'click', goHome);
bind(els.btnNext,'click', ()=>{
  // リザルト待ち中ならリザルトへ遷移
  if(state.pendingResult){
    if(state.resultTimer){ clearTimeout(state.resultTimer); state.resultTimer=null; }
    state.pendingResult = false;
    finalizeSession();
    return;
  }
  // それ以外は通常どおり次問題
  nextQuestion();
});
bind(els.btnReadMore,'click', readNextSection);
bind(els.btnGiveUp,'click', giveUp);
bind(els.btnHint,'click', useHintTo5);
bind(els.btnHint2,'click', useHintTo2);
bind(els.btnPause,'click', ()=>{ state.paused=!state.paused; els.btnPause.textContent=state.paused?'再開':'一時停止'; });
bind(els.btnResultToHome,'click', goHome);
bind(els.btnResultPlayAgain,'click', ()=>{
  const lastCat = state.setting.freeCat;
  startNewSession(lastCat||'');
});
bind(els.btnResume,'click', ()=>{ resumeSession(); });
bind(els.btnRestart,'click', ()=>{
  if(confirm('中断中のセッションを削除します。よろしいですか？')){
    clearInProg();
    clearBanTitles();                 // ★削除時にもクリア
    showResumePanelIfAny();
    els.freeCat.value=''; els.freeCat.focus();
  }
});
bind(els.btnClearHistory,'click', ()=>{
  if(confirm('過去のプレイ記録をすべて削除しますか？')){ saveSessionHistory([]); renderSessionHistory(); }
});

/* ===== Init ===== */
renderSessionHistory();
showResumePanelIfAny();
