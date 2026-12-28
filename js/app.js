/* Accessibility: make non-native clickable elements (div/span with onclick, including
   ones injected later via innerHTML) keyboard-operable, without touching each one by hand. */
(function(){
  function enhance(el){
    if(!el.hasAttribute || !el.hasAttribute('onclick')) return;
    var tag = el.tagName;
    if(tag==='BUTTON' || tag==='SELECT' || tag==='TEXTAREA') return;
    if(tag==='A' && el.hasAttribute('href')) return;
    if(tag==='INPUT') return;
    if(el.textContent.trim()==='' && !el.hasAttribute('aria-label') && !el.hasAttribute('aria-hidden')) return; // skip empty decorative elements (e.g. overlays)
    if(!el.hasAttribute('tabindex')) el.setAttribute('tabindex','0');
    if(!el.hasAttribute('role') && !el.hasAttribute('aria-hidden')) el.setAttribute('role','button');
    if(!el.dataset.a11yKb){
      el.dataset.a11yKb='1';
      el.addEventListener('keydown', function(e){
        if(e.key==='Enter' || e.key===' ' || e.key==='Spacebar'){
          e.preventDefault();
          el.click();
        }
      });
    }
  }
  function scan(root){
    if(!root.querySelectorAll) return;
    root.querySelectorAll('[onclick]').forEach(enhance);
  }
  document.addEventListener('DOMContentLoaded', function(){ scan(document); });
  var mo = new MutationObserver(function(mutations){
    mutations.forEach(function(m){
      (m.addedNodes||[]).forEach(function(n){
        if(n.nodeType===1){ enhance(n); scan(n); }
      });
    });
  });
  mo.observe(document.documentElement, {childList:true, subtree:true});
})();

// ---

(function(){
  var ECD_KEY='aou_exam_countdowns_v1';
  var LATE_LIMIT_MS=30*60*1000; // door closes 30 minutes after an exam starts (exams only)
  // meta per item type: icon, arabic/english labels, event duration (ms) for calendar, and whether the
  // "30-minute door closes / Makeup" rule applies (that rule is exam-hall specific, not TMA/Quiz)
  var ECD_META={
    exam:{icon:'📝', ar:'امتحان', en:'Exam', durMs:2*60*60*1000, hasDoorRule:true},
    tma: {icon:'📋', ar:'تسليم TMA', en:'TMA', durMs:30*60*1000, hasDoorRule:false},
    quiz:{icon:'❓', ar:'كويز', en:'Quiz', durMs:60*60*1000, hasDoorRule:false},
    midterm:{icon:'🎯', ar:'ميدتيرم', en:'Midterm', durMs:2*60*60*1000, hasDoorRule:true},
    final:{icon:'🏁', ar:'فاينال', en:'Final', durMs:2*60*60*1000, hasDoorRule:true},
    other:{icon:'📌', ar:'حاجة تانية', en:'Event', durMs:60*60*1000, hasDoorRule:false}
  };
  var TMA_LATE_DAILY_PCT=10; // % deducted per day late
  var TMA_LATE_MAX_DAYS=3;   // after this many days late, submission is no longer accepted
  // Single source of truth for "what happens once this item's deadline has passed" —
  // used both for the on-screen countdown card and the printed schedule's Note column.
  function ecdLateInfo(tKey,msSincePassed,isEn){
    if(tKey==='tma'){
      var daysLate=Math.ceil(msSincePassed/86400000);
      if(daysLate<=TMA_LATE_MAX_DAYS){
        var pct=daysLate*TMA_LATE_DAILY_PCT;
        return {cls:'hl-warn', icon:'⏳', text: isEn
          ? 'Deadline passed ('+daysLate+' day'+(daysLate>1?'s':'')+' late). '+TMA_LATE_DAILY_PCT+'% is deducted per day late (up to '+TMA_LATE_MAX_DAYS+' days) — estimated penalty so far: '+pct+'%. You can likely still submit, but only within '+TMA_LATE_MAX_DAYS+' days of the deadline.'
          : 'فاتك الميعاد بـ'+daysLate+' يوم — بينقص '+TMA_LATE_DAILY_PCT+'% من الدرجة عن كل يوم تأخير (لحد '+TMA_LATE_MAX_DAYS+' أيام)، يعني الخصم المتوقع دلوقتي حوالي '+pct+'%. لسه ممكن ترفعها، بس عندك '+TMA_LATE_MAX_DAYS+' أيام بس بعد الميعاد.'};
      }
      return {cls:'hl-red', icon:'🚫', text: isEn
        ? 'More than '+TMA_LATE_MAX_DAYS+' days have passed since the deadline — submission is closed and will no longer be accepted.'
        : 'فات أكتر من '+TMA_LATE_MAX_DAYS+' أيام على الميعاد — التسليم مقفول خالص ومش هيتقبل.'};
    }
    if(tKey==='quiz'){
      return {cls:'hl-red', icon:'🚫', text: isEn
        ? 'The quiz is closed. Keep an eye on the LMS — a replacement quiz is usually posted, and the original may reopen if there\'s a general extension.'
        : 'الكويز اتقفل. تابع الـLMS — غالباً بينزل كويز تعويضي بديل، وممكن الكويز الأصلي يتفتح تاني لو حصل تمديد عام للجروب.'};
    }
    if(tKey==='other'){
      return {cls:'hl-warn', icon:'⏰', text: isEn ? 'The date has passed.' : 'الميعاد عدّى.'};
    }
    // exam
    return {cls:'hl-red', icon:'🚫', text: isEn
      ? 'More than 30 minutes have passed — entry is no longer allowed. You must apply for a Makeup exam.'
      : 'فات أكتر من 30 دقيقة على بداية الامتحان — ممنوع تدخل دلوقتي، المفروض تعمل Makeup (1,000 جنيه)'};
  }
  function ecdType(item){ return ECD_META[item.type] ? item.type : 'exam'; } // old saved items had no "type" — default to exam
  function ecdLoad(){
    try{ var raw=localStorage.getItem(ECD_KEY); return raw?JSON.parse(raw):[]; }
    catch(e){ return []; }
  }
  function ecdStore(list){
    try{ localStorage.setItem(ECD_KEY, JSON.stringify(list)); }catch(e){ /* storage unavailable */ }
  }
  window.ecdAdd=function(){
    var nameEl=document.getElementById('ecd-name');
    var dateEl=document.getElementById('ecd-date');
    var typeEl=document.getElementById('ecd-type');
    var name=(nameEl.value||'').trim();
    var date=dateEl.value;
    var type=typeEl?typeEl.value:'exam';
    var chEl=document.getElementById('ecd-ch');
    var chapters=Math.min(200,Math.max(0,parseInt(chEl&&chEl.value,10)||0));
    if(!name||!date){
      alert(document.documentElement.getAttribute('lang')==='en' ? 'Please enter the name and pick a date & time' : 'اكتب الاسم واختار التاريخ والوقت الأول');
      return;
    }
    var list=ecdLoad();
    var id=Date.now();
    list.push({id:id, name:name, date:date, type:type, chapters:chapters, chDone:0});
    list.sort(function(a,b){ return new Date(a.date)-new Date(b.date); });
    ecdStore(list);
    nameEl.value=''; dateEl.value=''; if(chEl) chEl.value='';
    ecdRender();
    ecdGCal(id); // opens Google Calendar "add event" tab, pre-filled
  };
  window.ecdDelete=function(id){
    var list=ecdLoad().filter(function(x){ return x.id!==id; });
    ecdStore(list);
    ecdRender();
  };
  function ecdParts(ms){
    var s=Math.floor(ms/1000);
    return {
      days:Math.floor(s/86400),
      hours:Math.floor((s%86400)/3600),
      mins:Math.floor((s%3600)/60),
      secs:s%60
    };
  }
  function ecdBoxes(p,labels){
    return '<div style="display:flex;gap:8px;flex-wrap:wrap">'+
      '<div class="gb" style="background:var(--primary-pale);flex:1;min-width:56px"><div class="gp" style="color:var(--primary)">'+p.days+'</div><div class="gn">'+labels.d+'</div></div>'+
      '<div class="gb" style="background:var(--primary-pale);flex:1;min-width:56px"><div class="gp" style="color:var(--primary)">'+p.hours+'</div><div class="gn">'+labels.h+'</div></div>'+
      '<div class="gb" style="background:var(--primary-pale);flex:1;min-width:56px"><div class="gp" style="color:var(--primary)">'+p.mins+'</div><div class="gn">'+labels.m+'</div></div>'+
      '<div class="gb" style="background:var(--primary-pale);flex:1;min-width:56px"><div class="gp" style="color:var(--primary)">'+p.secs+'</div><div class="gn">'+labels.s+'</div></div>'+
    '</div>';
  }
  /* ===== study plan per exam: days + hours left, chapters left, chapters per day ===== */
  window.examNameMatch=function(a,b){
    function k(s){return String(s||'').toLowerCase().replace(/[\u064B-\u065F\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[^a-z0-9\u0621-\u064A]/g,'');}
    var x=k(a),y=k(b); if(x.length<2||y.length<2) return false;
    if(x===y) return true;
    var s=x.length<=y.length?x:y, l=(s===x)?y:x;
    return s.length>=3 && l.indexOf(s)>-1;
  };
  function ecdN(n,one,two,few,many){ return n===1?one:(n===2?two:(n<=10?n+' '+few:n+' '+many)); }
  function ecdDays(n,isEn){ return isEn?(n+' day'+(n===1?'':'s')):ecdN(n,'يوم','يومين','أيام','يوم'); }
  function ecdHrs(n,isEn){ return isEn?(n+' hr'):ecdN(n,'ساعة','ساعتين','ساعات','ساعة'); }
  function ecdIsCh(u){ return !u||u==='شابتر'; }
  function ecdUnitN(n,unit,isEn){
    if(ecdIsCh(unit)) return isEn?(n+' chapter'+(n===1?'':'s')):ecdN(n,'شابتر','شابترين','شابترز','شابتر');
    return n+' '+unit;
  }
  function ecdDur(ms,isEn){
    var d=Math.floor(ms/86400000), h=Math.floor((ms%86400000)/3600000), p=[];
    if(d>0) p.push(ecdDays(d,isEn));
    if(h>0) p.push(ecdHrs(h,isEn));
    if(!p.length) p.push(isEn?'less than an hour':'أقل من ساعة');
    return p.join(isEn?' and ':' و');
  }
  function ecdPace(left,days,unit,isEn){
    var r=left/days, u=ecdIsCh(unit)?(isEn?'chapter':'شابتر'):unit;
    if(isEn){
      if(r<0.75) return 'about 1 '+u+' every '+Math.ceil(days/left)+' days';
      var he=Math.round(r*2)/2; return 'about '+he+' '+u+(he===1?'':'s')+' per day';
    }
    if(r<0.75){ var ev=Math.ceil(days/left); return 'يعني '+u+' كل '+(ev===2?'يومين':ev+' أيام')+' تقريباً'; }
    var h=Math.round(r*2)/2, w=Math.floor(h), half=(h-w)>0, t;
    if(w===0) t='نص '+u; else t=(w===1?u:ecdUnitN(w,unit,false))+(half?' ونص':'');
    return 'يعني حوالي '+t+' في اليوم';
  }
  // where the numbers come from: the Study Tracker course (linked, or same name) wins, otherwise the chapters typed on the exam itself
  function ecdPlanData(item){
    var c=(typeof window.stkCourseFor==='function')?window.stkCourseFor(item):null;
    if(c) return {src:'tracker',name:c.name,unit:c.unit,left:c.left,total:c.total,done:c.total-c.left};
    var n=parseInt(item.chapters,10)||0;
    if(n>0){ var dn=Math.min(n,Math.max(0,parseInt(item.chDone,10)||0)); return {src:'own',unit:'شابتر',left:n-dn,total:n,done:dn}; }
    return null;
  }
  function ecdPlanHTML(item,msToStart,isEn){
    var tk=ecdType(item), P=ecdPlanData(item), days=Math.floor(msToStart/86400000);
    if(!P){
      if(ECD_META[tk].hasDoorRule) return '<div class="ecd-plan">'+(isEn?'📚 Add the number of chapters from ✏️ Edit (or add the course in the Study Tracker with the same name) to get a daily plan.':'📚 ضيف عدد الشباتر من ✏️ تعديل (أو ضيف المادة في المتابعة بنفس الاسم) وهيطلعلك تذاكر كام في اليوم.')+'</div>';
      return '';
    }
    var dur=ecdDur(msToStart,isEn), lt=ecdUnitN(P.left,P.unit,isEn), cls='', txt;
    if(P.left===0){
      cls=' done';
      txt=isEn?('🎉 You finished all chapters — <b>'+dur+'</b> left. Review and solve questions.'):('🎉 خلّصت مذاكرة كل الشباتر — باقي <b>'+dur+'</b> على الميعاد. راجع وحُل أسئلة.');
    }else if(days<1){
      cls=' hot';
      txt=isEn?('🔥 Only <b>'+dur+'</b> left and <b>'+lt+'</b> still to study — focus on the essentials.'):('🔥 باقي <b>'+dur+'</b> بس و<b>'+lt+'</b> لسه ما اتذاكرتش — ركّز على المهم.');
    }else{
      if(days<=3||P.left/days>=3) cls=' hot';
      txt=isEn?('📚 <b>'+dur+'</b> left — <b>'+lt+'</b> to study, '+ecdPace(P.left,days,P.unit,true)+'.'):('📚 باقي <b>'+dur+'</b> — باقي <b>'+lt+'</b> للمذاكرة، '+ecdPace(P.left,days,P.unit,false)+'.');
    }
    var foot='';
    if(P.src==='own'){
      foot='<div class="ecd-plan-f"><span>'+P.done+' / '+P.total+'</span>'+
        '<button type="button" class="ecd-plan-b" onclick="ecdCh('+item.id+',1)">✅ '+(isEn?'Chapter done':'خلّصت شابتر')+'</button>'+
        '<button type="button" class="ecd-plan-b" onclick="ecdCh('+item.id+',-1)" title="'+(isEn?'Undo':'تراجع')+'">↩️</button></div>';
    }else{
      foot='<div class="ecd-plan-f">🔗 '+(isEn?'From Study Tracker: ':'من المتابعة: ')+'«'+ecdEsc(P.name)+'» ('+P.done+' / '+P.total+')</div>';
    }
    return '<div class="ecd-plan'+cls+'">'+txt+foot+'</div>';
  }
  function ecdAlPlan(item,msToStart,isEn){
    var P=ecdPlanData(item); if(!P||P.left<=0) return '';
    var days=Math.floor(msToStart/86400000), lt=ecdUnitN(P.left,P.unit,isEn);
    return ' <span class="ecd-al-pl">· 📚 '+(isEn?lt+' left':'باقي '+lt)+(days>=1?(' ('+ecdPace(P.left,days,P.unit,isEn)+')'):'')+'</span>';
  }
  window.ecdCh=function(id,d){
    var list=ecdLoad();
    list.forEach(function(x){ if(x.id===id){ var n=parseInt(x.chapters,10)||0, c=(parseInt(x.chDone,10)||0)+d; x.chDone=Math.max(0,Math.min(n,c)); } });
    ecdStore(list); ecdRender();
  };
  var ecdEditing=null; // id of the item whose edit form is open
  function ecdEditForm(item,isEn){
    var tKey=ecdType(item), id=item.id;
    var st='padding:9px 10px;border:1px solid var(--border);border-radius:8px;font-family:\'Cairo\',sans-serif;font-size:12.5px;background:var(--input-bg);color:var(--text);outline:none';
    var opts=Object.keys(ECD_META).map(function(k){
      var m=ECD_META[k];
      return '<option value="'+k+'"'+(k===tKey?' selected':'')+'>'+m.icon+' '+(isEn?m.en:m.ar)+'</option>';
    }).join('');
    return '<div class="ec" data-ecd-id="'+id+'" data-editing="1" style="margin-bottom:9px;border:2px solid var(--primary-light)">'+
      '<div style="font-weight:800;font-size:12.5px;margin-bottom:8px">✏️ '+(isEn?'Edit':'تعديل')+'</div>'+
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">'+
        '<input type="text" id="ecd-en-'+id+'" maxlength="80" value="'+ecdEsc(item.name)+'" style="flex:1;min-width:140px;'+st+'">'+
        '<select id="ecd-et-'+id+'" style="'+st+'">'+opts+'</select>'+
        '<input type="datetime-local" id="ecd-ed-'+id+'" value="'+ecdEsc(item.date)+'" style="'+st+'">'+
      '</div>'+
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;align-items:center">'+
        '<label style="font-size:11.5px;font-weight:700;color:var(--text-muted)">📚 '+(isEn?'Chapters':'عدد الشباتر')+' <input type="number" min="0" max="200" id="ecd-ech-'+id+'" value="'+(parseInt(item.chapters,10)||0)+'" style="width:80px;'+st+'"></label>'+
        '<label style="font-size:11.5px;font-weight:700;color:var(--text-muted)">✅ '+(isEn?'Done':'اللي خلّصته')+' <input type="number" min="0" max="200" id="ecd-edn-'+id+'" value="'+(parseInt(item.chDone,10)||0)+'" style="width:80px;'+st+'"></label>'+
      '</div>'+
      '<div style="display:flex;gap:8px;flex-wrap:wrap">'+
        '<button onclick="ecdSaveEdit('+id+')" style="padding:8px 16px;border:none;border-radius:8px;background:var(--primary-light);color:#fff;font-family:\'Cairo\',sans-serif;font-size:12.5px;font-weight:700;cursor:pointer">💾 '+(isEn?'Save':'حفظ التعديل')+'</button>'+
        '<button onclick="ecdCancelEdit()" style="padding:8px 16px;border:1px solid var(--border);border-radius:8px;background:transparent;color:var(--text);font-family:\'Cairo\',sans-serif;font-size:12.5px;font-weight:700;cursor:pointer">'+(isEn?'Cancel':'إلغاء')+'</button>'+
      '</div></div>';
  }
  // Repaint the list. While a form is open, every other card keeps updating each second
  // but the open form is left untouched, so typing / the date picker are never interrupted.
  function ecdPaint(box,html){
    var cur=box.querySelector('[data-editing="1"]');
    if(ecdEditing===null||!cur||cur.getAttribute('data-ecd-id')!==String(ecdEditing)){ box.innerHTML=html; return; }
    var tmp=document.createElement('div'); tmp.innerHTML=html;
    var seen={};
    [].slice.call(tmp.children).forEach(function(n){
      var id=n.getAttribute('data-ecd-id'); seen[id]=1;
      if(n.getAttribute('data-editing')==='1') return;
      var ex=box.querySelector('[data-ecd-id="'+id+'"]');
      if(ex&&ex.getAttribute('data-editing')!=='1'){ if(ex.innerHTML!==n.innerHTML) ex.innerHTML=n.innerHTML; }
      else if(!ex){ box.appendChild(n); }
    });
    [].slice.call(box.children).forEach(function(ex){ if(!seen[ex.getAttribute('data-ecd-id')]) ex.remove(); });
  }
  window.ecdEdit=function(id){ ecdEditing=id; ecdRender(); };
  window.ecdCancelEdit=function(){ ecdEditing=null; ecdRender(); };
  window.ecdSaveEdit=function(id){
    var isEn=document.documentElement.getAttribute('lang')==='en';
    var n=document.getElementById('ecd-en-'+id), t=document.getElementById('ecd-et-'+id), d=document.getElementById('ecd-ed-'+id);
    var name=((n&&n.value)||'').trim(), date=d?d.value:'', type=t?t.value:'exam';
    if(!name||!date){ alert(isEn?'Please enter the name and pick a date & time':'اكتب الاسم واختار التاريخ والوقت الأول'); return; }
    var list=ecdLoad();
    var chE=document.getElementById('ecd-ech-'+id), dnE=document.getElementById('ecd-edn-'+id);
    var chs=Math.min(200,Math.max(0,parseInt(chE&&chE.value,10)||0)), dn=Math.max(0,parseInt(dnE&&dnE.value,10)||0);
    list.forEach(function(x){ if(x.id===id){ x.name=name; x.date=date; x.type=ECD_META[type]?type:'exam'; x.chapters=chs; x.chDone=Math.min(chs,dn); } });
    list.sort(function(a,b){ return new Date(a.date)-new Date(b.date); });
    ecdStore(list);
    ecdEditing=null;
    ecdRender();
  };
  var ECD_ALERT_DAYS=3; // start warning this many calendar days before the date
  var ecdAlertLast=null;
  function ecdEsc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function ecdBadge(n){
    var nb=document.querySelector('.nav-btn[onclick*="show(\'exams\')"]');
    if(!nb) return;
    var b=nb.querySelector('.ecd-nb');
    if(n>0){
      if(!b){ b=document.createElement('span'); b.className='ecd-nb'; nb.appendChild(b); }
      if(b.textContent!==String(n)) b.textContent=n;
      b.title='قريب';
    } else if(b){ b.remove(); }
  }
  function ecdAlertsRender(){
    var box=document.getElementById('ecd-alerts');
    var isEn=document.documentElement.getAttribute('lang')==='en';
    var now=Date.now();
    var t0=new Date(); t0.setHours(0,0,0,0);
    var groups={}, order=[];
    ecdLoad().forEach(function(item){
      var t=new Date(item.date).getTime();
      if(isNaN(t)||t<=now) return;
      var d0=new Date(t); d0.setHours(0,0,0,0);
      var diff=Math.round((d0.getTime()-t0.getTime())/86400000);
      if(diff<0||diff>ECD_ALERT_DAYS) return;
      var k=String(d0.getTime());
      if(!groups[k]){ groups[k]={day:d0,diff:diff,items:[]}; order.push(k); }
      groups[k].items.push({item:item,t:t});
    });
    order.sort(function(a,b){ return groups[a].day-groups[b].day; });
    var total=0, html='';
    order.forEach(function(k){
      var g=groups[k];
      g.items.sort(function(a,b){ return a.t-b.t; });
      total+=g.items.length;
      var when=g.diff===0?(isEn?'Today':'النهاردة'):g.diff===1?(isEn?'Tomorrow':'بكرة'):g.diff===2?(isEn?'In 2 days':'بعد يومين'):(isEn?'In '+g.diff+' days':'بعد '+g.diff+' أيام');
      var dayStr=g.day.toLocaleDateString(isEn?'en-GB':'ar-EG',{weekday:'long',day:'numeric',month:'long'});
      var many=g.items.length>1;
      var head=(g.diff<=1?'🚨 ':'⚠️ ')+when+' — '+dayStr+(many?(isEn?' ('+g.items.length+' items on the same day)':' (فيه '+g.items.length+' حاجات في نفس اليوم)'):'');
      var hasExam=false;
      var lis=g.items.map(function(x){
        var meta=ECD_META[ecdType(x.item)];
        if(meta.hasDoorRule) hasExam=true;
        var tm=new Date(x.t).toLocaleTimeString(isEn?'en-GB':'ar-EG',{hour:'2-digit',minute:'2-digit'});
        return '<li>'+meta.icon+' <b>'+ecdEsc(x.item.name)+'</b> <span class="ecd-al-ty">('+(isEn?meta.en:meta.ar)+')</span> — '+tm+ecdAlPlan(x.item,x.t-now,isEn)+'</li>';
      }).join('');
      var tip=hasExam?'<div class="ecd-al-tip">'+(isEn?'🪪 Bring your university ID + national ID and arrive early — entry closes 30 minutes after the exam starts.':'🪪 متنساش الـ ID الجامعي + البطاقة وتعالى بدري — الباب بيقفل بعد 30 دقيقة من بداية الامتحان.')+'</div>':'';
      html+='<div class="ecd-al'+(g.diff<=1?' hot':'')+'"><div class="t">'+head+'</div><ul>'+lis+'</ul>'+tip+'</div>';
    });
    ecdBadge(total);
    if(!box) return;
    if(html===ecdAlertLast) return;
    ecdAlertLast=html;
    box.innerHTML=html;
  }
  function ecdRender(){
    var box=document.getElementById('ecd-list');
    if(!box) return;
    ecdAlertsRender();
    var isEn=document.documentElement.getAttribute('lang')==='en';
    var labels=isEn?{d:'days',h:'hrs',m:'min',s:'sec'}:{d:'يوم',h:'ساعة',m:'دقيقة',s:'ثانية'};
    var list=ecdLoad();
    if(list.length===0){
      box.innerHTML='<div style="text-align:center;color:var(--text-muted);font-size:12px;padding:14px 0">'+
        (isEn?'Nothing added yet — add your first exam, TMA or quiz and the countdown will start':'مفيش حاجة مضافة لسه — ضيف أول امتحان أو TMA أو كويز وهيبدأ العد التنازلي')+
        '</div>';
      return;
    }
    var html='';
    list.forEach(function(item){
      if(ecdEditing!==null&&item.id===ecdEditing){ html+=ecdEditForm(item,isEn); return; }
      var tKey=ecdType(item);
      var meta=ECD_META[tKey];
      var target=new Date(item.date).getTime();
      var now=Date.now();
      var msToStart=target-now;
      var inner;
      if(msToStart>0){
        // hasn't happened yet — normal countdown
        inner=ecdBoxes(ecdParts(msToStart),labels);
      } else if(meta.hasDoorRule){
        var msSinceStart=-msToStart;
        if(msSinceStart<LATE_LIMIT_MS){
          // exam started but door still open — countdown to door closing
          var msLeftToEnter=LATE_LIMIT_MS-msSinceStart;
          inner='<div class="hl-warn" style="margin-bottom:8px">⚠️ '+(isEn?'The exam has started! You can still enter, but the door closes soon:':'الامتحان بدأ! لسه ممكن تدخل، بس الباب هيقفل بعد:')+'</div>'+
            ecdBoxes(ecdParts(msLeftToEnter),labels);
        } else {
          // more than 30 minutes late — entry forbidden per exam rules
          inner='<div class="hl-red">🚫 '+(isEn?'More than 30 minutes have passed — entry is no longer allowed. You must apply for a Makeup exam.':'فات أكتر من 30 دقيقة على بداية الامتحان — ممنوع تدخل دلوقتي، المفروض تعمل Makeup (1,000 جنيه)')+'</div>';
        }
      } else {
        // TMA / Quiz — no exam-hall door rule, show the actual late-submission rules
        var msSincePassed=-msToStart;
        var info=ecdLateInfo(tKey,msSincePassed,isEn);
        inner='<div class="'+info.cls+'">'+info.icon+' '+info.text+'</div>';
      }
      var dateObj=new Date(item.date);
      var dateStr=dateObj.toLocaleString(isEn?'en-GB':'ar-EG',{weekday:'long',year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'});
      var typeLabel=isEn?meta.en:meta.ar;
      html+='<div class="ec" data-ecd-id="'+item.id+'" style="margin-bottom:9px">'+
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:7px">'+
          '<div class="en">'+meta.icon+' '+item.name.replace(/</g,'&lt;')+' <span style="font-size:10px;font-weight:700;color:var(--text-muted)">('+typeLabel+')</span></div>'+
          '<div style="display:flex;gap:10px;align-items:center">'+
            '<button onclick="ecdGCal('+item.id+')" style="background:none;border:none;color:var(--primary-light);cursor:pointer;font-size:13px;font-weight:700;display:flex;align-items:center;gap:3px" title="'+(isEn?'Add to Google Calendar':'ضيفه على Google Calendar')+'">📅 <span style="font-size:11px" data-ar="ضيفه على Google Calendar" data-en="Add to Google Calendar">ضيفه على Google Calendar</span></button>'+
            '<button onclick="ecdEdit('+item.id+')" style="background:none;border:none;color:var(--primary-light);cursor:pointer;font-size:13px;font-weight:700" title="'+(isEn?'Edit':'تعديل')+'">✏️ <span style="font-size:11px">'+(isEn?'Edit':'تعديل')+'</span></button>'+
            '<button onclick="ecdDelete('+item.id+')" style="background:none;border:none;color:#b91c1c;cursor:pointer;font-size:14px" title="'+(isEn?'Delete':'مسح')+'">🗑️</button>'+
          '</div>'+
        '</div>'+
        '<div class="em" style="direction:rtl;text-align:right;margin-bottom:7px">'+dateStr+'</div>'+
        inner+(msToStart>0?ecdPlanHTML(item,msToStart,isEn):'')+
      '</div>';
    });
    ecdPaint(box,html);
  }
  // ===== Add to Google Calendar =====
  window.ecdGCal=function(id){
    var list=ecdLoad();
    var item=list.find(function(x){ return x.id===id; });
    if(!item) return;
    var tKey=ecdType(item);
    var meta=ECD_META[tKey];
    var start=new Date(item.date);
    var end=new Date(start.getTime()+meta.durMs);
    function toGCal(d){
      return d.getUTCFullYear()+pad(d.getUTCMonth()+1)+pad(d.getUTCDate())+'T'+pad(d.getUTCHours())+pad(d.getUTCMinutes())+pad(d.getUTCSeconds())+'Z';
    }
    function pad(n){ n=''+n; return n.length<2?'0'+n:n; }
    var isEn=document.documentElement.getAttribute('lang')==='en';
    var detailsByType={
      exam: isEn?'Exam reminder added from the Student Guide. Don\'t forget your Student ID + national ID, and arrive early — entry is closed 30 minutes after the exam starts.'
                :'تذكير امتحان اتضاف من دليل الطالب. متنساش الـ ID الجامعي + البطاقة، واحرص تيجي بدري — الباب بيقفل بعد 30 دقيقة من بداية الامتحان.',
      tma:  isEn?'TMA deadline reminder added from the Student Guide. Submit it on the LMS before the deadline.'
                :'تذكير تسليم TMA اتضاف من دليل الطالب. متأخرش — سلّمه على الـ LMS قبل الميعاد.',
      quiz: isEn?'Quiz reminder added from the Student Guide. Make sure you attempt it before it closes.'
                :'تذكير كويز اتضاف من دليل الطالب. خد بالك تحله قبل ما يتقفل.'
    };
    detailsByType.midterm=detailsByType.exam; detailsByType.final=detailsByType.exam;
    detailsByType.other=isEn?'Reminder added from the Student Guide.':'تذكير اتضاف من دليل الطالب.';
    var titleByType={exam:'📝 امتحان: ', tma:'📋 تسليم TMA: ', quiz:'❓ كويز: ', midterm:'🎯 ميدتيرم: ', final:'🏁 فاينال: ', other:'📌 '};
    var url='https://calendar.google.com/calendar/render?action=TEMPLATE'
      +'&text='+encodeURIComponent(titleByType[tKey]+item.name)
      +'&dates='+toGCal(start)+'/'+toGCal(end)
      +'&details='+encodeURIComponent(detailsByType[tKey]);
    window.open(url,'_blank');
  };
  window.ecdRender=ecdRender;
  ecdRender();
  setInterval(ecdRender,1000);
})();

// ---

// laptop track tabs
function showLaptopTrack(id, btn) {
  document.querySelectorAll('.ltrack').forEach(t => t.classList.remove('show'));
  document.querySelectorAll('.ltab').forEach(b => b.classList.remove('active'));
  var el = document.getElementById('lt-' + id);
  if (el) el.classList.add('show');
  if (btn) btn.classList.add('active');
}

// ---

(function(){
  var GH_STEPS=[
    {
      icon:'🆕', title:'إنشاء الأكونت',
      body:''
        +'<ul class="steps">'
        +'<li><span class="sn">1</span>روح على <code>github.com/join</code> واعمل حساب جديد</li>'
        +'<li><span class="sn">2</span>اختار <b>Username</b> بسيط واحترافي — هيفضل معاك في شغلك كله (السيرة الذاتية، المقابلات..)</li>'
        +'<li><span class="sn">3</span>سجّل بإيميلك واعمل تفعيل من الإيميل اللي هيوصلك</li>'
        +'<li><span class="sn">4</span>(مهم) فعّل <b>Two-Factor Authentication</b> من Settings → Password and authentication عشان حماية الحساب</li>'
        +'</ul>'
    },
    {
      icon:'⚙️', title:'تثبيت Git',
      body:''
        +'<ul class="steps">'
        +'<li><span class="sn">1</span>حمّل Git من <code>git-scm.com/downloads</code> وثبته (الإعدادات الافتراضية Next, Next كفاية)</li>'
        +'<li><span class="sn">2</span>افتح Terminal / CMD واكتب <code>git --version</code> للتأكد إنه اتثبت صح</li>'
        +'<li><span class="sn">3</span>عرّف نفسك مرة واحدة بس على الجهاز:<br><code>git config --global user.name "اسمك"</code><br><code>git config --global user.email "ايميل GitHub بتاعك"</code></li>'
        +'</ul>'
    },
    {
      icon:'📁', title:'أول Repository',
      body:''
        +'<ul class="steps">'
        +'<li><span class="sn">1</span>من GitHub: دوس على <b>+</b> فوق يمين → <b>New repository</b></li>'
        +'<li><span class="sn">2</span>اكتب اسم للمشروع، واختار <b>Public</b> أو <b>Private</b></li>'
        +'<li><span class="sn">3</span>حط علامة صح على <b>Add a README file</b> عشان يكون فيه أول ملف جاهز</li>'
        +'<li><span class="sn">4</span>دوس <b>Create repository</b> — مبروك 🎉 عملت أول Repo!</li>'
        +'</ul>'
    },
    {
      icon:'🔌', title:'ربط VS Code',
      body:''
        +'<ul class="steps">'
        +'<li><span class="sn">1</span>افتح VS Code → روح لأيقونة <b>Source Control</b> (شكل الفرع) في الشريط الجانبي</li>'
        +'<li><span class="sn">2</span>دوس <b>Clone Repository</b> وسجّل دخول بحساب GitHub بتاعك لو طلب منك</li>'
        +'<li><span class="sn">3</span>الصق رابط الـ Repo أو اختاره من القائمة، وحدد فولدر على جهازك يتحفظ فيه</li>'
        +'<li><span class="sn">4</span>هيفتحلك المشروع تلقائي جاهز للشغل عليه</li>'
        +'</ul>'
    },
    {
      icon:'💾', title:'أول Commit & Push',
      body:''
        +'<ul class="steps">'
        +'<li><span class="sn">1</span>عدّل أي ملف — هتلاقي رقم ظاهر على أيقونة Source Control يقولك كام ملف اتغير</li>'
        +'<li><span class="sn">2</span>من داخل Source Control: اكتب رسالة قصيرة توصف التعديل ودوس <b>✓ Commit</b></li>'
        +'<li><span class="sn">3</span>دوس <b>Sync Changes</b> (أو من Terminal: <code>git push</code>) عشان ترفع التعديل على GitHub</li>'
        +'<li><span class="sn">4</span>ارجع لصفحة الـ Repo على الموقع وهتلاقي تعديلك ظاهر فعلاً</li>'
        +'</ul>'
    },
    {
      icon:'👥', title:'التعاون مع الفريق',
      body:''
        +'<ul class="steps">'
        +'<li><span class="sn">1</span>كل واحد في الفريق ياخد <b>Clone</b> لنفس الـ Repo</li>'
        +'<li><span class="sn">2</span>كل واحد يشتغل على <b>Branch</b> خاص بيه: <code>git branch اسمك</code> بدل ما يعدل على main مباشرة</li>'
        +'<li><span class="sn">3</span>لما يخلص، يعمل <b>Pull Request (PR)</b> عشان الباقي يراجعوا الكود قبل الدمج</li>'
        +'<li><span class="sn">4</span>بعد الموافقة، يتم <b>Merge</b> الفرع مع main</li>'
        +'</ul>'
        +'<div class="hl-blue" style="margin-top:9px">تفاصيل أكتر عن حل الـ Merge Conflicts في تاب "👥 التيم ووركس" فوق</div>'
    },
    {
      icon:'⬇️', title:'Pull — هات آخر التعديلات',
      body:''
        +'<ul class=\"steps\">'
        +'<li><span class="sn">1</span>قبل ما تبدأ شغل كل مرة: افتح Terminal جوه فولدر المشروع واكتب <code>git pull</code> (أو من VS Code: <b>Sync Changes</b>)</li>'
        +'<li><span class="sn">2</span>ده بيجيب تعديلات زمايلك من GitHub لجهازك، فتشتغل على آخر نسخة وتقلل الـ Conflicts</li>'
        +'<li><span class="sn">3</span>لو الـ Push رفض وكتب <code>failed to push some refs</code> يبقى حد رفع قبلك — اعمل <code>git pull</code> الأول وبعدين <code>git push</code></li>'
        +'</ul>'
    },
    {
      icon:'🌿', title:'أول Branch وPull Request',
      body:''
        +'<ul class=\"steps\">'
        +'<li><span class="sn">1</span>اعمل فرع جديد للميزة: <code>git switch -c feature-login</code> (اسم يوصف الشغل)</li>'
        +'<li><span class="sn">2</span>عدّل واعمل Commit، وارفع الفرع: <code>git push -u origin feature-login</code></li>'
        +'<li><span class="sn">3</span>افتح صفحة الـ Repo على GitHub وهتلاقي زرار <b>Compare &amp; pull request</b> — دوس عليه، واكتب عنوان ووصف قصير لللي عملته، وبعدين <b>Create pull request</b></li>'
        +'<li><span class="sn">4</span>زمايلك يراجعوا، ولما يوافقوا دوس <b>Merge pull request</b></li>'
        +'<li><span class="sn">5</span>بعد الدمج ارجع لـ main وحدّثه: <code>git switch main</code> ثم <code>git pull</code></li>'
        +'</ul>'
    },
    {
      icon:'🚫', title:'.gitignore وحماية الملفات السرية',
      body:''
        +'<ul class=\"steps\">'
        +'<li><span class="sn">1</span>قبل أول Commit اعمل ملف اسمه <code>.gitignore</code> في أول فولدر المشروع، واكتب فيه الفولدرات والملفات اللي مش عايز ترفعها (زي <code>node_modules/</code> و<code>.env</code> و<code>bin/</code> و<code>obj/</code> و<code>__pycache__/</code>)</li>'
        +'<li><span class="sn">2</span>تقدر تاخد قالب جاهز للغتك من <code>github.com/github/gitignore</code></li>'
        +'<li><span class="sn">3</span>متحطش أبداً باسورد أو API Key أو ملف <code>.env</code> جوه الـ Repo</li>'
        +'<li><span class="sn">4</span>لو رفعت سر بالغلط: امسح الملف لا يكفي لأنه فاضل في تاريخ الـ Commits — <b>غيّر أو ألغي المفتاح فوراً</b> من الموقع بتاعه</li>'
        +'</ul>'
        +'<div class=\"hl-warn\" style=\"margin-top:9px\">شوف قسم "حماية ملفاتك السرية" تحت لتفاصيل أكتر</div>'
    },
    {
      icon:'🔑', title:'لو الـ Push طلب باسورد أو رفض الدخول',
      body:''
        +'<ul class=\"steps\">'
        +'<li><span class="sn">1</span>GitHub مبقاش بيقبل باسورد الحساب لعمليات Git من الـ Terminal — ده طبيعي</li>'
        +'<li><span class="sn">2</span>أسهل حل: سجّل دخول من نافذة المتصفح اللي بتفتح، أو من VS Code بحساب GitHub (Git for Windows بييجي معاه Git Credential Manager اللي بيعمل ده)</li>'
        +'<li><span class="sn">3</span>بديل: ثبّت <b>GitHub CLI</b> واكتب <code>gh auth login</code> واتبع الخطوات</li>'
        +'<li><span class="sn">4</span>أو اربط GitHub بـ <b>SSH Key</b> مرة واحدة وماتتسألش تاني — شوف قسم "ربط GitHub بـ SSH" تحت</li>'
        +'</ul>'
    },
    {
      icon:'🌐', title:'انشر موقعك على GitHub Pages',
      body:''
        +'<ul class=\"steps\">'
        +'<li><span class="sn">1</span>تأكد إن في الـ Repo ملف <code>index.html</code> في أول المشروع</li>'
        +'<li><span class="sn">2</span>روح لتاب <b>Settings</b> في الـ Repo ← <b>Pages</b></li>'
        +'<li><span class="sn">3</span>في Source اختار <b>Deploy from a branch</b>، وفي Branch اختار <b>main</b> و<b>/ (root)</b> وبعدين <b>Save</b></li>'
        +'<li><span class="sn">4</span>استنى دقيقة أو اتنين، وهيظهرلك الرابط: <code>https://اسمك.github.io/اسم-الـRepo/</code></li>'
        +'<li><span class="sn">5</span>أي Push جديد على main بيحدّث الموقع تلقائي</li>'
        +'</ul>'
    }
  ];
  window.ghStepCurrent=0;
  function ghStepRenderTrack(){
    var track=document.getElementById('gh-step-track');
    if(!track) return;
    var html='';
    GH_STEPS.forEach(function(s,i){
      var cls=i===ghStepCurrent?'active':(i<ghStepCurrent?'done':'');
      html+='<button onclick="ghStepGo('+i+')" class="gh-step-dot '+cls+'">'+
        '<span class="gh-step-num">'+(i<ghStepCurrent?'✓':(i+1))+'</span>'+
        '<span class="gh-step-lbl">'+s.icon+' '+s.title+'</span>'+
      '</button>';
    });
    track.innerHTML=html;
  }
  function ghStepRenderContent(){
    var c=document.getElementById('gh-step-content');
    if(!c) return;
    var s=GH_STEPS[ghStepCurrent];
    c.innerHTML='<div class="hl-blue" style="margin-bottom:10px">خطوة '+(ghStepCurrent+1)+' من '+GH_STEPS.length+': <b>'+s.icon+' '+s.title+'</b></div>'+s.body;
    document.getElementById('gh-step-prev').disabled=(ghStepCurrent===0);
    var nextBtn=document.getElementById('gh-step-next');
    if(ghStepCurrent===GH_STEPS.length-1){
      nextBtn.textContent='🎉 خلصت الأساسيات!';
      nextBtn.disabled=true;
    } else {
      nextBtn.textContent='التالي ⬅';
      nextBtn.disabled=false;
    }
  }
  window.ghStepGo=function(i){
    if(i<0||i>=GH_STEPS.length) return;
    ghStepCurrent=i;
    ghStepRenderTrack();
    ghStepRenderContent();
  };
  ghStepRenderTrack();
  ghStepRenderContent();
})();

// ---

function mctab(tab) {
  var tabs = ['iti','webdev','dotnet','data','devops','cyber','flutter','other','accounting'];
  tabs.forEach(function(t) {
    var el = document.getElementById('mc-'+t);
    var btn = document.getElementById('mc-btn-'+t);
    if (el) el.style.display = (t === tab) ? 'grid' : 'none';
    if (btn) {
      btn.style.background = (t === tab) ? 'var(--primary)' : 'var(--bg-card)';
      btn.style.color = (t === tab) ? '#fff' : 'var(--text)';
      btn.style.border = (t === tab) ? 'none' : '1.5px solid var(--border-light)';
    }
  });
}

// ---

function mstab(tab) {
  ['links','sheets','series'].forEach(function(t) {
    var el = document.getElementById('ms-'+t);
    var btn = document.getElementById('ms-btn-'+t);
    if (el) el.style.display = (t === tab) ? 'grid' : 'none';
    if (btn) {
      btn.style.background = (t === tab) ? 'var(--primary)' : 'var(--bg-card)';
      btn.style.color = (t === tab) ? '#fff' : 'var(--text)';
      btn.style.border = (t === tab) ? 'none' : '1.5px solid var(--border-light)';
    }
  });
}

// ---

function toggleCex(id) {
  var acc = document.getElementById(id);
  var body = acc.querySelector('.cex-acc-body');
  var isOpen = acc.classList.contains('open');
  acc.classList.toggle('open', !isOpen);
  body.classList.toggle('open', !isOpen);
}

// ---

function epTab(id,b){document.querySelectorAll('#eng-practice-it .ep-pane').forEach(p=>p.classList.toggle('show',p.id==='ep-'+id));document.querySelectorAll('#eng-practice-it .ep-tabs .gtab').forEach(x=>x.classList.toggle('active',x===b));if(id==='vocab')epRender();}
var EP_CAT='all';
var EP_DATA=[
['Programming','variable','متغير — مكان بيخزّن قيمة','Store the user name in a variable.'],
['Programming','function','دالة — كتلة كود تتنفذ عند استدعائها','This function returns the largest number.'],
['Programming','loop','حلقة تكرار','Use a loop to print every item.'],
['Programming','array','مصفوفة','An array stores multiple values.'],
['Programming','parameter / argument','مُعامل / قيمة بتتبعت للدالة','Pass an argument to the function.'],
['Programming','class / object','كلاس / كائن','Create an object from the class.'],
['Programming','inheritance','وراثة بين الكلاسات','Dog inherits from Animal.'],
['Programming','exception','استثناء (خطأ وقت التشغيل)','The program throws an exception.'],
['Programming','bug / debug','عيب في الكود / تصحيحه','I debugged the code and fixed the bug.'],
['Programming','algorithm','خوارزمية — خطوات حل مشكلة','Choose an efficient algorithm.'],
['Programming','recursion','دالة بتنادي نفسها','Recursion needs a base case.'],
['Programming','refactor','إعادة تنظيم الكود من غير تغيير سلوكه','I refactored the code to make it cleaner.'],
['Git & Workflow','commit','حفظ تغييرات في Git مع رسالة','Write a clear commit message.'],
['Git & Workflow','branch','فرع منفصل للتطوير','Create a new branch for this feature.'],
['Git & Workflow','merge','دمج فرع مع فرع','Merge your branch into main.'],
['Git & Workflow','pull request (PR)','طلب دمج تغييراتك للمراجعة','I opened a PR for review.'],
['Git & Workflow','code review','مراجعة الكود من زميل','He left a comment during code review.'],
['Git & Workflow','repository (repo)','مستودع المشروع','Clone the repo to your machine.'],
['Git & Workflow','deploy','نشر التطبيق على سيرفر','We deploy every Friday.'],
['Git & Workflow','rollback','الرجوع لنسخة سابقة','We rolled back the release.'],
['Git & Workflow','dependency','مكتبة/حزمة المشروع معتمد عليها','Update the project dependencies.'],
['Git & Workflow','CI/CD','تشغيل الاختبارات والنشر تلقائيًا','The CI pipeline runs all tests.'],
['Databases','query','استعلام على البيانات','Write a query to get all users.'],
['Databases','primary key','مفتاح فريد لكل صف','The id is the primary key.'],
['Databases','join','ربط جدولين','Use a join to combine the tables.'],
['Databases','index','فهرس لتسريع البحث','Add an index to speed up queries.'],
['Databases','schema','هيكل قاعدة البيانات','Design the database schema first.'],
['Databases','backup','نسخة احتياطية','Take a backup before the migration.'],
['Networking & Security','protocol','بروتوكول — قواعد الاتصال','HTTP is a protocol.'],
['Networking & Security','bandwidth / latency','سعة النقل / زمن التأخير','High latency makes the app slow.'],
['Networking & Security','firewall','جدار حماية','The firewall blocks suspicious traffic.'],
['Networking & Security','encryption','تشفير','Passwords must be encrypted.'],
['Networking & Security','authentication','التحقق من هوية المستخدم','Authentication verifies who you are.'],
['Networking & Security','authorization','تحديد صلاحيات المستخدم','Authorization decides what you can access.'],
['Networking & Security','vulnerability','ثغرة أمنية','We found a critical vulnerability.'],
['Networking & Security','patch','تحديث لإصلاح ثغرة/عيب','Install the security patch.'],
['Agile & Work','sprint','فترة عمل قصيرة (1–4 أسابيع)','We plan the work for each sprint.'],
['Agile & Work','backlog','قائمة المهام المطلوبة','Add the task to the backlog.'],
['Agile & Work','stand-up','اجتماع يومي قصير','We have a stand-up every morning.'],
['Agile & Work','requirement','متطلب','Gather the requirements first.'],
['Agile & Work','stakeholder','صاحب مصلحة في المشروع','Update the stakeholders weekly.'],
['Agile & Work','deadline','موعد التسليم','The deadline is next Thursday.'],
['Agile & Work','blocker','عائق بيوقف الشغل','I have a blocker on this task.'],
['Agile & Work','scalable','قابل للتوسع','Design a scalable system.']
];
function epRender(){var q=(document.getElementById('ep-search')||{value:''}).value.toLowerCase().trim();var cats=['all'].concat(Array.from(new Set(EP_DATA.map(function(r){return r[0]}))));var ce=document.getElementById('ep-cats');if(ce){ce.innerHTML=cats.map(function(c){return '<button class="gtab '+(c===EP_CAT?'active':'')+'" onclick="EP_CAT=\''+c+'\';epRender()">'+(c==='all'?'🌐 الكل':c)+'</button>'}).join('');}
 var rows=EP_DATA.filter(function(r){return (EP_CAT==='all'||r[0]===EP_CAT)&&(!q||(r[1]+r[2]+r[3]).toLowerCase().indexOf(q)>-1)});
 var b=document.getElementById('ep-body');if(b)b.innerHTML=rows.map(function(r){return '<tr><td class="en">'+r[1]+'</td><td>'+r[2]+'</td><td class="ex">'+r[3]+'</td></tr>'}).join('')||'<tr><td colspan="3">مفيش نتائج</td></tr>';}
epRender();

// ---

// ===== NAV =====
const TITLES={
  home:'الرئيسية',gpa:'حاسبة GPA',
  grades:'الدرجات والنتائج',
  placement:'Placement Test',
  exams:'قواعد الامتحانات',
  'after-grad':'بعد التخرج',
  certificates:'الشهادات',
  devtools:'أدوات المطور',aitools:'AI Tools',contact:'التواصل',
  email:'الإيميل الجامعي',github:'GitHub — الدليل الشامل',linkedin:'لينكد إن — الدليل الشامل',majors:'التخصصات',
  trackfinder:'اختبار اختيار التخصص',
  project:'مشروع التخرج',resources:'مصادر تعليمية',
  laptop:'دليل اللابتوب',
  dr_mostafa_saad:'كورسات  ',
  youtube_channels:'قنوات يوتيوب مهمة',
  trainings:'منح وتدريب — ITI/DEPI/NTI',
  dr_mostafa_saad:'كورسات ',
  courses_extra:'كورسات ومنصات تعليمية',
  english:'تعلم الإنجليزي',
  problemsolving:'Problem Solving — تحدي نفسك',
  wheel:'عجلة الحظ — ذاكر مادتك',
  devtools_pro:'أدوات المطور والاختبار',
  misc_dev_tools:'أدوات متفرقة مفيدة',
  technical_foundations:'Technical Foundations — ابنِ الأساس'
};
const TITLES_EN={
  home:'Home',gpa:'GPA Calculator',
  grades:'Grades & Results',
  placement:'Placement Test',
  exams:'Exam Rules',
  'after-grad':'After Graduation',
  certificates:'Certificates',
  devtools:'Dev Tools',aitools:'AI Tools',contact:'Contact',
  email:'University Email',github:'GitHub Guide',linkedin:'LinkedIn Guide',majors:'Majors & Programs',
  trackfinder:'Track Finder Quiz',
  project:'Graduation Project',resources:'Learning Resources',
  laptop:'Laptop Guide',
  dr_mostafa_saad:'Dr. Mostafa Saad Courses',
  youtube_channels:'Useful YouTube Channels',
  trainings:'Grants & Training — ITI/DEPI/NTI',
  dr_mostafa_saad:'Dr. Mostafa Saad Courses',
  courses_extra:'Courses & Learning Platforms',
  english:'Learn English',
  problemsolving:'Problem Solving Practice',
  wheel:'Study Wheel',
  devtools_pro:'Dev Tools & Testing',
  misc_dev_tools:'Misc Useful Tools',
  technical_foundations:'Technical Foundations'
};

let currentLang='ar';
let currentDark=false;

function openEng(id){
  ['eng-1','eng-2','eng-3','eng-4','eng-5','eng-6'].forEach(x=>{
    const el=document.getElementById(x);
    if(el) el.style.display = (x===id) ? 'block' : 'none';
  });
  const target=document.getElementById(id);
  if(target) target.scrollIntoView({behavior:'smooth',block:'start'});
}
function toggleAcc(btn){
  const body=btn.nextElementSibling;
  if(!body||!body.classList.contains('acc-body'))return;
  const isOpen=body.classList.contains('open');
  const card=btn.closest('.card');
  card.querySelectorAll('.acc-body').forEach(b=>b.classList.remove('open'));
  card.querySelectorAll('.acc-btn').forEach(b=>b.classList.remove('active'));
  if(!isOpen){body.classList.add('open');btn.classList.add('active');}
}
function toggleCardCollapse(btn){
  const body=btn.nextElementSibling;
  if(!body||!body.classList.contains('cc-body'))return;
  const open=body.classList.toggle('open');
  btn.classList.toggle('active',open);
  btn.setAttribute('aria-expanded',open?'true':'false');
}
function toggleNavSection(labelEl){
  const sec=labelEl.closest('.nav-section');
  if(!sec) return;
  sec.classList.toggle('collapsed');
  persistNavCollapsed();
}
function persistNavCollapsed(){
  const collapsed=[];
  document.querySelectorAll('.nav-section').forEach(s=>{
    if(s.classList.contains('collapsed')) collapsed.push(s.getAttribute('data-sec'));
  });
  safeLSSet('aou_nav_collapsed', JSON.stringify(collapsed));
}
function restoreNavCollapsed(){
  const raw=safeLSGet('aou_nav_collapsed');
  if(!raw) return;
  try{
    const collapsed=JSON.parse(raw);
    document.querySelectorAll('.nav-section').forEach(s=>{
      const key=s.getAttribute('data-sec');
      if(collapsed.includes(key)) s.classList.add('collapsed'); else s.classList.remove('collapsed');
    });
  }catch(e){}
}
function show(id){
  document.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
  const sec=document.getElementById('sec-'+id);
  if(sec){
    sec.classList.add('active');
    // re-trigger animation each time
    sec.style.animation='none';
    sec.offsetHeight; // reflow
    sec.style.animation='';
  }
  document.querySelectorAll('.nav-btn').forEach(b=>{
    if(b.getAttribute('onclick')&&b.getAttribute('onclick').includes("'"+id+"'")){
      b.classList.add('active');
      // button pop effect
      b.classList.remove('nav-click');
      b.offsetHeight;
      b.classList.add('nav-click');
      b.addEventListener('animationend',()=>b.classList.remove('nav-click'),{once:true});
      // auto-expand the sidebar section this item lives in
      const parentSec=b.closest('.nav-section');
      if(parentSec) parentSec.classList.remove('collapsed');
      persistNavCollapsed();
    }
  });
  // animated page title
  const titleEl=document.getElementById('page-title');
  const t=currentLang==='ar'?(TITLES[id]||''):(TITLES_EN[id]||'');
  titleEl.classList.remove('title-anim');
  titleEl.offsetHeight;
  titleEl.textContent=t;
  titleEl.classList.add('title-anim');
  titleEl.addEventListener('animationend',()=>titleEl.classList.remove('title-anim'),{once:true});
  window.scrollTo(0,0);
  // Always close sidebar on mobile after nav
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('show');
  // Re-init widgets if needed
  if(id==='gpa' && document.getElementById('gp-ml') && document.getElementById('gp-ml').children.length===0) gpInit();
  if(id==='trackfinder' && document.getElementById('tf-quiz-area') && document.getElementById('tf-quiz-area').children.length===0) tfInit();
}

function toggleSidebar(){
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebar-overlay').classList.toggle('show');
}

function toggleDark(){
  currentDark=!currentDark;
  document.documentElement.setAttribute('data-theme',currentDark?'dark':'light');
  document.getElementById('dark-btn').textContent=currentDark?'☀️ Light':'🌙 Dark';
  safeLSSet('aou_dark',currentDark?'1':'0');
}

function toggleLang(){
  currentLang=currentLang==='ar'?'en':'ar';
  document.documentElement.setAttribute('lang',currentLang);
  document.documentElement.setAttribute('dir',currentLang==='ar'?'rtl':'ltr');
  document.getElementById('lang-btn').textContent=currentLang==='ar'?'🌐 EN':'🌐 AR';
  // update nav labels
  document.querySelectorAll('[data-ar]').forEach(el=>{
    el.textContent=currentLang==='ar'?el.getAttribute('data-ar'):el.getAttribute('data-en');
  });
  // update page title
  const activeBtn=document.querySelector('.nav-btn.active');
  if(activeBtn){
    const onclick=activeBtn.getAttribute('onclick')||'';
    const m=onclick.match(/'(\w+)'/);
    if(m){
      const t=currentLang==='ar'?(TITLES[m[1]]||''):(TITLES_EN[m[1]]||'');
      document.getElementById('page-title').textContent=t;
    }
  }
  safeLSSet('aou_lang',currentLang);
}

// ===== SAFE LOCALSTORAGE HELPERS =====
// localStorage can throw a SecurityError in some contexts (e.g. opening the
// file directly via file://, sandboxed iframes, private/incognito browsing).
// If that throw happens unguarded, it stops the ENTIRE script from running —
// which is why every accordion/section below used to render empty.
// These helpers swallow that error so the rest of the page always works.
function safeLSGet(key){
  try{ return localStorage.getItem(key); }catch(e){ return null; }
}
function safeLSSet(key,val){
  try{ localStorage.setItem(key,val); }catch(e){ /* ignore — storage unavailable */ }
}

// init from localStorage (safe)
(function(){
  try{
    const d=safeLSGet('aou_dark');
    const l=safeLSGet('aou_lang');
    if(d==='1'){currentDark=true;document.documentElement.setAttribute('data-theme','dark');document.getElementById('dark-btn').textContent='☀️ Light';}
    if(l==='en'){currentLang='en';document.documentElement.setAttribute('lang','en');document.documentElement.setAttribute('dir','ltr');document.getElementById('lang-btn').textContent='🌐 AR';document.querySelectorAll('[data-ar]').forEach(el=>{el.textContent=el.getAttribute('data-en');});}
  }catch(e){ /* never let this block the rest of the page from initializing */ }
})();

// ===== SITE-WIDE SEARCH =====
// Simple, forgiving search: normalizes Arabic (strips diacritics, unifies
// alef/ya/hamza forms) so "امتحانات"/"إمتحانات"/"امتحانأت" all match the same
// way, then does plain substring matching (title match + occurrence count) —
// no heavy fuzzy-matching library, just something that finds the closest
// section/card for whatever the person typed.
(function(){
  let SEARCH_INDEX=null;
  function normalizeText(s){
    return (s||'').toString().toLowerCase()
      .replace(/[\u064B-\u0652\u0670\u0640]/g,'')      // Arabic diacritics + tatweel
      .replace(/[إأآا]/g,'ا')
      .replace(/ى/g,'ي').replace(/ئ/g,'ي')
      .replace(/ؤ/g,'و')
      .replace(/ة/g,'ه')
      .replace(/[^\p{L}\p{N}\s]/gu,' ')                 // strip punctuation
      .replace(/\s+/g,' ').trim();
  }
  function ssEsc(s){ return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function buildSearchIndex(){
    const idx=[];
    document.querySelectorAll('.section[id^="sec-"]').forEach(function(sec){
      const id=sec.id.replace(/^sec-/,'');
      const title=(currentLang==='ar'?(TITLES[id]||id):(TITLES_EN[id]||id));
      const cards=[];
      sec.querySelectorAll('.card').forEach(function(card){
        const t=(card.innerText||card.textContent||'').replace(/\s+/g,' ').trim();
        if(t) cards.push({el:card, text:t, norm:normalizeText(t)});
      });
      const wholeText=(sec.innerText||sec.textContent||'').replace(/\s+/g,' ').trim();
      idx.push({id:id, title:title, norm:normalizeText(title+' '+wholeText), cards:cards});
    });
    SEARCH_INDEX=idx;
  }
  window.siteSearchInvalidate=function(){ SEARCH_INDEX=null; }; // called on language toggle

  function bestSnippet(text,norm,q){
    const pos=norm.indexOf(q);
    if(pos===-1) return '';
    const start=Math.max(0,pos-30);
    const end=Math.min(text.length,pos+q.length+55);
    return (start>0?'…':'')+text.slice(start,end)+(end<text.length?'…':'');
  }
  function highlight(snippet,rawQuery){
    if(!snippet||!rawQuery) return ssEsc(snippet);
    // best-effort literal highlight of the raw query inside the raw (unnormalized) snippet
    try{
      const re=new RegExp('('+rawQuery.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','ig');
      return ssEsc(snippet).replace(re,'<mark>$1</mark>');
    }catch(e){ return ssEsc(snippet); }
  }

  function runSearch(rawQuery){
    const box=document.getElementById('site-search-results');
    const clearBtn=document.getElementById('site-search-clear');
    if(clearBtn) clearBtn.style.display=rawQuery?'block':'none';
    const q=normalizeText(rawQuery);
    if(!q||q.length<2){ box.style.display='none'; box.innerHTML=''; return; }
    if(!SEARCH_INDEX) buildSearchIndex();
    const isEn=currentLang==='en';
    const results=[];
    SEARCH_INDEX.forEach(function(entry){
      const normTitle=normalizeText(entry.title);
      let score=0;
      if(normTitle===q) score+=100;
      else if(normTitle.indexOf(q)===0) score+=60;
      else if(normTitle.indexOf(q)!==-1) score+=40;
      let pos=-1, count=0;
      while((pos=entry.norm.indexOf(q,pos+1))!==-1){ count++; if(count>25) break; }
      score+=count*3;
      if(score<=0) return;
      let bestCard=null;
      for(let i=0;i<entry.cards.length;i++){
        if(entry.cards[i].norm.indexOf(q)!==-1){ bestCard=entry.cards[i]; break; }
      }
      const snippetText=bestCard?bestCard.text:'';
      const snippetNorm=bestCard?bestCard.norm:'';
      const snippet=bestCard?bestSnippet(snippetText,snippetNorm,q):'';
      results.push({id:entry.id, title:entry.title, score:score, snippet:snippet, card:bestCard});
    });
    results.sort(function(a,b){ return b.score-a.score; });
    const top=results.slice(0,8);
    window._siteSearchResults=top;
    if(top.length===0){
      box.innerHTML='<div style="padding:14px;text-align:center;color:var(--text-muted);font-size:12px">'+
        (isEn?'We searched everywhere... even under the bed, nothing 🕵️':'دورنا في كل حتة... حتى تحت السرير، مفيش 🕵️')+'</div>';
      box.style.display='block';
      return;
    }
    box.innerHTML=top.map(function(r,i){
      return '<button type="button" class="site-search-item" data-idx="'+i+'">'+
        '<div class="ssi-title">'+ssEsc(r.title)+'</div>'+
        (r.snippet?'<div class="ssi-snippet">'+highlight(r.snippet,rawQuery)+'</div>':'')+
      '</button>';
    }).join('');
    box.style.display='block';
  }

  let debounceTimer=null;
  document.addEventListener('DOMContentLoaded',function(){
    const input=document.getElementById('site-search-input');
    const box=document.getElementById('site-search-results');
    if(!input||!box) return;
    input.addEventListener('input',function(){
      clearTimeout(debounceTimer);
      const val=input.value;
      debounceTimer=setTimeout(function(){ runSearch(val); },150);
    });
    input.addEventListener('keydown',function(e){
      if(e.key==='Escape'){ input.value=''; box.style.display='none'; box.innerHTML=''; input.blur(); }
    });
    input.addEventListener('focus',function(){ if(input.value) runSearch(input.value); });
    document.addEventListener('click',function(e){
      if(!e.target.closest('#site-search-bar')){ box.style.display='none'; }
    });
    box.addEventListener('click',function(e){
      const btn=e.target.closest('.site-search-item');
      if(!btn) return;
      const idx=parseInt(btn.getAttribute('data-idx'),10);
      const r=(window._siteSearchResults||[])[idx];
      if(!r) return;
      show(r.id);
      input.value='';
      box.style.display='none';
      box.innerHTML='';
      document.getElementById('site-search-clear').style.display='none';
      if(r.card&&r.card.el){
        setTimeout(function(){
          r.card.el.scrollIntoView({behavior:'smooth',block:'center'});
          r.card.el.classList.add('site-search-flash');
          setTimeout(function(){ r.card.el.classList.remove('site-search-flash'); },1800);
        },80);
      }
    });
    // keep the search bar pinned directly under the topbar, whatever its height is
    function positionSearchBar(){
      const tb=document.getElementById('topbar');
      const sb=document.getElementById('site-search-bar');
      if(tb&&sb) sb.style.top=tb.offsetHeight+'px';
    }
    positionSearchBar();
    window.addEventListener('resize',positionSearchBar);
  });
  window.siteSearchClear=function(){
    const input=document.getElementById('site-search-input');
    const box=document.getElementById('site-search-results');
    const clearBtn=document.getElementById('site-search-clear');
    if(input) input.value='';
    if(box){ box.style.display='none'; box.innerHTML=''; }
    if(clearBtn) clearBtn.style.display='none';
    if(input) input.focus();
  };
})();

// ===== GPA =====










// ===== SCHEDULER =====
let schedLevel=4,schedSpec='cs';







// ===== GPA WIDGET =====






















// ===== GITHUB TABS =====
function showGHTab(id,el){
  document.querySelectorAll('.gh-tab').forEach(t=>t.style.display='none');
  document.getElementById('gh-'+id).style.display='block';
  document.querySelectorAll('#github-tabs .gtab').forEach(b=>b.classList.remove('active'));
  if(el)el.classList.add('active');
}

// ===== MAJORS DATA =====
const MAJORS_DATA={
  cs:{
    name:'Computer Science (CS)',
    icon:'💻',
    desc:'علوم الحاسب — البرمجة والخوارزميات وأنظمة التشغيل وهندسة البرمجيات',
    skills:'Java, Python, Algorithms, OS, Software Engineering, AI, Databases',
    jobs:'Software Developer, Backend Engineer, AI Engineer, System Analyst', 
    note:'أشمل تخصص في الكلية — مناسب لمحبي البرمجة العميقة والأنظمة',
    more:'مناسب ليك لو بتحب تفهم "إزاي الحاجة شغالة من جوه" مش بس تستخدمها — يعني حابب المنطق والخوارزميات مش بس التصميم. أوسع تخصص من ناحية الفرص لأنه بيغطي Software, AI, Data, Systems مع بعض، فلو لسه مش متأكد بالظبط عايز تتخصص في إيه بعدين، CS بيسيبلك الباب مفتوح. الصعوبة الرئيسية: مواد الرياضيات والخوارزميات (زي M269) بتحتاج مذاكرة مستمرة مش مذاكرة ليلة الامتحان.',
    videos:[
      {t:'ابدأ ازاي في البرمجة',u:'https://youtu.be/vE5kvB2AUcQ?si=AcntIfmgdghpbXKm'},
      {t:'البرمجة والفلوس',u:'https://youtu.be/kRJF-yX5kfo?si=LPEgpy8i3J5KEbA9'},
      {t:'Backend — ابدأ ازاي',u:'https://youtu.be/a2IEsMM6jc0?si=wOlERmN9n3Rp_JRK'},
      {t:'أخطاء المبرمجين - الزيرو',u:'https://youtu.be/d1W5gK9sX6E?si=I9RYN2Z3qtxrzYGj'},
      {t:'خارطة أبو هدهود',u:'https://youtube.com/playlist?list=PL3X--QIIK-OGwRuUuCGnZowsYzj3DxfdF'},
      {t:'Full Stack — ابدأ',u:'https://youtu.be/f30HSN4XGHM?si=8ZBXSRq_NE8jQDWz'},
      {t:'Freelancer — ازاي تبدأ',u:'https://youtu.be/Lv844-dpG_8?si=S3q5m2DKaaRolJAb'},
      {t:'محمد مشرف - ابدأ ازاي',u:'https://youtu.be/4oRQS2-WaoQ?si=sZZMj9c_9WNKamd6'},
      {t:'Remote Work',u:'https://youtu.be/hVPYTKcOGgU?si=cxMVUufFiJh6UYZ0'},
      {t:'n8n — الأتمتة',u:'https://youtu.be/pyBhUe-5jpE?si=oa1oLXoX0u_iPsQO'},
    ]
  },
  ai:{
    name:'Artificial Intelligence (AI)',
    icon:'🧠',
    desc:'الذكاء الاصطناعي — التعلم الآلي وتحليل البيانات والإحصاء التطبيقي',
    skills:'Python, ML, Data Science, Statistics, Neural Networks, NLP',
    jobs:'AI Engineer, Data Scientist, ML Engineer, Research Engineer', 
    note:'محتاج أساس رياضيات قوي — مستقبله ضخم جداً في سوق العمل',
    more:'مناسب ليك لو عندك ميول رياضية حقيقية (إحصاء، جبر خطي) ومستعد تصرف وقت في الرياضيات قبل ما توصل للجزء "الممتع" من عمل الموديلات. الفرق بينه وبين CS إن AI بيركز على التعلم الآلي وتحليل البيانات كمسار أساسي مش كمادة واحدة جنب حاجات تانية. ملاحظة مهمة: مواد AI فيها رسوم إضافية بسبب الاشتراك في Coursera، فحطها في حسابك قبل ما تختار.',
    videos:[
      {t:'AI — ابدأ ازاي',u:'https://youtu.be/50NvGI46AuE?si=jOMO2OL5nGCVbZ6h'},
      {t:'Data Science — ابدأ',u:'https://youtu.be/vxTlAcsyHgg?si=wPsD-mYW51UZ7Sc8'},
      {t:'Data Engineering',u:'https://youtu.be/9zd2SkSWv8A?si=DgvO3YD5UzKNd2St'},
      {t:'تخصص AI — اختار',u:'https://youtu.be/fhh4K7iIlZ0?si=tuNHlzWQTa55OwVB'},
      {t:'خارطة أبو هدهود',u:'https://youtube.com/playlist?list=PL3X--QIIK-OHLbFN0WVem0Y-GJsyWG6ZF'},
    ]
  },
  cyber:{
    name:'Cyber Security (CYS)',
    icon:'🔐',
    desc:'الأمن السيبراني — حماية الشبكات والأنظمة واكتشاف الثغرات',
    skills:'CCNA, Networking, Pentesting, Cryptography, Linux, Security Tools',
    jobs:'Security Analyst, Penetration Tester, SOC Analyst, Network Security', 
    note:'مطلوب جداً — مهارات عملية أهم من الشهادة في هذا المجال',
    more:'مناسب ليك لو بتحب الشبكات والتفكير "زي الهاكر" — تدور على الثغرة قبل ما حد يستغلها. النظري وحده مش كفاية هنا خالص؛ لازم تتمرن عملي (زي TryHackMe أو HackTheBox) جنب المذاكرة عشان تبني مهارة حقيقية تقدر توريها في مقابلة شغل. شهادات زي CCNA أو Security+ بتضيفلك كتير فوق الشهادة الجامعية.',
    videos:[
      {t:'ابدأ في Cyber Security',u:'https://youtu.be/oCaK_xflDCY?si=QM65APUA2v0H0QVj'},
      {t:'Cyber Security — خارطة',u:'https://youtu.be/6e3pzWXg-hE?si=Uv0hftlOA1k8pjTb'},
    ]
  },
  ds:{
    name:'Data Science (DS)',
    icon:'📈',
    desc:'علم البيانات — تحليل وتصور البيانات واتخاذ القرار',
    skills:'Python, R, SQL, Statistics, Visualization, Big Data, Tableau',
    jobs:'Data Analyst, Data Scientist, Business Intelligence, Data Engineer', 
    note:'الشركات بتعتبر الداتا دهب — فرص عمل كتيرة في مصر والخليج',
    more:'مناسب ليك لو بتحب الأرقام والإحصاء بس مش لازم تكون بنفس عمق رياضيات AI — التركيز هنا على استخراج معنى من البيانات وعرضها بشكل يفهمه صاحب القرار، مش بناء نماذج تعلم آلة معقدة. مهارة الـ SQL والتصور البياني (Visualization) هي اللي بتفرق فعلياً في سوق الشغل أكتر من أي حاجة تانية.',
    videos:[
      {t:'Data Science — ابدأ',u:'https://youtu.be/vxTlAcsyHgg?si=wPsD-mYW51UZ7Sc8'},
      {t:'Data Engineering',u:'https://youtu.be/9zd2SkSWv8A?si=DgvO3YD5UzKNd2St'},
      {t:'Data Engineering 2',u:'https://youtu.be/Ls_4W8-PAKg?si=8rhM6mgVmmTbgLae'},
    ]
  },
  wd:{
    name:'Web Development (WD)',
    icon:'🌐',
    desc:'تطوير الويب — المواقع والتطبيقات وواجهات المستخدم',
    skills:'HTML/CSS/JS, React, Node.js, PHP, Databases, APIs, UX/UI',
    jobs:'Frontend Developer, Full Stack Developer, Web Designer, UI/UX', 
    note:'أسرع طريق لسوق العمل — Freelance متاح من الكلية',
    more:'مناسب ليك لو عايز نتيجة ملموسة بسرعة — بتشوف اللي بتعمله شغال قدامك على المتصفح فوراً، وده بيحافظ على الحماس. من أسهل التخصصات إنك تشتغل فيه Freelance وانت لسه بتذاكر لأن سوق الشغل بيقيّمك بالمشاريع اللي عملتها (Portfolio) مش بس بالشهادة. عيبه إنه سوق مزدحم جداً، فلازم تتميز بمشروع حقيقي مش بس تمارين الكورسات.',
    videos:[
      {t:'Frontend — ابدأ',u:'https://youtu.be/0UGkikHf1Yw?si=KuwbbrE3O7WrgBMj'},
      {t:'Full Stack — ابدأ',u:'https://youtu.be/f30HSN4XGHM?si=8ZBXSRq_NE8jQDWz'},
      {t:'UI/UX — ابدأ ازاي',u:'https://youtu.be/P_xZC9RTBmc?si=KfN80-7EirAt8LGh'},
      {t:'WordPress',u:'https://youtu.be/owLOpJRYoYA?si=qXbSfoEmzEJ_PmKx'},
      {t:'Flutter — Mobile',u:'https://youtu.be/ECxI-IOcgFo?si=iWYPMCHdyBP1OD1T'},
      {t:'Mobile App Dev',u:'https://youtu.be/RpvIF1glr-8?si=w9DsnKLTXSOEVYeI'},
    ]
  },

  // ===== BUSINESS FACULTY =====
  accounting:{
    name:'Accounting (محاسبة)',
    icon:'📊',
    desc:'المحاسبة هي لغة الأعمال — بتتعلم تسجيل وتحليل وتقرير المعاملات المالية للشركات والمؤسسات.',
    skills:'Financial Accounting, Cost Accounting, Auditing, Tax, Excel, ERP, IFRS',
    jobs:'محاسب مالي, مدقق حسابات (Auditor), محاسب تكاليف, مستشار ضريبي, CFO', 
    note:'من أكثر التخصصات طلباً في سوق العمل — شهادات CPA وCMA تفتح أبواب كتيرة',
    more:'مناسب ليك لو بتحب الدقة والترتيب وحل مسائل منطقية بالأرقام. تخصص مستقر جداً — كل شركة محتاجة محاسب بصرف النظر عن حالة السوق، وده بيديك أمان وظيفي مش موجود في كل المجالات. الطريق الاحترافي الكامل بيحتاج شهادة زي CMA أو CPA بعد التخرج، فلو ناوي تكمل في المجال ده جد، ابدأ تقرأ عنها من دلوقتي.',
    videos:[
      {t:'كورس مبادئ المحاسبة المالية كامل',u:'https://youtu.be/IQyRSzI0Bvs'},
      {t:'حلقة 1 من كورس المحاسبة',u:'https://youtu.be/gZjxtJW2pas'},
      {t:'أفضل 7 قنوات يوتيوب للمحاسبة',u:'https://youtu.be/9OrigJMgsw0'},
    ]
  },
  marketing:{
    name:'Marketing (تسويق)',
    icon:'📣',
    desc:'التسويق هو فهم احتياجات العملاء وإيصال المنتج أو الخدمة إليهم بالطريقة الصحيحة — من البحث للإعلان للمبيعات.',
    skills:'Digital Marketing, Social Media, SEO, Google Ads, Branding, Market Research, Content Strategy',
    jobs:'Marketing Manager, Digital Marketer, Brand Manager, Social Media Manager, Growth Hacker', 
    note:'الديجيتال ماركتينج فرصة ضخمة — Freelance متاح من السنة الأولى',
    more:'مناسب ليك لو بتحب فهم سيكولوجية الناس وليه بيشتروا حاجة معينة، وعندك جانب إبداعي في نفس الوقت. الميزة الكبرى إنك تقدر تبدأ تطبق عملي بسرعة — تدير صفحة سوشيال ميديا حقيقية أو حملة إعلانية صغيرة وانت لسه بتذاكر، وده بيبني بورتفوليو أقوى من أي شهادة. لازم تتابع أدوات جديدة باستمرار لأن المجال بيتغير بسرعة.',
    videos:[
      {t:'تعلم التسويق الالكتروني في ساعة',u:'https://youtu.be/4ricNvHHL5o'},
      {t:'إزاي تتعلم تسويق رقمي وتبدأ',u:'https://youtu.be/GFifm_fvkRk'},
      {t:'دورة التسويق الالكتروني من الصفر',u:'https://youtu.be/PxmfMS7xt2w'},
    ]
  },
  finance:{
    name:'Finance (مالية)',
    icon:'💹',
    desc:'التمويل هو دراسة كيفية إدارة الأموال — الاستثمار وتقييم الشركات وأسواق المال والتخطيط المالي.',
    skills:'Financial Analysis, Investment, Valuation, Excel, Bloomberg, Risk Management, Corporate Finance',
    jobs:'Financial Analyst, Investment Banker, Portfolio Manager, Risk Analyst, Treasury Manager', 
    note:'تخصص مميز للراغبين في البنوك والبورصة والاستثمار — CFA من أقوى الشهادات',
    more:'مناسب ليك لو بتحب تحليل الأرقام واتخاذ قرارات مبنية على بيانات (مش بس تسجيلها زي المحاسبة). قريب من المحاسبة في الأساسيات لكن بيركز أكتر على القرار المستقبلي — استثمار فين، وتقييم شركة إزاي — بدل تسجيل اللي حصل بالفعل. لو هدفك تشتغل في بنك استثمار أو بورصة، شهادة CFA بعد التخرج هي المعيار العالمي في المجال ده.',
    videos:[
      {t:'أساسيات إدارة الأعمال للمبتدئين',u:'https://youtu.be/60-eoH3xqRY'},
      {t:'تعلم أساسيات ادارة الاعمال في ساعة',u:'https://youtu.be/ic0jzhbmEBg'},
      {t:'مقدمة في التحليل المالي',u:'https://youtu.be/TPL5VWiOH0E'},
      {t:'CFA — إزاي تبدأ',u:'https://youtu.be/4Z3yp4uYZ7M'},
    ]
  },
  business:{
    name:'Business Administration (إدارة أعمال)',
    icon:'💼',
    desc:'إدارة الأعمال تجمع كل وظائف المنظمة — التخطيط والتنظيم والقيادة والرقابة — لتحقيق أهداف الشركة.',
    skills:'Management, Strategy, Operations, Business Analysis, Leadership, Decision Making, Project Management',
    jobs:'Business Analyst, Operations Manager, General Manager, Entrepreneur, Consultant', 
    note:'أشمل تخصص في الكلية — مناسب للراغبين في ريادة الأعمال أو الإدارة العامة',
    more:'مناسب ليك لو مش عايز تتخصص "ضيق" في حاجة واحدة، وعايز تفهم صورة الشركة كلها — تسويق، مالية، عمليات، وناس مع بعض. تخصص عام بطبعه، وده ميزة (مرونة في اختيار الوظيفة) وعيب في نفس الوقت (مش هتكون خبير عميق في حاجة واحدة زي زميلك في المحاسبة مثلاً). مناسب جداً لو هدفك النهائي إنك تفتح مشروعك الخاص يوماً ما.',
    videos:[
      {t:'أساسيات إدارة الأعمال للمبتدئين',u:'https://youtu.be/60-eoH3xqRY'},
      {t:'تعلم أساسيات ادارة الاعمال في ساعة',u:'https://youtu.be/ic0jzhbmEBg'},
      {t:'مين الاحسن: إدارة الأعمال أم HR؟',u:'https://youtu.be/wWkQ1-GfpAo'},
    ]
  },
  hr:{
    name:'Human Resources (موارد بشرية)',
    icon:'🧑‍💼',
    desc:'الموارد البشرية هي إدارة العنصر البشري في الشركة — من التوظيف والتدريب لتقييم الأداء والاحتفاظ بالمواهب.',
    skills:'Recruitment, Performance Management, Training & Development, Labor Law, HRIS, Compensation',
    jobs:'HR Specialist, Talent Acquisition, HR Manager, Training Coordinator, Organizational Development', 
    note:'كل شركة محتاجة HR — شهادات SHRM وPHR بتفرق كتير في السوق',
    more:'مناسب ليك لو بتحب التعامل مع الناس وحل مشاكلهم أكتر من حبك للأرقام أو الكود. الشغل مش بس "توظيف" — فيه جانب قانوني (قانون العمل) وجانب نفسي (تقييم أداء وتحفيز) لازم تتقنهم الاتنين. تخصص مستقر جداً لأن أي شركة عندها موظفين محتاجة HR، بس الترقي فيه غالباً بياخد وقت وخبرة أطول من مجالات تقنية زي الويب مثلاً.',
    videos:[
      {t:'طبيعة عمل الموارد البشرية وكيف تنجح',u:'https://youtu.be/64edbcS4e7g'},
      {t:'مجال إدارة الموارد البشرية وأهدافها',u:'https://youtu.be/B8gRT_krojM'},
      {t:'مين الاحسن: إدارة الأعمال أم HR؟',u:'https://youtu.be/wWkQ1-GfpAo'},
    ]
  },
  mis:{
    name:'Management Information Systems (MIS)',
    icon:'🖥️',
    desc:'نظم المعلومات الإدارية هي حلقة الوصل بين الأعمال والتكنولوجيا — تصميم الأنظمة التي تساعد الشركات على اتخاذ قراراتها.',
    skills:'Database Management, ERP, Business Analysis, SQL, Systems Design, IT Project Management',
    jobs:'Business Analyst, Systems Analyst, IT Manager, ERP Consultant, Data Analyst', 
    note:'تخصص نادر ومطلوب — بتجمع بين الأعمال والتكنولوجيا وده بيفرقك في سوق العمل',
    more:'مناسب ليك لو مش عايز تكون مبرمج بحت لكن كمان مش عايز تبعد خالص عن التكنولوجيا — MIS هو الجسر بين الاتنين، بتفهم احتياج الشركة وتترجمه لنظام تقني يخدمها. ميزته إنه تخصص "نادر" نسبياً في السوق المصري، يعني منافسة أقل من CS أو Business لوحدهم. مناسب جداً لو هدفك تكون Business Analyst أو تدخل مجال استشارات الأنظمة (ERP).',
    videos:[
      {t:'تخصص نظم المعلومات الإدارية MIS',u:'https://youtu.be/MbrdVzbiIvo'},
      {t:'ما هو تخصص ادارة نظم المعلومات؟',u:'https://youtu.be/RDskERqXmzQ'},
      {t:'الفرق بين MIS و BIS',u:'https://youtu.be/LVGTgX08XUU'},
    ]
  },

  // ===== LANGUAGES FACULTY =====
  english:{
    name:'English Literature (أدب إنجليزي)',
    icon:'📖',
    desc:'الأدب الإنجليزي بيدرس الأعمال الأدبية والفكرية في اللغة الإنجليزية — من شكسبير للأدب المعاصر — مع تطوير مهارات الكتابة والنقد والتحليل.',
    skills:'Literary Analysis, Academic Writing, Critical Thinking, Research, English Language Proficiency',
    jobs:'Content Writer, Editor, Teacher, Academic Researcher, PR Specialist, Copywriter', 
    note:'مهارات الكتابة والتحليل الإنجليزي مطلوبة جداً في الشركات الكبيرة والإعلام',
    more:'مناسب ليك لو بتحب القراءة والتحليل النقدي مش بس "اللغة" كأداة تواصل — التخصص ده أدبي/نقدي بطبعه، فيه دراسة نصوص وتحليل عميق، مش دروس محادثة. المهارة اللي بتفرق فعلياً بعد التخرج هي الكتابة الاحترافية (تقارير، محتوى، تحرير)، فحاول تبني بورتفوليو كتابة من وانت لسه بتذاكر.',
    videos:[
      {t:'Arabic-English translation للمبتدئين',u:'https://youtu.be/v8bY3d4QajM'},
      {t:'إزاي تتحسن في الكتابة الأكاديمية بالإنجليزي',u:'https://youtu.be/Z1RGfhpVWtU'},
      {t:'مجال الأدب الإنجليزي وفرص العمل بعد التخرج',u:'https://youtu.be/2sJOuT7-wRY'},
    ]
  },
  translation:{
    name:'Languages & Translation (لغات وترجمة)',
    icon:'🌍',
    desc:'الترجمة هي نقل المعنى بين اللغات بدقة واحترافية — بتتعلم الترجمة التحريرية والفورية ومهارات اللغويات التطبيقية.',
    skills:'Arabic-English Translation, Legal Translation, Technical Translation, Localization, Interpretation',
    jobs:'مترجم محترف, مترجم فوري, Localization Specialist, Technical Translator, محرر لغوي', 
    note:'Freelance الترجمة من أسهل الطرق للدخل الإضافي من الدراسة — منصات Upwork وProZ',
    more:'مناسب ليك لو عندك إتقان قوي فعلاً للغتين مش بس "كويس في إنجليزي" — الترجمة الاحترافية بتحتاج دقة عالية جداً، غلطة صغيرة ممكن تغير المعنى كله في ترجمة قانونية أو طبية مثلاً. من أسهل التخصصات إنك تكسب منها فلوس فعلية وانت لسه بتذاكر عن طريق مواقع الفريلانس، بس السوق فيه منافسة كبيرة فلازم تتخصص في مجال معين (قانوني، طبي، تقني) عشان تتميز.',
    videos:[
      {t:'الربح من الترجمة Freelance',u:'https://youtu.be/BwJCnYR-L10'},
      {t:'أرباح خيالية من الترجمة Freelance',u:'https://youtu.be/hAej4F1MTxs'},
      {t:'اشتغل مترجم فريلانسر واكسب بالدولار',u:'https://youtu.be/ATUdGf2IYBM'},
    ]
  },

  // ===== GRAPHIC DESIGN =====
  graphic:{
    name:'Graphic Design & Multimedia (تصميم جرافيكي)',
    icon:'🎨',
    desc:'تصميم الجرافيك هو فن التواصل البصري — بتتعلم تصميم الهويات البصرية والإعلانات والوسائط الرقمية والمطبوعات بأدوات احترافية.',
    skills:'Adobe Photoshop, Illustrator, InDesign, After Effects, Figma, Branding, UI/UX, Motion Graphics',
    jobs:'Graphic Designer, UI/UX Designer, Art Director, Motion Designer, Brand Designer, Social Media Designer', 
    note:'من أعلى التخصصات طلباً على Freelance — Behance وDribbble بورتفوليو أهم من الشهادة',
    more:'مناسب ليك لو عندك عين فنية وحس بصري، وبتحب إنك تشوف نتيجة شغلك جاهزة ومصممة قدامك. من أكتر التخصصات اللي "الشهادة فيها مش المهم" — أصحاب الشغل بيبصوا على Portfolio (Behance/Dribbble) قبل أي حاجة تانية، فابدأ تبني شغل حقيقي من أول سنة بدل ما تستنى التخرج. المنافسة عالية جداً، فمهم تلاقي "ستايل" خاص بيك يميزك.',
    videos:[
      {t:'الطريقة الصحيحة لتعلم الجرافيك 2024',u:'https://youtu.be/AUw0yRzoYM0'},
      {t:'تعلم أساسيات الجرافيك في ساعة',u:'https://youtu.be/120NDS4WrAs'},
      {t:'دورة الفوتوشوب للمبتدئين 2026',u:'https://youtu.be/1NfzmrUyEhQ'},
      {t:'دورة جرافيك ديزين مجانية بالعربي',u:'https://youtu.be/rkoiX53h3Gg'},
    ]
  },

  // ===== MEDIA =====
  pr:{
    name:'Public Relations (علاقات عامة)',
    icon:'📢',
    desc:'العلاقات العامة هي فن إدارة الصورة الذهنية للمؤسسات — التواصل مع الجمهور والإعلام وبناء العلاقات الإيجابية بين الشركة وجميع أطرافها.',
    skills:'Media Relations, Crisis Communication, Press Releases, Event Management, Social Media, Branding',
    jobs:'PR Specialist, Media Officer, Communications Manager, Corporate Affairs, Spokesperson', 
    note:'مجال PR مطلوب في كل شركة كبيرة وحكومة — بيجمع بين الإعلام والتسويق والإدارة',
    more:'مناسب ليك لو بتحب التواصل والإقناع وعندك مهارة إدارة الأزمات (تفكير هادئ تحت ضغط). مختلف عن التسويق إن التركيز هنا على "السمعة" و"الصورة الذهنية" مش على البيع المباشر — يعني شغلك تحافظ على علاقة الشركة بالإعلام والجمهور، خصوصاً وقت الأزمات. مطلوب في القطاع الحكومي والشركات الكبيرة بشكل خاص، وده بيديه استقرار وظيفي جيد.',
    videos:[
      {t:'كل ما يجب أن تعرفه عن PR',u:'https://youtu.be/mgqOjXLye4c'},
      {t:'يعني إيه علاقات عامة؟',u:'https://youtu.be/M5VFUYhO-i8'},
      {t:'What\'s a Career in PR Like?',u:'https://youtu.be/1pIDZJyj1jg'},
    ]
  },
  media:{
    name:'Media & Journalism (إعلام وصحافة)',
    icon:'📺',
    desc:'الإعلام والصحافة بيدرّس فنون الكتابة الصحفية والإذاعة والتلفزيون والإعلام الجديد — بتتعلم تجهيز وتقديم المحتوى الإخباري والبرامج عبر كل الوسائط (مطبوعة، مسموعة، مرئية، ورقمية).',
    skills:'Journalism Writing, Broadcasting, Media Production, Digital Media, Public Speaking, Video & Audio Editing, Social Media Management',
    jobs:'صحفي/مذيع, محرر أخبار, منتج محتوى (Content Creator), مراسل ميداني, مدير صفحات إعلامية, Podcast Producer', 
    note:'تخصص بيفتح أبواب القنوات والصحف ووكالات الأنباء، وكمان شغل Freelance في صناعة المحتوى والبودكاست واسع جداً',
    more:'مناسب ليك لو بتحب الظهور والكلام أو حتى الشغل من وراء الكاميرا (مونتاج، إنتاج). مجال واسع بيغطي صحافة تقليدية وكمان صناعة محتوى حديثة (يوتيوب، بودكاست)، فمش شرط تشتغل "مذيع" بالمعنى الكلاسيكي. مهم تبني حضور فعلي (Channel أو صفحة) وانت لسه بتذاكر عشان يبقى عندك دليل عملي على مهارتك مش بس شهادة.',
    videos:[
      {t:'تخصص الإعلام — كل ما تحتاج معرفته',u:'https://youtu.be/3v6_F2qDfRY'},
      {t:'الفرق بين الصحافة والإعلام والعلاقات العامة',u:'https://youtu.be/M5VFUYhO-i8'},
      {t:'إزاي تبدأ مسار صناعة المحتوى Content Creation',u:'https://youtu.be/4ricNvHHL5o'},
    ]
  },
  education:{
    name:'Education (تربية)',
    icon:'🏫',
    desc:'برامج التربية بتؤهلك لمهنة التدريس وتصميم المناهج — بتتعلم أصول التربية وعلم النفس التربوي وطرق التدريس الحديثة وكيفية إدارة الفصل وتقييم الطلاب. البرنامج تأسس في الجامعة سنة 2018.',
    skills:'Curriculum Design, Classroom Management, Educational Psychology, Teaching Methods, Assessment & Evaluation, E-Learning Tools',
    jobs:'معلم/معلمة, مصمم مناهج (Curriculum Designer), مرشد تربوي, مدرّب (Trainer), أخصائي تطوير تعليمي', 
    note:'تخصص مطلوب في المدارس الدولية ومراكز التدريب — وبيتوسع فرصه مع انتشار التعليم الإلكتروني والـ E-Learning',
    more:'مناسب ليك لو بتحب توصيل المعلومة لحد تاني وعندك صبر في التعامل مع فئات عمرية مختلفة. مش بس "تدريس" — التخصص بيأهلك كمان لتصميم مناهج وتدريب متخصصين (Trainer) في الشركات، وده باب شغل خارج المدارس التقليدية. الطلب عليه بيكبر مع توسع المدارس الدولية والتعليم الإلكتروني، لكن الرواتب في المدارس الحكومية غالباً أقل من مجالات تانية.',
    videos:[
      {t:'تخصص التربية وفرص العمل بعد التخرج',u:'https://youtu.be/64edbcS4e7g'},
      {t:'أساسيات علم النفس التربوي',u:'https://youtu.be/B8gRT_krojM'},
      {t:'إزاي تكون معلم ناجح — مهارات أساسية',u:'https://youtu.be/wWkQ1-GfpAo'},
    ]
  },

};

function showMajorTab(id,el){
  const row0=el?el.parentElement:document.querySelector('#sec-majors .gtab')?.parentElement;
  if(row0) row0.querySelectorAll('.gtab').forEach(b=>b.classList.remove('active'));
  if(el)el.classList.add('active');
  const d=MAJORS_DATA[id];
  if(!d)return;
  const vids=d.videos||[];
  const vidHTML=vids.length?`<div class="card" style="margin-top:10px"><div class="card-title"><span class="ci">🎬</span> فيديوهات تعريفية</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px">${vids.map(v=>`<a href="${v.u}" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid var(--border-light);border-radius:8px;text-decoration:none;color:var(--text);background:var(--primary-pale);font-size:12px;font-weight:600"><span>▶️</span><span>${v.t}</span></a>`).join('')}</div></div>`:'';
  document.getElementById('major-content').innerHTML=`
    <div class="card">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
        <div style="font-size:40px">${d.icon}</div>
        <div><h2 style="font-size:16px;font-weight:900;color:var(--primary-dark)">${d.name}</h2><p style="color:var(--text-muted);font-size:12.5px;margin-top:3px">${d.desc}</p></div>
      </div>
      <div class="g2">
        <div>
          <div class="hl"><b>🛠️ المهارات الأساسية:</b><br>${d.skills}</div>
          <div class="hl-blue"><b>💼 وظائف بعد التخرج:</b><br>${d.jobs}</div>
        </div>
        <div>
          <div class="hl-warn"><b>📋 ملاحظة:</b><br>${d.note}</div>
        </div>
      </div>
      ${d.more?`<div class="hl" style="margin-top:11px"><b>🔎 مين المناسب له التخصص ده؟</b><br>${d.more}</div>`:''}
    </div>${vidHTML}`;
}
// ===== EXTRA TRACKS =====
const EXTRA_TRACKS_DATA={
  is:{
    name:'Information Systems (IS) — نظم المعلومات',
    icon:'🗂️',
    desc:'حلقة الوصل بين إدارة الأعمال والتكنولوجيا — بتتعلم تحليل وتصميم الأنظمة اللي بتساعد المؤسسات تدير بياناتها وتاخد قراراتها، وإزاي التكنولوجيا بتخدم أهداف الشركة مش بس التقنية لوحدها.',
    skills:'System Analysis & Design, Databases, Business Process Modeling, ERP, Project Management, SQL',
    jobs:'Systems Analyst, Business Analyst, IT Consultant, ERP Specialist, Database Administrator', 
    more:'مناسب ليك لو بتحب تفهم "الصورة الكبيرة" لشغل المؤسسة مش بس الكود — يعني هتشتغل على السؤال "إزاي نظام معين يخدم قرار معين للإدارة" مش بس "إزاي أبرمجه". الفرق الأساسي بينه وبين CS إنه أقرب لإدارة الأعمال مطعّمة بتكنولوجيا، مش برمجة عميقة. عيبه إنه مش دايمًا موجود كتخصص مستقل، فلو عايز حاجة قريبة منه فعلياً هتلاقيها في MIS.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%AA%D8%AE%D8%B5%D8%B5%20%D9%86%D8%B8%D9%85%20%D8%A7%D9%84%D9%85%D8%B9%D9%84%D9%88%D9%85%D8%A7%D8%AA%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=IS%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A%20%D9%85%D8%AC%D8%A7%D9%84%20%D9%86%D8%B8%D9%85%20%D8%A7%D9%84%D9%85%D8%B9%D9%84%D9%88%D9%85%D8%A7%D8%AA'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Information%20Systems%20Roadmap'},
    ]
  },
  it:{
    name:'Information Technology (IT) — تكنولوجيا المعلومات',
    icon:'🖧',
    desc:'التركيز على تشغيل وصيانة البنية التحتية التقنية للمؤسسات — الشبكات والسيرفرات والدعم الفني وأمن الأنظمة اليومي، أكتر عملي وأقل نظري من CS.',
    skills:'Networking, System Administration, IT Support, Cloud Basics, Cybersecurity Fundamentals, Windows/Linux',
    jobs:'IT Support Specialist, System Administrator, Network Technician, IT Manager, Help Desk Engineer', 
    more:'مناسب ليك لو عايز تخصص "عملي" من أول يوم — مش هتقعد تكتب كود كتير، هتشتغل أكتر على تشغيل وصيانة الأنظمة (سيرفرات، شبكات، دعم فني) اللي الشركات محتاجاها يومياً بصرف النظر عن حجمها. من أسرع التخصصات دخولاً لسوق العمل لأن الشهادات المهنية (زي CompTIA) بتديك مصداقية سريعة حتى بدون خبرة سنين، بس الترقي فيه للمستويات الأعلى بياخد وقت وخبرة ميدانية.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%AA%D8%AE%D8%B5%D8%B5%20%D8%AA%D9%83%D9%86%D9%88%D9%84%D9%88%D8%AC%D9%8A%D8%A7%20%D8%A7%D9%84%D9%85%D8%B9%D9%84%D9%88%D9%85%D8%A7%D8%AA%20IT%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=IT%20Support%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=CompTIA%20A%2B%20Roadmap'},
    ]
  },
  se:{
    name:'Software Engineering (SE) — هندسة البرمجيات',
    icon:'🏗️',
    desc:'دراسة منهجية لبناء البرمجيات بجودة عالية — من التخطيط والتصميم لحد الاختبار والصيانة، بمعايير هندسية صارمة أكتر من البرمجة العادية.',
    skills:'SDLC, Design Patterns, Testing, Agile/Scrum, Version Control, System Design, Clean Code',
    jobs:'Software Engineer, QA Engineer, Technical Lead, Solutions Architect, Backend/Frontend Engineer', 
    more:'مناسب ليك لو مهتم مش بس إن الكود يشتغل، لكن إزاي يتبني بطريقة منظمة تقدر تتوسع فيها الشركة وتتغير مع الوقت من غير ما "تنهار". بيركز على المنهجية والعمليات (Testing, Design Patterns, Agile) أكتر من CS اللي بيركز على المنطق والخوارزميات نفسها. أقرب حاجة ليه هو CS، وممكن تبني على أساسه بكورسات أو شهادات إضافية في الهندسة البرمجية بعد التخرج.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%AA%D8%AE%D8%B5%D8%B5%20%D9%87%D9%86%D8%AF%D8%B3%D8%A9%20%D8%A7%D9%84%D8%A8%D8%B1%D9%85%D8%AC%D9%8A%D8%A7%D8%AA%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Software%20Engineering%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Software%20Engineer%20Roadmap%202026'},
    ]
  },
  dataeng:{
    name:'Data Engineering — هندسة البيانات',
    icon:'🛠️',
    desc:'بناء الأنظمة والـ Pipelines اللي بتجمع وتنضف وتخزن البيانات بحجم كبير عشان علماء البيانات ومحللين البيانات يقدروا يشتغلوا عليها.',
    skills:'SQL, ETL/ELT, Spark, Airflow, Data Warehousing, Python, Cloud Data Platforms',
    jobs:'Data Engineer, ETL Developer, Big Data Engineer, Analytics Engineer', 
    more:'مناسب ليك لو بتحب الجانب "الهندسي" من البيانات مش التحليل — يعني بناء الأنابيب (Pipelines) اللي بتجيب وتنضف وتخزن بيانات ضخمة، عشان علماء البيانات يقدروا يشتغلوا عليها بسهولة. مختلف عن Data Science إنه أقرب لهندسة الأنظمة من التحليل الإحصائي. طريق شغل ممتاز لو عندك أساس CS أو AI قوي وعايز تتخصص أكتر في البنية التحتية بدل النماذج نفسها.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=Data%20Engineering%20%D8%B4%D8%B1%D8%AD%20%D8%A8%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Data%20Engineer%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Data%20Engineer%20Roadmap%202026'},
    ]
  },
  ce:{
    name:'Computer Engineering (CE) — هندسة الحاسب',
    icon:'🔧',
    desc:'مزيج بين هندسة الكهرباء وعلوم الحاسب — بتصمم الهاردوير ومكونات الأنظمة من المعالجات والدوائر لحد الأنظمة المدمجة والـ Firmware.',
    skills:'Digital Logic, Computer Architecture, Embedded Systems, Circuit Design, C/C++, FPGA',
    jobs:'Hardware Engineer, Embedded Systems Engineer, FPGA Engineer, Firmware Developer', 
    more:'مناسب ليك لو حابب تفهم الحاسب من ناحية "الهاردوير" نفسه مش بس البرمجيات اللي بتشتغل عليه — يعني الدوائر والمعالجات والأنظمة المدمجة. تخصص هندسي بحت أكتر من CS، فمحتاج خلفية رياضيات وفيزياء أقوى. في مصر بيتدرّس غالباً في كليات الهندسة التقليدية (زي هندسة الحاسبات والاتصالات) مش في كليات الحاسبات، فلو التخصص ده شدك جد، فكر في المسار الهندسي.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%AA%D8%AE%D8%B5%D8%B5%20%D9%87%D9%86%D8%AF%D8%B3%D8%A9%20%D8%A7%D9%84%D8%AD%D8%A7%D8%B3%D8%A8%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Computer%20Engineering%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Computer%20Engineering%20vs%20Computer%20Science%20%D8%A7%D9%84%D9%81%D8%B1%D9%82'},
    ]
  },
  bioinfo:{
    name:'Bioinformatics — المعلوماتية الحيوية',
    icon:'🧬',
    desc:'تخصص بيني بين الأحياء والحاسب — استخدام البرمجة وتحليل البيانات لفهم الجينوم والبروتينات والبيانات الطبية الضخمة.',
    skills:'Python/R, Genomics, Statistics, Machine Learning, Biological Databases',
    jobs:'Bioinformatics Scientist, Computational Biologist, Genomics Data Analyst, Research Scientist', 
    more:'مناسب ليك لو عندك ميول لكل من الأحياء والبرمجة مع بعض — بتستخدم أدوات الحاسب (بايثون، إحصاء، تعلم آلة) لتحليل بيانات بيولوجية ضخمة زي الجينوم. مجال نادر جداً في مصر وغالباً بيبدأ كدراسات عليا بعد بكالوريوس في Biology أو CS مش كبكالوريوس مستقل، فالفرص الأساسية ليه في البحث العلمي والصناعات الدوائية أكتر من سوق الشغل التقليدي للبرمجة.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%AA%D8%AE%D8%B5%D8%B5%20%D8%A7%D9%84%D9%85%D8%B9%D9%84%D9%88%D9%85%D8%A7%D8%AA%D9%8A%D8%A9%20%D8%A7%D9%84%D8%AD%D9%8A%D9%88%D9%8A%D8%A9%20Bioinformatics%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Bioinformatics%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Bioinformatics%20for%20beginners%20roadmap'},
    ]
  },
  multimedia:{
    name:'Multimedia — الوسائط المتعددة',
    icon:'🎬',
    desc:'دمج النصوص والصوت والصورة والفيديو والرسوم المتحركة في محتوى رقمي تفاعلي واحد — من الإعلانات لحد المحتوى التعليمي والألعاب.',
    skills:'Video Editing, Animation, Audio Production, Adobe Suite, Interactive Media Design',
    jobs:'Multimedia Designer, Video Editor, Motion Graphics Artist, Content Producer', 
    more:'مناسب ليك لو عندك حس فني وبتحب دمج الصورة والصوت والفيديو مع بعض في محتوى واحد جذاب. أقرب لصناعة المحتوى والإعلام من كونه تخصص برمجي، فمش هتحتاج خلفية كود قوية بقدر ما هتحتاج ذوق بصري ومهارة في أدوات زي Adobe Suite. السوق فيه بيقيّمك بالبورتفوليو (شغل حقيقي تعرضه) أكتر بكتير من الشهادة، فابدأ تنتج محتوى من أول سنة.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%AA%D8%AE%D8%B5%D8%B5%20%D8%A7%D9%84%D9%88%D8%B3%D8%A7%D8%A6%D8%B7%20%D8%A7%D9%84%D9%85%D8%AA%D8%B9%D8%AF%D8%AF%D8%A9%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Motion%20Graphics%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Multimedia%20Design%20Roadmap'},
    ]
  },
  cg:{
    name:'Computer Graphics — الرسوميات',
    icon:'🖌️',
    desc:'الأساس العلمي والرياضي وراء توليد وعرض الصور والرسوم ثلاثية الأبعاد على الحاسب — من الرياضيات لحد محركات العرض والـ Shaders.',
    skills:'Linear Algebra, 3D Modeling, Rendering, OpenGL/DirectX, Shaders, Unity/Unreal',
    jobs:'Graphics Programmer, 3D Artist, Rendering Engineer, VFX Developer', 
    more:'مناسب ليك لو مبهورك سؤال "إزاي الشاشة بترسم عالم ثلاثي الأبعاد كامل 60 مرة في الثانية" — تخصص رياضي جداً (Linear Algebra بالذات أساسي) وأقرب لعلوم الحاسب النظرية من التصميم الفني. مش موجود كبكالوريوس مستقل في مصر غالباً، وبيتعلم عادة كمقرر متقدم جوه CS أو كمسار داخل Game Development، فلو التخصص ده شدك ابدأ من CS وتخصص فيه لاحقاً.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=Computer%20Graphics%20%D8%B4%D8%B1%D8%AD%20%D8%A8%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=3D%20Rendering%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Computer%20Graphics%20Roadmap'},
    ]
  },
  gamedev:{
    name:'Game Development — تطوير الألعاب',
    icon:'🎮',
    desc:'تصميم وبرمجة الألعاب — من الـ Gameplay والفيزياء لحد الرسوميات والصوت وتجربة اللاعب، غالباً بمحركات جاهزة زي Unity وUnreal.',
    skills:'Unity, Unreal Engine, C#/C++, Game Design, Physics Engines, 3D Modeling',
    jobs:'Game Developer, Game Designer, Gameplay Programmer, Level Designer', 
    more:'مناسب ليك لو عندك شغف حقيقي بالألعاب مش بس بتحب تلعبها — التخصص بيجمع بين البرمجة (Gameplay Logic) والفن والتصميم والصوت مع بعض في منتج واحد. غالبية المحترفين في المجال ده في مصر والمنطقة العربية اتعلموا ذاتياً بمحركات جاهزة زي Unity أو Unreal مش من كلية رسمية، فالتعلم الذاتي والمشاريع الشخصية هنا أهم بكتير من أي شهادة أكاديمية.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%AA%D8%B7%D9%88%D9%8A%D8%B1%20%D8%A7%D9%84%D8%A3%D9%84%D8%B9%D8%A7%D8%A8%20Game%20Development%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Unity%20Game%20Dev%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Game%20Developer%20Roadmap%202026'},
    ]
  },
  mobiledev:{
    name:'Mobile Application Development — تطوير تطبيقات الموبايل',
    icon:'📱',
    desc:'بناء التطبيقات اللي بتشتغل على الموبايل — سواء Native لكل نظام (iOS/Android) أو Cross-Platform بأداة واحدة زي Flutter.',
    skills:'Kotlin/Swift, Flutter, React Native, Mobile UI/UX, APIs, App Store Deployment',
    jobs:'Mobile Developer, iOS/Android Developer, Flutter Developer, Mobile UI Engineer', 
    more:'مناسب ليك لو حابب تشوف شغلك شغال على تليفونك الشخصي فوراً — إحساس مختلف عن الويب أو الباك إند. ممكن تتخصص Native (Swift لـ iOS، Kotlin لـ Android) لو عايز أداء وتكامل أعلى مع النظام، أو Cross-Platform (Flutter/React Native) لو عايز تبني لـ iOS وAndroid بكود واحد وتوصل للسوق أسرع. من أسهل المسارات إنك تشتغل فريلانس وانت لسه بتتعلم لأن الطلب على تطبيقات صغيرة ومتوسطة مستمر.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%AA%D8%B7%D9%88%D9%8A%D8%B1%20%D8%AA%D8%B7%D8%A8%D9%8A%D9%82%D8%A7%D8%AA%20%D8%A7%D9%84%D9%85%D9%88%D8%A8%D8%A7%D9%8A%D9%84%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Flutter%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Mobile%20App%20Developer%20Roadmap'},
    ]
  },
  cloud:{
    name:'Cloud Computing — الحوسبة السحابية',
    icon:'☁️',
    desc:'تصميم وإدارة الأنظمة اللي بتشتغل على السحابة (AWS, Azure, GCP) — من الاستضافة لحد الـ Scalability والأمان وتقليل التكلفة.',
    skills:'AWS/Azure/GCP, Docker, Kubernetes, Serverless, Networking, IaC (Terraform)',
    jobs:'Cloud Engineer, Cloud Architect, DevOps Engineer, Site Reliability Engineer', 
    more:'مناسب ليك لو مهتم بـ"إزاي الشركات بتشغل أنظمتها من غير ما تشتري سيرفرات فعلية" — يعني استضافة وإدارة وتأمين الأنظمة على منصات زي AWS وAzure وGCP بدل السيرفرات المحلية. من أعلى المجالات التقنية دخلاً في السوق الآن، والشهادات المعتمدة (زي AWS Solutions Architect) بتفتح فرص عمل عن بعد بالدولار حتى بخبرة محدودة، لكن محتاج أساس قوي في الشبكات ولينكس الأول.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=Cloud%20Computing%20%D8%B4%D8%B1%D8%AD%20%D8%A8%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=AWS%20%D9%84%D9%84%D9%85%D8%A8%D8%AA%D8%AF%D8%A6%D9%8A%D9%86%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Cloud%20Engineer%20Roadmap%202026'},
    ]
  },
  iot:{
    name:'Internet of Things (IoT) — إنترنت الأشياء',
    icon:'📡',
    desc:'ربط الأجهزة الفيزيائية بالإنترنت عشان تجمع بيانات وتتحكم فيها عن بعد — من الحساسات البسيطة لحد المدن الذكية والمصانع.',
    skills:'Embedded C, Microcontrollers (Arduino/Raspberry Pi), Sensors, MQTT, Cloud Integration',
    jobs:'IoT Engineer, Embedded Developer, Smart Systems Engineer, IoT Solutions Architect', 
    more:'مناسب ليك لو حابب تشوف الكود بتاعك بيتحكم في حاجة فيزيائية حقيقية (حساس، موتور، كاميرا) مش بس على شاشة. تخصص بيني بين الهاردوير والسوفت وير، وبيتقاطع كتير مع Embedded Systems. أرخص وأسهل طريقة تجرب فيها التخصص ده قبل ما تلتزم بيه هي إنك تشتري لوحة Arduino أو Raspberry Pi رخيصة وتعمل مشروع بسيط بنفسك.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%A5%D9%86%D8%AA%D8%B1%D9%86%D8%AA%20%D8%A7%D9%84%D8%A3%D8%B4%D9%8A%D8%A7%D8%A1%20IoT%20%D8%B4%D8%B1%D8%AD%20%D8%A8%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Arduino%20%D9%84%D9%84%D9%85%D8%A8%D8%AA%D8%AF%D8%A6%D9%8A%D9%86%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=IoT%20Engineer%20Roadmap'},
    ]
  },
  embedded:{
    name:'Embedded Systems — الأنظمة المدمجة',
    icon:'🔩',
    desc:'برمجة الأنظمة اللي شغالة جوه أجهزة معينة (زي السيارات والأجهزة الطبية والـ IoT) بموارد محدودة جداً من ذاكرة ومعالجة.',
    skills:'C/C++, RTOS, Microcontrollers, Hardware Interfacing, Debugging Tools',
    jobs:'Embedded Software Engineer, Firmware Engineer, Automotive Software Engineer', 
    more:'مناسب ليك لو بتحب البرمجة "القريبة من الهاردوير" — يعني تكتب كود بيتحكم مباشرة في جهاز بموارد محدودة جداً (ذاكرة صغيرة، معالج بطيء نسبياً)، على عكس برمجة تطبيقات الويب اللي عندها موارد شبه لا نهائية. مجال مطلوب جداً في صناعات السيارات والإلكترونيات في مصر (شركات زي Valeo وفاليو مصر من أكبر الموظفين فيه)، ومحتاج صبر على تفاصيل تقنية دقيقة (C/C++، دوائر، Debugging على مستوى منخفض).',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%A7%D9%84%D8%A3%D9%86%D8%B8%D9%85%D8%A9%20%D8%A7%D9%84%D9%85%D8%AF%D9%85%D8%AC%D8%A9%20Embedded%20Systems%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Embedded%20C%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Embedded%20Systems%20Engineer%20Roadmap'},
    ]
  },
  robotics:{
    name:'Robotics — الروبوتات',
    icon:'🤖',
    desc:'تصميم وبرمجة الروبوتات — بتجمع بين الميكانيكا والإلكترونيات والبرمجة والذكاء الاصطناعي عشان الروبوت يتحرك ويتخذ قرارات.',
    skills:'C++/Python, ROS, Control Systems, Computer Vision, Mechanical Design, AI',
    jobs:'Robotics Engineer, Automation Engineer, Control Systems Engineer, Research Engineer', 
    more:'مناسب ليك لو مهتم بأكتر من مجال مع بعض — الميكانيكا (تصميم الجسم)، الإلكترونيات (الحساسات والمحركات)، والبرمجة/AI (اتخاذ القرار والتحكم). من أكتر التخصصات اللي مستحيل تتقنها من الكتاب لوحده — لازم مشاريع عملية وهاكاثونز وتجربة فعلية بروبوت حقيقي أو محاكاة. عادة بيتدرّس كمسار داخل هندسة الميكاترونكس أو الحاسبات في مصر مش كتخصص منفصل.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%AA%D8%AE%D8%B5%D8%B5%20%D8%A7%D9%84%D8%B1%D9%88%D8%A8%D9%88%D8%AA%D8%A7%D8%AA%20Robotics%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=ROS%20Robot%20Operating%20System%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Robotics%20Engineer%20Roadmap'},
    ]
  },
  netzeng:{
    name:'Network Engineering — هندسة الشبكات',
    icon:'🌐',
    desc:'تصميم وإدارة الشبكات اللي بتربط الأجهزة والمؤسسات مع بعض بأمان وكفاءة — من الراوتر البسيط لحد شبكات الشركات الكبيرة.',
    skills:'CCNA/CCNP, Routing & Switching, Network Security, TCP/IP, Firewalls',
    jobs:'Network Engineer, Network Administrator, Network Security Engineer, NOC Engineer', 
    more:'مناسب ليك لو بتحب فهم "إزاي البيانات بتتنقل من جهاز لجهاز" أكتر من كتابة البرمجيات نفسها — راوترات، سويتشات، بروتوكولات، وحماية الشبكة من الاختراق. من التخصصات القليلة اللي شهادة مهنية واحدة (CCNA من Cisco) ممكن تفتحلك باب سوق العمل من غير ما تكون خريج كلية حاسبات أصلاً، فهو مسار عملي جداً مش نظري.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D9%87%D9%86%D8%AF%D8%B3%D8%A9%20%D8%A7%D9%84%D8%B4%D8%A8%D9%83%D8%A7%D8%AA%20Network%20Engineering%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=CCNA%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Network%20Engineer%20Roadmap'},
    ]
  },
  dba:{
    name:'Database Administration — إدارة قواعد البيانات',
    icon:'🗄️',
    desc:'إدارة وتأمين وتحسين أداء قواعد البيانات اللي بتخزن بيانات المؤسسات الحساسة — الـ Backup والاسترجاع والحماية من فقدان البيانات.',
    skills:'SQL, Oracle/MySQL/PostgreSQL, Backup & Recovery, Performance Tuning, Security',
    jobs:'Database Administrator (DBA), Database Developer, Data Architect', 
    more:'مناسب ليك لو بتحب الدقة والتنظيم وحل مشاكل الأداء (زي "ليه الاستعلام ده بياخد وقت طويل؟"). مسؤوليتك الأساسية إنك تحافظ على بيانات الشركة سليمة وسريعة الوصول وآمنة من الفقدان (Backup & Recovery). مش تخصص بداية عادة — غالباً الناس بتدخله بعد ما تشتغل Backend Developer لفترة وتتخصص أكتر في جانب قواعد البيانات.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%A5%D8%AF%D8%A7%D8%B1%D8%A9%20%D9%82%D9%88%D8%A7%D8%B9%D8%AF%20%D8%A7%D9%84%D8%A8%D9%8A%D8%A7%D9%86%D8%A7%D8%AA%20DBA%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=SQL%20%D9%84%D9%84%D9%85%D8%A8%D8%AA%D8%AF%D8%A6%D9%8A%D9%86%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Database%20Administrator%20Roadmap'},
    ]
  },
  bi:{
    name:'Business Intelligence (BI) — ذكاء الأعمال',
    icon:'📊',
    desc:'تحويل بيانات الشركة لتقارير ولوحات معلومات (Dashboards) تساعد الإدارة تاخد قرارات مبنية على أرقام مش تخمين.',
    skills:'Power BI, Tableau, SQL, Data Warehousing, Dashboards, Excel',
    jobs:'BI Analyst, BI Developer, Data Analyst, Reporting Analyst', 
    more:'مناسب ليك لو حابب مجال الداتا بس مش عايز تتعمق في البرمجة أو الرياضيات زي Data Science — شغلك الأساسي إنك تحول أرقام الشركة لتقارير ولوحات معلومات واضحة تساعد الإدارة تاخد قرار. من أسهل تخصصات الداتا دخولاً لأن أدوات زي Power BI وExcel مبنية تكون سهلة الاستخدام من غير خلفية برمجة قوية، فهو مسار كويس لو عايز تدخل مجال الداتا بسرعة نسبياً.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%B0%D9%83%D8%A7%D8%A1%20%D8%A7%D9%84%D8%A3%D8%B9%D9%85%D8%A7%D9%84%20Business%20Intelligence%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Power%20BI%20%D9%84%D9%84%D9%85%D8%A8%D8%AA%D8%AF%D8%A6%D9%8A%D9%86%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=BI%20Analyst%20Roadmap'},
    ]
  },
  devops:{
    name:'DevOps — ديف أوبس',
    icon:'♾️',
    desc:'الجسر بين فريق التطوير وفريق التشغيل — أتمتة النشر والاختبار والمراقبة عشان السوفت وير يوصل بسرعة وثبات من غير أخطاء يدوية.',
    skills:'CI/CD, Docker, Kubernetes, Linux, Git, Monitoring Tools, Cloud Platforms',
    jobs:'DevOps Engineer, Site Reliability Engineer, Platform Engineer, Automation Engineer', 
    more:'مناسب ليك لو مهتم بـ"إزاي نوصل كود الفريق للمستخدم بسرعة وثبات من غير أخطاء يدوية" — أتمتة النشر (Deployment) والاختبار والمراقبة. مش تخصص بداية بطبعه؛ الناس عادة بتدخله بعد ما تشتغل Backend أو Cloud لكام سنة وتتوسع فيه، لكنه من أعلى المجالات التقنية دخلاً في السوق حالياً، فيستاهل الاستثمار فيه بعد ما تبني أساس برمجي قوي.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=DevOps%20%D8%B4%D8%B1%D8%AD%20%D8%A8%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Docker%20%D9%84%D9%84%D9%85%D8%A8%D8%AA%D8%AF%D8%A6%D9%8A%D9%86%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=DevOps%20Engineer%20Roadmap%202026'},
    ]
  },
  ml:{
    name:'Machine Learning — تعلم الآلة',
    icon:'🧮',
    desc:'بناء نماذج رياضية بتتعلم من البيانات وتتنبأ أو تتخذ قرارات من غير ما تبرمج كل حالة يدوي — جوهر الذكاء الاصطناعي الحديث.',
    skills:'Python, Statistics, Scikit-learn, TensorFlow/PyTorch, Linear Algebra, Deep Learning',
    jobs:'Machine Learning Engineer, AI Researcher, Data Scientist, MLOps Engineer', 
    more:'مناسب ليك لو مبهورك إزاي نموذج رياضي يتعلم من بيانات ويتنبأ بحاجة من غير ما حد يبرمجه صراحةً لكل حالة. تخصص محتاج أساس رياضي وإحصائي قوي (Linear Algebra, Statistics) بجانب البرمجة. قريب جداً من تخصص AI، فلو ده اللي شدك، AI هو المسار الرسمي اللي تقدر تسجل فيه وتاخد نفس المهارات تقريباً بشكل أكاديمي معتمد.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=Machine%20Learning%20%D8%B4%D8%B1%D8%AD%20%D8%A8%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Machine%20Learning%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Machine%20Learning%20Roadmap%202026'},
    ]
  },
  blockchain:{
    name:'Blockchain — البلوك تشين',
    icon:'⛓️',
    desc:'تقنية السجلات اللامركزية الموزعة اللي بنيت عليها العملات الرقمية والعقود الذكية — بتضمن إن البيانات ميتغيرش فيها بعد التسجيل.',
    skills:'Solidity, Smart Contracts, Cryptography, Ethereum, Web3, Distributed Systems',
    jobs:'Blockchain Developer, Smart Contract Engineer, Web3 Developer, Crypto Analyst', 
    more:'مناسب ليك لو مهتم بفكرة "بيانات ميتغيرش فيها حد بعد ما تتسجل" من غير جهة مركزية تتحكم فيها — أساس العملات الرقمية والعقود الذكية. مجال مثير تقنياً (Cryptography, Smart Contracts) لكن الطلب عليه في السوق مرتبط بشدة بحركة العملات الرقمية نفسها، فهو أقل استقراراً من مجالات زي Cloud أو DevOps، ومحتاج وعي إنك تدخله بحذر مش كخيار وظيفي وحيد.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=Blockchain%20%D8%B4%D8%B1%D8%AD%20%D8%A8%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Solidity%20Smart%20Contracts%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Blockchain%20Developer%20Roadmap'},
    ]
  },
  digitalforensics:{
    name:'Digital Forensics — الأدلة الجنائية الرقمية',
    icon:'🕵️',
    desc:'استخلاص وتحليل الأدلة الرقمية من الأجهزة والشبكات في الجرائم الإلكترونية والتحقيقات الأمنية — فرع دقيق جداً من الأمن السيبراني.',
    skills:'Forensic Tools (Autopsy, EnCase), Incident Response, Malware Analysis, Legal Procedures',
    jobs:'Digital Forensics Analyst, Incident Responder, Security Investigator, Forensic Consultant', 
    more:'مناسب ليك لو مهتم بجانب "التحقيق" في الأمن السيبراني — يعني بعد ما تحصل جريمة إلكترونية، إزاي تستخرج وتحلل الأدلة الرقمية بطريقة تصمد قانونياً أمام المحكمة. فرع متخصص جداً جوه الـ Cyber Security نفسه، مش تخصص بداية؛ الأفضل تبني أساس قوي في Cyber وبعدين تتعمق في الأدلة الجنائية الرقمية كتخصص فرعي أو دراسات عليا.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=%D8%A7%D9%84%D8%A3%D8%AF%D9%84%D8%A9%20%D8%A7%D9%84%D8%AC%D9%86%D8%A7%D8%A6%D9%8A%D8%A9%20%D8%A7%D9%84%D8%B1%D9%82%D9%85%D9%8A%D8%A9%20Digital%20Forensics%20%D8%B4%D8%B1%D8%AD'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=Incident%20Response%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Digital%20Forensics%20Analyst%20Roadmap'},
    ]
  },
  hci:{
    name:'Human-Computer Interaction (HCI) — التفاعل بين الإنسان والحاسب',
    icon:'🖱️',
    desc:'دراسة إزاي البشر بيتفاعلوا مع الأنظمة الرقمية عشان نصمم واجهات وتجارب استخدام أسهل وأذكى وأقرب لطريقة تفكير الناس.',
    skills:'UX Research, UI Design, Usability Testing, Prototyping (Figma), Cognitive Psychology',
    jobs:'UX Researcher, UX/UI Designer, Interaction Designer, Product Designer', 
    more:'مناسب ليك لو بتحب فهم الناس مش بس التكنولوجيا — ليه مستخدم بيتوه في تطبيق معين، وإزاي تصمم واجهة تحس إنها "طبيعية" في استخدامها. تخصص بيني بين علم النفس المعرفي والتصميم، ومش محتاج خلفية برمجة قوية. من أسرع المجالات التقنية اللي ممكن تتعلمها ذاتياً (كورسات UX/UI + Figma) وتدخل بيها سوق العمل، لأن البورتفوليو (تصاميم حقيقية تعرضها) أهم بكتير من أي شهادة رسمية.',
    videos:[
      {t:'🔍 شرح التخصص',u:'https://www.youtube.com/results?search_query=UX%20UI%20Design%20%D8%B4%D8%B1%D8%AD%20%D8%A8%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A'},
      {t:'🚀 ابدأ إزاي',u:'https://www.youtube.com/results?search_query=UX%20Research%20%D8%A7%D8%A8%D8%AF%D8%A3%20%D8%A7%D8%B2%D8%A7%D9%8A'},
      {t:'🗺️ Roadmap تعلم كامل',u:'https://www.youtube.com/results?search_query=Human%20Computer%20Interaction%20Roadmap'},
    ]
  },
};

function showExtraTrack(id,el){
  const row=el?el.parentElement:document.querySelector('#sec-majors .gtab[onclick*="showExtraTrack"]')?.parentElement;
  if(row) row.querySelectorAll('.gtab').forEach(b=>b.classList.remove('active'));
  if(el)el.classList.add('active');
  const d=EXTRA_TRACKS_DATA[id];
  if(!d)return;
  const vids=d.videos||[];
  const vidHTML=vids.length?`<div class="card" style="margin-top:10px"><div class="card-title"><span class="ci">🎬</span> فيديوهات تعريفية</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px">${vids.map(v=>`<a href="${v.u}" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid var(--border-light);border-radius:8px;text-decoration:none;color:var(--text);background:var(--primary-pale);font-size:12px;font-weight:600"><span>▶️</span><span>${v.t}</span></a>`).join('')}</div></div>`:'';
  document.getElementById('extra-track-content').innerHTML=`
    <div class="card">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
        <div style="font-size:40px">${d.icon}</div>
        <div><h2 style="font-size:16px;font-weight:900;color:var(--primary-dark)">${d.name}</h2><p style="color:var(--text-muted);font-size:12.5px;margin-top:3px">${d.desc}</p></div>
      </div>
      <div class="hl" style="margin-bottom:10px"><b>📖 شرح تفصيلي:</b><br>${d.more||d.desc}</div>
      <div class="g2">
        <div>
          <div class="hl"><b>🛠️ المهارات الأساسية:</b><br>${d.skills}</div>
          <div class="hl-blue"><b>💼 وظائف بعد التخرج:</b><br>${d.jobs}</div>
        </div>
      </div>
    </div>${vidHTML}`;
}
// init extra tracks
setTimeout(()=>{const b=document.querySelector('#sec-majors .gtab[onclick*="showExtraTrack"]');if(b)showExtraTrack('is',b);},100);

// init majors
setTimeout(()=>{const b=document.querySelector('#sec-majors .gtab');if(b)showMajorTab('cs',b);},100);
setTimeout(()=>{if(typeof clPopulateTrackSelect==='function')clPopulateTrackSelect();},100);
setTimeout(()=>{if(typeof cvPopulateTrackSelect==='function')cvPopulateTrackSelect();},100);

// ===== TRACK FINDER QUIZ =====
let tfCurrent=0;
let tfScores={};
let tfHistory=[];

function tfInit(){
  tfCurrent=0;
  tfScores={};
  tfHistory=[];
  Object.keys(MAJORS_DATA).forEach(k=>tfScores[k]=0);
  tfRenderQuestion();
}

function tfRenderQuestion(){
  const area=document.getElementById('tf-quiz-area');
  if(!area)return;
  const total=TF_QUESTIONS.length;
  const qd=TF_QUESTIONS[tfCurrent];
  const pct=Math.round((tfCurrent/total)*100);
  const colClass=qd.opts.length>8?'':'';
  area.innerHTML=`
    <div class="tf-progress-outer"><div class="tf-progress-inner" style="width:${pct}%"></div></div>
    <div class="tf-progress-lbl">سؤال ${tfCurrent+1} من ${total}</div>
    <div class="tf-qtitle">${qd.q}</div>
    <div class="tf-options ${colClass}">
      ${qd.opts.map((o,i)=>`<button class="tf-opt" onclick="tfAnswer(${i})">${o.l}</button>`).join('')}
    </div>
    <div class="tf-nav">
      <button class="tf-back-btn" onclick="tfBack()" ${tfCurrent===0?'disabled':''}>⬅️ رجوع</button>
      <span></span>
    </div>
  `;
}

function tfAnswer(optIndex){
  const qd=TF_QUESTIONS[tfCurrent];
  const chosen=qd.opts[optIndex].p||{};
  tfHistory.push(chosen);
  Object.keys(chosen).forEach(k=>{tfScores[k]=(tfScores[k]||0)+chosen[k];});
  tfCurrent++;
  if(tfCurrent>=TF_QUESTIONS.length){tfRenderResults();}
  else{tfRenderQuestion();}
}

function tfBack(){
  if(tfCurrent===0)return;
  tfCurrent--;
  const prev=tfHistory.pop();
  if(prev){Object.keys(prev).forEach(k=>{tfScores[k]=(tfScores[k]||0)-prev[k];});}
  tfRenderQuestion();
}

function tfGoToMajor(id){
  show('majors');
  setTimeout(()=>{
    const btn=document.querySelector(`#sec-majors .gtab[onclick*="'${id}'"]`);
    if(btn)showMajorTab(id,btn);
  },50);
}

const TF_FACULTY={
  cs:'كلية الحاسبات',ai:'كلية الحاسبات',cyber:'كلية الحاسبات',ds:'كلية الحاسبات',wd:'كلية الحاسبات',
  accounting:'كلية إدارة الأعمال',finance:'كلية إدارة الأعمال',business:'كلية إدارة الأعمال',hr:'كلية إدارة الأعمال',mis:'كلية إدارة الأعمال',marketing:'كلية إدارة الأعمال',
  english:'كلية اللغات والترجمة',translation:'كلية اللغات والترجمة',
  graphic:'كلية الفنون والتصميم',
  pr:'كلية الإعلام',media:'كلية الإعلام',
  education:'كلية التربية'
};

function tfCopyResult(text){
  const done=()=>{
    const btn=document.getElementById('tf-copy-btn');
    if(btn){const old=btn.textContent;btn.textContent='✅ اتنسخت!';setTimeout(()=>{btn.textContent=old;},1600);}
  };
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done).catch(()=>{tfFallbackCopy(text,done);});
  } else {
    tfFallbackCopy(text,done);
  }
}
function tfFallbackCopy(text,cb){
  try{
    const ta=document.createElement('textarea');
    ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();document.execCommand('copy');
    document.body.removeChild(ta);
    if(cb)cb();
  }catch(e){}
}

// ===== CV / RESUME GENERATOR (ATS-friendly real layout) =====
const CV_LEVEL_LABELS={
  en:{basic:'Basic',intermediate:'Intermediate',advanced:'Advanced',fluent:'Fluent / Native'},
  ar:{basic:'أساسي',intermediate:'متوسط',advanced:'متقدم',fluent:'ممتاز (شبه اللغة الأم)'}
};
const CV_LABELS={
  en:{summary:'PROFESSIONAL SUMMARY',about:'ABOUT ME',education:'EDUCATION',skills:'TECHNICAL SKILLS',
      projects:'PROJECTS',experience:'WORK EXPERIENCE',courses:'COURSES',training:'TRAINING',volunteer:'LEADERSHIP & VOLUNTEER EXPERIENCE',coursework:'Relevant Coursework:',tech:'Tech Stack:',degree:"Bachelor's Degree in ",
      certs:'CERTIFICATIONS',languages:'LANGUAGES',university:'',
      expected:'Expected Graduation:',graduated:'Graduated:',arabic:'Arabic',english:'English',native:'Native',
      additional:'ADDITIONAL INFORMATION',awards:'ACHIEVEMENTS',certLine:'Certifications:',
      langLine:'Languages:',skillsLine:'Technical Skills:',contact:'CONTACT',references:'REFERENCES',
      refAvailable:'Available Upon Request',publications:'PUBLICATIONS & RESEARCH',role:'Role:'},
  ar:{summary:'الملخص المهني',about:'نبذة عني',education:'التعليم',skills:'المهارات',
      projects:'المشاريع',experience:'الخبرة العملية',courses:'الكورسات',training:'التدريب',volunteer:'القيادة والعمل التطوعي',coursework:'المواد الدراسية ذات الصلة:',tech:'التقنيات المستخدمة:',degree:'بكالوريوس ',
      certs:'الشهادات',languages:'اللغات',university:'',
      expected:'تاريخ التخرج المتوقع:',graduated:'تاريخ التخرج:',arabic:'العربية',english:'الإنجليزية',native:'اللغة الأم',
      additional:'معلومات إضافية',awards:'الإنجازات',certLine:'الشهادات:',
      langLine:'اللغات:',skillsLine:'المهارات التقنية:',contact:'التواصل',references:'المراجع',
      refAvailable:'متاحة عند الطلب',publications:'الأبحاث والمنشورات',role:'الدور:'}
};

let cvProjectsData=[{kind:'project',title:'',org:'',dates:'',desc:'',tech:'',github:'',demo:''}];
let cvTemplate='t11';
let cvFont='auto';
let cvColor='#000000';
let cvColorSet=false,cvAlign='auto',cvSpace='auto',cvDiv='auto';
let cvSizeDelta=0;
const CV_FONT_STACKS={arial:"Arial,'Arimo',Helvetica,sans-serif",times:"'Times New Roman','Tinos',Times,serif",calibri:"Calibri,'Carlito',Candara,Arial,sans-serif",georgia:"Georgia,'Times New Roman',serif",garamond:"Garamond,'EB Garamond',Georgia,serif",cambria:"Cambria,'Caladea',Georgia,serif",cairo:"'Cairo',Tahoma,Arial,sans-serif"};
const CV_BASE_FS={t11:11.5,t12:11.5,t13:11.5,t14:11.5,t15:10.5,t16:11,t17:11,t18:11.5,t19:11.5,t20:12,t21:11.5,t22:11.5,t23:11.5,t24:11.5,t25:11.5,t26:11.5,t27:11,t28:11,t29:11,t30:11.5,t31:11.5,t32:11.5,t33:11.5,t34:11.5,t35:10.5,t36:11.5};
const CV_TEMPLATES={t11:'كلاسيك ATS',t12:'عصري',t13:'مينيمال',t14:'تنفيذي',t15:'مضغوط',t16:'شريط جانبي',t17:'Software Engineer',t18:'Student / Entry-Level',t19:'Experienced',t20:'Academic / Technical',t1:'أزرق هادئ',t2:'عمودين فاتح',t3:'روابط + مشاريع',t4:'داكن بسيط',t5:'وسطي بخطوط',t6:'شرائط زرقاء',t7:'مدمج',t8:'سيريف أنيق',t9:'عمودين كحلي',t10:'روابط + شيبس',t21:'بلوك كحلي',t22:'أنيق وسطي',t23:'لمسة لون',t24:'خط زمني',t25:'عناوين مظللة',t26:'هيدر مقسوم',t30:'عريض عصري',t27:'شريط جانبي فاتح',t28:'شريط جانبي داكن',t29:'بانر + عمودين',t31:'Modern Teal',t32:'Minimal Serif',t33:'Bold Header',t34:'Soft Slate',t35:'Compact Executive',t36:'Timeline Lite'};
let cvLastData=null;
let cvPhotoDataUrl='';



let cvIcons=false;
const CV_ICONS={
  phone:'<path d="M6.6 10.8a15.1 15.1 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57a1 1 0 01-.25 1z"/>',
  email:'<path d="M20 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V6a2 2 0 00-2-2zm0 4.2l-8 5-8-5V6l8 5 8-5z"/>',
  location:'<path d="M12 2a7 7 0 00-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1114.5 9 2.5 2.5 0 0112 11.5z"/>',
  linkedin:'<path d="M4.98 3.5a2.5 2.5 0 11-.01 5 2.5 2.5 0 01.01-5zM3 9.5h4V21H3zM9.5 9.5h3.8v1.6h.06c.53-1 1.84-2 3.8-2 4.06 0 4.8 2.67 4.8 6.14V21h-4v-5.07c0-1.2-.02-2.76-1.68-2.76-1.68 0-1.94 1.32-1.94 2.67V21h-4z"/>',
  github:'<path d="M12 .5a11.5 11.5 0 00-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a10.9 10.9 0 015.78 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.81 1.18 1.83 1.18 3.09 0 4.42-2.7 5.4-5.27 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0012 .5z"/>',
  web:'<path d="M12 2a10 10 0 100 20 10 10 0 000-20zm6.9 9h-3a15.7 15.7 0 00-1.2-5.2A8 8 0 0118.9 11zM12 4c.9 1.2 1.7 3.2 2 7h-4c.3-3.8 1.1-5.8 2-7zM4.1 13h3a15.7 15.7 0 001.2 5.2A8 8 0 014.1 13zm3-2h-3a8 8 0 014.2-5.2A15.7 15.7 0 007.1 11zM12 20c-.9-1.2-1.7-3.2-2-7h4c-.3 3.8-1.1 5.8-2 7zm2.7-1.8A15.7 15.7 0 0015.9 13h3a8 8 0 01-4.2 5.2z"/>'
};
function cvContactHTML(d){
  const line=(arr)=>`<div style="margin-top:2px">${arr}</div>`;
  if(!cvIcons||!d.contactItems||!d.contactItems.length)return d.contactLines.map(l=>line(l.map(cvLinkifyPart).join(' &nbsp;|&nbsp; '))).join('');
  const ic=it=>`<span style="display:inline-flex;align-items:center;gap:4px;margin:0 7px;white-space:nowrap"><svg viewBox="0 0 24 24" width="1.05em" height="1.05em" fill="var(--cv-accent,#000)" aria-hidden="true" style="flex:none">${CV_ICONS[it.t]||''}</svg><span>${cvLinkifyPart(it.v)}</span></span>`;
  const l1=d.contactItems.filter(i=>['location','phone','email'].includes(i.t)).map(ic).join('');
  const l2=d.contactItems.filter(i=>!['location','phone','email'].includes(i.t)).map(ic).join('');
  return (l1?line(l1):'')+(l2?line(l2):'');
}
function cvContactStack(d){
  const useIc=cvIcons&&d.contactItems&&d.contactItems.length;
  const rows=useIc?d.contactItems:d.contactParts.map(v=>({t:'',v}));
  return rows.map(it=>`<div class="cv-cs-row">${useIc&&it.t&&CV_ICONS[it.t]?`<svg viewBox="0 0 24 24" aria-hidden="true">${CV_ICONS[it.t]}</svg>`:''}<span><bdi>${cvLinkifyPart(it.v)}</bdi></span></div>`).join('');
}
function cvToggleIcons(btn){
  cvIcons=!cvIcons;
  if(btn){btn.classList.toggle('active',cvIcons);btn.textContent=cvIcons?'✅ أيقونات التواصل شغالة':'➕ أيقونات التواصل (لوجوهات)';}
  if(cvLastData)document.getElementById('cv-preview').innerHTML=cvBuildHTML(cvLastData,cvTemplate);
}

function cvSelectColor(c,btn){
  if(!/^#[0-9a-fA-F]{6}$/.test(c))return;
  cvColor=c;cvColorSet=true;
  document.querySelectorAll('#cv-color-row .cv-tpl-swatch').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  const ci=document.getElementById('cv-color-custom');if(ci&&ci.value!==c)ci.value=c;
  if(cvLastData)document.getElementById('cv-preview').innerHTML=cvBuildHTML(cvLastData,cvTemplate);
  if(typeof cvSaveDraft==='function')cvSaveDraft();
}

function cvResetColor(btn){
  cvColorSet=false;
  document.querySelectorAll('#cv-color-row .cv-tpl-swatch').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  if(cvLastData)document.getElementById('cv-preview').innerHTML=cvBuildHTML(cvLastData,cvTemplate);
  if(typeof cvSaveDraft==='function')cvSaveDraft();
}
function cvSetOpt(kind,val,btn){
  if(kind==='Align')cvAlign=val;else if(kind==='Space')cvSpace=val;else if(kind==='Div')cvDiv=val;
  if(btn&&btn.parentElement)btn.parentElement.querySelectorAll('.cv-tpl-swatch').forEach(b=>b.classList.toggle('active',b===btn));
  if(cvLastData)document.getElementById('cv-preview').innerHTML=cvBuildHTML(cvLastData,cvTemplate);
  if(typeof cvSaveDraft==='function')cvSaveDraft();
}
function cvSyncCtlUI(){
  const m={'cv-align-row':cvAlign,'cv-space-row':cvSpace,'cv-div-row':cvDiv};
  Object.keys(m).forEach(id=>document.querySelectorAll('#'+id+' .cv-tpl-swatch').forEach(b=>b.classList.toggle('active',b.dataset.v===m[id])));
  document.querySelectorAll('#cv-color-row .cv-color-sw').forEach(b=>b.classList.toggle('active',cvColorSet&&(b.dataset.color||'').toLowerCase()===String(cvColor).toLowerCase()));
  const a=document.getElementById('cv-color-auto');if(a)a.classList.toggle('active',!cvColorSet);
}

function cvEsc(s){
  return (s==null?'':String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

// Normalizes a user-typed certificate link into a safe absolute http(s) URL.
// Returns '' if there's nothing usable (never allows javascript: or other schemes).
function cvSafeUrl(u){
  u=(u||'').trim();
  if(!u)return '';
  if(!/^https?:\/\//i.test(u))u='https://'+u;
  return u;
}

// Renders a single certificate as plain text, or as a clickable link when it has a URL.
function cvCertLine(c){
  return c.url ? `<a href="${cvEsc(c.url)}" target="_blank" rel="noopener noreferrer">${cvEsc(c.name)}</a>` : cvEsc(c.name);
}

// Returns an English-only display label for a major/track name, stripping any
// trailing "— Arabic text" or "(Arabic text)" parts. Used only for the CV/Cover
// Letter track dropdowns; does not affect the full major data used elsewhere.
function trackEnglishLabel(name){
  let s=String(name||'').split(/\s*—\s*/)[0].trim();
  s=s.replace(/\s*\([^)]*[\u0600-\u06FF][^)]*\)/g,'').trim();
  return s;
}

function cvPopulateTrackSelect(){
  const sel=document.getElementById('cv-track');
  if(!sel||sel.children.length||typeof MAJORS_DATA==='undefined')return;
  Object.keys(MAJORS_DATA).forEach(id=>{
    const opt=document.createElement('option');
    opt.value=id;opt.textContent=trackEnglishLabel(MAJORS_DATA[id].name);
    sel.appendChild(opt);
  });
  const otherOpt=document.createElement('option');
  otherOpt.value='other';otherOpt.textContent='Other — تخصص تاني (اكتبه بنفسك)';
  sel.appendChild(otherOpt);
  cvTrackChanged();
  cvRenderProjectInputs();
}

function cvTrackChanged(){
  try{cvRenderCertSuggest();}catch(e){}
  const sel=document.getElementById('cv-track');
  if(!sel)return;
  const otherInput=document.getElementById('cv-track-other');
  if(sel.value==='other'){
    if(otherInput) otherInput.style.display='block';
    return;
  }
  if(otherInput) otherInput.style.display='none';
  const d=MAJORS_DATA[sel.value];
  if(!d)return;
  const skillsEl=document.getElementById('cv-skills');
  const titleEl=document.getElementById('cv-title');
  if(skillsEl && !skillsEl.dataset.touched) skillsEl.value=d.skills;
  if(titleEl) titleEl.placeholder=d.jobs.split(',')[0].trim();
}

function cvEnglevelChanged(){
  const sel=document.getElementById('cv-englevel');
  const other=document.getElementById('cv-englevel-other');
  if(!sel||!other)return;
  other.style.display= sel.value==='other' ? 'block' : 'none';
}

function cvAutoSummary(){
  const sel=document.getElementById('cv-track');
  const isOther=sel.value==='other';
  const otherVal=(document.getElementById('cv-track-other')?.value||'').trim();
  const d=isOther?null:MAJORS_DATA[sel.value];
  const lang=document.getElementById('cv-lang').value;
  const status=document.getElementById('cv-gradstatus').value;
  const trackEn=isOther?(otherVal||'my field'):(d?d.name.replace(/\s*\([^)]*\)/,'').trim():'');
  const trackAr=isOther?(otherVal||'تخصصي'):(CL_TRACK_AR[sel.value]||'');
  let text;
  if(lang==='ar'){
    text= status==='graduated'
      ? `خريج تخصص ${trackAr}، أمتلك أساسًا علميًا قويًا ومهارات عملية من خلال مشاريع دراسية تطبيقية، وحريص على التطور المستمر وتقديم قيمة حقيقية لأي فريق عمل.`
      : `طالب في تخصص ${trackAr}، متحمس لبدء مسيرتي المهنية والاستفادة من المهارات العملية والنظرية اللي اكتسبتها خلال الدراسة والمشاريع التطبيقية.`;
  } else {
    text= status==='graduated'
      ? `${trackEn} graduate with a solid academic foundation and hands-on project experience. Fast learner, detail-oriented, and eager to contribute value to a professional team.`
      : `Motivated ${trackEn} student, eager to start my career and apply the practical and theoretical skills gained through coursework and academic projects.`;
  }
  document.getElementById('cv-summary').value=text;document.getElementById('cv-summary').dataset.auto='1';
}

function cvRenderProjectInputs(){
  const c=document.getElementById('cv-proj-container');
  if(!c)return;
  const isGrad=cvProjectsData.length>0;
  c.innerHTML=cvProjectsData.map((p,i)=>`
    <div class="cv-proj-card">
      <div class="cv-field" style="margin-bottom:8px"><label class="cv-label" style="margin-bottom:3px">📂 النوع (بيحدد القسم في الـCV)</label>
        <select class="cv-select" onchange="cvSetKind(${i},this.value)">
          <option value="project"${p.kind==='project'?' selected':''}>Project — مشروع</option>
          <option value="work"${p.kind==='work'?' selected':''}>Work Experience — خبرة عملية</option>
          <option value="volunteer"${p.kind==='volunteer'?' selected':''}>Leadership & Volunteer — تطوع / قيادة</option>
        </select></div>
      ${cvProjectsData.length>1?`<button type="button" class="cv-proj-remove" onclick="cvRemoveProject(${i})" aria-label="إزالة المشروع">✕</button>`:''}
      <div class="cv-row2">
        <div class="cv-field" style="margin-bottom:8px">
          <label class="cv-label" style="margin-bottom:3px">🏷️ العنوان (مشروع / وظيفة)</label>
          <input type="text" class="cv-input" value="${cvEsc(p.title)}" placeholder="مثلاً: Graduation Project — Online Store" oninput="cvUpdateProject(${i},'title',this.value)">
        </div>
        <div class="cv-field" style="margin-bottom:8px">
          <label class="cv-label" style="margin-bottom:3px">🏢 الجهة (اختياري)</label>
          <input type="text" class="cv-input" value="${cvEsc(p.org)}" placeholder="مثلاً: اسم الجامعة أو الشركة" oninput="cvUpdateProject(${i},'org',this.value)">
        </div>
      </div>
      <div class="cv-field" style="margin-bottom:8px">
        <label class="cv-label" style="margin-bottom:3px">📅 التاريخ (اختياري)</label>
        <input type="text" class="cv-input" value="${cvEsc(p.dates)}" placeholder="مثلاً: 2025 - 2026" style="direction:ltr;text-align:left" oninput="cvUpdateProject(${i},'dates',this.value)">
      </div>
      ${p.kind==='project'?`<div class="cv-field" style="margin-bottom:8px">
        <label class="cv-label" style="margin-bottom:3px">🎯 دورك الفعلي في المشروع (اختياري — اكتب اللي عملته انت بس)</label>
        <input type="text" class="cv-input" value="${cvEsc(p.role||'')}" placeholder="مثلاً: Backend Developer — مسؤول عن الـAPI وقاعدة البيانات" oninput="cvUpdateProject(${i},'role',this.value)">
      </div>`:`<div class="cv-field" style="margin-bottom:8px">
        <label class="cv-label" style="margin-bottom:3px">📍 المكان (اختياري)</label>
        <input type="text" class="cv-input" value="${cvEsc(p.location||'')}" placeholder="مثلاً: Cairo, Egypt / Remote" oninput="cvUpdateProject(${i},'location',this.value)">
      </div>`}
      <div class="cv-field" style="margin-bottom:8px">
        <label class="cv-label" style="margin-bottom:3px">🧰 Tech Stack (افصل بفاصلة)</label>
        <input type="text" class="cv-input" value="${cvEsc(p.tech)}" placeholder="C#, ASP.NET Core, SQL Server" style="direction:ltr;text-align:left" oninput="cvUpdateProject(${i},'tech',this.value)">
      </div>
      ${p.kind==='project'?`
      <div class="cv-row2">
        <div class="cv-field" style="margin-bottom:8px"><label class="cv-label" style="margin-bottom:3px">GitHub (اختياري)</label>
          <input type="text" class="cv-input" value="${cvEsc(p.github)}" placeholder="github.com/you/repo" style="direction:ltr;text-align:left" oninput="cvUpdateProject(${i},'github',this.value)"></div>
        <div class="cv-field" style="margin-bottom:8px"><label class="cv-label" style="margin-bottom:3px">Live Demo (اختياري)</label>
          <input type="text" class="cv-input" value="${cvEsc(p.demo)}" placeholder="yourapp.com" style="direction:ltr;text-align:left" oninput="cvUpdateProject(${i},'demo',this.value)"></div>
      </div>`:''}
      <div class="cv-field" style="margin-bottom:0">
        <label class="cv-label" style="margin-bottom:3px">📌 الوصف (كل نقطة في سطر — ابدأ بفعل قوي + التقنية + النتيجة)</label>
        <textarea class="cv-textarea" rows="3" placeholder="مثلاً: بنيت تطبيق ويب متكامل باستخدام React و Node.js" oninput="cvUpdateProject(${i},'desc',this.value)">${cvEsc(p.desc)}</textarea>
      </div>
    </div>
  `).join('');
}

function cvSetKind(i,v){if(cvProjectsData[i]){cvProjectsData[i].kind=v;cvRenderProjectInputs();}}
function cvUpdateProject(i,field,val){
  if(cvProjectsData[i]) cvProjectsData[i][field]=val;
}

function cvAddProject(){
  if(cvProjectsData.length<12){
    cvProjectsData.push({kind:'project',title:'',org:'',dates:'',desc:'',tech:'',github:'',demo:''});
    cvRenderProjectInputs();
  }
}

function cvRemoveProject(i){
  cvProjectsData.splice(i,1);
  if(cvProjectsData.length===0) cvProjectsData.push({kind:'project',title:'',org:'',dates:'',desc:'',tech:'',github:'',demo:''});
  cvRenderProjectInputs();
}

function cvCollectData(){
  const sel=document.getElementById('cv-track');
  const isOther=sel.value==='other';
  const otherVal=(document.getElementById('cv-track-other')?.value||'').trim();
  const d=isOther?null:MAJORS_DATA[sel.value];
  const lang=document.getElementById('cv-lang').value;
  const uniRaw=((document.getElementById('cv-university')||{}).value||'').trim();
  const L=Object.assign({},CV_LABELS[lang],{university:cvEsc(uniRaw)});
  const name=document.getElementById('cv-name').value.trim();
  const title=document.getElementById('cv-title').value.trim()|| (d? d.jobs.split(',')[0].trim() : '');
  const email=document.getElementById('cv-email').value.trim();
  const phone=document.getElementById('cv-phone').value.trim();
  const location=document.getElementById('cv-location').value.trim();
  const linkedin=document.getElementById('cv-linkedin').value.trim();
  const portfolio=document.getElementById('cv-portfolio').value.trim();
  const github=document.getElementById('cv-github').value.trim();
  const gradStatus=document.getElementById('cv-gradstatus').value;
  const gradYear=document.getElementById('cv-gradyear').value.trim();
  const gpa=document.getElementById('cv-gpa').value.trim();
  const summary=document.getElementById('cv-summary').value.trim();
  let skills=document.getElementById('cv-skills').value.trim();
  const _seen={};
  const skillsArr=skills.split(/[,\n]/).map(s=>s.trim()).filter(Boolean).filter(x=>{const k=x.toLowerCase();if(_seen[k])return false;_seen[k]=1;return true;});
  const certsRaw=document.getElementById('cv-certs').value.trim();
  const certsArr=certsRaw.split('\n').map(line=>{
    const parts=line.split('|');
    return {name:(parts[0]||'').trim(),url:parts[1]?cvSafeUrl(parts[1]):''};
  }).filter(c=>c.name);
  const awardsRaw=(document.getElementById('cv-awards')?.value||'').trim();
  const awardsArr=awardsRaw.split(',').map(s=>s.trim()).filter(Boolean);
  const englevelSel=document.getElementById('cv-englevel').value;
  const englevel= englevelSel==='other' ? ((document.getElementById('cv-englevel-other')?.value||'').trim()||'Other') : englevelSel;
  const langLevel=CV_LEVEL_LABELS[lang][englevel]||englevel;
  const langsRaw=(document.getElementById('cv-languages')?.value||'').trim();
  const languagesArr= langsRaw ? langsRaw.split(/[,\n؛;]/).map(s=>s.trim()).filter(Boolean)
    : [`${L.arabic} — ${L.native}`, `${L.english} — ${langLevel}`];
  const trackName= isOther ? (otherVal||'') : ( lang==='ar' ? (CL_TRACK_AR[sel.value]||'') : (d?d.name.replace(/\s*\([^)]*\)/,'').trim():'') );
  const gradLine= (gradStatus==='graduated'? L.graduated : L.expected) + (gradYear?(' '+gradYear):'');
  const projects=cvProjectsData
    .filter(p=>p.title && p.title.trim())
    .map(p=>{const tech=(p.tech||'').split(',').map(x=>x.trim()).filter(Boolean).join(', ');const kind=p.kind||'project';
      const bullets=(p.desc||'').split('\n').map(x=>x.trim()).filter(Boolean);
      if(kind==='project'&&(p.role||'').trim())bullets.unshift(L.role+' '+p.role.trim());
      if(kind!=='project'&&tech)bullets.push(L.tech+' '+tech);
      return {kind,title:p.title.trim(),org:[(p.org||'').trim(),(kind!=='project'?(p.location||'').trim():'')].filter(Boolean).join(', '),dates:(p.dates||'').trim(),
        tech:kind==='project'?tech:'',github:(p.github||'').trim(),demo:(p.demo||'').trim(),bullets};});
  const contactParts=[];
  if(phone)contactParts.push(phone);
  if(email)contactParts.push(email);
  if(location)contactParts.push(location);
  if(linkedin)contactParts.push(linkedin);
  if(portfolio)contactParts.push(portfolio);
  if(github)contactParts.push(github);
  const contactItems=[];
  if(phone)contactItems.push({t:'phone',v:phone});
  if(email)contactItems.push({t:'email',v:email});
  if(location)contactItems.push({t:'location',v:location});
  if(linkedin)contactItems.push({t:'linkedin',v:linkedin});
  if(portfolio)contactItems.push({t:'web',v:portfolio});
  if(github)contactItems.push({t:'github',v:github});
  const contactLines=[[location,phone,email].filter(Boolean),[linkedin&&'LinkedIn: '+linkedin,github&&'GitHub: '+github,portfolio&&'Portfolio: '+portfolio].filter(Boolean)].filter(a=>a.length);
  const coursework=(document.getElementById('cv-coursework')?.value||'').trim();
  const coursesArr=(document.getElementById('cv-courses')?.value||'').split('\n').map(x=>x.trim()).filter(Boolean);
  const pubsArr=(document.getElementById('cv-publications')?.value||'').split('\n').map(x=>x.trim()).filter(Boolean);
  const trainingArr=(document.getElementById('cv-training')?.value||'').split('\n').map(x=>x.trim()).filter(Boolean);
  const additionalArr=(document.getElementById('cv-additional')?.value||'').split('\n').map(x=>x.trim()).filter(Boolean);
  const skillGroups=skills.indexOf(':')>-1?skills.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const k=x.indexOf(':');return k>0?{k:x.slice(0,k).trim(),v:x.slice(k+1).trim()}:{k:'',v:x}}):null;
  return {uniRaw,coursesArr,pubsArr,contactLines,coursework,trainingArr,additionalArr,skillGroups,contactItems,lang,L,name,title,email,phone,location,linkedin,portfolio,github,gradLine,gpa,summary,
    skillsArr,certsArr,awardsArr,languagesArr,englevel,trackName,projects,contactParts,photo:cvPhotoDataUrl};
}




/* ---- Template 1 (and shared base for 4,5,6,7,8): photo optional + navy/plain header + dated experience ---- */


/* ---- Template 2 (and shared base for 9): Adeline Palmerston (banner title + two-column sidebar) ---- */


/* ---- Template 3 (and shared base for 10): Sameh Mohamed (link-row header + Projects/Courses/References) ---- */



function cvEduBlock(d){
  const L=d.L;
  const eduSub=`${cvEsc(d.trackName)}${d.gpa?' — GPA: '+cvEsc(d.gpa):''}`;
  return `<div class="cv-section">
      <div class="cv-section-title">${L.education}</div>
      <div class="cv-edu-row"><b>${L.university}</b><span>${cvEsc(d.gradLine)}</span></div>
      <div class="cv-edu-sub">${eduSub}</div>
    </div>`;
}
function cvProjItemsHTML(d,withTech){
  return d.projects.map(p=>`
    <div class="cv-proj-item">
      <div class="cv-proj-title-row"><span><b>${cvEsc(p.title)}</b>${p.org?' — '+cvEsc(p.org):''}</span>${p.dates?`<span class="cv-proj-dates">${cvEsc(p.dates)}</span>`:''}</div>
      ${p.bullets.length?`<ul class="cv-proj-bullets">${p.bullets.map(b=>`<li>${cvEsc(b)}</li>`).join('')}</ul>`:''}
    </div>`).join('');
}

/* ---- Template 1 (and shared base for 4,5,6,7,8): photo optional + navy/plain header + dated experience ---- */
function cvBuildT1(d,tpl){
  tpl=tpl||'t1';
  const L=d.L;
  const photoHtml=d.photo?`<img class="cv-photo-circle" src="${d.photo}" alt="">`:'';
  const contactHtml=cvContactHTML(d);
  const summaryBlock=d.summary?`<div class="cv-section"><div class="cv-section-title">${L.summary}</div><div class="cv-summary-text">${cvEsc(d.summary)}</div></div>`:'';
  const expBlock=d.projects.length?`<div class="cv-section"><div class="cv-section-title">${L.experience}</div>${cvProjItemsHTML(d)}</div>`:'';
  const addLines=[];
  if(d.skillsArr.length)addLines.push(`<div><b>${L.skillsLine}</b> ${d.skillsArr.map(cvEsc).join(', ')}</div>`);
  addLines.push(`<div><b>${L.langLine}</b> ${d.languagesArr.map(cvEsc).join(', ')}</div>`);
  if(d.certsArr.length)addLines.push(`<div><b>${L.certLine}</b> ${d.certsArr.map(cvCertLine).join(', ')}</div>`);
  if(d.awardsArr.length)addLines.push(`<div><b>${L.awards}</b> ${d.awardsArr.map(cvEsc).join(', ')}</div>`);
  const addBlock=`<div class="cv-section"><div class="cv-section-title">${L.additional}</div><div class="cv-additional-list">${addLines.join('')}</div></div>`;
  return `<div class="cv-page cv-tpl-${tpl}" dir="${d.lang==='ar'?'rtl':'ltr'}">
    <div class="cv-header">
      ${photoHtml}
      <div class="cv-header-text">
        <div class="cv-name">${cvEsc(d.name)}</div>
        ${d.title?`<div class="cv-title-line">${cvEsc(d.title)}</div>`:''}
      </div>
    </div>
    <div class="cv-contact-line" style="margin-top:8px">${contactHtml}</div>
    ${summaryBlock}
    ${expBlock}
    ${cvEduBlock(d)}
    ${addBlock}
  </div>`;
}

/* ---- Template 2 (and shared base for 9): Adeline Palmerston (banner title + two-column sidebar) ---- */
function cvBuildT2(d,tpl){
  tpl=tpl||'t2';
  const L=d.L;
  const eduSub=`${cvEsc(d.trackName)}${d.gpa?' — GPA: '+cvEsc(d.gpa):''}`;
  const sideContact=cvContactStack(d);
  const certsHtml=d.certsArr.length?`<div class="cv-section"><div class="cv-section-title">${L.certs}</div><div class="cv-additional-list">${d.certsArr.map(cvCertLine).join('<br>')}</div></div>`:'';
  const skillsHtml=d.skillsArr.length?`<div class="cv-section"><div class="cv-section-title">${L.skills}</div><div class="cv-additional-list">${d.skillsArr.map(cvEsc).join('<br>')}</div></div>`:'';
  const expBlock=d.projects.length?`<div class="cv-section"><div class="cv-section-title">${L.experience}</div>${cvProjItemsHTML(d)}</div>`:'';
  const summaryBlock=d.summary?`<div class="cv-section"><div class="cv-section-title">${L.about}</div><div class="cv-summary-text">${cvEsc(d.summary)}</div></div>`:'';
  return `<div class="cv-page cv-tpl-${tpl}" dir="${d.lang==='ar'?'rtl':'ltr'}">
    <div class="cv-t2-banner">
      <div class="cv-name">${cvEsc(d.name)}</div>
      ${d.title?`<div class="cv-title-line">${cvEsc(d.title)}</div>`:''}
    </div>
    <div class="cv-t2-body">
      <div class="cv-t2-side">
        <div class="cv-section"><div class="cv-section-title">${L.contact}</div><div class="cv-additional-list">${sideContact}</div></div>
        <div class="cv-section"><div class="cv-section-title">${L.education}</div><div class="cv-edu-sub"><b>${L.university}</b><br>${eduSub}<br>${cvEsc(d.gradLine)}</div></div>
        ${skillsHtml}
        ${certsHtml}
        <div class="cv-section"><div class="cv-section-title">${L.languages}</div><div class="cv-additional-list">${d.languagesArr.map(cvEsc).join('<br>')}</div></div>
      </div>
      <div class="cv-t2-main">
        ${summaryBlock}
        ${expBlock}
      </div>
    </div>
  </div>`;
}

/* ---- Template 3 (and shared base for 10): Sameh Mohamed (link-row header + Projects/Courses/References) ---- */
function cvBuildT3(d,tpl){
  tpl=tpl||'t3';
  const L=d.L;
  const links=[];
  if(d.github)links.push('GitHub: '+d.github);
  if(d.linkedin)links.push('LinkedIn: '+d.linkedin);
  if(d.portfolio)links.push('Website: '+d.portfolio);
  if(d.email)links.push('Email: '+d.email);
  if(d.phone)links.push('Phone: '+d.phone);
  if(d.location)links.push('City: '+d.location);
  const linkRow=cvIcons?cvContactHTML(d):links.map(cvEsc).join(' &nbsp;|&nbsp; ');
  const summaryBlock=d.summary?`<div class="cv-section"><div class="cv-section-title">${L.summary}</div><div class="cv-summary-text">${cvEsc(d.summary)}</div></div>`:'';
  const projItems=d.projects.map(p=>`
    <div class="cv-proj-item">
      <div class="cv-proj-title-row"><span><b>${cvEsc(p.title)}</b>${p.org?' — '+cvEsc(p.org):''}</span>${p.dates?`<span class="cv-proj-dates">${cvEsc(p.dates)}</span>`:''}</div>
      ${p.bullets.length?`<ul class="cv-proj-bullets">${p.bullets.map(b=>`<li>${cvEsc(b)}</li>`).join('')}</ul>`:''}
    </div>`).join('');
  const projBlock=d.projects.length?`<div class="cv-section"><div class="cv-section-title">${L.projects}</div>${projItems}</div>`:'';
  const coursesBlock=d.certsArr.length?`<div class="cv-section"><div class="cv-section-title">${L.courses}</div><div class="cv-skills-line">${d.certsArr.map(cvCertLine).join(' &nbsp;•&nbsp; ')}</div></div>`:'';
  const skillsLine= tpl==='t10'
    ? d.skillsArr.map(s=>`<span class="cv-skill-chip">${cvEsc(s)}</span>`).join('')
    : d.skillsArr.map(cvEsc).join(' &nbsp;•&nbsp; ');
  const skillsBlock=d.skillsArr.length?`<div class="cv-section"><div class="cv-section-title">${L.skills}</div><div class="cv-skills-line">${skillsLine}</div></div>`:'';
  const refBlock=!d.additionalArr.some(x=>/refer|مراجع/i.test(x))?'':`<div class="cv-section"><div class="cv-section-title">${L.references}</div><div class="cv-summary-text">${L.refAvailable}</div></div>`;
  const langBlock=`<div class="cv-section"><div class="cv-section-title">${L.languages}</div><div class="cv-skills-line">${d.languagesArr.map(cvEsc).join(' &nbsp;•&nbsp; ')}</div></div>`;
  return `<div class="cv-page cv-tpl-${tpl}" dir="${d.lang==='ar'?'rtl':'ltr'}">
    <div class="cv-header">
      <div class="cv-name">${cvEsc(d.name)}</div>
      ${d.title?`<div class="cv-title-line">${cvEsc(d.title)}</div>`:''}
      <div class="cv-link-row">${linkRow}</div>
    </div>
    ${summaryBlock}
    ${cvEduBlock(d)}
    ${projBlock}
    ${coursesBlock}
    ${skillsBlock}
    ${refBlock}
    ${langBlock}
  </div>`;
}


function cvSelectFont(key,btn){
  cvFont=key;if(typeof cvSaveDraft==='function')cvSaveDraft();
  document.querySelectorAll('#cv-font-row .cv-tpl-swatch').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  if(cvLastData)document.getElementById('cv-preview').innerHTML=cvBuildHTML(cvLastData,cvTemplate);
}
function cvSizeStep(delta){
  if(typeof cvSaveDraft==='function')setTimeout(cvSaveDraft,0);
  if(delta===0)cvSizeDelta=0; else cvSizeDelta=Math.max(-2,Math.min(3,cvSizeDelta+delta*0.5));
  const lb=document.getElementById('cv-size-label');
  if(lb)lb.textContent=cvSizeDelta===0?'الحجم الأصلي':((cvSizeDelta>0?'+':'')+cvSizeDelta+' px');
  if(cvLastData)document.getElementById('cv-preview').innerHTML=cvBuildHTML(cvLastData,cvTemplate);
}

/* ===== Section engine: order + visibility (user-controlled) + per-template default orders ===== */
const CV_SEC_KEYS=['summary','experience','projects','education','skills','certs','courses','training','awards','publications','volunteer','languages','additional'];
const CV_SEC_NAMES={summary:'الملخص المهني',experience:'الخبرة العملية',projects:'المشاريع',education:'التعليم',skills:'المهارات التقنية',certs:'الشهادات',courses:'الكورسات',training:'التدريب',awards:'الإنجازات',publications:'الأبحاث والمنشورات',volunteer:'التطوع والأنشطة',languages:'اللغات',additional:'معلومات إضافية'};
const CV_TPL_ORDER={
  t17:['summary','skills','experience','projects','education','certs','courses','training','awards','publications','volunteer','languages','additional'],
  t18:['summary','education','projects','experience','training','skills','certs','courses','awards','volunteer','publications','languages','additional'],
  t19:['summary','skills','experience','projects','education','certs','courses','training','awards','publications','volunteer','languages','additional'],
  t20:['education','summary','publications','projects','experience','skills','certs','courses','training','awards','volunteer','languages','additional']
};
let cvSecOrder=null;            // custom order chosen by the user (null = template default)
let cvSecHidden={};             // {sectionKey:true} sections the user switched off
function cvOrderFor(tpl,includeHidden){
  let base=(cvSecOrder&&cvSecOrder.length?cvSecOrder:(CV_TPL_ORDER[tpl]||CV_SEC_KEYS)).filter(k=>CV_SEC_KEYS.includes(k));
  CV_SEC_KEYS.forEach(k=>{if(!base.includes(k))base.push(k);});
  return includeHidden?base:base.filter(k=>!cvSecHidden[k]);
}
function cvSecHasContent(d,k){
  const w=d.projects.filter(p=>p.kind==='work'),pr=d.projects.filter(p=>p.kind==='project'),v=d.projects.filter(p=>p.kind==='volunteer');
  return {summary:!!d.summary,experience:w.length>0,projects:pr.length>0,education:true,skills:(d.skillsArr.length>0||!!d.skillGroups),certs:d.certsArr.length>0,courses:d.coursesArr.length>0,training:d.trainingArr.length>0,awards:d.awardsArr.length>0,publications:d.pubsArr.length>0,volunteer:v.length>0,languages:d.languagesArr.length>0,additional:d.additionalArr.length>0}[k];
}
function cvRenderSecPanel(){
  const box=document.getElementById('cv-sec-list'); if(!box||!cvLastData)return;
  const ord=cvOrderFor(cvTemplate,true);
  const legacy=/^t(2|3|9|10)$/.test(cvTemplate)||/^t(1|4|5|6|7|8)$/.test(cvTemplate);
  const note=document.getElementById('cv-sec-note');
  if(note)note.textContent=legacy?'ℹ️ القوالب القديمة (1–10) ليها ترتيب أقسام ثابت. الترتيب والإخفاء بيشتغلوا على القوالب الكلاسيكية والجديدة (11–20).':'';
  box.innerHTML=ord.map((k,i)=>{
    const has=cvSecHasContent(cvLastData,k);
    return `<div style="display:flex;align-items:center;gap:6px;padding:4px 0;border-bottom:1px dashed var(--border);${has?'':'opacity:.55'}">
      <label style="flex:1;display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px"><input type="checkbox" ${cvSecHidden[k]?'':'checked'} onchange="cvToggleSec('${k}',this.checked)"> ${CV_SEC_NAMES[k]}${has?'':' <small>(فاضي — مش هيظهر)</small>'}</label>
      <button type="button" class="cv-mini-btn" ${i===0?'disabled':''} onclick="cvMoveSec('${k}',-1)" aria-label="فوق">▲</button>
      <button type="button" class="cv-mini-btn" ${i===ord.length-1?'disabled':''} onclick="cvMoveSec('${k}',1)" aria-label="تحت">▼</button></div>`;}).join('');
}
function cvRefreshPreview(){ if(cvLastData){document.getElementById('cv-preview').innerHTML=cvBuildHTML(cvLastData,cvTemplate);cvRenderSecPanel();try{cvTplLabel();}catch(e){}} }
/* ===================== Direct editing on the CV preview ===================== */
function cvPrev(){return document.getElementById('cv-preview');}
function cvEditNotice(dropped){
  const s=document.getElementById('cv-edit-status');if(!s)return;
  if(dropped){s.textContent='↩️ التعديلات اليدوية اتلغت لأنك غيّرت القالب/التنسيق — غيّر الأول وبعدين عدّل بإيدك.';s.style.color='#b45309';return;}
  s.style.color='';s.textContent=cvManual?'✏️ فيه تعديلات يدوية على السيرة (داخلة في الـPDF والطباعة، مش في ملف Word).':'';
}
function cvEditSync(){const p=cvPrev();if(!p||!cvLastData)return;cvManual={base:cvLastBase,edited:p.innerHTML};cvEditNotice();}
function cvEditInit(){
  const p=cvPrev();if(!p)return;
  if(!p.dataset.editWired){
    p.dataset.editWired='1';
    p.addEventListener('input',cvEditSync);
    p.addEventListener('paste',e=>{e.preventDefault();const t=(e.clipboardData||window.clipboardData).getData('text/plain');document.execCommand('insertText',false,t);});
    p.addEventListener('drop',e=>e.preventDefault());
  }
  p.setAttribute('contenteditable','true');p.setAttribute('spellcheck','false');
  const b=document.getElementById('cv-edit-toggle');if(b){b.classList.add('ceb-on');b.textContent='✏️ التعديل: شغّال';}
  cvTplLabel();
}
function cvToggleEdit(){
  const p=cvPrev();const on=p.getAttribute('contenteditable')==='true';
  p.setAttribute('contenteditable',on?'false':'true');
  const b=document.getElementById('cv-edit-toggle');if(b){b.classList.toggle('ceb-on',!on);b.textContent=on?'🔒 التعديل: مقفول':'✏️ التعديل: شغّال';}
}
function cvEditHint(m){const s=document.getElementById('cv-edit-status');if(s){s.style.color='#b45309';s.textContent=m;setTimeout(()=>cvEditNotice(),2500);}}
function cvSelInside(){const s=window.getSelection(),p=cvPrev();return s&&s.rangeCount&&p&&p.contains(s.anchorNode)?s:null;}
function cvFmt(cmd){
  if(!cvSelInside()||window.getSelection().isCollapsed){cvEditHint('حدّد الكلمة أو الجملة الأول.');return;}
  document.execCommand('styleWithCSS',false,false);document.execCommand(cmd);cvEditSync();
}
function cvSelSize(dir){
  const s=cvSelInside();if(!s||s.isCollapsed){cvEditHint('حدّد الكلمة أو الجملة الأول.');return;}
  document.execCommand('styleWithCSS',false,false);document.execCommand('fontSize',false,'7');
  cvPrev().querySelectorAll('font[size="7"]').forEach(f=>{
    const par=f.parentElement||cvPrev();const base=parseFloat(getComputedStyle(par).fontSize)||12;
    const sp=document.createElement('span');sp.style.fontSize=Math.max(7,Math.min(40,base*(dir>0?1.15:0.87))).toFixed(1)+'px';
    while(f.firstChild)sp.appendChild(f.firstChild);f.replaceWith(sp);
  });
  cvEditSync();
}
function cvDelSel(){
  const s=cvSelInside();if(!s||s.isCollapsed){cvEditHint('حدّد الكلام اللي عايز تمسحه الأول (أو دوس عليه واستخدم Backspace).');return;}
  document.execCommand('delete');cvEditSync();
}
function cvDelClosest(sel,what){
  const s=cvSelInside();if(!s){cvEditHint('دوس جوّا السيرة على ال'+what+' اللي عايز تمسحه الأول.');return;}
  let n=s.anchorNode;n=n.nodeType===1?n:n.parentElement;
  const el=n&&n.closest(sel);if(!el||!cvPrev().contains(el)||el.classList.contains('cv-page')){cvEditHint('مقدرتش أحدد ال'+what+' هنا — حدّد الكلام ودوس "امسح المحدد".');return;}
  el.remove();cvEditSync();
}
function cvUndo(){document.execCommand('undo');cvEditSync();}
function cvRedo(){document.execCommand('redo');cvEditSync();}
function cvEditReset(){cvManual=null;cvRefreshPreview();cvEditNotice();const s=document.getElementById('cv-edit-status');if(s){s.style.color='';s.textContent='🔄 رجعت السيرة زي ما اتولّدت من بياناتك.';}}
function cvTplLabel(){const e=document.getElementById('cv-tpl-cur');if(e)e.textContent=CV_TEMPLATES[cvTemplate]||'';}
function cvJump(id){const e=document.getElementById(id);if(e){if(e.tagName==='DETAILS')e.open=true;e.scrollIntoView({behavior:'smooth',block:'start'});}}

function cvToggleSec(k,on){ if(on)delete cvSecHidden[k]; else cvSecHidden[k]=true; cvRefreshPreview(); if(typeof cvSaveDraft==='function')cvSaveDraft(); }
function cvMoveSec(k,dir){
  const ord=cvOrderFor(cvTemplate,true),i=ord.indexOf(k),j=i+dir; if(i<0||j<0||j>=ord.length)return;
  [ord[i],ord[j]]=[ord[j],ord[i]]; cvSecOrder=ord; cvRefreshPreview(); if(typeof cvSaveDraft==='function')cvSaveDraft();
}
function cvResetSecOrder(){ cvSecOrder=null; cvSecHidden={}; cvRefreshPreview(); if(typeof cvSaveDraft==='function')cvSaveDraft(); }


/* ===== Skills categorizer: only regroups what the user typed (never adds skills) ===== */
const CV_SKILL_CATS=[
 ['Programming Languages',/^(python|java|javascript|typescript|c\+\+|c#|c|go|golang|rust|php|ruby|swift|kotlin|dart|r|matlab|sql|bash|shell|html|css|html5|css3|scala|perl|lua|assembly|vba|powershell|js|ts)$/i],
 ['Frameworks & Libraries',/(react|angular|vue|next\.?js|nuxt|node\.?js|express|django|flask|fastapi|spring|laravel|asp\.net|\.net|bootstrap|tailwind|jquery|redux|flutter|react native|tensorflow|pytorch|keras|scikit|pandas|numpy|opencv|entity framework|ef core|hibernate|svelte|symfony|rails)/i],
 ['Databases',/(sql server|mysql|postgres|mongodb|sqlite|oracle|redis|firebase|firestore|dynamodb|cassandra|mariadb|elasticsearch|database|nosql|supabase)/i],
 ['Cloud & DevOps',/(aws|azure|gcp|google cloud|docker|kubernetes|ci\/cd|jenkins|terraform|ansible|linux|nginx|devops|github actions|gitlab ci|heroku|vercel|netlify)/i],
 ['Testing',/(unit test|testing|junit|jest|selenium|cypress|postman|pytest|xunit|nunit|mocha|tdd|qa)/i],
 ['Software Engineering Concepts',/(oop|object[- ]oriented|data structures|algorithms|design patterns|solid|clean code|clean architecture|mvc|mvvm|rest|restful|api|microservices|agile|scrum|system design|sdlc|jwt|oauth|authentication|ddd)/i],
 ['Tools & Platforms',/(git|github|gitlab|bitbucket|jira|trello|figma|vs ?code|visual studio|intellij|postman|swagger|notion|slack|linux|excel|power ?bi|tableau|wireshark|burp|kali|nmap|metasploit|packet tracer|cisco)/i]
];
function cvCategorizeSkills(){
  const ta=document.getElementById('cv-skills'); if(!ta)return;
  const raw=ta.value.trim(); if(!raw){alert('اكتب مهاراتك الأول (مفصولة بفاصلة) وبعدين دوس تقسيم.');return;}
  const flat=raw.split(/[,\n]/).map(x=>x.replace(/^[^:]*:\s*/,'').trim()).filter(Boolean);
  const seen={},items=flat.filter(x=>{const k=x.toLowerCase();if(seen[k])return false;seen[k]=1;return true;});
  const groups={};const other=[];
  items.forEach(it=>{
    let placed=false;
    for(const [name,re] of CV_SKILL_CATS){ if(re.test(it)){(groups[name]=groups[name]||[]).push(it);placed=true;break;} }
    if(!placed)other.push(it);
  });
  const lines=CV_SKILL_CATS.map(c=>c[0]).filter(n=>groups[n]).map(n=>n+': '+groups[n].join(', '));
  if(other.length)lines.push('Other Technical Skills: '+other.join(', '));
  ta.value=lines.join('\n'); ta.dataset.touched='1'; ta.rows=Math.max(3,lines.length);
}


/* ===================== Draft autosave (localStorage, this browser only) ===================== */
const CV_DRAFT_KEY='cv_builder_draft_v1';
const CV_FIELD_IDS=['cv-name','cv-track','cv-track-other','cv-title','cv-email','cv-phone','cv-location','cv-linkedin','cv-github','cv-portfolio','cv-university','cv-gradstatus','cv-gradyear','cv-gpa','cv-coursework','cv-skills','cv-certs','cv-courses','cv-training','cv-awards','cv-publications','cv-languages','cv-additional','cv-englevel','cv-englevel-other','cv-lang','cv-summary'];
let _cvDraftTimer=null;
function cvDraftSnapshot(){
  const f={};CV_FIELD_IDS.forEach(id=>{const e=document.getElementById(id);if(e)f[id]=e.value;});
  return {v:1,t:Date.now(),f,projects:cvProjectsData,tpl:cvTemplate,font:cvFont,color:cvColor,colorSet:cvColorSet,align:cvAlign,space:cvSpace,dv:cvDiv,size:cvSizeDelta,order:cvSecOrder,hidden:cvSecHidden};
}
function cvHasUserData(snap){return Object.keys(snap.f).some(k=>!/track|gradstatus|englevel|lang$/.test(k)&&String(snap.f[k]).trim())||snap.projects.some(p=>(p.title||'').trim());}
function cvSaveDraft(){
  clearTimeout(_cvDraftTimer);
  _cvDraftTimer=setTimeout(()=>{
    try{const snap=cvDraftSnapshot();
      if(!cvHasUserData(snap)){localStorage.removeItem(CV_DRAFT_KEY);return;}
      localStorage.setItem(CV_DRAFT_KEY,JSON.stringify(snap));
      const ind=document.getElementById('cv-draft-ind');if(ind){ind.textContent='💾 اتحفظ تلقائيًا على جهازك';ind.style.display='block';}
    }catch(e){const ind=document.getElementById('cv-draft-ind');if(ind){ind.textContent='⚠️ مقدرش يحفظ المسودة (التخزين ممتلئ أو ممنوع في المتصفح)';ind.style.display='block';}}
  },500);
}
function cvLoadDraftObj(){try{const r=localStorage.getItem(CV_DRAFT_KEY);if(!r)return null;const o=JSON.parse(r);return o&&o.v===1&&o.f?o:null;}catch(e){return null;}}
function cvRestoreDraft(){
  const o=cvLoadDraftObj();if(!o)return;
  Object.keys(o.f).forEach(id=>{const e=document.getElementById(id);if(e){e.value=o.f[id];}});
  ['cv-skills','cv-summary'].forEach(id=>{const e=document.getElementById(id);if(e&&e.value.trim())e.dataset.touched='1';});
  if(Array.isArray(o.projects)&&o.projects.length)cvProjectsData=o.projects;
  cvTemplate=CV_TEMPLATES[o.tpl]?o.tpl:'t11';cvFont=o.font||'auto';cvColor=o.color||'#000000';cvColorSet=o.colorSet!==undefined?!!o.colorSet:(!!o.color&&o.color!=='#000000');cvAlign=o.align||'auto';cvSpace=o.space||'auto';cvDiv=o.dv||'auto';try{cvSyncCtlUI();}catch(e){}cvSizeDelta=o.size||0;cvSecOrder=o.order||null;cvSecHidden=o.hidden||{};
  try{cvTrackChanged();}catch(e){}
  cvRenderProjectInputs();
  document.querySelectorAll('#cv-tpl-box .cv-tpl-swatch[data-tpl]').forEach(b=>b.classList.toggle('active',b.dataset.tpl===cvTemplate));
  const ban=document.getElementById('cv-draft-banner');if(ban)ban.style.display='none';
}
function cvDiscardDraft(){try{localStorage.removeItem(CV_DRAFT_KEY);}catch(e){}const ban=document.getElementById('cv-draft-banner');if(ban)ban.style.display='none';}
function cvInitDraft(){
  const wrap=document.getElementById('cv-form-wrap');if(!wrap)return;
  const o=cvLoadDraftObj();
  if(o&&cvHasUserData(o)){
    const ban=document.getElementById('cv-draft-banner');
    if(ban){const when=new Date(o.t).toLocaleString('ar-EG');ban.innerHTML='📝 لقيت مسودة محفوظة على جهازك ('+when+') &nbsp; <button type="button" class="cv-mini-btn" onclick="cvRestoreDraft()">⤴️ استرجعها</button> <button type="button" class="cv-mini-btn" onclick="cvDiscardDraft()">🗑️ تجاهلها</button>';ban.style.display='block';}
  }
  ['input','change'].forEach(ev=>wrap.addEventListener(ev,()=>cvSaveDraft()));
}

/* ===================== Real content translation (Arabic <-> English) ===================== */
/* Uses the free MyMemory web service (500 bytes per request, ~5000 chars/day without a key). Text is only sent after the user confirms. */
const CV_TR_ENDPOINT='https://api.mymemory.translated.net/get';
function cvScriptOf(t){const ar=(String(t).match(/[\u0600-\u06FF]/g)||[]).length,la=(String(t).match(/[A-Za-z]/g)||[]).length;return ar===0&&la===0?'':(ar>=la?'ar':'en');}
function cvByteLen(s){return new TextEncoder().encode(s).length;}
function cvSplitForMT(text){
  // split into sentence-ish pieces, each <= 440 bytes
  const parts=text.split(/(?<=[.!?؟؛。])\s+/).filter(x=>x.trim());
  const out=[];
  parts.forEach(p=>{
    if(cvByteLen(p)<=440){out.push(p);return;}
    let cur='';p.split(/(\s+)/).forEach(w=>{if(cvByteLen(cur+w)>440){if(cur.trim())out.push(cur.trim());cur=w.trimStart();}else cur+=w;});
    if(cur.trim())out.push(cur.trim());
  });
  return out;
}
function cvProtectTokens(){
  const set=new Set();
  const add=x=>{x=String(x||'').trim();if(x.length>=2&&/[A-Za-z0-9]/.test(x))set.add(x);};
  (document.getElementById('cv-skills')?.value||'').replace(/^[^:\n]*:/gm,'').split(/[,\n]/).forEach(add);
  cvProjectsData.forEach(p=>String(p.tech||'').split(',').forEach(add));
  (document.getElementById('cv-certs')?.value||'').split('\n').forEach(l=>add(l.split('|')[0]));
  return [...set].sort((a,b)=>b.length-a.length);
}
function cvMask(text,tokens){
  const map=[];let out=text;
  out=out.replace(/(https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.-]+)/g,m=>{map.push(m);return 'QQ'+(map.length-1)+'QQ';});
  tokens.forEach(tk=>{
    const re=new RegExp('(?<![A-Za-z0-9.#+])'+tk.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![A-Za-z0-9#+])','g');
    out=out.replace(re,()=>{map.push(tk);return 'QQ'+(map.length-1)+'QQ';});
  });
  return {text:out,map};
}
function cvUnmask(text,map,expected){
  let ok=true;
  const out=text.replace(/QQ\s*(\d+)\s*QQ/gi,(m,i)=>map[+i]!==undefined?map[+i]:(ok=false,m));
  for(let i=0;i<map.length;i++){if(!new RegExp('QQ\\s*'+i+'\\s*QQ','i').test(text))ok=false;}
  return ok?out:null;
}
const _cvTrCache=new Map();
async function cvMT(text,src,tgt){
  const key=src+'|'+tgt+'|'+text;if(_cvTrCache.has(key))return _cvTrCache.get(key);
  const url=CV_TR_ENDPOINT+'?q='+encodeURIComponent(text)+'&langpair='+src+'|'+tgt;
  const r=await fetch(url);
  if(r.status===429)throw new Error('quota');
  if(!r.ok)throw new Error('http '+r.status);
  const j=await r.json();
  const t=j&&j.responseData&&j.responseData.translatedText;
  if(j&&(j.quotaFinished||/MYMEMORY WARNING|USED ALL AVAILABLE/i.test(String(t))))throw new Error('quota');
  if(!t||(j.responseStatus&&+j.responseStatus!==200))throw new Error('bad response');
  _cvTrCache.set(key,t);return t;
}
async function cvTranslateText(text,src,tgt,tokens){
  const m=cvMask(text,tokens);
  const pieces=cvSplitForMT(m.text);const outs=[];
  for(const p of pieces){outs.push(await cvMT(p,src,tgt));}
  const joined=outs.join(' ');
  return cvUnmask(joined,m.map);   // null if the service dropped a protected token
}
function cvTranslatableFields(){
  const F=[];const g=id=>document.getElementById(id);
  const add=(label,get,set,mode)=>{const v=get();if(v&&v.trim())F.push({label,value:v,set,mode});};
  add('المسمى الوظيفي',()=>g('cv-title').value,v=>{g('cv-title').value=v;},'single');
  add('الملخص المهني',()=>g('cv-summary').value,v=>{g('cv-summary').value=v;g('cv-summary').dataset.auto='';},'single');
  cvProjectsData.forEach((p,i)=>{
    add('عنوان #'+(i+1),()=>p.title||'',v=>{cvProjectsData[i].title=v;},'single');
    add('وصف #'+(i+1),()=>p.desc||'',v=>{cvProjectsData[i].desc=v;},'lines');
  });
  add('الإنجازات',()=>g('cv-awards').value,v=>{g('cv-awards').value=v;},'csv');
  add('معلومات إضافية',()=>g('cv-additional').value,v=>{g('cv-additional').value=v;},'lines');
  return F;
}
function cvLangChanged(){
  const tgt=document.getElementById('cv-lang').value;
  const sum=document.getElementById('cv-summary');
  if(sum&&sum.dataset.auto==='1'){try{cvAutoSummary();}catch(e){}}   // auto-generated summary just regenerates in the new language (no network)
  const ban=document.getElementById('cv-tr-banner');
  const F=cvTranslatableFields();
  const wrong=F.filter(f=>{const sc=cvScriptOf(f.value);return sc&&sc!==tgt;});
  if(ban){
    if(wrong.length){ban.style.display='block';ban.innerHTML='🌐 غيّرت لغة السيرة لـ <b>'+(tgt==='ar'?'العربية':'English')+'</b> بس '+wrong.length+' حقل لسه مكتوب باللغة التانية. العناوين اتغيّرت تلقائيًا، لكن محتواك محتاج ترجمة. <button type="button" class="cv-mini-btn" onclick="cvTranslateStart()">🌐 ترجم المحتوى</button>';}
    else{ban.style.display='none';ban.innerHTML='';}
  }
  if(typeof cvSaveDraft==='function')cvSaveDraft();
}
function cvTrModal(html){
  let m=document.getElementById('cv-tr-modal');
  if(!m){m=document.createElement('div');m.id='cv-tr-modal';m.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:14px';document.body.appendChild(m);}
  m.innerHTML='<div style="background:var(--card,#fff);color:var(--text,#111);max-width:760px;width:100%;max-height:90vh;overflow:auto;border-radius:14px;padding:16px;border:1px solid var(--border,#ddd)">'+html+'</div>';
  m.style.display='flex';return m;
}
function cvTrClose(){const m=document.getElementById('cv-tr-modal');if(m)m.style.display='none';}
async function cvTranslateStart(){
  const tgt=document.getElementById('cv-lang').value,src=tgt==='ar'?'en':'ar';
  const F=cvTranslatableFields().filter(f=>{const sc=cvScriptOf(f.value);return sc!==tgt;});
  if(!F.length){cvTrModal('<p>مفيش محتوى محتاج ترجمة — كل الحقول النصية بالفعل بلغة السيرة المختارة.</p><button class="cv-mini-btn" onclick="cvTrClose()">تمام</button>');return;}
  const chars=F.reduce((a,f)=>a+f.value.length,0);
  cvTrModal('<h3 style="margin:0 0 8px">🌐 ترجمة المحتوى إلى '+(tgt==='ar'?'العربية':'English')+'</h3><p style="font-size:13px;line-height:1.8">هيتم إرسال <b>'+F.length+' حقل (~'+chars+' حرف)</b> لخدمة ترجمة مجانية خارجية (MyMemory) — الاسم والإيميل والروابط والمهارات والتقنيات <b>مش</b> بتتبعت. الخدمة المجانية ليها حد يومي (~5000 حرف) وجودتها متوسطة، فراجع الترجمة قبل ما تطبّقها. هتشوف النص الأصلي والمترجم وتقبل أو ترفض كل حقل.</p><button class="cv-mini-btn" id="cv-tr-go">✅ موافق، ترجم</button> <button class="cv-mini-btn" onclick="cvTrClose()">إلغاء</button>');
  document.getElementById('cv-tr-go').onclick=async()=>{
    const tokens=cvProtectTokens();const results=[];let failed=0,quota=false;
    for(let i=0;i<F.length;i++){
      cvTrModal('<p>⏳ بيترجم... ('+(i+1)+'/'+F.length+') — '+F[i].label+'</p>');
      const f=F[i];let units;
      if(f.mode==='lines')units=f.value.split('\n');else if(f.mode==='csv')units=f.value.split(',');else units=[f.value];
      const outUnits=[];let bad=false;
      for(const u of units){
        if(!u.trim()||cvScriptOf(u)===tgt){outUnits.push(u);continue;}
        try{const t=await cvTranslateText(u.trim(),src,tgt,tokens);if(t===null){bad=true;outUnits.push(u);}else outUnits.push(t);}
        catch(e){if(e.message==='quota')quota=true;bad=true;outUnits.push(u);if(quota)break;}
      }
      if(quota){failed=F.length-i;break;}
      const translated=f.mode==='lines'?outUnits.join('\n'):(f.mode==='csv'?outUnits.map(x=>x.trim()).join(', '):outUnits[0]);
      if(bad)failed++;
      results.push({f,translated,bad});
    }
    if(quota){cvTrModal('<h3>⚠️ خدمة الترجمة المجانية وصلت للحد اليومي</h3><p>محتواك لسه زي ما هو ومفيش حاجة اتغيرت. جرّب بكرة، أو ترجم النصوص بنفسك (Google Translate مثلًا) والصقها في الحقول.</p><button class="cv-mini-btn" onclick="cvTrClose()">تمام</button>');return;}
    const rows=results.map((r,i)=>'<div style="border:1px solid var(--border,#ddd);border-radius:10px;padding:8px;margin-bottom:8px"><label style="font-weight:700;font-size:13px"><input type="checkbox" id="cv-tr-ck-'+i+'" '+(r.bad?'':'checked')+'> '+r.f.label+(r.bad?' <small style="color:#b45309">(جزء منها ما اتترجمش — اتسابت زي ما هي)</small>':'')+'</label>'
      +'<div style="font-size:12px;opacity:.75;margin:4px 0">الأصلي:</div><div style="white-space:pre-wrap;font-size:13px;background:rgba(0,0,0,.04);padding:6px;border-radius:6px">'+cvEsc(r.f.value)+'</div>'
      +'<div style="font-size:12px;opacity:.75;margin:6px 0 2px">المترجم (تقدر تعدّله):</div><textarea id="cv-tr-tx-'+i+'" rows="3" style="width:100%;font-size:13px;padding:6px;border-radius:6px;border:1px solid var(--border,#ccc)">'+cvEsc(r.translated)+'</textarea></div>').join('');
    cvTrModal('<h3 style="margin:0 0 8px">🔎 راجع الترجمة</h3>'+rows+'<button class="cv-mini-btn" id="cv-tr-apply">✅ طبّق المحدد</button> <button class="cv-mini-btn" onclick="cvTrClose()">❌ إلغاء (مفيش حاجة هتتغير)</button>');
    document.getElementById('cv-tr-apply').onclick=()=>{
      const backup=[];
      results.forEach((r,i)=>{if(document.getElementById('cv-tr-ck-'+i).checked){backup.push({f:r.f,old:r.f.value});r.f.set(document.getElementById('cv-tr-tx-'+i).value);}});
      window._cvTrBackup=backup;cvRenderProjectInputs();cvTrClose();
      const ban=document.getElementById('cv-tr-banner');
      if(ban){ban.style.display='block';ban.innerHTML='✅ اتطبّقت الترجمة على '+backup.length+' حقل. <button type="button" class="cv-mini-btn" onclick="cvTranslateUndo()">↩️ تراجع</button>';}
      if(typeof cvSaveDraft==='function')cvSaveDraft();
    };
  };
}
function cvTranslateUndo(){
  const b=window._cvTrBackup;if(!b||!b.length)return;
  b.forEach(x=>x.f.set(x.old));window._cvTrBackup=null;cvRenderProjectInputs();
  const ban=document.getElementById('cv-tr-banner');if(ban){ban.style.display='none';ban.innerHTML='';}
  if(typeof cvSaveDraft==='function')cvSaveDraft();
}

setTimeout(cvInitDraft,500);


/* ===================== ATS readability checker (errors / warnings / optional tips — kept separate) ===================== */
function cvIsEmail(x){return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(x);}
function cvIsUrlLike(x){return /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(x.trim());}
function cvPageCount(){const el=document.querySelector('#cv-preview .cv-page');if(!el)return 1;return Math.max(1,Math.ceil((el.scrollHeight-8)/1123));}
function cvValidate(d){
  const E=[],W=[],T=[];
  const add=(arr,msg,fix)=>arr.push({msg,fix});
  const all=[d.name,d.title,d.summary,d.coursework,...d.skillsArr,...d.certsArr.map(c=>c.name),...d.coursesArr,...d.trainingArr,...d.awardsArr,...d.pubsArr,...d.additionalArr,d.uniRaw,...d.projects.flatMap(p=>[p.title,p.org,p.dates,p.tech,...p.bullets])].filter(Boolean);
  // --- must-fix
  if(!d.name)add(E,'الاسم فاضي.','اكتب اسمك الكامل في أول حقل.');
  if(!d.email&&!d.phone)add(E,'مفيش إيميل ولا رقم تليفون — الشركة مش هتعرف تتواصل معاك.','ضيف إيميل مهني ورقم تليفون على الأقل.');
  if(d.email&&!cvIsEmail(d.email))add(E,'الإيميل شكله غير صحيح: '+d.email,'صحّحه بالشكل name@example.com.');
  [['LinkedIn',d.linkedin],['GitHub',d.github],['Portfolio',d.portfolio]].forEach(([n,v])=>{if(v&&!cvIsUrlLike(v))add(E,'رابط '+n+' شكله غير صحيح: '+v,'اكتبه بالشكل linkedin.com/in/اسمك (بدون مسافات).');});
  d.certsArr.forEach(c=>{if(c.url===''&&false){}});
  const ph=/(your name|اسمك بالكامل|lorem ipsum|example@|@example\.|\bxxx+\b|\[[^\]]{2,40}\]|\btodo\b|\bplaceholder\b|اسم جامعتك|اسم الجامعة)/i;
  const bad=all.filter(t=>ph.test(t));
  if(bad.length)add(E,'فيه نص افتراضي/Placeholder لسه موجود: "'+String(bad[0]).slice(0,60)+'"','استبدله بالبيانات الحقيقية أو احذفه قبل التصدير.');
  const yr=parseInt((d.gradLine.match(/(19|20)\d{2}/)||[])[0]||'0',10),cur=new Date().getFullYear();
  const graduated=d.gradLine.indexOf(d.L.graduated)===0;
  if(graduated&&yr>cur)add(E,'اخترت "متخرج" لكن سنة التخرج في المستقبل ('+yr+').','غيّر الحالة لـ"متوقع" أو صحّح السنة.');
  if(!yr)add(W,'سنة التخرج فاضية.','اكتب سنة التخرج الفعلية أو المتوقعة.');
  if(!graduated&&yr&&yr<cur)add(W,'الحالة "متوقع" لكن السنة ('+yr+') عدّت.','لو اتخرجت غيّر الحالة لـ"متخرج".');
  if(!graduated&&/\bgraduate[d]?\b|خريج/i.test(d.summary+' '+d.title))add(W,'استخدمت كلمة Graduate/خريج وانت لسه طالب.','استبدلها بـ Student / طالب.');
  // --- warnings
  if(d.phone&&!/^(\+|00)\d/.test(d.phone.replace(/\s/g,'')))add(W,'رقم التليفون من غير كود الدولة.','اكتبه بالشكل +20 100 123 4567.');
  if(!d.uniRaw)add(W,'اسم الجامعة غير مكتوب في قسم التعليم.','اكتب اسم جامعتك في حقل "اسم الجامعة".');
  if(!d.skillsArr.length&&!d.skillGroups)add(W,'مفيش مهارات مكتوبة.','ضيف مهاراتك التقنية الحقيقية (أنظمة الـATS بتدوّر عليها).');
  if(!d.projects.some(p=>p.kind==='project'||p.kind==='work'))add(W,'مفيش مشاريع ولا خبرة عملية.','ضيف على الأقل مشروع واحد حقيقي (لطلاب البرمجة ده أهم قسم).');
  d.projects.forEach(p=>{
    if(!p.bullets.length)add(W,'"'+p.title+'" من غير وصف.','اكتب 2–4 نقاط: عملت إيه + بإيه + النتيجة (لو حقيقية).');
    if(p.dates&&!/\d{4}/.test(p.dates)&&!/present|حالي|الآن/i.test(p.dates))add(W,'تاريخ "'+p.title+'" من غير سنة واضحة: '+p.dates,'استخدم صيغة زي Jul 2025 – Sep 2025.');
  });
  const fmts=new Set();d.projects.forEach(p=>{if(!p.dates)return;const f=/[A-Za-z]{3,9}\.?\s+\d{4}/.test(p.dates)?'Mon YYYY':(/\d{1,2}\/\d{4}/.test(p.dates)?'MM/YYYY':(/^\s*\d{4}\s*([-–—]\s*(\d{4}|present|حالي)?)?\s*$/i.test(p.dates)?'YYYY':'other'));fmts.add(f);});
  if(fmts.size>1)add(W,'صيغ التواريخ مش متناسقة ('+[...fmts].join(' / ')+').','وحّد الصيغة في كل المشاريع والخبرات.');
  const dup=(arr,label)=>{const seen={};arr.forEach(x=>{const k=String(x).toLowerCase().trim();if(seen[k])add(W,'مكرر في '+label+': '+x,'احذف التكرار.');seen[k]=1;});};
  dup(d.certsArr.map(c=>c.name),'الشهادات');dup(d.awardsArr,'الإنجازات');dup(d.coursesArr,'الكورسات');dup(d.projects.map(p=>p.title),'عناوين المشاريع');
  const sc=cvScriptOf(d.summary);if(sc&&sc!==d.lang)add(W,'الملخص المهني بلغة مختلفة عن لغة السيرة.','ترجمه أو غيّر لغة السيرة.');
  const mixed=d.projects.filter(p=>p.bullets.some(b=>{const x=cvScriptOf(b);return x&&x!==d.lang;}));
  if(mixed.length)add(W,'بعض أوصاف المشاريع بلغة مختلفة عن لغة السيرة.','استخدم زرار "ترجمة المحتوى" أو اكتبها بلغة موحّدة.');
  // --- أغلاط شائعة بتضر بالـATS (من كارت نصائح الـATS)
  if(['t2','t9','t16','t27','t28','t29'].includes(cvTemplate))add(W,'القالب المختار عمودين — بعض أنظمة الـATS بتخلط ترتيب الكلام في الأعمدة.','اختار قالب عليه ✔ (زي "كلاسيك ATS") لو هتقدّم عن طريق موقع الشركة.');
  if(cvIcons)add(W,'أيقونات التواصل شغالة — بعض الأنظمة بتتجاهل الأيقونات أو بتقراها رموز غريبة.','اقفل "أيقونات التواصل" واستخدم نص عادي (Email: ... | Phone: ...).');
  const rated=d.skillsArr.filter(s=>/(\d{2,3}\s*%|[★☆●○]{2,}|\b\d\s*\/\s*(5|10)\b|\((beginner|intermediate|advanced|expert)\)|[-–:]\s*(beginner|intermediate|advanced|expert)\b)/i.test(s));
  if(rated.length)add(W,'مهاراتك فيها تقييم (نسب أو نجوم أو مستوى) زي: "'+String(rated[0]).slice(0,40)+'".','اكتب اسم المهارة بس من غير نسبة أو نجوم — التقييم الذاتي مش بيفيد الـATS وبيدّي انطباع ضعيف.');
  const fancy=all.filter(x=>/[✔✓✅➤►▶★☆●◆■❖→➜☑]/.test(x));
  if(fancy.length)add(W,'فيه رموز خاصة (✔ ➤ ★ ...) في النص: "'+String(fancy[0]).slice(0,40)+'".','شيلها واستخدم النقط العادية — الـATS ممكن يقراها كحروف غريبة.');
  const personal=[d.summary,...d.additionalArr].filter(Boolean).filter(x=>/(marital|married|single|date of birth|\bDOB\b|\bage\s*:|religion|national id|\bgender\b|عزب|متزوج|تاريخ الميلاد|الديانة|الرقم القومي|رقم قومي|الحالة الاجتماعية|الجنس\s*:)/i.test(x));
  if(personal.length)add(W,'فيه بيانات شخصية مش مطلوبة (حالة اجتماعية / ميلاد / ديانة / رقم قومي...): "'+String(personal[0]).slice(0,40)+'".','شيلها — مش مطلوبة في السيرة الحديثة وممكن تضرك.');
  if(d.skillsArr.length>25)add(W,'عدد المهارات كبير ('+d.skillsArr.length+') — شكلها حشو.','ركّز على أهم 10–20 مهارة بتعرفها فعلاً وبتطلبها الوظيفة.');
  dup(d.skillsArr,'المهارات');
  const pages=cvPageCount();
  if(pages>2)add(W,'السيرة طالعة '+pages+' صفحات.','اختصر أو اخفِ أقسام غير مهمة (الأفضل صفحة واحدة للطلاب وصفحتين كحد أقصى).');
  // --- optional tips
  if(pages===2&&!d.projects.some(p=>p.kind==='work'))add(T,'السيرة صفحتين وانت مفيش عندك خبرة رسمية — الأفضل صفحة واحدة.','قلّل التفاصيل أو استخدم قالب "مضغوط".');
  if(!d.summary)add(T,'مفيش ملخص مهني (اختياري).','2–4 أسطر مخصصة للوظيفة بتساعد — بس مش لازم لو مفيش حاجة حقيقية تقولها.');
  else{const sm=document.getElementById('cv-summary');if(sm&&sm.dataset.auto==='1')add(T,'الملخص اتولّد تلقائي (قالب عام).','عدّله ليناسب الوظيفة المستهدفة ومهاراتك الفعلية.');
    if(d.summary.length>520)add(T,'الملخص طويل ('+d.summary.length+' حرف).','قصّره لـ2–4 أسطر.');}
  if(!document.getElementById('cv-title').value.trim()&&d.title)add(T,'المسمى الوظيفي ("'+d.title+'") اتحط تلقائي من تخصصك.','اكتب المسمى المطابق للوظيفة اللي بتقدم عليها.');
  d.projects.forEach(p=>p.bullets.forEach(b=>{if(/^(i\s|i'm|i am|my\s|was responsible|responsible for|أنا )/i.test(b))add(T,'نقطة بتبدأ بصيغة ضعيفة: "'+b.slice(0,50)+'..."','ابدأ بفعل قوي: Built / Developed / Implemented / صمّمت / طوّرت.');if(b.length>220)add(T,'نقطة طويلة جدًا في "'+p.title+'".','قسّمها لنقطتين.');}));
  d.certsArr.forEach(c=>{if(!/\d{4}/.test(c.name)&&!/[—–|-]/.test(c.name))add(T,'الشهادة "'+c.name+'" من غير جهة مانحة أو سنة.','اكتبها: الاسم — الجهة المانحة | السنة.');});
  const allB=d.projects.flatMap(p=>p.bullets);
  if(allB.length>=2&&!allB.some(b=>/\d/.test(b)))add(T,'مفيش أي رقم أو نتيجة في نقاط المشاريع.','لو فيه رقم حقيقي (عدد مستخدمين / نسبة تحسين / حجم بيانات) اكتبه — بيفرق في نظر الـRecruiter. ولو مفيش، متخترعش.');
  d.projects.forEach(p=>{if(p.bullets.length>6)add(T,'"'+p.title+'" فيه '+p.bullets.length+' نقاط.','خليها 3–5 نقاط أقوى.');});
  if(d.email){const lp=d.email.split('@')[0];if(/(cool|boy|girl|king|queen|gamer|lover|sweet|baby|ninja|killer|angel|crazy|sexy|love)/i.test(lp)||(lp.match(/\d/g)||[]).length>=5)add(T,'الإيميل شكله غير رسمي ('+d.email+').','استخدم إيميل بسيط باسمك الحقيقي (name.surname@gmail.com).');}
  if(!d.linkedin&&!d.github)add(T,'مفيش LinkedIn ولا GitHub.','ضيف لينك LinkedIn، ولو بتقدّم على وظيفة تقنية ضيف GitHub كمان.');
  add(T,'لا تضف أرقام أو نسب أو إنجازات مش حقيقية — الشركات بتتحقق منها في المقابلة.','');
  return {errors:E,warnings:W,tips:T};
}
function cvRenderCheck(res,open){
  const box=document.getElementById('cv-check-result');if(!box)return;
  const sec=(title,color,items)=>items.length?`<div style="margin:8px 0"><div style="font-weight:800;color:${color}">${title} (${items.length})</div>${items.map(i=>`<div style="padding:6px 8px;margin:4px 0;border-inline-start:4px solid ${color};background:rgba(0,0,0,.03);border-radius:6px;font-size:13px;line-height:1.7">${cvEsc(i.msg)}${i.fix?`<div style="opacity:.8">🔧 ${cvEsc(i.fix)}</div>`:''}</div>`).join('')}</div>`:'';
  const head=`<div style="font-weight:700;font-size:13px">🛡️ فحص ATS: <span style="color:#b91c1c">${res.errors.length} أخطاء</span> • <span style="color:#b45309">${res.warnings.length} تحذيرات</span> • <span style="color:#1d4ed8">${res.tips.length} اقتراحات اختيارية</span></div>`;
  box.innerHTML=head+(open||res.errors.length?sec('❌ أخطاء لازم تتصلح','#b91c1c',res.errors)+sec('⚠️ تحذيرات','#b45309',res.warnings)+sec('💡 اقتراحات اختيارية','#1d4ed8',res.tips):'<div style="font-size:12px;opacity:.7">دوس "فحص ATS" لعرض التفاصيل.</div>')+'<div style="font-size:11px;opacity:.65;margin-top:6px">ℹ️ الفحص ده تقدير داخلي بيراجع الأساسيات (التواصل، الأقسام، التواريخ، النصوص الافتراضية…) ومش بيضمن قبول السيرة في أي نظام ATS بعينه.</div>';
  box.style.display='block';
  // تنبيه ظاهر فوق المعاينة: الأغلاط والتحذيرات اللي لازم تتجنبها
  const top=document.getElementById('cv-top-alert');
  if(top){
    const list=[...res.errors.map(i=>({k:'❌',c:'#b91c1c',i})),...res.warnings.map(i=>({k:'⚠️',c:'#b45309',i}))];
    if(!list.length){
      top.innerHTML='<div style="padding:10px 12px;border-radius:10px;background:rgba(22,163,74,.1);border:1px solid rgba(22,163,74,.35);font-size:13px">✅ مفيش أخطاء أو تحذيرات واضحة في سيرتك. راجع الاقتراحات الاختيارية في قسم "فحص ATS" تحت.</div>';
    } else {
      top.innerHTML='<div style="padding:12px 14px;border-radius:10px;background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.45)"><div style="font-weight:800;font-size:13.5px;margin-bottom:6px">⚠️ قبل ما تنزّل السيرة — راجع الأغلاط دي وتجنّبها ('+list.length+')</div>'+list.map(x=>'<div style="padding:5px 8px;margin:4px 0;border-inline-start:4px solid '+x.c+';background:rgba(0,0,0,.03);border-radius:6px;font-size:12.5px;line-height:1.7">'+x.k+' '+cvEsc(x.i.msg)+(x.i.fix?'<div style="opacity:.85">🔧 '+cvEsc(x.i.fix)+'</div>':'')+'</div>').join('')+'<div style="font-size:11px;opacity:.7;margin-top:6px">عدّل بياناتك (زرار "عدّل البيانات") أو غيّر القالب، والتنبيهات هتتحدث لوحدها.</div></div>';
    }
    top.style.display='block';
  }
}
function cvRunCheck(open){ if(!cvLastData)return null; cvLastData=cvCollectData(); const r=cvValidate(cvLastData); cvRenderCheck(r,!!open); const t=document.getElementById('cv-ats-text'); if(t)t.textContent=cvBuildPlainText(cvLastData); return r; }
function cvToggle(id){const e=document.getElementById(id);if(e)e.style.display=e.style.display==='none'||!e.style.display?'block':'none';}

/* ===================== Job-description keyword matching (internal estimate only) ===================== */
const CV_KW=[
['JavaScript',['javascript','js','ecmascript','es6']],['TypeScript',['typescript']],['Python',['python']],['Java',['java']],['C#',['c#','c sharp','csharp']],['C++',['c++']],['PHP',['php']],['Go',['golang','go lang']],['Rust',['rust']],['Kotlin',['kotlin']],['Swift',['swift']],['Dart',['dart']],['Ruby',['ruby']],['SQL',['sql','t-sql','pl/sql']],['HTML',['html','html5']],['CSS',['css','css3']],['Bash',['bash','shell scripting']],['PowerShell',['powershell']],
['React',['react','reactjs','react.js']],['Angular',['angular','angularjs']],['Vue.js',['vue','vuejs','vue.js']],['Next.js',['next.js','nextjs']],['Node.js',['node.js','nodejs','node js']],['Express',['express','express.js','expressjs']],['NestJS',['nestjs']],['Django',['django']],['Flask',['flask']],['FastAPI',['fastapi']],['Spring Boot',['spring boot','spring']],['Laravel',['laravel']],['ASP.NET',['asp.net','asp.net core','.net core','.net','dotnet']],['Entity Framework',['entity framework','ef core']],['Flutter',['flutter']],['React Native',['react native']],['Bootstrap',['bootstrap']],['Tailwind CSS',['tailwind','tailwindcss']],['jQuery',['jquery']],['Redux',['redux']],
['TensorFlow',['tensorflow']],['PyTorch',['pytorch']],['Pandas',['pandas']],['NumPy',['numpy']],['Scikit-learn',['scikit-learn','sklearn']],['OpenCV',['opencv']],['Machine Learning',['machine learning','ml']],['Deep Learning',['deep learning']],['NLP',['nlp','natural language processing']],['Data Analysis',['data analysis','data analytics']],['Power BI',['power bi','powerbi']],['Tableau',['tableau']],['Excel',['excel']],
['MySQL',['mysql']],['PostgreSQL',['postgresql','postgres']],['MongoDB',['mongodb','mongo']],['SQL Server',['sql server','mssql']],['SQLite',['sqlite']],['Redis',['redis']],['Firebase',['firebase']],['Oracle',['oracle']],['Elasticsearch',['elasticsearch']],['NoSQL',['nosql']],
['AWS',['aws','amazon web services']],['Azure',['azure']],['Google Cloud',['gcp','google cloud']],['Docker',['docker']],['Kubernetes',['kubernetes','k8s']],['CI/CD',['ci/cd','cicd','continuous integration','continuous delivery']],['Jenkins',['jenkins']],['GitHub Actions',['github actions']],['Terraform',['terraform']],['Linux',['linux']],['Nginx',['nginx']],['DevOps',['devops']],
['Git',['git']],['GitHub',['github']],['GitLab',['gitlab']],['Jira',['jira']],['Postman',['postman']],['Swagger',['swagger','openapi']],['Figma',['figma']],['Visual Studio',['visual studio']],['VS Code',['vs code','vscode']],
['REST APIs',['rest','restful','rest api','rest apis','restful api']],['GraphQL',['graphql']],['Microservices',['microservices','micro-services']],['OOP',['oop','object-oriented','object oriented']],['Data Structures',['data structures']],['Algorithms',['algorithms']],['Design Patterns',['design patterns']],['SOLID',['solid principles','solid']],['Clean Architecture',['clean architecture']],['MVC',['mvc']],['System Design',['system design']],['Agile',['agile']],['Scrum',['scrum']],['Unit Testing',['unit testing','unit tests','unit test']],['TDD',['tdd','test-driven']],['Selenium',['selenium']],['Jest',['jest']],['JUnit',['junit']],['Cypress',['cypress']],['Authentication',['authentication','jwt','oauth']],
['Cybersecurity',['cybersecurity','cyber security','information security']],['Networking',['networking','tcp/ip']],['Penetration Testing',['penetration testing','pentesting','pen testing']],['SIEM',['siem']],['Wireshark',['wireshark']],['Cisco',['cisco','ccna']],
['Communication',['communication skills','communication']],['Teamwork',['teamwork','team player','collaboration']],['Problem Solving',['problem solving','problem-solving']],['Leadership',['leadership']]
];
function cvKwRegex(a){const e=a.replace(/[.*+?^${}()|[\]\\\/]/g,'\\$&');return new RegExp('(?<![a-z0-9+#.])'+e+'(?![a-z0-9+#])','i');}
const CV_KW_RE=CV_KW.map(([n,al])=>[n,al.map(cvKwRegex)]);
function cvKwFind(text){const out=[];CV_KW_RE.forEach(([n,res])=>{if(res.some(r=>r.test(text)))out.push(n);});return out;}
function cvJdParse(jd){
  const res={};let sec='mentioned';
  const lines=jd.split(/\n|(?<=[.;•·])\s+/).map(x=>x.trim()).filter(Boolean);
  lines.forEach(line=>{
    const isHead=(line.length<70&&/[:：]\s*$/.test(line))||/^(requirements?|qualifications?|nice to have|preferred|responsibilities|what you.?ll (need|do)|المتطلبات|المؤهلات|المسؤوليات)\b/i.test(line);
    if(isHead){ if(/nice to have|preferred|bonus|plus|good to have|advantage|مفضل|يفضل|ميزة/i.test(line))sec='preferred'; else if(/requirement|qualification|must|required|skills|you.?ll need|المتطلبات|المؤهلات|مطلوب/i.test(line))sec='required'; else if(/responsibilit|what you.?ll do|المسؤوليات/i.test(line))sec='mentioned'; }
    let mode=sec;
    if(/nice to have|preferred|bonus|a plus|good to have|advantage|desirable|مفضل|يفضل|ميزة/i.test(line))mode='preferred';
    else if(/must|required|essential|strong|proficien|solid|يجب|مطلوب/i.test(line))mode='required';
    cvKwFind(line.toLowerCase()).forEach(k=>{const r={required:3,preferred:2,mentioned:1};if(!res[k]||r[mode]>r[res[k]])res[k]=mode;});
  });
  const reqs=[];
  (jd.match(/\d+\s*\+?\s*(?:-\s*\d+\s*)?(?:years?|yrs?|سنوات|سنين)[^.\n]{0,60}/gi)||[]).forEach(m=>reqs.push({type:'years',text:m.trim()}));
  if(/\b(aws|azure|google cloud|ccna|security\+|pmp|scrum master)[^.\n]{0,15}certif/i.test(jd)||/certif(ied|ication)[^.\n]{0,30}\b(aws|azure|ccna|pmp)/i.test(jd))reqs.push({type:'cert',text:'شهادة معتمدة مذكورة في الإعلان'});
  return {kw:res,reqs};
}
function cvMatchJD(){
  const jd=(document.getElementById('cv-jd-input')||{}).value||'';const out=document.getElementById('cv-jd-result');if(!out)return;
  if(jd.trim().length<30){out.innerHTML='<div class="hl">الصق نص إعلان الوظيفة (30 حرف على الأقل).</div>';return;}
  const d=cvCollectData();cvLastData=d;
  const P=cvJdParse(jd);const kws=Object.keys(P.kw);
  if(!kws.length){out.innerHTML='<div class="hl">ما لقيتش مهارات تقنية معروفة في الإعلان. جرّب تلصق قسم المتطلبات كامل.</div>';return;}
  const work=d.projects.filter(p=>p.kind==='work'),pr=d.projects.filter(p=>p.kind!=='work');
  const secText={
    'المهارات':(d.skillsArr.join(' ')+' '+(d.skillGroups||[]).map(g=>g.k+' '+g.v).join(' ')).toLowerCase(),
    'الخبرة':work.map(p=>[p.title,p.org,p.tech,...p.bullets].join(' ')).join(' ').toLowerCase(),
    'المشاريع':pr.map(p=>[p.title,p.tech,...p.bullets].join(' ')).join(' ').toLowerCase(),
    'الملخص':d.summary.toLowerCase(),
    'الشهادات/الكورسات/التدريب':[...d.certsArr.map(c=>c.name),...d.coursesArr,...d.trainingArr,d.coursework].join(' ').toLowerCase()
  };
  const where={};kws.forEach(k=>{where[k]=Object.keys(secText).filter(sn=>cvKwFind(secText[sn]).includes(k));});
  const present=kws.filter(k=>where[k].length),missing=kws.filter(k=>!where[k].length);
  const weight={required:3,preferred:2,mentioned:1};
  const tot=kws.reduce((a,k)=>a+weight[P.kw[k]],0),got=present.reduce((a,k)=>a+weight[P.kw[k]],0);
  const pct=Math.round(100*got/tot);
  const tag=m=>m==='required'?'<b style="color:#b91c1c">إلزامي</b>':(m==='preferred'?'<b style="color:#1d4ed8">مفضّل</b>':'<span style="opacity:.7">مذكور</span>');
  const li=(k,extra)=>`<div style="padding:4px 0;border-bottom:1px dashed var(--border);font-size:13px">${cvEsc(k)} — ${tag(P.kw[k])}${extra||''}</div>`;
  const miss=(mode)=>missing.filter(k=>P.kw[k]===mode||(mode==='mentioned'&&P.kw[k]==='mentioned'));
  const missBlock=(title,list)=>list.length?`<div style="margin:8px 0"><b>${title}</b>${list.map(k=>`<label style="display:block;padding:3px 0;font-size:13px"><input type="checkbox" class="cv-jd-add" value="${cvEsc(k)}"> ${cvEsc(k)} — ${tag(P.kw[k])} <small style="opacity:.7">(علّم هنا لو بتعرفه فعلاً)</small></label>`).join('')}</div>`:'';
  const weak=present.filter(k=>where[k].length===1&&where[k][0]==='المهارات'&&(pr.length||work.length));
  const evidence=P.reqs.map(r=>{
    if(r.type==='years')return '<li>"'+cvEsc(r.text)+'" — '+(work.length?'راجع إن تواريخ خبرتك فعلاً تغطي المدة دي.':'<b>مفيش خبرة عملية مسجّلة في سيرتك تثبت ده.</b>')+'</li>';
    return '<li>'+cvEsc(r.text)+' — '+(d.certsArr.length?'راجع إن الشهادة المطلوبة موجودة فعلاً في قسم الشهادات.':'<b>مفيش شهادات مسجّلة في سيرتك.</b>')+'</li>';}).join('');
  out.innerHTML=`<div style="margin:10px 0;padding:10px;border-radius:10px;background:var(--primary-pale)"><div style="font-weight:800">تقدير التطابق الداخلي: ${pct}%</div><div style="font-size:12px;opacity:.8">ℹ️ ده تقدير تقريبي بيعتمد على مطابقة كلمات — مش نتيجة نظام ATS الحقيقي اللي عند الشركة، ومش مقياس لجودتك كمرشح.</div></div>
    <div style="margin:8px 0"><b>✅ مطلوبة وموجودة في سيرتك (${present.length})</b>${present.map(k=>li(k,' — في: '+where[k].join('، '))).join('')||'<div style="font-size:13px">—</div>'}</div>
    ${missBlock('❌ إلزامية وغير مذكورة',miss('required'))}${missBlock('➕ مفضّلة وغير مذكورة',miss('preferred'))}${missBlock('📄 مذكورة في الإعلان وغير مذكورة عندك',miss('mentioned'))}
    ${missing.length?'<button type="button" class="cv-mini-btn" onclick="cvJdAddSkills()">➕ ضيف اللي علّمته لقسم المهارات</button><div style="font-size:12px;opacity:.75;margin-top:4px">مش هنضيف أي مهارة من نفسنا — بس اللي انت تؤكد إنك بتعرفه فعلاً.</div>':''}
    ${weak.length?`<div style="margin:10px 0"><b>🔗 موجودة في المهارات بس من غير دليل في مشروع أو خبرة (${weak.length})</b><div style="font-size:13px">${weak.map(cvEsc).join('، ')} — لو استخدمتها فعلاً، اذكرها في وصف مشروع بشكل طبيعي (مثلاً: "Built … using ${cvEsc(weak[0])}").</div></div>`:''}
    ${evidence?'<div style="margin:10px 0"><b>🧾 متطلبات مفيش دليل عليها في سيرتك</b><ul style="margin:4px 0;padding-inline-start:18px;font-size:13px">'+evidence+'</ul></div>':''}
    <div style="font-size:12px;opacity:.8;margin-top:8px">💡 أماكن طبيعية لإضافة كلمة مفتاحية صحيحة: قسم المهارات (تحت التصنيف المناسب)، أو نقطة في وصف مشروع/خبرة استخدمتها فيه فعلاً، أو الملخص المهني. لو مش بتعرف المهارة، ما تضيفهاش.</div>`;
}
function cvJdAddSkills(){
  const picked=[...document.querySelectorAll('.cv-jd-add:checked')].map(x=>x.value);if(!picked.length){alert('علّم المهارات اللي بتعرفها فعلاً الأول.');return;}
  const ta=document.getElementById('cv-skills');let v=ta.value.trim();
  if(v.indexOf(':')>-1){const lines=v.split('\n');const i=lines.findIndex(l=>/^Other Technical Skills:/i.test(l));if(i>-1)lines[i]+=', '+picked.join(', ');else lines.push('Other Technical Skills: '+picked.join(', '));v=lines.join('\n');}
  else v=v?v+', '+picked.join(', '):picked.join(', ');
  ta.value=v;ta.dataset.touched='1';
  cvLastData=cvCollectData();cvRefreshPreview();cvRunCheck(false);cvMatchJD();if(typeof cvSaveDraft==='function')cvSaveDraft();
}

/* ===================== Export: real-text PDF (print) ===================== */
function cvSafeName(d){return (d.name||'CV').replace(/[^\p{L}\p{N}]+/gu,'_').replace(/^_+|_+$/g,'')||'CV';}
function cvPrintHTML(){
  const d=cvLastData||cvCollectData();
  const css=[...document.querySelectorAll('style')].map(x=>x.textContent).join('\n');
  const bleed=/^t(16|9|2|27|28|29)$/.test(cvTemplate);
  const extra=bleed?'@page{size:A4;margin:0}':'@page{size:A4;margin:12mm 14mm}.cv-page{padding:0 !important;min-height:0 !important}';
  return '<!doctype html><html lang="'+d.lang+'" dir="'+(d.lang==='ar'?'rtl':'ltr')+'"><head><meta charset="utf-8"><title>'+cvEsc(cvSafeName(d))+'_CV</title></head><body><div id="pdf-print-area">'+cvBuildHTML(d,cvTemplate)+'</div></body></html>';
}
function cvPrintPDF(btn){
  const st=document.getElementById('cv-pdf-status');
  if(!cvLastData){return;}
  const r=cvRunCheck(false);
  if(r&&r.errors.length&&!(btn&&btn.dataset.armed)){
    if(btn){btn.dataset.armed='1';const o=btn.textContent;btn.dataset.orig=o;btn.textContent='⚠️ فيه أخطاء — دوس تاني للتصدير رغم كده';setTimeout(()=>{btn.textContent=btn.dataset.orig;delete btn.dataset.armed;},6000);}
    cvRunCheck(true);return;
  }
  if(btn&&btn.dataset.armed){btn.textContent=btn.dataset.orig;delete btn.dataset.armed;}
  const old=document.getElementById('cv-print-frame');if(old)old.remove();
  const fr=document.createElement('iframe');fr.id='cv-print-frame';fr.setAttribute('aria-hidden','true');
  fr.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(fr);
  fr.onload=()=>{setTimeout(()=>{try{fr.contentWindow.focus();fr.contentWindow.print();}catch(e){if(st){st.style.display='block';st.textContent='⚠️ المتصفح منع نافذة الطباعة. جرّب Ctrl+P بعد ما تفتح الصفحة في متصفح عادي.';}}},250);};
  fr.srcdoc=cvPrintHTML();
  if(st){st.style.display='block';st.textContent='📄 في نافذة الطباعة اختار "Save as PDF / حفظ كـ PDF" — النص هيفضل قابل للتحديد والبحث والروابط شغالة.';}
}

/* ===================== Export: real .docx (no external library; minimal ZIP writer) ===================== */
function cvCrc32(buf){let c,crc=-1;if(!cvCrc32.t){cvCrc32.t=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;cvCrc32.t[n]=c;}}for(let i=0;i<buf.length;i++)crc=(crc>>>8)^cvCrc32.t[(crc^buf[i])&255];return (crc^-1)>>>0;}
function cvZip(files){
  const enc=new TextEncoder(),chunks=[],central=[];let off=0;
  const u16=v=>[v&255,(v>>8)&255],u32=v=>[v&255,(v>>8)&255,(v>>16)&255,(v>>>24)&255];
  files.forEach(f=>{
    const name=enc.encode(f.name),data=typeof f.data==='string'?enc.encode(f.data):f.data,crc=cvCrc32(data);
    const lh=[0x50,0x4b,3,4,...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0x21),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0)];
    chunks.push(new Uint8Array(lh),name,data);
    central.push({name,crc,size:data.length,off});
    off+=lh.length+name.length+data.length;
  });
  const cdStart=off;
  central.forEach(c=>{
    const ch=[0x50,0x4b,1,2,...u16(20),...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0x21),...u32(c.crc),...u32(c.size),...u32(c.size),...u16(c.name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(c.off)];
    chunks.push(new Uint8Array(ch),c.name);off+=ch.length+c.name.length;
  });
  const cdSize=off-cdStart;
  chunks.push(new Uint8Array([0x50,0x4b,5,6,0,0,0,0,...u16(central.length),...u16(central.length),...u32(cdSize),...u32(cdStart),0,0]));
  let total=0;chunks.forEach(c=>total+=c.length);const out=new Uint8Array(total);let p=0;chunks.forEach(c=>{out.set(c,p);p+=c.length;});return out;
}
function cvXml(t){return String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');}
function cvDocxBuild(d){
  const rtl=d.lang==='ar',L=d.L,rels=[];
  const rpr=(o)=>'<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>'+(o&&o.b?'<w:b/><w:bCs/>':'')+(o&&o.i?'<w:i/><w:iCs/>':'')+(o&&o.color?'<w:color w:val="'+o.color+'"/>':'')+'<w:sz w:val="'+((o&&o.sz)||21)+'"/><w:szCs w:val="'+((o&&o.sz)||21)+'"/>'+(rtl?'<w:rtl/>':'')+'</w:rPr>';
  const run=(t,o)=>'<w:r>'+rpr(o)+'<w:t xml:space="preserve">'+cvXml(t)+'</w:t></w:r>';
  const linkRun=(t,url,o)=>{const id='rId'+(100+rels.length);rels.push({id,url});return '<w:hyperlink r:id="'+id+'" w:history="1">'+run(t,Object.assign({color:'0563C1'},o||{}))+'</w:hyperlink>';};
  const urlOf=x=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)?'mailto:'+x:(/^(https?:\/\/)/i.test(x)?x:(cvIsUrlLike(x)?'https://'+x:null));
  const para=(inner,o)=>'<w:p><w:pPr>'+(o&&o.style?'<w:pStyle w:val="'+o.style+'"/>':'')+(o&&o.bullet?'<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>':'')+(o&&o.keep?'<w:keepNext/>':'')+(rtl?'<w:bidi/>':'')+(o&&o.after!==undefined?'<w:spacing w:before="'+(o.before||0)+'" w:after="'+o.after+'"/>':'')+(o&&o.center?'<w:jc w:val="center"/>':'')+'</w:pPr>'+inner+'</w:p>';
  const P=[];
  P.push(para(run(d.name,{b:1,sz:36}),{style:'Title',center:1,after:40}));
  if(d.title)P.push(para(run(d.title,{i:1,sz:24}),{center:1,after:40}));
  const ci=[];[d.phone,d.email,d.location,d.linkedin,d.portfolio,d.github].filter(Boolean).forEach(x=>{const u=urlOf(x);ci.push(u&&x!==d.location&&x!==d.phone?linkRun(x,u):run(x));});
  if(ci.length)P.push(para(ci.map((x,i)=>i?run('  |  ')+x:x).join(''),{center:1,after:120}));
  const h=t=>para(run(t,{b:1,sz:24}),{style:'Heading1',keep:1,before:200,after:60});
  const work=d.projects.filter(p=>p.kind==='work'),pr=d.projects.filter(p=>p.kind==='project'),vol=d.projects.filter(p=>p.kind==='volunteer');
  const bullets=a=>a.map(b=>para(run(b),{bullet:1,after:20}));
  const role=p=>[para(run(p.title,{b:1}),{keep:1,after:0})].concat(p.org?[para(run(p.org),{after:0})]:[],p.dates?[para(run(p.dates,{i:1}),{after:20})]:[],bullets(p.bullets));
  const S={};
  if(d.summary)S.summary=[h(L.summary),para(run(d.summary),{after:40})];
  if(work.length)S.experience=[h(L.experience)].concat(...work.map(role));
  if(pr.length)S.projects=[h(L.projects)].concat(...pr.map(p=>{
    const sub=[p.org,p.dates].filter(Boolean).join(' | ');
    const extra=[];if(p.github){const u=urlOf(p.github);extra.push(para(run('GitHub: ')+(u?linkRun(p.github,u):run(p.github)),{bullet:1,after:20}));}
    if(p.demo){const u=urlOf(p.demo);extra.push(para(run('Live Demo: ')+(u?linkRun(p.demo,u):run(p.demo)),{bullet:1,after:20}));}
    return [para(run(p.title,{b:1}),{keep:1,after:0})].concat(sub?[para(run(sub),{after:0})]:[],p.tech?[para(run(L.tech+' ',{b:1})+run(p.tech),{after:20})]:[],bullets(p.bullets),extra);}));
  S.education=[h(L.education),para(run(L.degree+d.trackName,{b:1}),{after:0})].concat(d.uniRaw?[para(run(d.uniRaw),{after:0})]:[],[para(run(d.gradLine),{after:0})],d.gpa?[para(run('GPA: '+d.gpa),{after:0})]:[],d.coursework?[para(run(L.coursework+' ',{b:1})+run(d.coursework),{after:20})]:[]);
  if(d.skillGroups)S.skills=[h(L.skills)].concat(d.skillGroups.map(g=>para((g.k?run(g.k+': ',{b:1}):'')+run(g.v),{after:20})));
  else if(d.skillsArr.length)S.skills=[h(L.skills),para(run(d.skillsArr.join(', ')),{after:20})];
  if(d.certsArr.length)S.certs=[h(L.certs)].concat(d.certsArr.map(c=>{const u=c.url?urlOf(c.url):null;return para(run(c.name)+(u?run(' (')+linkRun(c.url,u)+run(')'):''),{after:20});}));
  if(d.coursesArr.length)S.courses=[h(L.courses)].concat(d.coursesArr.map(c=>para(run(c),{after:20})));
  if(d.trainingArr.length)S.training=[h(L.training)].concat(d.trainingArr.map(c=>para(run(c),{after:20})));
  if(d.awardsArr.length)S.awards=[h(L.awards.replace(/:\s*$/,''))].concat(bullets(d.awardsArr));
  if(d.pubsArr.length)S.publications=[h(L.publications)].concat(bullets(d.pubsArr));
  if(vol.length)S.volunteer=[h(L.volunteer)].concat(...vol.map(role));
  if(d.languagesArr.length)S.languages=[h(L.languages)].concat(d.languagesArr.map(x=>para(run(x),{after:20})));
  if(d.additionalArr.length)S.additional=[h(L.additional)].concat(bullets(d.additionalArr));
  cvOrderFor(cvTemplate).forEach(k=>{if(S[k])S[k].forEach(x=>P.push(x));});
  const NS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const doc='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document '+NS+'><w:body>'+P.join('')+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="850" w:bottom="720" w:left="850" w:header="400" w:footer="400" w:gutter="0"/>'+(rtl?'<w:bidi/>':'')+'</w:sectPr></w:body></w:document>';
  const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles '+NS+'><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="40" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style></w:styles>';
  const numbering='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering '+NS+'><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="260"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';
  const docRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>'+rels.map(r=>'<Relationship Id="'+r.id+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="'+cvXml(r.url)+'" TargetMode="External"/>').join('')+'</Relationships>';
  const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
  const rootRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>';
  const core='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>'+cvXml(d.name+' - CV')+'</dc:title><dc:creator>'+cvXml(d.name)+'</dc:creator></cp:coreProperties>';
  return cvZip([{name:'[Content_Types].xml',data:ct},{name:'_rels/.rels',data:rootRels},{name:'word/document.xml',data:doc},{name:'word/styles.xml',data:styles},{name:'word/numbering.xml',data:numbering},{name:'word/_rels/document.xml.rels',data:docRels},{name:'docProps/core.xml',data:core}]);
}
function cvDownloadDOCX(btn){
  const st=document.getElementById('cv-pdf-status');
  if(!cvLastData)return;
  const r=cvRunCheck(false);
  if(r&&r.errors.length&&!(btn&&btn.dataset.armed)){
    if(btn){btn.dataset.armed='1';btn.dataset.orig=btn.textContent;btn.textContent='⚠️ فيه أخطاء — دوس تاني للتصدير رغم كده';setTimeout(()=>{btn.textContent=btn.dataset.orig;delete btn.dataset.armed;},6000);}
    cvRunCheck(true);return;
  }
  if(btn&&btn.dataset.armed){btn.textContent=btn.dataset.orig;delete btn.dataset.armed;}
  try{
    const bytes=cvDocxBuild(cvLastData);
    const blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=cvSafeName(cvLastData)+'_CV.docx';document.body.appendChild(a);a.click();
    setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1500);
    if(st){st.style.display='block';st.textContent='✅ اتنزّل ملف Word قابل للتعديل (نص حقيقي، بدون جداول أو صور).'+(cvManual?' ⚠️ تعديلاتك اليدوية على المعاينة مش داخلة في ملف Word (بيتبني من البيانات) — عدّل فيه مباشرة.':'');}
  }catch(e){if(st){st.style.display='block';st.textContent='⚠️ حصلت مشكلة وقت إنشاء ملف Word. بياناتك سليمة — جرّب تاني أو استخدم PDF النصي.';}}
}


/* Ctrl+P / browser print while the CV is on screen: the app-wide print rule hides everything except #pdf-print-area,
   so we mirror the CV there for the duration of the print (this used to print a blank page). */
window.addEventListener('beforeprint',()=>{
  const out=document.getElementById('cv-output');
  if(!out||out.style.display==='none'||!cvLastData)return;
  let host=document.getElementById('pdf-print-area');
  if(host&&host.children.length)return;                 // another feature (e.g. GPA report) is already using it
  const bleed=/^t(16|9|2|27|28|29)$/.test(cvTemplate);
  const st=document.createElement('style');st.id='cv-bp-style';
  st.textContent=(bleed?'@page{size:A4;margin:0}':'@page{size:A4;margin:12mm 14mm}.cv-page{padding:0 !important;min-height:0 !important}')+'#pdf-print-area,#pdf-print-area *{visibility:visible !important}#pdf-print-area .cv-page{box-shadow:none !important;margin:0 !important;max-width:none !important;width:auto !important;border:0 !important}#pdf-print-area .cv-c-h{break-after:avoid}#pdf-print-area .cv-c-item,#pdf-print-area li{break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}';
  document.head.appendChild(st);
  if(!host){host=document.createElement('div');host.id='pdf-print-area';host.dataset.cvCreated='1';document.body.appendChild(host);}
  host.dataset.cvTmp='1';host.dir=cvLastData.lang==='ar'?'rtl':'ltr';host.innerHTML=cvBuildHTML(cvLastData,cvTemplate);
});
window.addEventListener('afterprint',()=>{
  const h=document.querySelector('#pdf-print-area[data-cv-tmp]');
  if(h){if(h.dataset.cvCreated)h.remove();else{h.innerHTML='';h.removeAttribute('data-cv-tmp');h.removeAttribute('dir');}}
  const st=document.getElementById('cv-bp-style');if(st)st.remove();
});

/* Clickable links that keep the original look (inherit color, no underline) — links survive PDF/print as real link annotations */
function cvLinkifyPart(raw){
  raw=String(raw);const t=cvEsc(raw);
  const a=(txt,href)=>`<a href="${cvEsc(href)}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none">${cvEsc(txt)}</a>`;
  const em=raw.match(/[^\s@|]+@[^\s@|]+\.[^\s@|]{2,}/);
  if(em)return t.replace(cvEsc(em[0]),a(em[0],'mailto:'+em[0]));
  const u=raw.match(/(?:https?:\/\/)?(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?:\/[A-Za-z0-9\-._~:\/?#@!$&()*+,;=%]*)?/);
  if(u&&!/^\d/.test(u[0])){const href=/^https?:\/\//i.test(u[0])?u[0]:'https://'+u[0];return t.replace(cvEsc(u[0]),a(u[0],href));}
  return t;
}


/* ===================== Suggested well-known certifications per track (suggestions only — nothing is added automatically) ===================== */
const CV_CERTS={
 aws:'AWS Certified Cloud Practitioner — Amazon Web Services',az900:'Microsoft Certified: Azure Fundamentals (AZ-900) — Microsoft',itsup:'Google IT Support Professional Certificate — Coursera (Google)',
 gda:'Google Data Analytics Professional Certificate — Coursera (Google)',gcy:'Google Cybersecurity Professional Certificate — Coursera (Google)',sec:'CompTIA Security+ — CompTIA',net:'CompTIA Network+ — CompTIA',ccna:'Cisco Certified Network Associate (CCNA) — Cisco',
 ai900:'Microsoft Certified: Azure AI Fundamentals (AI-900) — Microsoft',dp900:'Microsoft Certified: Azure Data Fundamentals (DP-900) — Microsoft',pl300:'Microsoft Certified: Power BI Data Analyst Associate (PL-300) — Microsoft',ibmds:'IBM Data Science Professional Certificate — Coursera (IBM)',
 metafe:'Meta Front-End Developer Professional Certificate — Coursera (Meta)',metabe:'Meta Back-End Developer Professional Certificate — Coursera (Meta)',gpm:'Google Project Management Professional Certificate — Coursera (Google)',capm:'Certified Associate in Project Management (CAPM) — PMI',
 ielts:'IELTS Academic — British Council / IDP',gmkt:'Google Digital Marketing & E-commerce Professional Certificate — Coursera (Google)',hub:'HubSpot Inbound Marketing Certification — HubSpot Academy',mos:'Microsoft Office Specialist: Excel Associate — Microsoft',bmc:'Bloomberg Market Concepts (BMC) — Bloomberg',adobe:'Adobe Certified Professional — Adobe',tf:'HashiCorp Certified: Terraform Associate — HashiCorp'
};
const CV_CERT_BY_TRACK={
 cs:['aws','az900','itsup','metabe'],se:['aws','az900','metabe','metafe'],wd:['metafe','metabe','aws'],mobiledev:['metafe','aws','az900'],it:['itsup','net','ccna','az900'],is:['az900','dp900','pl300','itsup'],ce:['itsup','net','ccna'],
 ai:['ai900','ibmds','aws'],ml:['ai900','ibmds','aws'],ds:['gda','ibmds','pl300','dp900'],dataeng:['dp900','aws','az900'],bi:['pl300','gda','dp900'],dba:['dp900','aws'],bioinfo:['ibmds','gda'],
 cyber:['gcy','sec','ccna','net'],digitalforensics:['gcy','sec'],netzeng:['ccna','net','sec'],cloud:['aws','az900','tf'],devops:['aws','az900','tf'],iot:['ccna','aws'],blockchain:['aws'],
 marketing:['gmkt','hub'],business:['gpm','capm','mos'],mis:['pl300','gpm','az900'],accounting:['mos','bmc'],finance:['bmc','mos'],hr:['gpm','mos'],
 english:['ielts'],translation:['ielts'],education:['ielts'],graphic:['adobe'],multimedia:['adobe'],pr:['gmkt','hub'],media:['gmkt','hub']
};
function cvRenderCertSuggest(){
  const box=document.getElementById('cv-cert-suggest');if(!box)return;
  const sel=document.getElementById('cv-track');const ids=(sel&&CV_CERT_BY_TRACK[sel.value])||[];
  if(!ids.length){box.innerHTML='';return;}
  box.innerHTML='<div style="font-size:12px;opacity:.85;margin-bottom:4px">📌 شهادات معروفة في مجالك (اقتراحات بس — ضيف اللي <b>خدته فعلاً</b>، وبعدين كمّل السنة ورابط التحقق):</div>'+ids.map(k=>'<button type="button" class="cv-mini-btn" style="margin:2px" onclick="cvAddCert(\''+k+'\')">➕ '+cvEsc(CV_CERTS[k].split(' — ')[0])+'</button>').join('');
}
function cvAddCert(k){
  const ta=document.getElementById('cv-certs');if(!ta||!CV_CERTS[k])return;
  if(ta.value.toLowerCase().includes(CV_CERTS[k].split(' — ')[0].toLowerCase()))return;
  ta.value=(ta.value.trim()?ta.value.replace(/\s+$/,'')+'\n':'')+CV_CERTS[k];
  ta.dispatchEvent(new Event('input',{bubbles:true}));
}

/* ---- Classic ATS templates (t11-t15): centered/left header, caps headings with rule, bold row + right-aligned date, italic sub-line ---- */
function cvBoldLead(t){const m=String(t).match(/^(.*?)(\s[—–-]\s.*)$/);return m?`<b>${cvEsc(m[1])}</b>${cvEsc(m[2])}`:`<b>${cvEsc(t)}</b>`;}
function cvBuildClassic(d,tpl){
  const L=d.L;
  const sec=(title,body)=>`<div class="cv-c-sec"><div class="cv-c-h">${title}</div>${body}</div>`;
  const ul=(arr)=>arr.length?`<ul class="cv-c-ul">${arr.join('')}</ul>`:'';
  const li=(x)=>`<li>${x}</li>`;
  const roleItem=p=>`<div class="cv-c-item"><div class="cv-c-row"><span>${cvEsc(p.title)}</span></div>${p.org?`<div class="cv-c-sub">${cvEsc(p.org)}</div>`:''}${p.dates?`<div class="cv-c-sub">${cvEsc(p.dates)}</div>`:''}${ul(p.bullets.map(b=>li(cvEsc(b))))}</div>`;
  const projItem=p=>{const extra=[];if(p.github)extra.push(li('GitHub: '+cvLinkifyPart(p.github)));if(p.demo)extra.push(li('Live Demo: '+cvLinkifyPart(p.demo)));
    return `<div class="cv-c-item"><div class="cv-c-row"><span>${cvEsc(p.title)}</span></div>${p.org?`<div class="cv-c-sub">${cvEsc(p.org)}${p.dates?' | '+cvEsc(p.dates):''}</div>`:(p.dates?`<div class="cv-c-sub">${cvEsc(p.dates)}</div>`:'')}${p.tech?`<div class="cv-c-sub"><b>${L.tech}</b> ${cvEsc(p.tech)}</div>`:''}${ul(p.bullets.map(b=>li(cvEsc(b))).concat(extra))}</div>`;};
  const work=d.projects.filter(p=>p.kind==='work'),pr=d.projects.filter(p=>p.kind==='project'),vol=d.projects.filter(p=>p.kind==='volunteer');
  const summary=d.summary?sec(L.summary,`<div class="cv-c-text">${cvEsc(d.summary)}</div>`):'';
  const exp=work.length?sec(L.experience,work.map(roleItem).join('')):'';
  const projs=pr.length?sec(L.projects,pr.map(projItem).join('')):'';
  const edu=sec(L.education,`<div class="cv-c-item"><div class="cv-c-row"><span>${L.degree}${cvEsc(d.trackName)}</span></div><div class="cv-c-sub">${L.university}</div><div class="cv-c-sub">${cvEsc(d.gradLine)}</div>${d.gpa?`<div class="cv-c-sub">GPA: ${cvEsc(d.gpa)}</div>`:''}${d.coursework?`<div class="cv-c-sub" style="margin-top:3px"><b>${L.coursework}</b> ${cvEsc(d.coursework)}</div>`:''}</div>`);
  const skillBody=d.skillGroups?d.skillGroups.map(g=>`<div class="cv-c-text">${g.k?`<b>${cvEsc(g.k)}:</b> `:''}${cvEsc(g.v)}</div>`).join(''):(d.skillsArr.length?`<div class="cv-c-text">${d.skillsArr.map(cvEsc).join(', ')}</div>`:'');
  const skills=skillBody?sec(L.skills,skillBody):'';
  const certs=d.certsArr.length?sec(L.certs,d.certsArr.map(c=>`<div class="cv-c-text">${cvCertLine(c)}</div>`).join('')):'';
  const training=d.trainingArr.length?sec(L.training,d.trainingArr.map(t=>`<div class="cv-c-text">${cvBoldLead(t)}</div>`).join('')):'';
  const awards=d.awardsArr.length?sec(L.awards.replace(/:\s*$/,''),ul(d.awardsArr.map(a=>li(cvEsc(a))))):'';
  const volunteer=vol.length?sec(L.volunteer,vol.map(roleItem).join('')):'';
  const langs=sec(L.languages,d.languagesArr.map(x=>`<div class="cv-c-text">${cvEsc(x)}</div>`).join(''));
  const add=d.additionalArr.length?sec(L.additional,ul(d.additionalArr.map(a=>li(cvEsc(a))))):'';
  const courses=d.coursesArr.length?sec(L.courses,d.coursesArr.map(c=>`<div class="cv-c-text">${cvBoldLead(c)}</div>`).join('')):'';
  const pubs=d.pubsArr.length?sec(L.publications,ul(d.pubsArr.map(a=>li(cvEsc(a))))):'';
  const SEC={summary,experience:exp,projects:projs,education:edu,skills,certs,courses,training,awards,publications:pubs,volunteer,languages:langs,additional:add};
  const ORD=cvOrderFor(tpl);
  const part=keys=>ORD.filter(k=>keys.includes(k)).map(k=>SEC[k]).join('');
  if(tpl==='t16'||tpl==='t27'||tpl==='t28'){
    const contactSide=sec(L.contact,`<div class="cv-c-text">${cvContactStack(d)}</div>`);
    return `<div class="cv-page cv-classic cv-tpl-${tpl}" dir="${d.lang==='ar'?'rtl':'ltr'}">
    <div class="cv-c-side">${contactSide}${part(['skills','certs','courses','languages'])}</div>
    <div class="cv-c-main">
      <div class="cv-c-head"><div class="cv-c-name">${cvEsc(d.name)}</div>${d.title?`<div class="cv-c-title">${cvEsc(d.title)}</div>`:''}</div>
      ${part(['summary','experience','projects','education','training','awards','publications','volunteer','additional'])}
    </div></div>`;
  }
  if(tpl==='t29'){
    return `<div class="cv-page cv-classic cv-tpl-t29" dir="${d.lang==='ar'?'rtl':'ltr'}">
    <div class="cv-c-head"><div class="cv-c-name">${cvEsc(d.name)}</div>${d.title?`<div class="cv-c-title">${cvEsc(d.title)}</div>`:''}<div class="cv-c-contact">${cvContactHTML(d)}</div></div>
    <div class="cv-c-cols">
      <div class="cv-c-main">${part(['summary','experience','projects','education','training','awards','publications','volunteer','additional'])}</div>
      <div class="cv-c-side">${part(['skills','certs','courses','languages'])}</div>
    </div></div>`;
  }
  return `<div class="cv-page cv-classic cv-tpl-${tpl}" dir="${d.lang==='ar'?'rtl':'ltr'}">
    <div class="cv-c-head">
      <div class="cv-c-name">${cvEsc(d.name)}</div>
      ${d.title?`<div class="cv-c-title">${cvEsc(d.title)}</div>`:''}
      <div class="cv-c-contact">${tpl==='t26'?cvContactStack(d):cvContactHTML(d)}</div>
    </div>
    ${part(CV_SEC_KEYS)}
  </div>`;
}
function cvApplyStyle(html,tpl){
  const st=[];
  if(cvFont!=='auto'&&CV_FONT_STACKS[cvFont]){
    const rtl=/class="cv-page[^"]*"\s+dir="rtl"/.test(html);
    st.push('font-family:'+CV_FONT_STACKS[cvFont]+(rtl&&cvFont!=='cairo'?",'Cairo',Tahoma,sans-serif":''));
  }
  if(cvColorSet&&cvColor)st.push('--cv-accent:'+cvColor);
  if(cvSizeDelta!==0&&CV_BASE_FS[tpl])st.push('--cv-fs:'+(CV_BASE_FS[tpl]+cvSizeDelta)+'px');
  const at=(cvAlign!=='auto'?' data-al="'+cvAlign+'"':'')+(cvSpace!=='auto'?' data-sp="'+cvSpace+'"':'')+(cvDiv!=='auto'?' data-dv="'+cvDiv+'"':'');
  const cls=cvColorSet?'cv-has-accent ':'';
  if(!st.length&&!at&&!cls)return html;
  return html.replace('<div class="cv-page ','<div'+(st.length?' style="'+st.join(';')+'"':'')+at+' class="cv-page '+cls);
}
let cvManual=null,cvLastBase='';
function cvBuildHTML(d,tpl){
  tpl=CV_TEMPLATES[tpl]?tpl:'t11';
  const html=cvApplyStyle(cvBuildHTMLRaw(d,tpl),tpl);
  if(cvManual){
    if(cvManual.base===html){cvLastBase=html;return cvManual.edited;}   // nothing else changed: keep the user's hand edits
    const _re=/<div\b[^>]*class="cv-page[^"]*"[^>]*>/,_a=cvManual.base.match(_re),_b=html.match(_re),_c=cvManual.edited.match(_re);if(_a&&_b&&_c&&cvManual.base.replace(_re,'')===html.replace(_re,'')){const ed=cvManual.edited.replace(_re,()=>_b[0]);cvManual={base:html,edited:ed};cvLastBase=html;return ed;}cvManual=null;cvEditNotice(true);                                     // template/style/data changed: rebuild from scratch
  }
  cvLastBase=html;return html;
}
function cvBuildHTMLRaw(d,tpl){
  if(tpl==='t2'||tpl==='t9')return cvBuildT2(d,tpl);
  if(tpl==='t3'||tpl==='t10')return cvBuildT3(d,tpl);
  if(/^t(1|4|5|6|7|8)$/.test(tpl))return cvBuildT1(d,tpl);
  return cvBuildClassic(d,tpl);
}
function cvSelectTemplate(key,btn){
  if(!CV_TEMPLATES[key])return;
  cvTemplate=key; cvSecOrder=null;
  document.querySelectorAll('#cv-tpl-box .cv-tpl-swatch[data-tpl]').forEach(b=>b.classList.toggle('active',b.dataset.tpl===key));
  cvRefreshPreview(); if(typeof cvSaveDraft==='function')cvSaveDraft();
}

function cvBuildPlainText(d){
  const L=d.L,S={};
  const role=(p)=>{const o=[p.title];if(p.org)o.push(p.org);if(p.dates)o.push(p.dates);p.bullets.forEach(b=>o.push('• '+b));o.push('');return o;};
  const work=d.projects.filter(p=>p.kind==='work'),pr=d.projects.filter(p=>p.kind==='project'),vol=d.projects.filter(p=>p.kind==='volunteer');
  if(d.summary)S.summary=[L.summary,d.summary,''];
  if(work.length)S.experience=[L.experience].concat(...work.map(role));
  if(pr.length)S.projects=[L.projects].concat(...pr.map(p=>{const o=[p.title];if(p.org||p.dates)o.push([p.org,p.dates].filter(Boolean).join(' | '));if(p.tech)o.push(L.tech+' '+p.tech);p.bullets.forEach(b=>o.push('• '+b));if(p.github)o.push('• GitHub: '+p.github);if(p.demo)o.push('• Live Demo: '+p.demo);o.push('');return o;}));
  S.education=[L.education,L.degree+d.trackName].concat(d.uniRaw?[d.uniRaw]:[],[d.gradLine],d.gpa?['GPA: '+d.gpa]:[],d.coursework?[L.coursework+' '+d.coursework]:[],['']);
  if(d.skillGroups)S.skills=[L.skills].concat(d.skillGroups.map(g=>g.k?g.k+': '+g.v:g.v),['']);
  else if(d.skillsArr.length)S.skills=[L.skills,d.skillsArr.join(', '),''];
  if(d.certsArr.length)S.certs=[L.certs].concat(d.certsArr.map(c=>c.url?`${c.name} (${c.url})`:c.name),['']);
  if(d.coursesArr.length)S.courses=[L.courses].concat(d.coursesArr,['']);
  if(d.trainingArr.length)S.training=[L.training].concat(d.trainingArr,['']);
  if(d.awardsArr.length)S.awards=[L.awards.replace(/:\s*$/,'')].concat(d.awardsArr.map(a=>'• '+a),['']);
  if(d.pubsArr.length)S.publications=[L.publications].concat(d.pubsArr.map(a=>'• '+a),['']);
  if(vol.length)S.volunteer=[L.volunteer].concat(...vol.map(role));
  if(d.languagesArr.length)S.languages=[L.languages].concat(d.languagesArr,['']);
  if(d.additionalArr.length)S.additional=[L.additional].concat(d.additionalArr.map(a=>'• '+a));
  const o=[d.name];
  if(d.title)o.push(d.title);
  o.push('');
  d.contactLines.forEach(l=>o.push(l.join(' | ')));
  o.push('');
  cvOrderFor(cvTemplate).forEach(k=>{if(S[k])S[k].forEach(x=>o.push(x));});
  return o.join('\n').trim();
}

function cvGenerate(){
  const data=cvCollectData();
  if(!data.name){const nm=document.getElementById('cv-name');alert(data.lang==='ar'?'اكتب اسمك الأول قبل ما تجهّز السيرة الذاتية.':'Please enter your full name first.');if(nm){nm.focus();}return;}
  cvLastData=data;
  const html=cvBuildHTML(data,cvTemplate);
  const text=cvBuildPlainText(data);
  document.getElementById('cv-preview').innerHTML=html;
  document.getElementById('cv-preview').dataset.plaintext=text;
  document.getElementById('cv-output').style.display='block';
  document.getElementById('cv-form-wrap').style.display='none';
  cvRenderSecPanel();
  try{cvRunCheck(true);}catch(e){}
  try{cvEditInit();}catch(e){}
  document.getElementById('cv-output').scrollIntoView({behavior:'smooth',block:'start'});
}

function cvReset(){
  document.getElementById('cv-output').style.display='none';
  document.getElementById('cv-form-wrap').style.display='block';
}

// ===== REAL PDF EXPORT (html2canvas + jsPDF) — produces an actual downloadable .pdf file =====
function cvDownloadPDF(){
  const statusEl=document.getElementById('cv-pdf-status');
  const btn=document.getElementById('cv-pdf-btn');
  const src=document.getElementById('cv-preview').querySelector('.cv-page');
  if(!src){
    if(statusEl){statusEl.style.display='block';statusEl.textContent='⚠️ ولّد السيرة الذاتية الأول قبل ما تنزّل الـ PDF.';}
    return;
  }
  if(typeof html2canvas==='undefined' || typeof window.jspdf==='undefined'){
    if(statusEl){
      statusEl.style.display='block';
      statusEl.textContent='⚠️ مكتبة تحويل الـ PDF محتاجة اتصال بالإنترنت عشان تتحمّل من أول مرة — تأكد إنك متصل وجرب تاني. لو المشكلة مستمرة استخدم Ctrl+P / طباعة كـ PDF كبديل.';
    }
    return;
  }
  const origText=btn?btn.textContent:'';
  if(btn){btn.disabled=true;btn.textContent='⏳ بيجهّز الـ PDF...';}
  if(statusEl)statusEl.style.display='none';

  // Render at high resolution off-screen so the exported PDF is crisp, not blurry
  html2canvas(src,{scale:3,useCORS:true,backgroundColor:'#ffffff'}).then(canvas=>{
    const {jsPDF}=window.jspdf;
    const pdf=new jsPDF({unit:'mm',format:'a4',orientation:'portrait'});
    const pageW=pdf.internal.pageSize.getWidth();
    const pageH=pdf.internal.pageSize.getHeight();
    const imgW=pageW;
    const imgH=(canvas.height*imgW)/canvas.width;
    const imgData=canvas.toDataURL('image/jpeg',0.97);
    if(imgH<=pageH){
      pdf.addImage(imgData,'JPEG',0,0,imgW,imgH);
    } else {
      // Content taller than one A4 page — slice it across multiple pages
      let heightLeft=imgH;
      let position=0;
      pdf.addImage(imgData,'JPEG',0,position,imgW,imgH);
      heightLeft-=pageH;
      while(heightLeft>0){
        position=heightLeft-imgH;
        pdf.addPage();
        pdf.addImage(imgData,'JPEG',0,position,imgW,imgH);
        heightLeft-=pageH;
      }
    }
    const fname=(cvLastData&&cvLastData.name?cvLastData.name:'CV').trim().replace(/\s+/g,'_');
    pdf.save(`${fname}_CV.pdf`);
    if(btn){btn.disabled=false;btn.textContent=origText;}
    if(statusEl){statusEl.style.display='block';statusEl.style.color='#1a8a4a';statusEl.textContent='✅ اتنزّل الـ PDF بنجاح — تقدر تفتحه من مجلد Downloads.';setTimeout(()=>{statusEl.style.display='none';},4000);}
  }).catch(err=>{
    if(btn){btn.disabled=false;btn.textContent=origText;}
    if(statusEl){statusEl.style.display='block';statusEl.style.color='#c0392b';statusEl.textContent='⚠️ حصلت مشكلة أثناء إنشاء الـ PDF. جرب تاني، ولو استمرت المشكلة استخدم Ctrl+P (طباعة) واختار "Save as PDF".';}
    console.error('CV PDF export failed:',err);
  });
}

function cvClearAll(btn){
  // Some mobile/in-app browsers (WhatsApp, Messenger, Instagram, etc.) silently block
  // window.confirm() and make it return false/undefined with no dialog shown at all —
  // which made this button look like it "does nothing". So we use our own two-tap
  // confirmation instead of relying on the native confirm() popup.
  if(btn && !btn.dataset.armed){
    btn.dataset.armed='1';
    if(!btn.dataset.origText) btn.dataset.origText=btn.textContent;
    btn.textContent='⚠️ متأكد؟ دوس تاني للتأكيد';
    clearTimeout(btn._cvClearTimer);
    btn._cvClearTimer=setTimeout(()=>{
      btn.textContent=btn.dataset.origText;
      delete btn.dataset.armed;
    },4000);
    return;
  }
  if(btn){
    clearTimeout(btn._cvClearTimer);
    delete btn.dataset.armed;
  }

  ['cv-name','cv-title','cv-email','cv-phone','cv-location','cv-linkedin','cv-portfolio','cv-github',
   'cv-university','cv-gradyear','cv-gpa','cv-coursework','cv-training','cv-courses','cv-publications','cv-additional','cv-summary','cv-skills','cv-certs','cv-awards','cv-languages','cv-track-other','cv-englevel-other'].forEach(id=>{
    const el=document.getElementById(id);
    if(el){el.value='';delete el.dataset.touched;}
  });
  const track=document.getElementById('cv-track');
  if(track) track.selectedIndex=0;
  const gradstatus=document.getElementById('cv-gradstatus');
  if(gradstatus) gradstatus.value='expected';
  const englevel=document.getElementById('cv-englevel');
  if(englevel) englevel.value='advanced';
  cvEnglevelChanged();
  const cvlang=document.getElementById('cv-lang');
  if(cvlang) cvlang.value='en';
  cvProjectsData.length=0;
  cvProjectsData.push({kind:'project',title:'',org:'',dates:'',desc:'',tech:'',github:'',demo:''});
  cvSecOrder=null;cvSecHidden={};window._cvTrBackup=null;
  try{localStorage.removeItem(CV_DRAFT_KEY);}catch(e){}
  ['cv-tr-banner','cv-draft-banner','cv-draft-ind'].forEach(id=>{const e=document.getElementById(id);if(e){e.style.display='none';}});
  cvRenderProjectInputs();
  cvTrackChanged();
  document.getElementById('cv-output').style.display='none';
  document.getElementById('cv-form-wrap').style.display='block';
  if(btn){const old=btn.dataset.origText||btn.textContent;btn.textContent='✅ اتمسحت كل البيانات';setTimeout(()=>{btn.textContent=old;},1900);}
}

function cvImportFromCoverLetter(btn){
  let any=false;
  const map=[['cl-name','cv-name'],['cl-email','cv-email'],['cl-phone','cv-phone'],['cl-jobtitle','cv-title'],['cl-university','cv-university']];
  map.forEach(([src,dst])=>{
    const s=document.getElementById(src),t=document.getElementById(dst);
    if(s&&t&&s.value.trim()){t.value=s.value;any=true;}
  });
  const clTrack=document.getElementById('cl-track'),cvTrack=document.getElementById('cv-track');
  if(clTrack&&cvTrack&&clTrack.value){cvTrack.value=clTrack.value;cvTrackChanged();any=true;}
  const clTrackOther=document.getElementById('cl-track-other'),cvTrackOther=document.getElementById('cv-track-other');
  if(clTrackOther&&cvTrackOther&&clTrackOther.value.trim()){cvTrackOther.value=clTrackOther.value;any=true;}
  const clSkills=document.getElementById('cl-skills'),cvSkills=document.getElementById('cv-skills');
  if(clSkills&&cvSkills&&clSkills.value.trim()){cvSkills.value=clSkills.value;cvSkills.dataset.touched='1';any=true;}
  if(btn){const old=btn.textContent;btn.textContent= any?'✅ اتنقلت البيانات!':'⚠️ مفيش بيانات لسه في الـCover Letter';setTimeout(()=>{btn.textContent=old;},1900);}
}

// ===== COVER LETTER GENERATOR =====
const CL_TRACK_AR={
  cs:'علوم الحاسب',ai:'الذكاء الاصطناعي',cyber:'الأمن السيبراني',ds:'علم البيانات',wd:'تطوير الويب',
  accounting:'المحاسبة',marketing:'التسويق',finance:'التمويل',business:'إدارة الأعمال',hr:'الموارد البشرية',mis:'نظم المعلومات الإدارية',
  english:'الأدب الإنجليزي',translation:'اللغات والترجمة',graphic:'التصميم الجرافيكي',pr:'العلاقات العامة',media:'الإعلام والصحافة',education:'التربية'
};

function clPopulateTrackSelect(){
  const sel=document.getElementById('cl-track');
  if(!sel||sel.children.length||typeof MAJORS_DATA==='undefined')return;
  Object.keys(MAJORS_DATA).forEach(id=>{
    const opt=document.createElement('option');
    opt.value=id;opt.textContent=trackEnglishLabel(MAJORS_DATA[id].name);
    sel.appendChild(opt);
  });
  const otherOpt=document.createElement('option');
  otherOpt.value='other';otherOpt.textContent='Other — تخصص تاني (اكتبه بنفسك)';
  sel.appendChild(otherOpt);
  clTrackChanged();
}

function clTrackChanged(){
  const sel=document.getElementById('cl-track');
  if(!sel)return;
  const otherInput=document.getElementById('cl-track-other');
  if(sel.value==='other'){
    if(otherInput) otherInput.style.display='block';
    return;
  }
  if(otherInput) otherInput.style.display='none';
  const d=MAJORS_DATA[sel.value];
  if(!d)return;
  const skillsEl=document.getElementById('cl-skills');
  const jobEl=document.getElementById('cl-jobtitle');
  if(skillsEl && !skillsEl.dataset.touched) skillsEl.value=d.skills;
  if(jobEl) jobEl.placeholder=d.jobs.split(',')[0].trim();
}

function clExpLevelChanged(){
  const lvl=document.getElementById('cl-explevel').value;
  document.getElementById('cl-years-wrap').style.display= lvl==='experienced' ? 'block':'none';
}

function clGenerate(){
  const name=document.getElementById('cl-name').value.trim()||'Your Name';
  const email=document.getElementById('cl-email').value.trim();
  const phone=document.getElementById('cl-phone').value.trim();
  const trackId=document.getElementById('cl-track').value;
  const isOtherTrack=trackId==='other';
  const otherTrackVal=(document.getElementById('cl-track-other')?.value||'').trim();
  const track=isOtherTrack?null:MAJORS_DATA[trackId];
  const trackNameEn=isOtherTrack?(otherTrackVal||'my field'):(track?track.name.replace(/\s*\([^)]*\)/,'').trim():'');
  const trackNameAr=isOtherTrack?(otherTrackVal||'تخصصي'):(CL_TRACK_AR[trackId]||'');
  let jobTitle=document.getElementById('cl-jobtitle').value.trim();
  if(!jobTitle) jobTitle= track? track.jobs.split(',')[0].trim() : 'this position';
  const company=document.getElementById('cl-company').value.trim();
  let skills=document.getElementById('cl-skills').value.trim();
  if(!skills) skills= track? track.skills : 'Problem Solving, Communication, Teamwork';
  const skillsArr=skills.split(',').map(s=>s.trim()).filter(Boolean);
  const skillsList=skillsArr.slice(0,6).join(', ')||skills;
  const lvl=document.getElementById('cl-explevel').value;
  const years=document.getElementById('cl-years').value.trim();
  const lang=document.getElementById('cl-lang').value;
  const tone=document.getElementById('cl-tone').value;

  const university=(document.getElementById('cl-university')||{value:''}).value.trim();
  const data={name,email,phone,trackNameEn,trackNameAr,jobTitle,company,skillsList,lvl,years,tone,university};
  const letter= lang==='ar' ? clBuildArabic(data) : clBuildEnglish(data);

  const resultEl=document.getElementById('cl-result');
  resultEl.value=letter;
  resultEl.setAttribute('dir', lang==='ar'?'rtl':'ltr');
  resultEl.style.textAlign= lang==='ar'?'right':'left';
  document.getElementById('cl-output').style.display='block';
  document.getElementById('cl-form-wrap').style.display='none';
  document.getElementById('cl-output').scrollIntoView({behavior:'smooth',block:'start'});
}

function clBuildEnglish(d){
  const dateStr=new Date().toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric'});
  const companyName=d.company||'your company';
  const jobTitle=d.jobTitle||'this position';
  let intro,body;
  if(d.lvl==='fresh'){
    intro=`As a recent graduate in ${d.trackNameEn} from ${d.university||'[University Name]'}`;
    body='During my studies, I completed several hands-on projects that strengthened my problem-solving skills and prepared me to apply my knowledge in a real work environment. I am eager to start my career and grow within a professional team.';
  } else if(d.lvl==='intern'){
    intro=`Having completed practical training and academic projects in ${d.trackNameEn} at ${d.university||'[University Name]'}`;
    body='Through my training and project work, I gained hands-on experience that complements my academic background and prepared me to contribute effectively from day one.';
  } else {
    const yrs=d.years?`${d.years} years`:'several years';
    intro=`With ${yrs} of experience in ${d.trackNameEn}`;
    body='Throughout my career, I have applied my skills to deliver measurable results and contribute to team success, and I am looking for a new opportunity to bring this experience to a growing organization.';
  }
  const enthusiasm= d.tone==='enthusiastic' ? ` I am genuinely excited about the opportunity to bring my energy and dedication to ${companyName}.` : '';
  const contactParts=[];
  if(d.email)contactParts.push(d.email);
  if(d.phone)contactParts.push(d.phone);
  const contactLine=contactParts.join(' | ');

  return `${dateStr}

Dear Hiring Manager,

I am writing to express my interest in the ${jobTitle} position at ${companyName}. ${intro}, I have developed strong skills in ${d.skillsList}.

${body}${enthusiasm}

I am confident that my background and skills would allow me to contribute effectively to your team at ${companyName}. I am a fast learner, detail-oriented, and highly motivated to grow within a professional environment.

I would welcome the opportunity to discuss how my skills and background align with your needs. Thank you for taking the time to consider my application.

Sincerely,
${d.name}${contactLine?'\n'+contactLine:''}`;
}

function clBuildArabic(d){
  const dateStr=new Date().toLocaleDateString('ar-EG',{year:'numeric',month:'long',day:'numeric'});
  const companyName=d.company||'شركتكم الموقرة';
  const jobTitle=d.jobTitle||'الوظيفة المعلن عنها';
  let intro,body;
  if(d.lvl==='fresh'){
    intro=`بصفتي خريجًا حديثًا في تخصص ${d.trackNameAr} من ${d.university||'[اسم الجامعة]'}`;
    body='خلال فترة دراستي، قمت بإنجاز عدة مشاريع عملية ساعدتني على تنمية مهارات حل المشكلات، وأتطلع لبدء مسيرتي المهنية والانضمام لفريق عمل محترف أتعلم منه وأضيف له.';
  } else if(d.lvl==='intern'){
    intro=`بعد إتمامي تدريبًا عمليًا ومشاريع أكاديمية في تخصص ${d.trackNameAr} في ${d.university||'[اسم الجامعة]'}`;
    body='اكتسبت من خلال التدريب والمشاريع العملية خبرة تطبيقية تكمّل خلفيتي الأكاديمية، وتؤهلني للمساهمة الفعالة منذ الأيام الأولى.';
  } else {
    const yrs=d.years?`${d.years} سنوات`:'عدة سنوات';
    intro=`بخبرة ${yrs} في مجال ${d.trackNameAr}`;
    body='طوال مسيرتي المهنية، طبّقت مهاراتي لتحقيق نتائج ملموسة والمساهمة في نجاح فرق العمل، وأتطلع الآن لفرصة جديدة أقدم فيها هذه الخبرة لمؤسستكم.';
  }
  const enthusiasm= d.tone==='enthusiastic' ? ` ويسعدني حقًا أن أنضم بحماس وطاقة إلى فريق ${companyName}.` : '';
  const contactParts=[];
  if(d.email)contactParts.push(d.email);
  if(d.phone)contactParts.push(d.phone);
  const contactLine=contactParts.join(' | ');

  return `${dateStr}

السادة/ ${companyName} المحترمين
تحية طيبة وبعد،

يسعدني أن أتقدم لشغل وظيفة ${jobTitle} لدى مؤسستكم. ${intro}، أمتلك مهارات قوية في ${d.skillsList}.

${body}${enthusiasm}

أثق أن خلفيتي ومهاراتي ستمكنني من تقديم إضافة حقيقية لفريقكم، فأنا أتميز بالقدرة على التعلم السريع والانتباه للتفاصيل والحرص على التطور المهني المستمر.

يسعدني مناقشة كيف يمكن لمهاراتي أن تخدم أهداف مؤسستكم، شاكرًا لكم سعة صدركم واهتمامكم بطلبي.

مع خالص التقدير،
${d.name}${contactLine?'\n'+contactLine:''}`;
}

function clCopyLetter(){
  const text=document.getElementById('cl-result').value;
  const btn=document.getElementById('cl-copy-btn');
  const done=()=>{ if(btn){const old=btn.textContent;btn.textContent='✅ اتنسخ!';setTimeout(()=>{btn.textContent=old;},1600);} };
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done).catch(()=>tfFallbackCopy(text,done));
  } else { tfFallbackCopy(text,done); }
}

function clDownloadLetter(){
  const text=document.getElementById('cl-result').value;
  const name=(document.getElementById('cl-name').value.trim()||'Cover_Letter').replace(/\s+/g,'_');
  const blob=new Blob([text],{type:'text/plain;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=`${name}_Cover_Letter.txt`;
  document.body.appendChild(a);a.click();document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function clReset(){
  document.getElementById('cl-output').style.display='none';
  document.getElementById('cl-form-wrap').style.display='block';
}

function clClearAll(btn){
  if(btn && !btn.dataset.armed){
    btn.dataset.armed='1';
    if(!btn.dataset.origText) btn.dataset.origText=btn.textContent;
    btn.textContent='⚠️ متأكد؟ دوس تاني للتأكيد';
    clearTimeout(btn._clClearTimer);
    btn._clClearTimer=setTimeout(()=>{
      btn.textContent=btn.dataset.origText;
      delete btn.dataset.armed;
    },4000);
    return;
  }
  if(btn){
    clearTimeout(btn._clClearTimer);
    delete btn.dataset.armed;
  }
  ['cl-name','cl-email','cl-phone','cl-jobtitle','cl-university','cl-company','cl-years','cl-skills','cl-track-other'].forEach(id=>{
    const el=document.getElementById(id);
    if(el){el.value='';delete el.dataset.touched;}
  });
  const track=document.getElementById('cl-track');
  if(track) track.selectedIndex=0;
  const explevel=document.getElementById('cl-explevel');
  if(explevel) explevel.value='fresh';
  const yearsWrap=document.getElementById('cl-years-wrap');
  if(yearsWrap) yearsWrap.style.display='none';
  const cllang=document.getElementById('cl-lang');
  if(cllang) cllang.value='en';
  const cltone=document.getElementById('cl-tone');
  if(cltone) cltone.value='formal';
  clTrackChanged();
  document.getElementById('cl-output').style.display='none';
  document.getElementById('cl-form-wrap').style.display='block';
  if(btn){const old=btn.dataset.origText||btn.textContent;btn.textContent='✅ اتمسحت كل البيانات';setTimeout(()=>{btn.textContent=old;},1900);}
}

function clImportFromCV(btn){
  let any=false;
  const map=[['cv-name','cl-name'],['cv-email','cl-email'],['cv-phone','cl-phone'],['cv-title','cl-jobtitle'],['cv-university','cl-university']];
  map.forEach(([src,dst])=>{
    const s=document.getElementById(src),t=document.getElementById(dst);
    if(s&&t&&s.value.trim()){t.value=s.value;any=true;}
  });
  const cvTrack=document.getElementById('cv-track'),clTrack=document.getElementById('cl-track');
  if(cvTrack&&clTrack&&cvTrack.value){clTrack.value=cvTrack.value;clTrackChanged();any=true;}
  const cvTrackOther=document.getElementById('cv-track-other'),clTrackOther=document.getElementById('cl-track-other');
  if(cvTrackOther&&clTrackOther&&cvTrackOther.value.trim()){clTrackOther.value=cvTrackOther.value;any=true;}
  const cvSkills=document.getElementById('cv-skills'),clSkills=document.getElementById('cl-skills');
  if(cvSkills&&clSkills&&cvSkills.value.trim()){clSkills.value=cvSkills.value;clSkills.dataset.touched='1';any=true;}
  if(btn){const old=btn.textContent;btn.textContent= any?'✅ اتنقلت البيانات!':'⚠️ مفيش بيانات لسه في الـCV';setTimeout(()=>{btn.textContent=old;},1900);}
}


function tfRenderResults(){
  const area=document.getElementById('tf-quiz-area');
  if(!area)return;
  const entries=Object.entries(tfScores).map(([id,score])=>({id,score:Math.max(score,0)}));
  entries.sort((a,b)=>b.score-a.score);
  const top=entries.slice(0,3);
  const maxScore=top.length?Math.max(top[0].score,1):1;
  const rankLabels=['🥇 أقرب تخصص ليك','🥈 تاني أقرب اختيار','🥉 تالت اختيار'];
  let html=`<div class="tf-qtitle" style="margin-bottom:16px">✅ خلصنا! دي أقرب التخصصات ليك حسب إجاباتك:</div>`;
  let copyText='🧭 نتيجة اختبار اختيار التخصص:\n';
  top.forEach((t,idx)=>{
    const d=MAJORS_DATA[t.id];
    if(!d)return;
    const pct=Math.max(Math.round((t.score/maxScore)*100),idx===0?100:15);
    const fac=TF_FACULTY[t.id]||'';
    copyText+=`${idx+1}. ${d.name} (${pct}% توافق)\n`;
    html+=`
      <div class="tf-result-card ${idx===0?'tf-rank-1':''}">
        <span class="tf-rank-badge">${rankLabels[idx]}</span>
        <div class="tf-result-icon">${d.icon}</div>
        <div class="tf-result-body">
          <div class="tf-result-name">${d.name}</div>
          ${fac?`<div style="font-size:10px;color:var(--text-muted);font-weight:700;margin-top:1px">${fac}</div>`:''}
          <div class="tf-result-desc">${d.desc}</div>
          <div class="tf-bar-outer"><div class="tf-bar-inner" style="width:${pct}%"></div></div>
          <span class="tf-match-pct">نسبة التوافق: ${pct}%</span><br>
          <button class="tf-detail-btn" onclick="tfGoToMajor('${t.id}')">شوف التفاصيل الكاملة 📖</button>
        </div>
      </div>`;
  });
  html+=`<div style="text-align:center;margin-top:14px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
    <button class="tf-restart-btn" onclick="tfInit()">🔄 أعد الاختبار</button>
    <button class="tf-restart-btn" id="tf-copy-btn" onclick='tfCopyResult(${JSON.stringify(copyText)})'>📋 انسخ نتيجتك</button>
  </div>`;
  area.innerHTML=html;
}




/* ===== مسارات حاسبات إضافية + فلتر ===== */
const _YT=q=>'https://www.youtube.com/results?search_query='+encodeURIComponent(q);
const _X=(id,icon,name,desc,skills,jobs,more,cat)=>{
  const en=name.split(' — ')[0];
  EXTRA_TRACKS_DATA[id]={name,icon,desc,skills,jobs,more,cat,videos:[{t:'🔍 شرح المجال',u:_YT(name.split(' — ').pop()+' شرح')},{t:'🗺️ Roadmap',u:_YT(en+' roadmap')}]};
};
_X('qa','🧪','Software Testing & QA — اختبار وضمان جودة البرمجيات','التأكد إن المنتج شغال صح قبل ما يوصل للمستخدم: كتابة حالات اختبار، أتمتة الاختبارات، واكتشاف الأخطاء بدري.','Test Design, Selenium/Playwright, API Testing (Postman), CI/CD, Bug Tracking','QA Engineer, SDET, Automation Tester, Test Lead','مناسب لو دقيق وبتلاحظ التفاصيل وبتحب تكسر الحاجة عشان تتأكد إنها قوية. بوابة دخول ممتازة لسوق الشغل، ومنها تتحول لـ SDET أو DevOps.','dev');
_X('uiux','🎛️','UI/UX Design — تصميم واجهات وتجربة المستخدم','بحث عن احتياجات المستخدمين وتحويلها لواجهات سهلة وجميلة: Wireframes, Prototypes, Usability Testing.','Figma, User Research, Wireframing, Design Systems, Usability Testing','UX Designer, UI Designer, Product Designer, UX Researcher','مناسب لو بتجمع بين الذوق البصري والتفكير التحليلي. الفرق عن Graphic Design إن التركيز هنا على سهولة الاستخدام وسلوك المستخدم مش الشكل بس.','ux');
_X('pentest','🗡️','Penetration Testing (Red Team) — اختبار الاختراق','محاكاة هجمات حقيقية على الأنظمة والتطبيقات بتصريح رسمي عشان تكتشف الثغرات قبل المهاجمين.','Networking, Linux, Web Security (OWASP), Burp Suite, Metasploit, Scripting','Penetration Tester, Red Team Operator, Bug Bounty Hunter, Security Consultant','مناسب لو عقليتك عقلية مهاجم وبتحب التحدي والتعلم المستمر. محتاج أساس قوي في الشبكات والويب قبل الأدوات، والشهادات (eJPT, OSCP) بتفرق جدًا.','sec');
_X('soc','🛡️','SOC & Blue Team — مراقبة ودفاع سيبراني','مراقبة الأنظمة على مدار الساعة، اكتشاف الهجمات والاستجابة للحوادث (Incident Response).','SIEM (Splunk/ELK), Log Analysis, Threat Hunting, Incident Response, Networking','SOC Analyst, Incident Responder, Threat Hunter, Security Analyst','مناسب لو بتحب التحليل والتركيز تحت ضغط والشغل المنظم. أسهل دخول عملي لمجال الأمن، وفرصه كتير في البنوك والاتصالات.','sec');
_X('grc','📜','Security Governance, Risk & Compliance (GRC) — حوكمة ومخاطر وامتثال','وضع السياسات ومعايير الأمن (ISO 27001, NIST) وإدارة المخاطر ومراجعة الالتزام بالقوانين زي حماية البيانات.','ISO 27001, NIST, Risk Assessment, Auditing, Policy Writing','GRC Analyst, Security Auditor, Compliance Officer, CISO (مستقبلًا)','مناسب لو بتحب الأمن بس من زاوية الإدارة والتنظيم أكتر من الاختراق التقني. طلب كبير في الشركات والبنوك.','sec');
_X('crypto','🔑','Cryptography — التشفير','تصميم وتحليل خوارزميات التشفير والتوقيع الرقمي وبروتوكولات الأمان اللي شغالة عليها الإنترنت والمدفوعات.','Number Theory, Discrete Math, Cryptographic Protocols, Python/C','Cryptographer, Security Researcher, Applied Crypto Engineer','مجال رياضي عميق ومحتاج صبر؛ مناسب لو بتحب الرياضيات البحتة والأمن مع بعض. فرصه أقل عددًا لكن متخصصة وعالية القيمة.','sec');
_X('nlp','💬','Natural Language Processing (NLP) — معالجة اللغات الطبيعية','تعليم الآلة فهم اللغة البشرية: ترجمة، تلخيص، تحليل مشاعر، شات بوت. والعربي مجال مفتوح وفيه فجوة كبيرة.','Python, Transformers, Hugging Face, Linguistics Basics, ML','NLP Engineer, ML Engineer, Conversational AI Developer, Research Engineer','مناسب لو بتحب اللغة والذكاء الاصطناعي مع بعض، خصوصًا لو مهتم بالعربي. محتاج أساس رياضيات وبايثون قوي.','ai');
_X('cv','👁️','Computer Vision — الرؤية الحاسوبية','تعليم الحاسوب فهم الصور والفيديو: التعرف على الوجوه والأجسام، التصوير الطبي، السيارات ذاتية القيادة.','Python, OpenCV, CNNs, PyTorch, Linear Algebra','Computer Vision Engineer, ML Engineer, Perception Engineer, Medical Imaging Specialist','مناسب لو بتحب الرياضيات والبرمجة وبتشوف نتيجة شغلك بشكل مرئي. محتاج جهاز/GPU للتجارب الجادة.','ai');
_X('genai','✨','Generative AI & LLM Engineering — هندسة الذكاء التوليدي','بناء تطبيقات فوق نماذج اللغة الكبيرة: RAG، وكلاء ذكيين (Agents)، Fine-tuning وتقييم الجودة.','Python, LLM APIs, RAG, Vector DBs, Prompt Engineering, Evaluation','LLM Engineer, AI Application Developer, AI Solutions Engineer','مناسب لو بتحب البرمجة وسرعة التجربة. أسرع مجال متغير، فالتعلم المستمر شرط. ابدأ بمشروع حقيقي مش بالنظري بس.','ai');
_X('mlops','🔁','MLOps — تشغيل نماذج الذكاء الاصطناعي','نقل النموذج من الـNotebook للإنتاج: نشر، مراقبة، إعادة تدريب تلقائي وإدارة الإصدارات.','Docker, Kubernetes, CI/CD, MLflow, Cloud, Python','MLOps Engineer, ML Platform Engineer, AI Infrastructure Engineer','نقطة التقاء بين DevOps وML؛ مناسب لو بتحب الأنظمة والأتمتة أكتر من تجريب النماذج نفسها.','ai');
_X('bigdata','🐘','Big Data Engineering — هندسة البيانات الضخمة','معالجة وتخزين بيانات بحجم هائل بشكل موزع: Spark, Kafka, Data Lakes.','Spark, Kafka, Hadoop, SQL, Cloud Storage, Scala/Python','Big Data Engineer, Data Platform Engineer, Streaming Engineer','مناسب لو بتحب الأنظمة الموزعة والبيانات. أصعب من Data Eng العادي لأنه بيتعامل مع حجم وسرعة أكبر.','data');
_X('distsys','🕸️','Distributed Systems — الأنظمة الموزعة','تصميم أنظمة بتشتغل على مئات الأجهزة: توافر، اتساق، تحمل الأعطال، وتوسّع (Scalability).','Algorithms, Networking, Consensus, Microservices, Go/Java/Rust','Backend Engineer (Scale), Distributed Systems Engineer, Platform Engineer','مجال متقدم لمحبي الخوارزميات والتفكير المعماري العميق؛ شغل الشركات الكبيرة اللي بتخدم ملايين المستخدمين.','infra');
_X('sysprog','⚙️','Systems Programming — برمجة الأنظمة','كتابة برامج قريبة من الهاردوير: أنظمة تشغيل، Drivers، Compilers، قواعد بيانات من الداخل.','C/C++/Rust, Operating Systems, Memory Management, Computer Architecture','Systems Engineer, Kernel Developer, Compiler Engineer, Firmware Developer','مناسب لو بتحب تفهم الحاجة من جوه لأبعد حد. صعب لكن بيديك أساس بيخليك أقوى في أي مجال تاني.','infra');
_X('arvr','🥽','AR/VR & Spatial Computing — الواقع المعزز والافتراضي','بناء تجارب غامرة للتدريب والألعاب والطب والتصميم المعماري.','Unity/Unreal, C#, 3D Math, Interaction Design, Spatial Audio','XR Developer, Unity Developer, 3D Interaction Designer','مناسب لو بتجمع بين البرمجة والإبداع البصري والرياضيات ثلاثية الأبعاد. السوق لسه ناشئ في مصر لكنه بينمو.','ux');
_X('quantum','⚛️','Quantum Computing — الحوسبة الكمية','برمجة وخوارزميات تستغل ميكانيكا الكم لحل مسائل صعبة على الحاسب العادي.','Linear Algebra, Quantum Mechanics Basics, Qiskit, Algorithms','Quantum Software Developer, Research Scientist, Quantum Algorithm Researcher','مجال بحثي بحت ومناسب لمحبي الرياضيات والفيزياء والدراسات العليا؛ التوظيف المباشر محدود حاليًا.','ai');
_X('sre','📟','Site Reliability Engineering (SRE) — هندسة موثوقية الأنظمة','ضمان إن الخدمات تفضل شغالة وسريعة: مراقبة، SLOs، استجابة للحوادث وأتمتة التشغيل بالكود.','Linux, Monitoring (Prometheus/Grafana), Scripting, Cloud, Incident Management','SRE, Production Engineer, Platform Engineer','مناسب لو بتحب تحل مشاكل الإنتاج تحت الضغط وتفكر في الأتمتة. بيجمع هندسة البرمجيات مع التشغيل.','infra');
_X('solarch','🏛️','Solutions / Software Architecture — معمارية الحلول','تصميم الصورة الكبيرة للنظام: اختيار التقنيات، تقسيم المكونات، الأمان والتكلفة والأداء.','System Design, Cloud, Design Patterns, Communication, Trade-off Analysis','Solutions Architect, Software Architect, Technical Lead','مرحلة متقدمة بتيجي بعد خبرة في التطوير؛ مناسب لو بتحب تجمع بين التقنية والتواصل مع العملاء والإدارة.','infra');
_X('rpa','🤖','Automation & RPA — أتمتة العمليات','تحويل المهام المتكررة في الشركات لعمليات آلية بأدوات RPA أو Low-code أو سكريبتات.','UiPath, Power Automate, n8n, Python Scripting, Business Process Analysis','RPA Developer, Automation Engineer, Process Analyst','مناسب لو بتحب توفر وقت الناس وتفهم العمليات. مدخل سريع للسوق ومفيد جدًا فريلانس.','dev');
_X('fintech','💳','FinTech Engineering — التكنولوجيا المالية','بناء أنظمة الدفع والمحافظ الإلكترونية والبنوك الرقمية مع الالتزام بالأمان والتنظيم.','Backend Dev, Payments APIs, Security, Databases, Financial Basics','FinTech Developer, Payments Engineer, Banking Software Engineer','مناسب لو بتحب البرمجة والمال معًا. السوق المصري نشيط جدًا فيه (محافظ، تقسيط، بنوك رقمية).','dev');
_X('medinfo','🏥','Health Informatics — المعلوماتية الصحية','أنظمة السجلات الطبية الإلكترونية وتحليل بيانات المرضى ودعم القرار الطبي.','Databases, HL7/FHIR, Data Analysis, Privacy & Security, Healthcare Workflows','Health Informatics Specialist, Clinical Data Analyst, EHR Developer','مناسب لو عايز تأثير إنساني بتقنيتك. محتاج فهم أساسي لسير العمل الطبي وحساسية بيانات المرضى.','data');

const EXTRA_CATS={all:'🌐 الكل',ai:'🧠 ذكاء اصطناعي',data:'📈 بيانات',sec:'🔐 أمن',dev:'💻 تطوير',infra:'☁️ بنية تحتية وأنظمة',hw:'🔩 هاردوير',ux:'🎨 تصميم وتفاعل',biz:'💼 نظم أعمال'};
Object.assign(EXTRA_TRACKS_DATA,{}) ;
({is:'biz',it:'infra',se:'dev',dataeng:'data',ce:'hw',bioinfo:'data',multimedia:'ux',cg:'ux',gamedev:'dev',mobiledev:'dev',cloud:'infra',iot:'hw',embedded:'hw',robotics:'hw',netzeng:'infra',dba:'data',bi:'data',devops:'infra',ml:'ai',blockchain:'sec',digitalforensics:'sec',hci:'ux'});
Object.entries({is:'biz',it:'infra',se:'dev',dataeng:'data',ce:'hw',bioinfo:'data',multimedia:'ux',cg:'ux',gamedev:'dev',mobiledev:'dev',cloud:'infra',iot:'hw',embedded:'hw',robotics:'hw',netzeng:'infra',dba:'data',bi:'data',devops:'infra',ml:'ai',blockchain:'sec',digitalforensics:'sec',hci:'ux'}).forEach(([k,c])=>{if(EXTRA_TRACKS_DATA[k])EXTRA_TRACKS_DATA[k].cat=c;});
function renderExtraTabs(cat,q){
  const box=document.getElementById('extra-track-tabs');if(!box)return;
  cat=cat||'all';q=(q||'').toLowerCase().trim();
  const chips=document.getElementById('extra-track-chips');
  if(chips&&!chips.children.length)chips.innerHTML=Object.entries(EXTRA_CATS).map(([k,v])=>`<button class="gtab ${k==='all'?'active':''}" data-cat="${k}" onclick="renderExtraTabs('${k}',document.getElementById('extra-track-search').value)">${v}</button>`).join('');
  if(chips)chips.querySelectorAll('.gtab').forEach(b=>b.classList.toggle('active',b.dataset.cat===cat));
  const ids=Object.keys(EXTRA_TRACKS_DATA).filter(id=>{const d=EXTRA_TRACKS_DATA[id];return (cat==='all'||d.cat===cat)&&(!q||(d.name+d.skills+d.jobs).toLowerCase().includes(q));});
  box.innerHTML=ids.map(id=>{const d=EXTRA_TRACKS_DATA[id];return `<button class="gtab" onclick="showExtraTrack('${id}',this)">${d.icon} ${TF_SHORT[id]||d.name.split(' — ')[0]}</button>`}).join('')||'<span style="font-size:12px;color:var(--text-muted)">مفيش نتائج</span>';
  const cnt=document.getElementById('extra-track-count');if(cnt)cnt.textContent=ids.length+' من '+Object.keys(EXTRA_TRACKS_DATA).length+' مسار';
}
setTimeout(()=>renderExtraTabs('all',''),20);

/* ===== اختبار التخصص الاحترافي (نموذج سمات) ===== */
const TF_TRAITS={al:'التفكير الخوارزمي والمنطقي',ma:'الرياضيات والإحصاء',co:'البرمجة وبناء المنتجات',sy:'الأنظمة والبنية التحتية',hw:'الهاردوير والإلكترونيات',se:'الأمن وعقلية المهاجم',da:'البيانات والتحليل',ai:'الذكاء الاصطناعي',ux:'التصميم وتجربة المستخدم',re:'البحث والتعمق النظري',bz:'الإدارة والأعمال',fi:'المالية والمحاسبة',pe:'التواصل والتعليم والناس',la:'اللغة والكتابة',me:'الإعلام وصناعة المحتوى'};
const _P=s=>Object.fromEntries(s.trim().split(/\s+/).map(x=>{const m=x.match(/^([a-z]+)(-?\d+)$/);return[m[1],+m[2]]}));
const TF_PROF_RAW={cs:'al3 co3 ma2 sy2',ai:'ai3 ma3 al2 co2 da2 re1',cyber:'se3 sy2 al2 co1',ds:'da3 ma3 ai1 al1 co1',wd:'co3 ux1 al1',accounting:'fi3 bz1',marketing:'bz2 me2 pe2 ux1',finance:'fi3 ma1 bz2',business:'bz3 pe2',hr:'pe3 bz2',mis:'bz3 da1 sy1 co1',english:'la3 re1',translation:'la3',graphic:'ux3 me1',pr:'me2 pe3 la1 bz1',media:'me3 la2 pe1',education:'pe3 la1',
is:'bz2 da1 sy1 al1',it:'sy3 se1',se:'co3 al2 bz1',dataeng:'da3 co2 sy2 al1',ce:'hw3 sy2 co1',bioinfo:'da2 ma2 ai1 re2 co1',multimedia:'ux2 me2 co1',cg:'ux2 ma2 co2 al1',gamedev:'co3 ux1 ma1 al2',mobiledev:'co3 ux1 al1',cloud:'sy3 co1 se1',iot:'hw2 sy2 co1',embedded:'hw3 co2 al1',robotics:'hw2 ai1 ma2 co2 al1',netzeng:'sy3 se1',dba:'da2 sy2 al1',bi:'da3 bz2 ux1',devops:'sy2 co2 se1',ml:'ai3 ma3 co1 da1',blockchain:'co2 se2 al2 fi1',digitalforensics:'se3 sy1 re1',hci:'ux3 re2 pe1',
qa:'al2 co2 sy1',uiux:'ux3 re1 pe1',pentest:'se3 al2 sy1 co1',soc:'se3 sy2 da1',grc:'se2 bz3 la1',crypto:'se3 ma3 re2 al1',nlp:'ai3 la2 ma2 co1',cv:'ai3 ma3 co2',genai:'ai3 co2 la1 ma1',mlops:'ai1 sy2 co2 da1',bigdata:'da3 sy2 co2',distsys:'sy3 al3 co2',sysprog:'sy3 al3 co2 hw1',arvr:'ux2 co2 ma1 hw1',quantum:'ma3 re3 al2',sre:'sy3 co2 al1',solarch:'sy2 co2 bz2 al1',rpa:'co1 bz2 al1 sy1',fintech:'fi2 co2 bz1 se1',medinfo:'da2 bz1 pe1 re1'};
const TF_PROF={};Object.keys(TF_PROF_RAW).forEach(k=>TF_PROF[k]=_P(TF_PROF_RAW[k]));
const _L=(t,q)=>({q,opts:[['موافق جدًا',3],['موافق',2],['محايد',1],['مش موافق',0],['لأ خالص، مش بتاعي',-2]].map(([l,v])=>({l,p:{[t]:v}}))});
const _O=(q,arr)=>({q,opts:arr.map(([l,p])=>({l,p:_P(p)}))});
const TF_Q=[
_O('لو معاك 3 ساعات فاضية وحرية كاملة، هتقضيها في إيه؟',[['أبني موقع أو تطبيق صغير','co2 ux1'],['أحلل ملف بيانات (Excel/CSV) وأطلّع منه استنتاجات','da3'],['أجرّب أخترق موقع تجريبي بشكل قانوني (CTF)','se3'],['أركّب دايرة أو أبرمج Arduino / Raspberry Pi','hw3 co1'],['أصمم واجهة أو بوستر','ux3'],['أحل مسائل برمجة وخوارزميات','al3 co1'],['أقرا أو أكتب أو أترجم','la3'],['أخطط لمشروع أو حملة تسويق وأدير فريق','bz2 pe1 me1'],['أتابع البورصة والحسابات والاقتصاد','fi3'],['أعمل فيديو أو محتوى وأقدمه','me3 pe1']]),
_O('أي مشكلة من دول تتحمس تحلها أكتر؟',[['موقع بطيء ومحتاج تحسين أداء','sy2 al2'],['توقّع حاجة (مبيعات/أمراض) من بيانات قديمة','ai3 ma1 da1'],['جهاز أو روبوت مش بيستجيب للحساسات','hw3 co1'],['حد سرّب بيانات شركة','se3'],['تطبيق المستخدمين شايفينه معقد','ux3 re1'],['شركة بتعمل شغل متكرر يدوي ومحتاجة تتأتمت','bz2 sy1 al1'],['مسألة رياضية أو لغز تشفير','ma2 re3'],['فريق مش منظم ومحتاج قيادة','bz3 pe1']]),
_O('لو هتعمل مشروع تخرج، تختار إيه؟',[['تطبيق موبايل أو موقع متكامل','co3 ux1'],['نظام ذكاء اصطناعي لمشكلة حقيقية','ai3 ma1'],['نظام حماية أو اختبار اختراق','se3'],['لوحات تحليل بيانات لشركة','da3 bz1'],['نظام IoT أو روبوت','hw3 co1'],['منصة سحابية أو أتمتة نشر (DevOps)','sy3 co1'],['تصميم تجربة مستخدم كاملة لتطبيق','ux3 re1'],['خطة تسويق أو دراسة حالة مالية','bz2 fi2'],['حملة إعلامية أو محتوى','me3 la1']]),
_L('al','أقدر أفضل على مشكلة منطقية صعبة أكتر من ساعة من غير ما أزهق.'),
_L('ma','مرتاح في الرياضيات (جبر، احتمالات، إحصاء) ومستعد أدرس منها أكتر.'),
_L('co','بستمتع بكتابة الكود وتعلم لغات وأدوات برمجة جديدة.'),
_L('sy','بحب أفهم إزاي الأجهزة وأنظمة التشغيل والشبكات شغالة من جوه.'),
_L('hw','الدوائر الإلكترونية والحساسات والأجهزة بتشدني.'),
_L('se','لما أشوف أي نظام بفكر: إزاي ممكن حد يخترقه؟'),
_L('da','بحب أفتح جداول بيانات وأدور فيها على أنماط وأسباب.'),
_L('ai','فكرة إن الآلة تتعلم وتتنبأ (ذكاء اصطناعي) بتحمّسني.'),
_L('ux','بلاحظ تفاصيل التصميم وسهولة الاستخدام وبضايقني لو سيئة.'),
_L('bz','بحب أنظم الشغل وأحدد أهداف وأتابع الميزانية والناس.'),
_L('fi','الأرقام المالية والمحاسبة والتحليل المالي مريحة ليا.'),
_L('pe','بحب أشرح وأدرّب وأتواصل مع ناس مختلفة.'),
_L('la','بحب القراءة والكتابة والترجمة واللغات.'),
_L('me','بحب أصنع محتوى (فيديو/مقال/تقديم) وأتعامل مع جمهور.'),
_L('re','عندي صبر على قراءة أبحاث ونظريات طويلة لفهم حاجة بعمق.'),
_O('بيئة العمل اللي تناسبك؟',[['هادية وتركيز عميق لوحدي','al1 co1 re1'],['فريق منتج صغير وسريع','co1 ux1 bz1'],['مناوبات وتشغيل 24/7 وطوارئ','sy2 se1'],['تعامل مستمر مع عملاء وجمهور','pe3 bz1 me1'],['معمل أبحاث وتجارب','re3 ai1'],['مكتب منظم بتقارير وأرقام','fi2 bz1']]),
_O('هدفك الأول بعد التخرج؟',[['فريلانس ودخل بالدولار بسرعة','co1 ux1'],['شغل في شركة تقنية كبيرة','co1 sy1 al1'],['بنك أو مؤسسة مالية','fi1 se1 bz1'],['بحث وماجستير ودكتوراه','re3 ma1'],['مشروعي الخاص أو شركة ناشئة','bz2 pe1 co1'],['وظيفة مستقرة في إدارة أو موارد بشرية','bz2 pe2']]),
_O('أنهي إنجاز مهني هتفتخر بيه أكتر؟',[['نظام بيخدم ملايين المستخدمين من غير ما يقع','sy3 co1'],['نموذج ذكاء اصطناعي بدقة عالية','ai3'],['منتج واجهته بتعجب الناس','ux2 co1'],['ثغرة اكتشفتها قبل ما تتستغل','se3'],['قرار مبني على بيانات غيّر نتايج الشركة','da2 bz2'],['فريق كبّرته وطوّرت ناسه','pe3 bz1'],['بحث أو ورقة علمية جديدة','re3 ma1'],['محتوى وصل لجمهور كبير','me3 la2']])
];
['اهتماماتك','اهتماماتك','اهتماماتك'].forEach((s,i)=>TF_Q[i].sec='الجزء الأول — '+s);
for(let i=3;i<18;i++)TF_Q[i].sec='الجزء الثاني — قدراتك وميولك';
for(let i=18;i<21;i++)TF_Q[i].sec='الجزء الثالث — بيئة العمل وأهدافك';
const TF_MAXPOS={};Object.keys(TF_TRAITS).forEach(t=>TF_MAXPOS[t]=Math.max(1,TF_Q.reduce((s,q)=>s+Math.max(0,...q.opts.map(o=>o.p[t]||0)),0)));
function tfMatch(sc,prof){let n=0,d=0;for(const t in prof){const u=Math.min(1,Math.max(0,(sc[t]||0)/TF_MAXPOS[t]));n+=prof[t]*u;d+=prof[t];}return d?n/(d+3):0;}
let TF_REF=0;
function tfCalib(){if(TF_REF)return TF_REF;const ids=Object.keys(TF_PROF);let tot=0;ids.forEach(id=>{const sc={};TF_Q.forEach(q=>{let best=null,bv=-1e9;q.opts.forEach(o=>{let v=0;for(const t in o.p)v+=(TF_PROF[id][t]||0)*o.p[t];if(v>bv){bv=v;best=o}});for(const t in best.p)sc[t]=(sc[t]||0)+best.p[t];});tot+=tfMatch(sc,TF_PROF[id]);});TF_REF=tot/ids.length;return TF_REF;}
let tf2Cur=0,tf2Sc={},tf2Hist=[];
function tfInit(){tf2Cur=0;tf2Sc={};tf2Hist=[];tfRenderQuestion();}
function tfRenderQuestion(){const a=document.getElementById('tf-quiz-area');if(!a)return;const n=TF_Q.length,q=TF_Q[tf2Cur];
 a.innerHTML=`<div class="tf-progress-outer"><div class="tf-progress-inner" style="width:${Math.round(tf2Cur/n*100)}%"></div></div><div class="tf-progress-lbl">سؤال ${tf2Cur+1} من ${n}</div><div style="text-align:center;font-size:10.5px;font-weight:800;color:var(--accent);margin-bottom:6px">${q.sec||""}</div><div class="tf-qtitle">${q.q}</div><div class="tf-options ${q.opts.length<=5&&q.opts[0].l==='موافق جدًا'?'tf-single-col':''}">${q.opts.map((o,i)=>`<button class="tf-opt" onclick="tfAnswer(${i})">${o.l}</button>`).join('')}</div><div class="tf-nav"><button class="tf-back-btn" onclick="tfBack()" ${tf2Cur===0?'disabled':''}>⬅️ رجوع</button><span></span></div>`;}
function tfAnswer(i){const p=TF_Q[tf2Cur].opts[i].p;tf2Hist.push(p);for(const t in p)tf2Sc[t]=(tf2Sc[t]||0)+p[t];tf2Cur++;tf2Cur>=TF_Q.length?tfRenderResults():tfRenderQuestion();}
function tfBack(){if(!tf2Cur)return;tf2Cur--;const p=tf2Hist.pop();for(const t in p)tf2Sc[t]-=p[t];tfRenderQuestion();}
function tfInfo(id){return MAJORS_DATA[id]||EXTRA_TRACKS_DATA[id];}
function tfGoToMajor(id){show('majors');setTimeout(()=>{if(MAJORS_DATA[id]){const b=document.querySelector(`#sec-majors .gtab[onclick*="showMajorTab('${id}'"]`);showMajorTab(id,b);}else{renderExtraTabs('all','');const s=document.getElementById('extra-track-search');if(s)s.value='';setTimeout(()=>{const b=document.querySelector(`#extra-track-tabs .gtab[onclick*="'${id}'"]`);showExtraTrack(id,b);const c=document.getElementById('extra-track-content');if(c)c.scrollIntoView({behavior:'smooth',block:'start'});},30);}},60);}
function tfRenderResults(){const a=document.getElementById('tf-quiz-area');if(!a)return;const ref=tfCalib();
 const all=Object.keys(TF_PROF).filter(id=>tfInfo(id)).map(id=>({id,pct:Math.max(3,Math.min(98,Math.round(tfMatch(tf2Sc,TF_PROF[id])/ref*92)))})).sort((x,y)=>y.pct-x.pct);
 const lbl=['🥇 أقرب مسار ليك','🥈 تاني اختيار','🥉 تالت اختيار','4️⃣ بديل قوي','5️⃣ بديل قوي'];
 const fac=id=>TF_FACULTY[id]||'مجال حاسبات (تعريفي — مش تراك رسمي)';
 let copy='🧭 نتيجة اختبار اختيار التخصص:\n';
 let h=`<div class="tf-qtitle" style="margin-bottom:16px">✅ خلصنا! دي أكتر ${all.length} تخصص ومسار توافقًا مع إجاباتك — دي أقرب 5:</div>`;
 all.slice(0,5).forEach((t,i)=>{const d=tfInfo(t.id);copy+=`${i+1}. ${d.name} (${t.pct}%)\n`;
  h+=`<div class="tf-result-card ${i===0?'tf-rank-1':''}"><span class="tf-rank-badge">${lbl[i]}</span><div class="tf-result-icon">${d.icon}</div><div class="tf-result-body"><div class="tf-result-name">${d.name}</div><div style="font-size:10px;color:var(--text-muted);font-weight:700;margin-top:1px">${fac(t.id)}</div><div class="tf-result-desc">${d.desc}</div><div class="tf-bar-outer"><div class="tf-bar-inner" style="width:${t.pct}%"></div></div><span class="tf-match-pct">نسبة التوافق: ${t.pct}%</span><br><button class="tf-detail-btn" onclick="tfGoToMajor('${t.id}')">شوف التفاصيل الكاملة 📖</button></div></div>`;});
 const tr=Object.keys(TF_TRAITS).map(t=>({t,v:Math.round(Math.min(1,Math.max(0,(tf2Sc[t]||0)/TF_MAXPOS[t]))*100)})).sort((x,y)=>y.v-x.v).slice(0,6);
 h+=`<div class="card" style="margin-top:12px"><div class="card-title"><span class="ci">🧬</span> ملفك المهني (أقوى سماتك)</div>${tr.map(x=>`<div style="margin-bottom:8px"><div style="font-size:11.5px;font-weight:700;display:flex;justify-content:space-between"><span>${TF_TRAITS[x.t]}</span><span>${x.v}%</span></div><div class="tf-bar-outer"><div class="tf-bar-inner" style="width:${x.v}%"></div></div></div>`).join('')}</div>`;
 h+=`<details class="card" style="margin-top:10px"><summary style="cursor:pointer;font-weight:800;font-size:13px">📋 ترتيب كل التخصصات والمسارات (${all.length})</summary><div style="margin-top:10px">${all.map((t,i)=>{const d=tfInfo(t.id);return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;cursor:pointer" onclick="tfGoToMajor('${t.id}')"><span style="width:20px;font-size:10px;color:var(--text-muted)">${i+1}</span><span style="font-size:17px">${d.icon}</span><span style="flex:1;font-size:11.5px;font-weight:700">${d.name.split(' — ')[0]}</span><div class="tf-bar-outer" style="width:90px;margin:0"><div class="tf-bar-inner" style="width:${t.pct}%"></div></div><span style="width:32px;font-size:10.5px;font-weight:800">${t.pct}%</span></div>`}).join('')}</div></details>`;
 h+=`<div style="text-align:center;margin-top:14px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="tf-restart-btn" onclick="tfInit()">🔄 أعد الاختبار</button><button class="tf-restart-btn" id="tf-copy-btn" onclick='tfCopyResult(${JSON.stringify(copy)})'>📋 انسخ نتيجتك</button></div><div style="font-size:10.5px;color:var(--text-muted);text-align:center;margin-top:10px">النتيجة إرشادية بتقيس ميولك — جرّب كل مجال بمشروع صغير قبل ما تقرر.</div>`;
 a.innerHTML=h;}

const TF_SHORT={is:'IS',it:'IT',se:'SE',dataeng:'Data Eng',ce:'CE',bioinfo:'Bioinformatics',multimedia:'Multimedia',cg:'Computer Graphics',gamedev:'Game Dev',mobiledev:'Mobile Dev',cloud:'Cloud',iot:'IoT',embedded:'Embedded',robotics:'Robotics',netzeng:'Network Eng',dba:'DB Admin',bi:'BI',devops:'DevOps',ml:'Machine Learning',blockchain:'Blockchain',digitalforensics:'Digital Forensics',hci:'HCI',qa:'QA / Testing',uiux:'UI/UX',pentest:'Pen Testing',soc:'SOC / Blue Team',grc:'GRC',crypto:'Cryptography',nlp:'NLP',cv:'Computer Vision',genai:'GenAI / LLM',mlops:'MLOps',bigdata:'Big Data',distsys:'Distributed Systems',sysprog:'Systems Programming',arvr:'AR/VR',quantum:'Quantum',sre:'SRE',solarch:'Architecture',rpa:'Automation/RPA',fintech:'FinTech',medinfo:'Health Informatics'};
const TF_DAY={is:'بتقعد مع الإدارة تفهم احتياجهم، ترسم العمليات، تكتب متطلبات النظام وتتابع تنفيذه مع المبرمجين.',it:'بتدعم الموظفين، تصلّح أعطال الأجهزة والشبكة، تدير الحسابات والصلاحيات وتاخد Backup.',se:'بتاخد Task من الـBacklog، تكتب كود وتراجع كود زمايلك، تختبر وتنشر نسخة جديدة.',dataeng:'بتبني Pipelines بتنقل البيانات من المصادر لمخازن نضيفة وتلقائية عشان المحللين يستخدموها.',ce:'بتصمم وتختبر دوائر ومعالجات وأنظمة بتربط الهاردوير بالسوفتوير.',bioinfo:'بتحلل بيانات DNA وبروتينات بأدوات برمجية وتساعد الباحثين يلاقوا أنماط.',multimedia:'بتنتج فيديوهات ورسوم متحركة وتجارب تفاعلية وتدمجها في تطبيقات ومواقع.',cg:'بتبرمج محركات رسم ثلاثي الأبعاد وتأثيرات بصرية للأفلام والألعاب.',gamedev:'بتبرمج آليات اللعبة، تختبرها وتظبط الأداء مع مصممين ورسامين.',mobiledev:'بتبني تطبيقات أندرويد/iOS، تربطها بـAPIs، تنشرها على المتاجر وتصلح الأخطاء.',cloud:'بتجهز سيرفرات وخدمات على AWS/Azure وتراقب التكلفة والأداء والأمان.',iot:'بتربط حساسات بأجهزة وسحابة وتعرض بياناتها في لوحة تحكم.',embedded:'بتبرمج معالجات صغيرة (داخل العربية والأجهزة الطبية) بدقة وأداء عالي.',robotics:'بتدمج حساسات ومحركات وخوارزميات تحكم وذكاء اصطناعي عشان الروبوت يتحرك ويقرر.',netzeng:'بتصمم وتظبط Routers وSwitches وتراقب الشبكة وتحل مشاكل الاتصال.',dba:'بتصمم قواعد البيانات، تحسّن الاستعلامات البطيئة، تعمل Backup وتأمّن الصلاحيات.',bi:'بتحوّل بيانات الشركة للوحات Power BI/Tableau بتساعد الإدارة تاخد قرارات.',devops:'بتأتمت النشر والاختبار (CI/CD) وتراقب الأنظمة وتقرّب بين التطوير والتشغيل.',ml:'بتجهز بيانات، تدرب نماذج، تقيّم دقتها وتحسّنها.',blockchain:'بتكتب Smart Contracts وتصمم تطبيقات لامركزية وتراجع أمانها.',digitalforensics:'بتحقق في حوادث رقمية، تحافظ على الأدلة من أجهزة وسيرفرات وتكتب تقرير فني.',hci:'بتعمل أبحاث مع مستخدمين وتختبر نماذج وتحسّن التفاعل بين الإنسان والنظام.',qa:'بتكتب حالات اختبار، تشغّل Automation، تبلّغ عن Bugs وتتأكد إن الإصلاح تمام قبل الإصدار.',uiux:'بتعمل بحث وWireframes وPrototype على Figma، تختبره مع مستخدمين وتسلّمه للمطورين.',pentest:'بتحاول تخترق أنظمة العميل بتصريح وتكتب تقرير بالثغرات وطرق الإصلاح.',soc:'بتراقب التنبيهات على SIEM، تحقق في الحوادث وتقفل الثغرة بسرعة.',grc:'بتراجع السياسات، تقيّم المخاطر، تجهز للتدقيق وتتأكد من الامتثال للمعايير.',crypto:'بتحلل خوارزميات تشفير وتثبت أمانها رياضيًا وتطبقها في بروتوكولات.',nlp:'بتجهز نصوص عربية وإنجليزية، تدرب نماذج لغة وتقيّم جودتها.',cv:'بتدرب نماذج تتعرف على الصور والفيديو وتحسّن دقتها وسرعتها.',genai:'بتبني تطبيقات فوق LLMs بـRAG وAgents وتقيّم الإجابات وتقلل الأخطاء.',mlops:'بتنشر النماذج كخدمة، تراقب أداءها وتأتمت إعادة التدريب.',bigdata:'بتبني Pipelines بـSpark وKafka بتعالج مليارات السجلات.',distsys:'بتصمم خدمات متعددة تتحمل الأعطال وتتوسع لملايين الطلبات.',sysprog:'بتكتب كود C/Rust قريب من الجهاز: Drivers أو Kernel أو Compiler.',arvr:'بتبني مشاهد 3D وتفاعلات بـUnity وتختبرها على نظارات VR.',quantum:'بتصمم خوارزميات كمية وتحاكيها بـQiskit وتقرأ أبحاث.',sre:'بتراقب الخدمات، تحدد أهداف الموثوقية وتتعامل مع الأعطال وتأتمت التشغيل.',solarch:'بتقابل العملاء، ترسم معمارية النظام، تختار التقنيات وتراجع التصميم مع الفرق.',rpa:'بتحدد المهام المتكررة وتبني Bots توفر ساعات شغل يدوي.',fintech:'بتبني APIs للدفع والمحافظ وتأمّنها وتتابع المعاملات.',medinfo:'بتربط سجلات المرضى بين الأنظمة وتحلل بيانات لمساعدة الأطباء.'};
const TF_DM={cs:[4,5],ai:[5,4],cyber:[4,5],ds:[4,5],wd:[3,5],is:[2,3],it:[2,4],se:[3,5],dataeng:[4,5],ce:[4,3],bioinfo:[4,2],multimedia:[2,3],cg:[4,2],gamedev:[4,3],mobiledev:[3,5],cloud:[3,5],iot:[3,3],embedded:[4,4],robotics:[5,2],netzeng:[3,4],dba:[3,4],bi:[2,5],devops:[4,5],ml:[5,4],blockchain:[4,2],digitalforensics:[3,3],hci:[3,3],qa:[2,4],uiux:[3,5],pentest:[5,4],soc:[3,5],grc:[2,4],crypto:[5,2],nlp:[5,3],cv:[5,3],genai:[4,5],mlops:[4,4],bigdata:[4,4],distsys:[5,4],sysprog:[5,3],arvr:[4,2],quantum:[5,1],sre:[4,4],solarch:[4,4],rpa:[2,4],fintech:[3,5],medinfo:[3,3]};
const TF_RM={dev:{s:'ابدأ بكورس Python أو JavaScript واعمل مشروع صغير الأسبوع ده، وارفعه على GitHub.',y:['أساس الحاسبات: برمجة (Python/Java) ومنطق البرمجة، Discrete Math، مقدمة في الحاسب.','Data Structures & Algorithms، OOP، قواعد البيانات (SQL)، أنظمة التشغيل. تعلّم Git وابنِ تطبيق كامل.','Software Engineering، Frameworks، APIs، Testing، الشبكات. اعمل مشروعين حقيقيين وجرّب تدريب أو فريلانس.','مشروع التخرج (TM471)، System Design، CI/CD، تحضير الانترفيو (DSA + مشاريعك) وCV وLinkedIn.']},
ai:{s:'اتقن Python وراجع الجبر الخطي والاحتمالات، وابدأ كورس Machine Learning مبسّط.',y:['Python قوي + رياضيات (جبر خطي، تفاضل، احتمالات) — أهم سنة لأن AI مبني عليها.','Data Structures، إحصاء، قواعد بيانات، مقدمة ML (Scikit-learn، Pandas، NumPy).','Machine Learning وDeep Learning (PyTorch/TensorFlow)، NLP أو Vision، مسابقات Kaggle.','مشروع تخرج بنموذج حقيقي، MLOps وDeployment، قراءة أوراق بحثية، تحضير انترفيو أو دراسات عليا.']},
data:{s:'تعلّم SQL وExcel المتقدم، وحلل Dataset حقيقي من Kaggle وارسمه في Power BI.',y:['Python وSQL، إحصاء ورياضيات أساسية، Excel المتقدم.','قواعد بيانات، Data Structures، Pandas، Data Visualization (Power BI/Tableau)، احتمالات.','ETL وData Warehousing، ML أساسي، Spark لو هندسة بيانات، مشاريع تحليل ببيانات مفتوحة.','مشروع تخرج Pipeline أو لوحات تحليل متكاملة، Cloud (AWS/Azure)، بورتفوليو على GitHub/Kaggle.']},
sec:{s:'سجّل في TryHackMe (مسار Pre-Security) وتعلّم Linux وأساسيات الشبكات.',y:['Python، أساسيات الشبكات (TCP/IP)، Linux، مبادئ الأمن.','شبكات متقدمة، أنظمة تشغيل، قواعد بيانات، أساسيات الويب. ابدأ CTFs وCCNA.','Web/Network Security، Cryptography، Incident Response، Forensics. شهادات: Security+ أو eJPT.','مشروع تخرج أمني، تخصص (Red/Blue/GRC)، OSCP أو CySA+، Bug Bounty.']},
infra:{s:'ركّب Linux على جهازك وتعلّم الأوامر الأساسية واعمل سيرفر تجريبي.',y:['Linux، Scripting، أساسيات الشبكات والحاسب.','أنظمة تشغيل، شبكات، قواعد بيانات، Virtualization وDocker.','Cloud (AWS/Azure)، CI/CD، Kubernetes، Monitoring، Infrastructure as Code (Terraform).','مشروع تخرج على Cloud/DevOps، شهادات (AWS SAA، CKA، CCNA)، تجهيز لسوق الشغل.']},
hw:{s:'اشتري Arduino أو ESP32 وابنِ مشروع حساسات بسيط.',y:['برمجة C/Python، دوائر منطقية، رياضيات وفيزياء أساسية.','Computer Architecture، Microcontrollers (Arduino/STM32)، أنظمة تشغيل، شبكات.','Embedded C، RTOS، Sensors وProtocols (I2C/SPI/MQTT)، مشاريع هاردوير فعلية.','مشروع تخرج منتج متكامل (هاردوير + سوفتوير)، PCB أو IoT Platform، تدريب في شركة.']},
ux:{s:'ثبّت Figma وأعد تصميم شاشة من تطبيق تستخدمه كل يوم.',y:['أساسيات تصميم (ألوان، Typography، Layout)، HTML/CSS/JS، مقدمة حاسب.','Figma وPrototyping، User Research، Front-end، قواعد بيانات أساسية.','Design Systems، Usability Testing، Animation/3D لو جرافيكس، مشروعين بورتفوليو.','مشروع تخرج (منتج + بحث مستخدمين)، بورتفوليو على Behance، تدرّب تعرض شغلك.']},
biz:{s:'اتعلم SQL وExcel، واقرأ عن رسم العمليات (BPMN) وتحليل متطلبات الأنظمة.',y:['أساسيات الحاسب والبرمجة، مقدمة إدارة أعمال ومحاسبة.','قواعد بيانات، تحليل وتصميم النظم، Excel وSQL.','ERP، Business Process Modeling، إدارة المشاريع، BI.','مشروع تخرج نظام لمؤسسة، شهادات (PMP/CBAP/ERP)، تدريب في شركة.']}};
const TF_MCAT={cs:'dev',ai:'ai',cyber:'sec',ds:'data',wd:'dev'};

function tfRoadTab(b,w){const c=b.closest('.card');c.querySelectorAll('.rt-pane').forEach(x=>x.style.display=x.dataset.p===w?'block':'none');c.querySelectorAll('.rt-btn').forEach(x=>x.classList.toggle('active',x===b));}
function tfPlanCard(r){
 const nm=['الأولى','التانية','التالتة','الرابعة'];
 const go=(id,t)=>`<button class="tf-detail-btn" style="margin:3px 3px 0 0" onclick="show('${id}')">${t}</button>`;
 const gi=(ic,t,d,id,b)=>`<div class="hl${id==='technical_foundations'?'-warn':''}" style="margin-bottom:8px"><b>${ic} ${t}</b><br>${d}<br>${go(id,b)}</div>`;
 return `<div class="card" style="margin-top:10px"><div class="card-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><span><span class="ci">🗓️</span> خطتك</span><span style="display:flex;gap:6px;flex-wrap:wrap"><button class="gtab active rt-btn" onclick="tfRoadTab(this,'plan')">🗓️ سنة بسنة</button><button class="gtab rt-btn" onclick="tfRoadTab(this,'gen')">🧭 عام (General)</button></span></div>
 <div class="rt-pane" data-p="plan"><div class="hl-warn" style="margin-bottom:10px"><b>🧱 قبل ما تبدأ وفي كل سنة:</b> ارجع لقسم <b>Technical Foundations</b> (CS50 وأساسيات علوم الحاسب) — هو الأساس اللي المسار ده كله مبني عليه، وبترجعله كل ما تحس إن في حاجة ناقصة.<br>${go('technical_foundations','🧱 ارجع لقسم Technical Foundations')}</div>
 ${r.y.map((t,i)=>`<div class="hl${i%2?'-blue':''}" style="margin-bottom:8px"><b>السنة ${nm[i]}:</b><br>${t}</div>`).join('')}
 <div class="hl-warn"><b>🚀 ابدأ من النهاردة:</b><br>${r.s}</div></div>
 <div class="rt-pane" data-p="gen" style="display:none"><div class="hl-blue" style="margin-bottom:10px">حاجات عامة بتفيدك في <b>أي مسار</b> في الحاسبات — بتمشي معاك جنب خطة السنين.</div>
 ${gi('🧱','Technical Foundations — الأساس','CS50 وأساسيات علوم الحاسب (منطق، ذاكرة، خوارزميات). ارجع له كل ما تحتاج تراجع الأساسيات، وخصوصًا قبل أي Technical Interview.','technical_foundations','🧱 افتح القسم')}
 ${gi('🧩','Problem Solving','حل مسألة أو اتنين كل يوم — أهم مهارة في الانترفيو وفي الشغل نفسه.','problemsolving','🧩 افتح القسم')}
 ${gi('🌍','الإنجليزي + English for IT','قراءة Documentation، شرح الكود بصوت عالي، وتحضير الانترفيو بالإنجليزي.','english','🌍 افتح القسم')}
 ${gi('🐙','GitHub','ارفع كل مشاريعك بـ README واضح — ده بورتفوليو الأول بتاعك.','github','🐙 افتح القسم')}
 ${gi('💼','LinkedIn + CV','جهّز بروفايلك من أول سنة، وحدّثه مع كل مشروع أو شهادة.','linkedin','💼 افتح القسم')}
 ${gi('🏛️','تدريب ومنح (ITI / DEPI)','قدّم من بدري — التدريب والمنح بتديك خبرة وعلاقات.','trainings','🏛️ افتح القسم')}
 ${gi('🎖️','الشهادات','اختار شهادة واحدة مرتبطة بمسارك بدل ما تجمع شهادات كتير.','certificates','🎖️ افتح القسم')}
 ${gi('🎯','مشروع التخرج','فكّر فيه من السنة التالتة، واختار فكرة تخدم مسارك وتتحط في البورتفوليو.','project','🎯 افتح القسم')}
 <div class="hl"><b>📌 عادات عامة:</b><br>• ساعتين يوميًا ثابتين للتعلم الذاتي جنب المذاكرة الجامعية.<br>• ابني 3 مشاريع على الأقل قبل التخرج (بسيط → متوسط → متكامل).<br>• ادخل مجتمعات (Discord/LinkedIn) واسأل واشرح — الشرح بيثبت المعلومة.<br>• متأجلش التسليمات (TMA) — اتعامل معاها كتمرين مش كعبء.</div></div></div>`;}
const _st=n=>'★'.repeat(n)+'☆'.repeat(5-n);
function tfRoadCard(id,withDay){const c=TF_MCAT[id]||(EXTRA_TRACKS_DATA[id]||{}).cat;const r=TF_RM[c];if(!r)return'';const dm=TF_DM[id];const dd=(EXTRA_TRACKS_DATA[id]||{});
 return `${withDay&&TF_DAY[id]?`<div class="card" style="margin-top:10px"><div class="card-title"><span class="ci">🧑‍💻</span> يومك بيبقى عامل إزاي؟</div><div style="font-size:13px;line-height:1.9">${TF_DAY[id]}</div></div>`:''}
 ${tfPlanCard(r)}
 ${dm?`<div class="card" style="margin-top:10px"><div class="card-title"><span class="ci">📊</span> مؤشرات سريعة (تقدير تقريبي)</div><div style="font-size:13px;line-height:2">الصعوبة: <b style="color:#e0a800">${_st(dm[0])}</b> &nbsp;|&nbsp; الطلب في السوق: <b style="color:#e0a800">${_st(dm[1])}</b></div></div>`:''}`;}
(function(){const _sm=window.showMajorTab;window.showMajorTab=function(id,el){_sm(id,el);const c=document.getElementById('major-content');if(c)c.insertAdjacentHTML('beforeend',tfRoadCard(id,false));};})();
window.showExtraTrack=function(id,el){const row=document.getElementById('extra-track-tabs');if(row)row.querySelectorAll('.gtab').forEach(b=>b.classList.remove('active'));if(el)el.classList.add('active');const d=EXTRA_TRACKS_DATA[id];if(!d)return;
 const v=(d.videos||[]);const vh=v.length?`<div class="card" style="margin-top:10px"><div class="card-title"><span class="ci">🎬</span> فيديوهات تعريفية</div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px">${v.map(x=>`<a href="${x.u}" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid var(--border-light);border-radius:8px;text-decoration:none;color:var(--text);background:var(--primary-pale);font-size:12px;font-weight:600"><span>▶️</span><span>${x.t}</span></a>`).join('')}</div></div>`:'';
 document.getElementById('extra-track-content').innerHTML=`<div class="card"><div style="display:flex;align-items:center;gap:12px;margin-bottom:14px"><div style="font-size:40px">${d.icon}</div><div><h2 style="font-size:16px;font-weight:900;color:var(--primary-dark)">${d.name}</h2><p style="color:var(--text-muted);font-size:12.5px;margin-top:3px">${d.desc}</p></div></div><div class="g2"><div><div class="hl"><b>🛠️ المهارات الأساسية:</b><br>${d.skills}</div><div class="hl-blue"><b>💼 وظائف بعد التخرج:</b><br>${d.jobs}</div></div><div><div class="hl-warn"><b>📋 ملاحظة:</b><br>مسار تعريفي — مش تراك رسمي، لكن بتبني أساسه بمواد وتراك الحاسبات (CS/AI/Cyber/DS) ومشاريعك.</div></div></div><div class="hl" style="margin-top:11px"><b>🔎 مين المناسب له المسار ده؟</b><br>${d.more||d.desc}</div></div>${tfRoadCard(id,true)}${vh}`;};


const YT_CHANNELS_DATA = [
  { title:'🇪🇬 قنوات عربية — CS وبرمجة', items:[
    {n:'Elzero Web School',d:'HTML/CSS/JS — أقوى قناة عربية',u:'https://www.youtube.com/@ElzeroWebSchool'},
    {n:'The New Baghdad',d:'C++ وData Structures وOOP',u:'https://www.youtube.com/@TheNewBaghdad'},
    {n:'Codezilla',d:'CS وأفكار مشاريع',u:'https://www.youtube.com/@Codezilla'},
    {n:'Mahara Tech (ITI)',d:'كورسات ITI الرسمية',u:'https://www.youtube.com/@MaharaTech'},
        {n:'أيمن متولي',d:'IT وشبكات',u:'https://youtube.com/@aymanmetwali'},
    {n:'أيمن رمزي',d:'Math و CS',u:'https://youtube.com/@aymanramzy'},
    {n:'د. أبو هدهود',d:'أساسيات البرمجة C++',u:'https://www.youtube.com/@ProgrammingAdvices'},
  ]},
  { title:'🌍 قنوات إنجليزي — CS وبرمجة', items:[
    {n:'CS50 Harvard',d:'أقوى كورس CS في العالم',u:'https://www.youtube.com/@cs50'},
    {n:'freeCodeCamp',d:'كورسات 5-20 ساعة مجانية',u:'https://www.youtube.com/@freecodecamp'},
    {n:'Traversy Media',d:'مشاريع Full Stack',u:'https://www.youtube.com/@TraversyMedia'},
    {n:'Web Dev Simplified',d:'React وJS بوضوح',u:'https://www.youtube.com/@WebDevSimplified'},
    {n:'Hussein Nasser',d:'System Design وDatabases',u:'https://www.youtube.com/@hnasr'},
    {n:'NeetCode',d:'LeetCode وInterview Prep',u:'https://www.youtube.com/@NeetCode'},
    {n:'Abdul Bari',d:'Algorithms بعمق',u:'https://www.youtube.com/@abdul_bari'},
    {n:'Tech With Tim',d:'Python وAI ومشاريع',u:'https://www.youtube.com/@TechWithTim'},
  ]},
  { title:'🌍 تعلم الإنجليزي', items:[
    {n:'AJ Hoge — Effortless English',d:'أفضل منهج تعلم إنجليزي',u:'https://www.youtube.com/@ajhogeeffortlessenglish'},
    {n:'Z American English',d:'نطق ومحادثة',u:'https://www.youtube.com/@zamericanenglish'},
    {n:'Shadowing Tech',d:'موقع تدريب على النطق',u:'https://shadowing.tech/playlists/celebrities'},
    {n:'Parroto',d:'موقع تسجيل وتقييم النطق',u:'https://parroto.app/topics'},
    {n:'Effortless English PDF',d:'دليل تعلم الإنجليزي صح',u:'https://drive.google.com/file/d/1VNKpbBTexrKfnkVw1B9pTmkduQxpj5D1/view'},
    {n:'فيديو إنجليزي مهم',d:'منهج تعلم صح',u:'https://youtu.be/-JjDxizIKkk'},
  ]},
];

/* ===== YouTube channels: إضافات + بحث وفلتر ===== */
(function(){
const H=h=>'https://www.youtube.com/@'+h, S=q=>'https://www.youtube.com/results?search_query='+encodeURIComponent(q);
const g=(n,d,h,r)=>({n,d,u:H(h),r:r||'gl'}), q=(n,d,qq,r)=>({n,d,u:S(qq),r:r||'eg',l:'🔎 ابحث'});
YT_CHANNELS_DATA.forEach(gp=>gp.items.forEach(i=>{if(!i.r)i.r=gp.title.indexOf('عربية')>-1?'ar':'gl';}));
YT_CHANNELS_DATA.push(
{title:'🇪🇬 مصريين وعرب — برمجة (إضافات)',items:[
 q('كود مصري (Code Masry)','مبادرة مصرية — شروحات تطبيق عملي','كود مصري Code Masry برمجة'),
 q('محمد الدسوقي','C++ للمبتدئين','محمد الدسوقي C++ كورس'),
 q('أحمد فتحي','دورات برمجة بلغات متعددة','قناة أحمد فتحي دورات برمجة'),
 q('عبد الله عيد','كورسات برمجة عربية مجانية','عبد الله عيد كورس برمجة'),
 q('خالد السعدني','C# وقواعد البيانات والويب','خالد السعدني C# كورس'),
 q('عادل نسيم','JavaScript وتطوير الويب','عادل نسيم JavaScript')]}
);
})();

// ===== COLLAPSIBLE SIDEBAR FEATURE =====
// Add toggle button to each section title in sidebar








// ===== WHATSAPP GROUPS DATA =====





// ===== MAJORS DESCRIPTIONS ACCORDION =====
const MAJOR_DESCS = [
  {
    name: '💻 Computer Science (CS)',
    desc: `علم الحاسوب يختص بالقدرة على تطبيق المعرفة الناتجة من الحاسوب والرياضيات على جميع فروع المعرفة، والقدرة على تحليل أي مشكلة وتحديد المتطلبات لها باستخدام الحاسوب لوضع الحل المناسب.`,
    details: ['تصميم وتنفيذ وتقييم الأنظمة القائمة على الحاسوب','البرمجة بلغات متعددة (Java, Python, C++)','الخوارزميات وهياكل البيانات','أنظمة التشغيل والشبكات','هندسة البرمجيات والذكاء الاصطناعي'],
    jobs: 'Software Developer, AI Engineer, System Analyst, Backend Engineer'
  },
  {
    name: '🧠 Artificial Intelligence (AI)',
    desc: `الذكاء الاصطناعي هو فرع من علم الحاسوب يختص بدراسة وتصميم العملاء الأذكياء. النظام الذكي هو نظام يستوعب بيئته ويتخذ المواقف التي تزيد من فرصته في النجاح.`,
    details: ['Machine Learning & Deep Learning','معالجة اللغة الطبيعية (NLP)','Computer Vision','رياضيات وإحصاء متقدم','Python & TensorFlow & PyTorch'],
    jobs: 'AI Engineer, ML Engineer, Data Scientist, Research Engineer'
  },
  {
    name: '🔐 Cyber Security / Network & Security',
    desc: `الأمن السيبراني هو حماية أجهزة الحاسوب وأنظمتها والشبكات والبيانات من الهجمات الضارة وسرقة أو تلف البرامج أو البيانات الإلكترونية.`,
    details: ['CCNA / Network+ Fundamentals','Penetration Testing & Ethical Hacking','الحماية من الثغرات والاختراق','أدوات: Kali Linux, Metasploit, Wireshark','شهادات: CCNA, Security+, OSCP'],
    jobs: 'Security Analyst, Penetration Tester, SOC Analyst, Network Security Engineer'
  },
  {
    name: '📊 Data Science (DS)',
    desc: `علم تحليل البيانات يقوم باستخلاص ومعالجة وتحليل البيانات بغرض الإجابة على أسئلة بعينها أو الوصول إلى رؤى جديدة أو المساعدة في اتخاذ القرارات.`,
    details: ['Python & R & SQL','إحصاء ورياضيات تطبيقية','Data Visualization (Tableau, Power BI)','Machine Learning Basics','Big Data & Cloud'],
    jobs: 'Data Analyst, Data Scientist, Business Intelligence, Data Engineer'
  },
  {
    name: '🌐 Web Development (WD)',
    desc: `تطوير الويب هو إنشاء مواقع الويب ونشرها على الإنترنت — من التصميم لغاية النشر على السيرفر.`,
    details: ['HTML / CSS / JavaScript','React / Vue / Angular (Frontend)','Node.js / PHP / Laravel (Backend)','قواعد البيانات SQL & NoSQL','UI/UX Design Basics'],
    jobs: 'Frontend Developer, Full Stack Developer, Web Designer, UI/UX Designer'
  },
  {
    name: '💼 Information Technology (IT)',
    desc: `تقنية المعلومات هي الجانب العملي من علوم الحاسب الآلي، التي تركز على إنتاج برمجيات ذات تقنية عالية وجودة تتميز بالقوة.`,
    details: ['إدارة الشبكات والأنظمة','قواعد البيانات وتصميمها','أمن المعلومات الأساسي','دعم فني وإدارة بنية تحتية'],
    jobs: 'IT Manager, System Administrator, Network Admin, IT Support'
  },
  {
    name: '📊 Accounting (محاسبة)',
    desc: `المحاسبة هي لغة الأعمال — بتتعلم تسجيل وتحليل المعاملات المالية والإبلاغ عنها للشركات والمؤسسات. تخصص مطلوب في كل قطاع.`,
    details: ['Financial & Cost Accounting','Auditing & Internal Control','Tax & Zakat','Excel & ERP Systems (SAP/Oracle)','IFRS & Egyptian Accounting Standards'],
    jobs: 'محاسب مالي, مدقق حسابات (Auditor), محاسب تكاليف, مستشار ضريبي, CFO'
  },
  {
    name: '📣 Marketing (تسويق)',
    desc: `التسويق هو فهم احتياجات العملاء وإيصال المنتج إليهم بالطريقة الصحيحة — من البحث التسويقي للإعلان الرقمي والمبيعات.`,
    details: ['Digital Marketing & SEO','Social Media Strategy','Google Ads & Meta Ads','Branding & Market Research','Content Strategy & Copywriting'],
    jobs: 'Marketing Manager, Digital Marketer, Brand Manager, Social Media Manager, Growth Hacker'
  },
  {
    name: '💹 Finance (مالية)',
    desc: `التمويل هو دراسة كيفية إدارة الأموال — الاستثمار وتقييم الشركات وأسواق المال والتخطيط المالي على مستوى المؤسسات.`,
    details: ['Financial Analysis & Valuation','Investment & Portfolio Management','Risk Management','Corporate Finance','Bloomberg & Excel Advanced'],
    jobs: 'Financial Analyst, Investment Banker, Portfolio Manager, Risk Analyst, Treasury Manager'
  },
  {
    name: '💼 Business Administration (إدارة أعمال)',
    desc: `إدارة الأعمال تجمع كل وظائف المنظمة — التخطيط والتنظيم والقيادة والرقابة — لتحقيق أهداف الشركة بكفاءة.`,
    details: ['Strategic Management','Operations & Supply Chain','Business Analysis','Leadership & Decision Making','Entrepreneurship & Innovation'],
    jobs: 'Business Analyst, Operations Manager, General Manager, Entrepreneur, Consultant'
  },
  {
    name: '🧑‍💼 Human Resources (موارد بشرية)',
    desc: `الموارد البشرية هي إدارة العنصر البشري في الشركة — من التوظيف والتدريب لتقييم الأداء والاحتفاظ بالمواهب.`,
    details: ['Recruitment & Talent Acquisition','Performance Management','Training & Development','Labor Law & HR Policies','HRIS Systems & Compensation'],
    jobs: 'HR Specialist, Talent Acquisition, HR Manager, Training Coordinator, Organizational Development'
  },
  {
    name: '🖥️ MIS — Management Information Systems',
    desc: `نظم المعلومات الإدارية حلقة الوصل بين الأعمال والتكنولوجيا — تصميم الأنظمة التي تساعد الشركات على اتخاذ قراراتها.`,
    details: ['Database Design & SQL','ERP Systems (SAP/Oracle)','Business Analysis & Systems Design','IT Project Management','Data Analysis & Reporting'],
    jobs: 'Business Analyst, Systems Analyst, IT Manager, ERP Consultant, Data Analyst'
  },
  {
    name: '📖 English Literature (أدب إنجليزي)',
    desc: `الأدب الإنجليزي بيدرس الأعمال الأدبية والفكرية في اللغة الإنجليزية من شكسبير للأدب المعاصر — مع تطوير مهارات الكتابة والنقد.`,
    details: ['Literary Analysis & Criticism','Academic & Creative Writing','Linguistics & Discourse Analysis','Research Methodology','English Language Proficiency (C1/C2)'],
    jobs: 'Content Writer, Editor, Teacher, Academic Researcher, PR Specialist, Copywriter'
  },
  {
    name: '🌍 Languages & Translation (لغات وترجمة)',
    desc: `الترجمة هي نقل المعنى بين اللغات بدقة واحترافية — تحريرية وفورية — مع دراسة اللغويات التطبيقية.`,
    details: ['Arabic ↔ English Translation','Legal & Technical Translation','Interpretation (Simultaneous/Consecutive)','Localization & Subtitling','Linguistics & Terminology'],
    jobs: 'مترجم محترف, مترجم فوري, Localization Specialist, Technical Translator, محرر لغوي'
  },
  {
    name: '🎨 Graphic Design & Multimedia (تصميم جرافيكي)',
    desc: `تصميم الجرافيك هو فن التواصل البصري — بتتعلم تصميم الهويات البصرية والإعلانات والوسائط الرقمية والمطبوعات.`,
    details: ['Adobe Photoshop & Illustrator','InDesign & Print Design','Figma & UI/UX Design','After Effects & Motion Graphics','Branding & Visual Identity'],
    jobs: 'Graphic Designer, UI/UX Designer, Art Director, Motion Designer, Brand Designer'
  },
  {
    name: '📢 Public Relations (علاقات عامة)',
    desc: `العلاقات العامة هي فن إدارة الصورة الذهنية للمؤسسات — التواصل مع الجمهور والإعلام وبناء العلاقات الإيجابية بين الشركة وجميع أطرافها.`,
    details: ['Media Relations & Press Releases','Crisis Communication Management','Event Planning & Management','Social Media & Digital PR','Corporate Communications & Branding'],
    jobs: 'PR Specialist, Media Officer, Communications Manager, Corporate Affairs, Spokesperson'
  },
  {
    name: '📺 Media & Journalism (إعلام وصحافة)',
    desc: `الإعلام والصحافة بيدرّس فنون الكتابة الصحفية والإذاعة والتلفزيون والإعلام الجديد — بتتعلم تجهيز وتقديم المحتوى الإخباري والبرامج عبر كل الوسائط.`,
    details: ['Journalism Writing & Editing','Broadcasting (Radio/TV)','Media Production & Digital Media','Video & Audio Editing','Social Media & Content Strategy'],
    jobs: 'صحفي/مذيع, محرر أخبار, منتج محتوى, مراسل ميداني, مدير صفحات إعلامية, Podcast Producer'
  },
  {
    name: '🏫 Education (تربية)',
    desc: `برامج التربية بتؤهلك لمهنة التدريس وتصميم المناهج — بتتعلم أصول التربية وعلم النفس التربوي وطرق التدريس الحديثة وإدارة الفصل. البرنامج تأسس سنة 2018.`,
    details: ['Curriculum Design','Classroom Management','Educational Psychology','Teaching Methods & Assessment','E-Learning Tools'],
    jobs: 'معلم/معلمة, مصمم مناهج, مرشد تربوي, مدرّب, أخصائي تطوير تعليمي'
  }
];

function renderMajorDescAccordion(){
  const acc=document.getElementById('major-desc-accordion');
  if(!acc)return;
  acc.innerHTML='';
  MAJOR_DESCS.forEach(m=>{
    const block=document.createElement('div');
    block.style.cssText='margin-bottom:6px;border:1px solid var(--border-light);border-radius:10px;overflow:hidden';
    const header=document.createElement('div');
    header.style.cssText='display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--primary-pale);cursor:pointer;font-weight:700;font-size:13px;color:var(--primary-dark);user-select:none';
    header.innerHTML=`<span>${m.name}</span><span style="font-size:16px;transition:transform .25s" class="md-arr">▼</span>`;
    const body=document.createElement('div');
    body.style.cssText='display:none;padding:12px 14px;background:var(--card-bg)';
    body.innerHTML=`<p style="font-size:12.5px;color:var(--text-muted);margin-bottom:10px;line-height:1.8">${m.desc}</p>
      <div style="font-size:12px;font-weight:700;color:var(--primary-dark);margin-bottom:6px">🛠️ ما بتتعلمه:</div>
      <ul style="font-size:12px;color:var(--text-muted);line-height:2;padding-right:16px">${m.details.map(d=>`<li>${d}</li>`).join('')}</ul>
      <div style="margin-top:8px;background:var(--primary-pale);border-radius:8px;padding:8px;font-size:12px"><b>💼 وظائف:</b> ${m.jobs}</div>`;
    let open=false;
    header.addEventListener('click',()=>{
      open=!open;
      body.style.display=open?'block':'none';
      header.querySelector('.md-arr').style.transform=open?'rotate(180deg)':'rotate(0)';
    });
    block.appendChild(header);block.appendChild(body);acc.appendChild(block);
  });
}
setTimeout(renderMajorDescAccordion,300);


// ===== CS COURSES ACCORDION =====










function renderYtChannelsAcc(){
  const acc=document.getElementById('yt-ch-accordion');
  if(!acc)return;
  acc.innerHTML='';
  YT_CHANNELS_DATA.forEach(group=>{
    const block=document.createElement('div');
    block.style.cssText='margin-bottom:6px;border:1px solid var(--border-light);border-radius:10px;overflow:hidden';
    const h=document.createElement('div');
    h.style.cssText='display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--primary-pale);cursor:pointer;font-weight:700;font-size:13px;color:var(--primary-dark);user-select:none';
    h.innerHTML=`<span>${group.title}</span><span style="transition:transform .25s;color:var(--primary)" class="ytch-arr">▼</span>`;
    const b=document.createElement('div');
    b.style.cssText='display:none;padding:8px 12px;background:var(--card-bg)';
    b.innerHTML=group.items.map(i=>`<div style="display:flex;align-items:center;gap:9px;padding:6px 0;border-bottom:1px solid var(--border-light)"><div style="flex:1"><div style="font-size:12.5px;font-weight:700">${i.n}</div><div style="font-size:11px;color:var(--text-muted)">${i.d}</div></div><a href="${i.u}" target="_blank" rel="noopener noreferrer" style="font-size:11px;padding:3px 10px;border-radius:10px;background:var(--primary-pale);color:var(--primary);font-weight:700;text-decoration:none;border:1px solid var(--border);white-space:nowrap">${i.l||'▶ الشانل'}</a></div>`).join('');
    let open=false;
    h.addEventListener('click',()=>{open=!open;b.style.display=open?'block':'none';h.querySelector('.ytch-arr').style.transform=open?'rotate(180deg)':'rotate(0)';});
    block.appendChild(h);block.appendChild(b);acc.appendChild(block);
  });
}







function initNewSections(){
  renderYtChannelsAcc();
}
setTimeout(initNewSections, 300);











// ===== NEW GPA WIDGET (v2) =====
let gp2Cnt=0, gp2Mods=[];

function gpClampGen(inp,max,errId,msg){
  max=(max>0)?max:Infinity;
  if(parseFloat(inp.value)<0)inp.value=0;
  const v=parseFloat(inp.value),el=document.getElementById(errId);
  if(!isNaN(v)&&v>max){
    inp.value=max;inp.classList.remove('gshk');void inp.offsetWidth;inp.classList.add('gshk');
    if(el){el.textContent=msg;el.classList.add('show');setTimeout(()=>{inp.classList.remove('gshk');el.classList.remove('show');},2500);}
  } else if(el){inp.classList.remove('gshk');el.classList.remove('show');}
}
function gpClamp2(inp,max,errId,msg){
  max=(max>0)?max:Infinity;
  if(parseFloat(inp.value)<0)inp.value=0;
  const v=parseFloat(inp.value),el=document.getElementById(errId);
  if(!isNaN(v)&&v>max){
    inp.value=max;inp.classList.remove('gshk');void inp.offsetWidth;inp.classList.add('gshk');
    if(el){el.textContent=msg;el.classList.add('show');}
    setTimeout(()=>{inp.classList.remove('gshk');if(el)el.classList.remove('show');},2500);
  } else {inp.classList.remove('gshk');if(el)el.classList.remove('show');}
  gpUpdCgpa2();
}
function gpClampS2(inp,id){
  const v=parseFloat(inp.value),el=document.getElementById('gp-es2-'+id);
  if(!isNaN(v)&&v<0){inp.value=0;}
  if(!isNaN(v)&&v>100){
    inp.value=100;inp.classList.remove('gshk');void inp.offsetWidth;inp.classList.add('gshk');
    el.textContent='لا يمكن تجاوز 100';el.classList.add('show');
    setTimeout(()=>{inp.classList.remove('gshk');el.classList.remove('show');},2500);
  } else {inp.classList.remove('gshk');el.classList.remove('show');}
  gpUpdLetter(id);
}
function gpClampH(inp,id){const v=parseFloat(inp.value);if(!isNaN(v)&&v<0)inp.value=0;gpClampGen(inp,GP_MAX_H,'gp-eh2-'+id,'الحد الأقصى '+GP_MAX_H+' ساعات للمادة');}
function gpUpdLetter(id){
  const sEl=$g('gp-s2-'+id),lEl=$g('gp-l2-'+id);
  if(!sEl||!lEl)return;
  if(GP.mode==='let'||sEl.value===''){lEl.textContent='';return;}
  const s=parseFloat(sEl.value);if(isNaN(s)){lEl.textContent='';return;}
  if(!GP.grades.length){lEl.style.color='#8d6e00';lEl.textContent='اكتب جدول التقديرات فوق ↑';return;}
  const g=gpGrade2(s);
  if(!g){lEl.style.color='#c62828';lEl.textContent='⚠️ الدرجة دي مش داخلة في أي تقدير في جدولك';return;}
  lEl.style.color=g.passed?'#2e7d32':'#c62828';
  lEl.textContent='التقدير: '+g.label+' ('+g.pts+' نقطة)'+(g.passed?'':' — راسب');
}
function gpCalcOldPoints(){
  const ogpa=parseFloat(document.getElementById('gp-ogpa').value);
  const oh=parseFloat(document.getElementById('gp-oh').value);
  const d=document.getElementById('gp-cp');
  if(!isNaN(ogpa)&&!isNaN(oh)&&oh>0&&ogpa>=0){
    d.style.display='flex';
    document.getElementById('gp-cv').textContent=ogpa.toFixed(2);
  } else {d.style.display='none';}
}
function gpUpdCgpa2(){gpCalcOldPoints();}
const GP_FIELDS=[['pass','أقل معدل تراكمي للنجاح / الخروج من الإنذار'],['load','أقصى ساعات في الترم'],['warnLoad','أقصى ساعات تحت الإنذار'],['sumLoad','أقصى ساعات في السمر'],['lastLoad','أقصى ساعات في آخر ترم'],['lastSum','أقصى ساعات في آخر سمر'],['retake','لما تعيد مادة','sel'],['retCap','أقصى نقاط بعد الإعادة (فاضي = بدون حد)']];
let GP={mode:'pct',round:false,gr:[],f:{},grades:[],maxP:0,retake:'',retCap:0,hrsA:[]};
const $g=id=>document.getElementById(id);
const GP_MAX_H=8;
// الحدود القصوى للخانات (حدود إدخال بس — القيم نفسها بتكتبها انت)
const GP_LIM={pts:50,score:100,pass:2,load:25,warnLoad:16,sumLoad:12,lastLoad:26,lastSum:18,retCap:40,oldGpa:4,oldHrs:220,oldEarned:220,gradTotal:220,gradPassed:220,termHrs:26};
function gpFldClamp(inp,k){gpClampGen(inp,GP_LIM[k],'gpf-err-'+k,'الحد الأقصى '+GP_LIM[k]);}
function gpGrNum(inp,max){
  let v=parseFloat(inp.value);if(isNaN(v))return;
  if(v<0||v>max){inp.value=v<0?0:max;inp.classList.remove('gshk');void inp.offsetWidth;inp.classList.add('gshk');setTimeout(()=>inp.classList.remove('gshk'),600);}
}
function gpCleanName(s){return String(s==null?'':s).replace(/[^A-Za-z+\-]/g,'').toUpperCase().slice(0,3);}
function gpGrName(inp){const c=gpCleanName(inp.value);if(c!==inp.value)inp.value=c;}
function gpClampOE(){
  const oe=$g('gp-oe');if(!oe)return;
  const oh=parseFloat($g('gp-oh').value);
  const cap=(oh>0)?Math.min(oh,GP_LIM.oldEarned):GP_LIM.oldEarned;
  gpClampGen(oe,cap,'gp-ee','الحد الأقصى '+cap+' ساعة (متزيدش عن إجمالي الساعات السابقة)');
}
const GP_CHIPS=['A+','A','A-','B+','B','B-','C+','C','C-','D+','D','D-','F'];
const gpBlankGr=()=>({l:'',m:'',p:'',ok:false});
function gpEsc(t){return String(t==null?'':t).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');}
function gpNum(v){const x=parseFloat(v);return x>0?x:NaN;}
function gpDerive(){
  GP.grades=(GP.gr||[]).map(r=>({label:String(r.l||'').trim(),min:parseFloat(r.m),pts:parseFloat(r.p),passed:!!r.ok})).filter(o=>o.label&&!isNaN(o.pts))
    .sort((a,b)=>{const am=isNaN(a.min),bm=isNaN(b.min);if(am&&bm)return b.pts-a.pts;if(am)return 1;if(bm)return -1;return b.min-a.min;});
  GP.maxP=GP.grades.length?Math.max(...GP.grades.map(g=>g.pts)):0;
  const f=GP.f||{};
  ['pass','load','warnLoad','sumLoad','lastLoad','lastSum'].forEach(k=>{const x=gpNum(f[k]);GP[k]=isNaN(x)?NaN:Math.min(x,GP_LIM[k]);});
  GP.retCap=Math.min(gpNum(f.retCap)||0,GP_LIM.retCap);
  GP.retake=['replace','best','both'].includes(f.retake)?f.retake:'';
  GP.hrsA=[];
}
function gpSave(){try{localStorage.setItem('gp_cfg_v2',JSON.stringify({mode:GP.mode,round:GP.round,gr:GP.gr,f:GP.f}));}catch(e){}}
function gpCfgInit(){
  try{const r=JSON.parse(localStorage.getItem('gp_cfg_v2')||'null');
    if(r&&typeof r==='object'){if(r.mode==='let')GP.mode='let';GP.round=!!r.round;if(Array.isArray(r.gr))GP.gr=r.gr;if(r.f&&typeof r.f==='object')GP.f=r.f;}}catch(e){}
  if(!GP.gr.length)GP.gr=[gpBlankGr(),gpBlankGr(),gpBlankGr(),gpBlankGr()];
  GP.gr.forEach(r=>{r.l=gpCleanName(r.l);
    ['m','p'].forEach(k=>{const v=parseFloat(r[k]);if(!isNaN(v)){const mx=k==='m'?GP_LIM.score:GP_LIM.pts;r[k]=String(Math.min(Math.max(v,0),mx));}});});
  gpApplyCfg(true);
}
function gpGrRender(){
  const box=$g('gp-gr-rows');if(!box)return;
  box.innerHTML=GP.gr.map((r,i)=>`<div class="gp-grw"><div class="gp-grr">
    <input class="grl" type="text" maxlength="3" dir="ltr" autocapitalize="characters" placeholder="A / B+" value="${gpEsc(r.l)}" oninput="gpGrName(this);gpLive()" style="direction:ltr;text-align:left">
    <input class="grm" type="number" step="any" min="0" max="100" placeholder="من درجة" value="${gpEsc(r.m)}" oninput="gpGrNum(this,GP_LIM.score);gpLive()" style="direction:ltr;text-align:left">
    <input class="grp" type="number" step="any" min="0" max="50" placeholder="النقاط" value="${gpEsc(r.p)}" oninput="gpGrNum(this,GP_LIM.pts);gpLive()" style="direction:ltr;text-align:left">
    <label class="gp-okl${r.ok?' on':''}"><input class="gro" type="checkbox"${r.ok?' checked':''} onchange="this.parentNode.classList.toggle('on',this.checked);gpLive()"> ناجح</label>
    <button class="gp-db" onclick="gpGrDel(${i})" aria-label="حذف التقدير">×</button></div><div class="gp-grst"></div></div>`).join('');
  gpChipsRender();
}
function gpGrRead(){
  const rows=document.querySelectorAll('#gp-gr-rows .gp-grr');if(!rows.length)return;
  GP.gr=[...rows].map(r=>({l:r.querySelector('.grl').value,m:r.querySelector('.grm').value,p:r.querySelector('.grp').value,ok:r.querySelector('.gro').checked}));
}
function gpChipsRender(){
  const box=$g('gp-chips');if(!box)return;
  const used=new Set(GP.gr.map(r=>String(r.l||'').trim()));
  box.innerHTML=GP_CHIPS.filter(c=>!used.has(c)).map(c=>`<button type="button" class="gp-chip" onclick="gpChipAdd('${c}')">${c}</button>`).join('');
}
function gpChipAdd(c){
  gpGrRead();if(GP.gr.some(r=>String(r.l||'').trim()===c))return;
  let i=GP.gr.findIndex(r=>!String(r.l||'').trim()&&!String(r.m||'').trim()&&!String(r.p||'').trim()&&!r.ok);
  if(i<0){GP.gr.push(gpBlankGr());i=GP.gr.length-1;}
  GP.gr[i].l=c;gpGrRender();gpLiveNow();
  const row=document.querySelectorAll('#gp-gr-rows .gp-grr')[i];
  if(row){const f=row.querySelector(GP.mode==='let'?'.grp':'.grm');if(f)f.focus();}
}
function gpGrStatus(){
  document.querySelectorAll('#gp-gr-rows .gp-grw').forEach((w,i)=>{
    const r=GP.gr[i]||{},st=w.querySelector('.gp-grst');
    const l=String(r.l||'').trim(),m=String(r.m==null?'':r.m).trim(),p=String(r.p==null?'':r.p).trim();
    let msg='',ok=false;
    if(!l&&!m&&!p){msg='';}
    else if(!l)msg='⚠️ اكتب اسم التقدير (زي A أو B+)';
    else if(GP.gr.filter(x=>String(x.l||'').trim()===l).length>1)msg='⚠️ الاسم ده مكرر في الجدول — كل تقدير لازم له اسم مختلف';
    else if(p==='')msg='⚠️ اكتب نقاط التقدير ده — من غيرها مش هيظهر في الحاسبة';
    else if(GP.mode==='pct'&&m==='')msg='⚠️ اكتب بيبدأ من أنهي درجة — من غيرها الدرجات مش هتتحول للتقدير ده';
    else{msg='✓ جاهز';ok=true;}
    st.textContent=msg;st.className='gp-grst'+(ok?' ok':'');
    const ol=w.querySelector('.gp-okl');if(ol)ol.classList.toggle('on',!!r.ok);
  });
  const sum=$g('gp-gr-sum');if(!sum)return;
  const usable=GP.grades.filter(g=>GP.mode==='let'||!isNaN(g.min));
  if(!usable.length){sum.className='gp-grsum bad';sum.innerHTML='⚠️ لسه مفيش تقدير مكتمل. اكتب لكل تقدير اسمه'+(GP.mode==='pct'?' وبيبدأ من أنهي درجة':'')+' ونقاطه — وبعدها التقدير هيظهر جنب كل مادة.';return;}
  let h='✅ جاهز — '+usable.length+' تقدير: '+usable.map(g=>gpEsc(g.label)+(g.passed?'':' (راسب)')).join(' · ');
  if(!GP.grades.some(g=>g.passed))h+='<br>⚠️ مفيش تقدير معلّم "ناجح" — كل المواد هتتحسب راسبة.';
  if(GP.mode==='pct'){const mins=usable.map(g=>g.min);const lo=Math.min(...mins);if(lo>0)h+='<br>ℹ️ أي درجة أقل من '+lo+' مش هتتحول لأي تقدير — لو في تقدير رسوب ضيفه.';}
  sum.className='gp-grsum ok';sum.innerHTML=h;
}
function gpGrAdd(){gpGrRead();GP.gr.push(gpBlankGr());gpSave();gpGrRender();}
function gpGrDel(i){gpGrRead();GP.gr.splice(i,1);if(!GP.gr.length)GP.gr.push(gpBlankGr());gpGrRender();gpLiveNow();}
function gpApplyCfg(render){
  gpDerive();
  if(!$g('gp-mode'))return;
  $g('gp-mode').value=GP.mode;
  if(render){
    $g('gp-cfg-fields').innerHTML=GP_FIELDS.map(([k,l,t])=>t==='sel'?`<div class="gp-fi"><label>${l}</label><select id="gpf-${k}" onchange="gpLive()">${[['','— اختار —'],['replace','الجديدة بتحل محل القديمة'],['best','الأعلى بس بتتحسب'],['both','الاتنين بيتحسبوا']].map(([v,x])=>`<option value="${v}"${(GP.f[k]||'')===v?' selected':''}>${x}</option>`).join('')}</select></div>`:`<div class="gp-fi"><label>${l}</label><input id="gpf-${k}" type="number" step="any" min="0" max="${GP_LIM[k]}" value="${gpEsc(GP.f[k])}" oninput="gpFldClamp(this,'${k}');gpLive()" style="direction:ltr;text-align:left"><div class="gp-em" id="gpf-err-${k}"></div></div>`).join('');
    gpGrRender();
  }
  if($g('gp-round'))$g('gp-round').checked=GP.round;
  $g('gp-colh').textContent=GP.mode==='let'?'تقديرك':'درجتك (من 100)';
  $g('gp-gr-fromh').innerHTML=GP.mode==='let'?'بيبدأ من درجة<br>(اختياري)':'بيبدأ من درجة<br>(أقل درجة ياخد التقدير)';
  document.querySelectorAll('#gpaw .gp-passv').forEach(e=>e.textContent=GP.pass>0?GP.pass.toFixed(2):'—');
  const og=$g('gp-ogpa');if(og)og.max=GP_LIM.oldGpa;
  [['gpw-nhr',GP.warnLoad||GP_LIM.warnLoad],['gpi-nhr',GP.load||GP_LIM.load],['grt-load',GP.load||GP_LIM.termHrs],['grt-summer-hrs',GP.sumLoad||GP_LIM.sumLoad],['gpi-target',4]].forEach(([i,v])=>{const e=$g(i);if(e){if(v>0)e.max=v;else e.removeAttribute('max');}});
  const dl=$g('gpw-tgt-list');
  if(dl)dl.innerHTML=GP.grades.filter(g=>g.pts>0).map(g=>`<option value="${gpEsc(g.label)}">${g.pts}</option>`).join('');
  gpChipsRender();gpGrStatus();
}
function gpSnap(){return gp2Mods.map(id=>{const sE=$g('gp-s2-'+id);if(!sE)return null;let pct=null,label=null;
  if(sE.value!==''){if(GP.mode==='let'){const g=GP.grades[+sE.value];label=g?g.label:null;}else{pct=parseFloat(sE.value);if(isNaN(pct))pct=null;else{const gg=gpGrade2(pct);label=gg?gg.label:null;}}}
  const rv=($g('gp-ro-'+id)||{}).value,ro=(rv===''||rv==null)?null:GP.grades[+rv];
  return{n:$g('gp-n2-'+id).value,h:parseFloat($g('gp-h2-'+id).value),pct,label,rt:$g('gp-rt-'+id).checked,rl:ro?ro.label:null};}).filter(Boolean);}
function gpRestore(snap){
  const ml=$g('gp-ml');if(!ml)return;ml.innerHTML='';gp2Mods=[];gp2Cnt=0;
  if(!snap.length)snap=Array(5).fill({n:'',h:NaN,pct:null,label:null,rt:false,rl:null});
  snap.forEach(o=>{let sc='';
    if(GP.mode==='let'){if(o.pct!=null){const gi=GP.grades.find(x=>!isNaN(x.min)&&o.pct>=x.min);sc=gi?String(GP.grades.indexOf(gi)):'';}else if(o.label){const i=GP.grades.findIndex(x=>x.label===o.label);sc=i<0?'':String(i);}}
    else{if(o.pct!=null)sc=String(o.pct);else if(o.label){const g=GP.grades.find(x=>x.label===o.label);sc=(g&&!isNaN(g.min))?String(g.min):'';}}
    gpAdd2(o.n,sc,isNaN(o.h)?null:o.h,o.rt?{rl:o.rl}:null);});
}
function gpChange(fn,render){const snap=gpSnap();fn();gpDerive();gpSave();gpApplyCfg(render);gpRestore(snap);gpAuto();}
function gpLiveNow(){gpGrRead();gpChange(()=>{GP_FIELDS.forEach(([k])=>{const e=$g('gpf-'+k);if(e)GP.f[k]=e.value;});},false);}
function gpLive(){clearTimeout(gpLive._t);gpLive._t=setTimeout(gpLiveNow,200);}
function gpSetMode(m){gpChange(()=>{GP.mode=m==='let'?'let':'pct';},false);}
function gpAuto(){
  const any=gp2Mods.some(id=>{const e=$g('gp-s2-'+id);return e&&e.value!=='';});
  if(any)gpCalc2(true);else{const rc=$g('gp-rc');if(rc)rc.style.display='none';}
  const tr=$g('grt-res');if(tr&&tr.style.display==='block')grtCalc();
}
function gpDeleg(e){const t=e.target;if(t.closest('.gpw-box')||t.closest('#gp-cfgcard')||t.id==='gp-search')return;clearTimeout(gpDeleg._t);gpDeleg._t=setTimeout(gpAuto,150);}
function gpRtTog(id){const on=$g('gp-rt-'+id).checked;$g('gp-rtw-'+id).style.display=on?'inline':'none';}
function grtPull(){
  if(GP.earned===undefined){alert('احسب معدلك الأول في حاسبة GPA (وادخل الساعات السابقة) وبعدين اسحبها');return;}
  const el=$g('grt-passed');el.value=GP.earned;grtClampPassed();
  const cgBox=$g('gpi-box'),cgW=$g('gpw-box'),cgv=parseFloat((cgBox&&cgBox.dataset.curGpa)||(cgW&&cgW.dataset.curGpa));
  if(!isNaN(cgv)){$g('grt-cgpa').value=cgv.toFixed(2);if(!$g('grt-mincg').value&&GP.pass>0)$g('grt-mincg').value=GP.pass;}
  if($g('grt-res').style.display==='block')grtCalc();
}
function gpMk(g){return{pts:g.pts,label:g.label,passed:!!g.passed,cls:g.passed?'gg':'gd'};}
function gpEff(s){return GP.round?Math.round(s):s;}
function gpGrade2(s){const e=gpEff(s);const g=GP.grades.find(x=>!isNaN(x.min)&&e>=x.min);return g?gpMk(g):null;}
function gpRoundTog(){gpChange(()=>{GP.round=$g('gp-round').checked;},false);}

function gpGL(){return GP.grades.filter(g=>g.pts>0).sort((a,b)=>b.pts-a.pts).map(g=>({l:g.label,p:g.pts}));}
function gpCombo(minHrs,maxH){const t=Math.max(1,Math.ceil(minHrs-1e-9));const m=maxH>0?maxH:Infinity;return t<=m?{total:t}:null;}
function gpAdd2(name='',score='',hours=null,retake=null){
  const id=gp2Cnt++;
  const defH=(hours!=null&&!isNaN(hours))?hours:'';
  gp2Mods.push(id);
  const row=document.createElement('div');
  row.className='gp-mr'; row.id='gp-r2-'+id;
  const gopts=GP.grades.map((g,i)=>`<option value="${i}">${g.label}</option>`).join('');
  row.innerHTML=`<div class="gp-fi"><input type="text" id="gp-n2-${id}" placeholder="اسم المادة" value="${String(name).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')}"></div>
    <div class="gp-fi">${GP.mode==='let'?`<select id="gp-s2-${id}"><option value="">${GP.grades.length?'— اختار التقدير —':'اكتب جدول التقديرات فوق ↑'}</option>${gopts}</select>`:`<input type="number" id="gp-s2-${id}" placeholder="0–100" min="0" max="100" step="any" value="${score}" oninput="gpClampS2(this,${id})" style="direction:ltr;text-align:left">`}<div class="gp-em" id="gp-es2-${id}"></div><div class="gp-lt" id="gp-l2-${id}"></div></div>
    <div class="gp-fi"><input type="number" id="gp-h2-${id}" min="0" max="8" step="any" placeholder="ساعات" value="${defH}" oninput="gpClampH(this,${id})" style="direction:ltr;text-align:left"><div class="gp-em" id="gp-eh2-${id}"></div></div>
    <button class="gp-db" onclick="gpRem2(${id})" aria-label="حذف المادة">×</button>
    <div style="grid-column:1/-1;display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:11.5px;color:var(--text-muted)"><label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" id="gp-rt-${id}" style="width:auto" onchange="gpRtTog(${id})"> 🔁 إعادة مادة</label><span id="gp-rtw-${id}" style="display:none">التقدير القديم: <select id="gp-ro-${id}" style="font-size:12px;padding:3px 6px;border:1px solid var(--border);border-radius:6px;background:var(--input-bg);color:var(--text)"><option value="">اختار</option>${gopts}</select></span></div>`;
  const ml=$g('gp-ml');
  if(ml)ml.appendChild(row);
  if(GP.mode==='let'&&score!=='')$g('gp-s2-'+id).value=score;
  gpUpdLetter(id);
  if(retake){$g('gp-rt-'+id).checked=true;gpRtTog(id);const i=GP.grades.findIndex(x=>x.label===retake.rl);if(i>=0)$g('gp-ro-'+id).value=String(i);}
}
function gpRem2(id){
  const i=gp2Mods.indexOf(id);if(i>-1)gp2Mods.splice(i,1);
  const r=document.getElementById('gp-r2-'+id);if(r)r.remove();
}
const PDF_ORIG_TITLE=document.title;

window.addEventListener('afterprint',function(){
  const area=document.getElementById('pdf-print-area');
  if(area) area.innerHTML='';
  document.title=PDF_ORIG_TITLE;
});
function gpCalc2(silent){
  if(!GP.grades.length){const rc0=$g('gp-rc');if(rc0)rc0.style.display='none';if(!silent)alert('اكتب جدول التقديرات بتاع كليتك الأول (في كارت نظام كليتك)');return;}
  let sp=0,sh=0,rows='',ok=false,dp=0,dh=0,earn=0,rtN=0,failRt=0,skipped=0,retMiss=0;
  gp2Mods.forEach((id,ix)=>{
    const sEl=$g('gp-s2-'+id);
    if(!sEl||sEl.value==='')return;
    const s=parseFloat(sEl.value),h=parseFloat($g('gp-h2-'+id).value);
    if(isNaN(s)||isNaN(h)||h<=0||h>GP_MAX_H){skipped++;return;}
    const g=GP.mode==='let'?(GP.grades[s]?gpMk(GP.grades[s]):null):gpGrade2(s);
    if(!g){skipped++;return;}
    let pts=g.pts,lab=g.label,po=0,pass=g.passed,oldPass=false,rtOn=false;
    const rt=$g('gp-rt-'+id).checked;
    if(rt){const rov=$g('gp-ro-'+id).value;
      if(rov===''||!GP.retake){retMiss++;}
      else{rtOn=true;const og=GP.grades[+rov];po=og?og.pts:0;oldPass=og?og.passed:false;
        if(GP.retCap>0&&pts>GP.retCap){pts=GP.retCap;const cg2=GP.grades.find(x=>x.pts===pts);lab=cg2?(cg2.label+'*'):(pts.toFixed(1)+'*');pass=cg2?cg2.passed:g.passed;}}}
    const name=($g('gp-n2-'+id).value.trim()||('مادة '+(ix+1)))+(rt?' 🔁':'');
    const e=pts*h;sp+=e;sh+=h;ok=true;
    if(rtOn){rtN++;
      if(GP.retake==='replace'||(GP.retake==='best'&&pts>po)){dp-=po*h;dh-=h;}
      else if(GP.retake==='best'){dp-=e;dh-=h;}
      if(!oldPass){failRt+=h;if(pass)earn+=h;}
      else if(!pass&&GP.retake==='replace')earn-=h;
    }else if(pass)earn+=h;
    rows+=`<tr><td>${name}</td><td>${GP.mode==='let'?'—':(GP.round&&s!==Math.round(s)?(+s.toFixed(2))+' ← '+Math.round(s):(+s.toFixed(2)))}</td><td><span class="gp-pill gp-${pass?'gg':'gd'}">${lab}</span></td><td>${e.toFixed(1)}</td><td>${h}</td></tr>`;
  });
  const rc=$g('gp-rc');
  if(!ok){if(!silent)alert('ادخل درجة مادة واحدة على الأقل');rc.style.display='none';return;}
  const sg=sh>0?sp/sh:0;
  $g('gp-rg').textContent=sg.toFixed(2);
  $g('gp-rb2').innerHTML=rows;
  const ogpa=parseFloat($g('gp-ogpa').value),oh=parseFloat($g('gp-oh').value),oe=parseFloat($g('gp-oe').value);
  const hasPrev=!isNaN(ogpa)&&!isNaN(oh)&&oh>0&&ogpa>=0;
  let cg=sg,th=sh;const cr=$g('gp-cr');
  if(hasPrev){
    const tp=Math.max(ogpa*oh+sp+dp,0);th=Math.max(oh+sh+dh,0);cg=th>0?tp/th:0;
    cr.style.display='block';$g('gp-cg').textContent=cg.toFixed(2);
    $g('gp-cm').innerHTML=`<div class="gp-mi">إجمالي النقاط: <b>${tp.toFixed(2)}</b></div><div class="gp-mi">إجمالي الساعات: <b>${th}</b></div>`+(rtN?`<div class="gp-mi">🔁 إعادة: <b>${rtN}</b> مادة</div>`:'');
  }else cr.style.display='none';
  {const b=$g('gp-rb'),bv=hasPrev?cg:sg,bl=hasPrev?'CGPA ':'معدل الترم ';
   if(GP.pass>0){b.style.display='';if(bv>=GP.pass-1e-9){b.textContent='✅ '+bl+'فوق الحد الأدنى';b.className='gp-badge gp-good';}else{b.textContent='⚠️ '+bl+'تحت الحد الأدنى';b.className='gp-badge gp-bad';}}else{b.style.display='none';}}
  GP.earned=Math.max((!isNaN(oe)?oe:(hasPrev?Math.max(oh-failRt,0):0))+earn,0);
  $g('gp-rm').innerHTML=`<div class="gp-mi">نقاط الترم: <b>${sp.toFixed(2)}</b></div><div class="gp-mi">ساعات الترم: <b>${sh}</b></div><div class="gp-mi">ساعات النجاح في الترم: <b>${earn}</b></div>`+(skipped?`<div class="gp-mi" style="color:#c62828">⚠️ ${skipped} مادة اتجاهلت (الساعات ناقصة، أو الدرجة مش داخلة في أي تقدير في جدولك)</div>`:'')+(retMiss?`<div class="gp-mi" style="color:#c62828">⚠️ ${retMiss} مادة معادة ناقصها التقدير القديم أو نظام الإعادة (في قواعد كليتك) — اتحسبت كمادة عادية</div>`:'');
  $g('gp-ctxnote').style.display=hasPrev?'none':'block';
  rc.style.display='block';
  if(!silent)rc.scrollIntoView({behavior:'smooth',block:'nearest'});
  const wb=$g('gpw-box'),ib=$g('gpi-box'),wasW=wb.style.display==='block',wasI=ib.style.display==='block';
  [wb,ib].forEach(x=>{x.dataset.curGpa=cg;x.dataset.curHrs=th;});
  $g('gpw-cur-gpa').textContent=cg.toFixed(2);$g('gpw-cur-hrs').textContent=th.toFixed(0);$g('gpi-cur-gpa').textContent=cg.toFixed(2);
  if(th>0&&cg<GP.pass-1e-9){
    wb.style.display='block';ib.style.display='none';
    if(!silent||!wasW)$g('gpw-nhr').value='';
    gpwCalc();
  }else{
    wb.style.display='none';ib.style.display='block';
    if(!silent||!wasI){$g('gpi-target').value='';$g('gpi-nhr').value='';}
    gpiCalc();
  }
}
function gpiCalc(){
  const box=document.getElementById('gpi-box');
  const curGpa=parseFloat(box.dataset.curGpa);
  const curHrs=parseFloat(box.dataset.curHrs);
  const target=parseFloat(document.getElementById('gpi-target').value);
  const newHrs=parseFloat(document.getElementById('gpi-nhr').value);
  const res=document.getElementById('gpi-res');
  if(isNaN(curGpa)||isNaN(curHrs)||curHrs<=0||isNaN(target)||target<=0){res.style.display='none';return;}
  const curPts=curGpa*curHrs;
  let html='';
  if(target<=curGpa){
    html=`<div class="gpw-scenario gpw-s-grn"><div class="gpw-s-title">✅ وصلت للهدف!</div>
      <div class="gpw-s-body">معدلك الحالي <b>${curGpa.toFixed(2)}</b> بالفعل ${target<curGpa?'أعلى من':'يساوي'} الهدف <b>${target.toFixed(2)}</b>. حافظ على مستواك في باقي المواد.</div></div>`;
  } else if(!isNaN(newHrs)&&newHrs>0){
    const neededPts=target*(curHrs+newHrs)-curPts;
    const neededGpa=neededPts/newHrs;
    const grades=gpGL();
    if(neededGpa>GP.maxP+1e-9){
      html+=`<div class="gpw-scenario gpw-s-red"><div class="gpw-s-title">⛔ مش كفاية بـ ${newHrs} ساعة</div>
        <div class="gpw-s-body">حتى لو أخدت ${(gpGL()[0]||{l:'أعلى تقدير'}).l} في كل المواد، معدلك مش هيوصل <b>${target.toFixed(2)}</b> بـ ${newHrs} ساعة بس. هتحتاج ساعات أكتر أو ترفع تقديرك على فترة أطول.</div></div>`;
    } else {
      html+=`<div class="gpw-scenario gpw-s-grn"><div class="gpw-s-title">🎯 محتاج معدل ${neededGpa.toFixed(2)} في الساعات دي</div>
        <div class="gpw-s-body">بـ <b>${newHrs} ساعة</b>، عشان توصل لـ CGPA <b>${target.toFixed(2)}</b> لازم تحقق معدل <b>${neededGpa.toFixed(2)}</b> على الأقل في المواد دي.</div></div>`;
    }
    let tbl=`<div style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin:10px 0 6px">📊 لو سجّلت ${newHrs} ساعة — CGPA المتوقع بكل تقدير:</div>`;
    tbl+=`<div style="display:flex;flex-direction:column;gap:5px;">`;
    grades.forEach(g=>{
      const pg=(curPts+g.p*newHrs)/(curHrs+newHrs);
      const ok=pg>=target-1e-9;
      tbl+=`<div class="gpw-pill ${ok?'gpw-safe':'gpw-warn'}" style="display:block;padding:6px 10px;font-size:12px">
        <b>${g.l}</b> في كل المواد → CGPA <b>${pg.toFixed(2)}</b> ${ok?'✅ هتوصل للهدف':'❌ لسه تحت الهدف'}
      </div>`;
    });
    tbl+='</div>';
    html+=tbl;
  } else {
    const grades=gpGL();
    const getCombos=minHrs=>gpCombo(minHrs,GP.load);
    let tbl=`<div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:10px">📋 أقل عدد مواد محتاج تسجّلها عشان توصل للهدف:</div>`;
    tbl+=`<div style="display:flex;flex-direction:column;gap:7px;">`;
    grades.forEach(g=>{
      if(g.p<=target){
        tbl+=`<div class="gpw-pill gpw-warn" style="display:block;padding:6px 10px">${g.l} (${g.p}) — مش هيكفي حتى لو سجّلت ساعات كتير ❌</div>`;
        return;
      }
      const rawMin=(target*curHrs-curPts)/(g.p-target);
      if(rawMin<=0){
        tbl+=`<div class="gpw-pill gpw-safe" style="display:block;padding:6px 10px">${g.l} — معدلك هيوصل للهدف حتى بدون تسجيل ✅</div>`;
        return;
      }
      const minHrs=Math.ceil(rawMin-1e-9);
      const combo=getCombos(minHrs);
      const projGpa=combo?(curPts+g.p*combo.total)/(curHrs+combo.total):null;
      if(!combo){
        tbl+=`<div class="gpw-pill gpw-warn" style="display:block;padding:6px 10px">${g.l} — محتاج أكتر من ${GP.load} ساعة (أكتر من ترم واحد) ❌</div>`;
      } else {
        tbl+=`<div class="gpw-pill gpw-safe" style="display:block;padding:7px 12px;font-size:12px">
          <b>${g.l}</b> في كل المواد ✅<br>
          <span style="font-weight:400">سجّل على الأقل <b>${combo.total} ساعة</b></span><br>
          <span style="font-weight:400;font-size:11px;opacity:.85">CGPA المتوقع: <b>${projGpa.toFixed(2)}</b></span>
        </div>`;
      }
    });
    tbl+='</div>';
    html=tbl;
  }
  res.innerHTML=html;
  res.style.display='block';
}
function gpaShowView(v){
  const views={menu:'gp-menu',calc:'gp-view-calc',gradsim:'gp-view-gradsim'};
  Object.values(views).forEach(id=>{const el=document.getElementById(id);if(el)el.style.display='none';});
  const target=document.getElementById(views[v]||'gp-menu');
  if(target)target.style.display='block';
  target&&target.scrollIntoView({behavior:'smooth',block:'start'});
}
function grtToggleSummer(){
  const on=document.getElementById('grt-summer').checked;
  document.getElementById('grt-summer-wrap').style.display=on?'block':'none';
  document.getElementById('grt-lastsummer-wrap').style.display=on?'flex':'none';
  document.getElementById('grt-summer-limits').style.display=on?'contents':'none';
  if(!on){ document.getElementById('grt-lastsummer').checked=false; }
}
// ===== Input clamps: normal caps + "last term/summer" exceptions =====
function grtClampLoad(inp){const c=GP.load||GP_LIM.termHrs;gpClampGen(inp,c,'grt-load-err','الحد الأقصى '+c+' ساعة في الترم');}
function grtClampSummer(inp){const c=GP.sumLoad||GP_LIM.sumLoad;gpClampGen(inp,c,'grt-summer-err','الحد الأقصى '+c+' ساعة في السمر');}
function grtClampPassed(){
  const totalEl=document.getElementById('grt-total');
  const passedEl=document.getElementById('grt-passed');
  const totalVal=parseFloat(totalEl.value);
  const cap=(!isNaN(totalVal)&&totalVal>0)?Math.min(totalVal,GP_LIM.gradPassed):GP_LIM.gradPassed;
  gpClampGen(passedEl,cap,'grt-passed-err','الساعات اللي عديتها متقدرش تزيد عن '+cap+' ساعة'+(cap<GP_LIM.gradPassed?' (إجمالي ساعات برنامجك)':''));
}
// Simulates consuming `remaining` hours across the real academic cycle:
// 2 regular terms per year, plus an optional summer term with its own (usually smaller) load.
// Returns totals so we can report both "ترم" count and a realistic "سنة أكاديمية" estimate.
function simulateTerms(remaining, regularLoad, useSummer, summerLoad, lastRegCap, lastSumCap, perYear){
  const pattern = Array(Math.max(1,perYear||2)).fill('regular').concat(useSummer?['summer']:[]);
  const cycleLen = pattern.length; // terms per academic year
  let remain=remaining, i=0, regularCount=0, summerCount=0;
  const steps=[]; // ترم بترم: كام ساعة هياخد، وكام هيفضلّه بعدها
  const maxIter=300; // safety net against bad inputs
  while(remain>0 && i<maxIter){
    const kind=pattern[i%pattern.length];
    const baseLoad = kind==='summer' ? (summerLoad>0?summerLoad:regularLoad) : regularLoad;
    const lastCap = kind==='summer' ? lastSumCap : lastRegCap;
    const take = (lastCap>baseLoad && remain<=lastCap) ? remain : Math.min(baseLoad, remain); // آخر ترم غالباً ياخد ساعات أقل من حمله المعتاد
    remain -= take;
    if(kind==='summer') summerCount++; else regularCount++;
    i++;
    steps.push({kind, num:(kind==='summer'?summerCount:regularCount), take, remainingAfter:Math.max(remain,0)});
  }
  return {totalTerms:i, regularCount, summerCount, cycleLen, years:i/cycleLen, steps};
}
// تحويل رقم لصيغة عربية سليمة لكلمة "ترم" (واحد / ترمين / N ترمات)
function arTermWord(n){
  n=Math.round(n);
  if(n<=0) return '0 ترم';
  if(n===1) return 'ترم واحد';
  if(n===2) return 'ترمين';
  if(n>=3 && n<=10) return n+' ترمات';
  return n+' ترم';
}
function grtNum(id){const x=parseFloat((document.getElementById(id)||{}).value);return isNaN(x)||x<=0?NaN:x;}
// كل سطر = مادة. "اسم : ساعات" أو "اسم (3)". من غير ساعات = 3.
function grtParseCourses(){
  const el=document.getElementById('grt-courses');if(!el)return [];
  return el.value.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).split(/\n+/).map(l=>l.trim()).filter(Boolean).map(l=>{
    const m=l.match(/^(.+?)\s*[:：|\-–—،,]\s*(\d{1,2}(?:\.\d+)?)\s*(?:س|ساعة|ساعات|hrs?|cr)?\s*$/i)||l.match(/^(.+?)\s*\((\d{1,2}(?:\.\d+)?)\)\s*$/);
    let name=l,h=3;
    if(m){const x=parseFloat(m[2]);if(x>0&&x<=8){name=m[1].trim();h=x;}}
    return {name,h};
  });
}
// يوزّع المواد المكتوبة على الترمات/السمر حسب الحد المسموح لكل ترم (بالترتيب اللي كتبته، ولو مادة مش هتدخل بيجرّب اللي بعدها)
function grtPack(courses,regularLoad,useSummer,summerLoad,lastRegCap,lastSumCap,perYear){
  const pattern=Array(Math.max(1,perYear||2)).fill('regular').concat(useSummer?['summer']:[]);
  const left=courses.slice();let remain=left.reduce((a,c)=>a+c.h,0),i=0,rc=0,sc=0;const steps=[],oversize=[];
  while(left.length&&i<300){
    const kind=pattern[i%pattern.length];
    const base=kind==='summer'?(summerLoad>0?summerLoad:regularLoad):regularLoad;
    const lastCap=kind==='summer'?lastSumCap:lastRegCap;
    const cap=(lastCap>base&&remain<=lastCap)?lastCap:base;
    let used=0;const picked=[];
    for(let k=0;k<left.length;){if(used+left[k].h<=cap+1e-9){used+=left[k].h;picked.push(left[k]);left.splice(k,1);}else k++;}
    if(!picked.length){const c=left.shift();picked.push(c);used=c.h;oversize.push(c.name);}
    remain-=used;if(kind==='summer')sc++;else rc++;i++;
    steps.push({kind,num:kind==='summer'?sc:rc,take:used,remainingAfter:Math.max(remain,0),courses:picked});
  }
  return {totalTerms:i,regularCount:rc,summerCount:sc,cycleLen:pattern.length,years:i/pattern.length,steps,oversize};
}
function grtStepsHtml(sim){
  return sim.steps.map(s=>{
    const label=s.kind==='summer'?`☀️ سمر ${s.num}`:`📘 ترم ${s.num}`;
    const approx=s.courses?'':` (≈ ${Math.max(1,Math.round(s.take/3))} مواد)`;
    const chips=s.courses?`<div style="margin-top:5px;display:flex;flex-wrap:wrap;gap:4px">${s.courses.map(c=>`<span style="background:var(--primary-pale);border:1px solid var(--border-light);border-radius:6px;padding:1px 7px;font-size:11px;direction:ltr">${gpEsc(c.name)} · ${c.h}س</span>`).join('')}</div>`:'';
    return `<div style="padding:7px 0;border-bottom:1px solid var(--border);font-size:12.5px"><div style="display:flex;justify-content:space-between;gap:8px"><span>${label}</span><span>هياخد <b>${s.take}</b> ساعة${approx} — يفضلّه بعده <b>${s.remainingAfter}</b> ساعة</span></div>${chips}</div>`;
  }).join('');
}
function grtCalc(){
  const g=id=>document.getElementById(id);
  const total=parseFloat(g('grt-total').value);
  const passed=parseFloat(g('grt-passed').value);
  const perYear=parseInt(g('grt-per-year').value);
  const planned=grtNum('grt-load');
  const useSummer=g('grt-summer').checked;
  const summerPlanned=grtNum('grt-summer-hrs');
  const termsDoneRaw=g('grt-terms-done').value;
  const termsDone=termsDoneRaw===''?0:Math.floor(parseFloat(termsDoneRaw));
  const standardTerms=parseFloat(g('grt-std').value);
  const res=g('grt-res');
  // الحدود المسموحة حسب المعدل
  const cg=parseFloat(g('grt-cgpa').value);
  const mcRaw=parseFloat(g('grt-mincg').value);
  const minCg=!isNaN(mcRaw)?mcRaw:(GP.pass>0?GP.pass:NaN);
  const haveCg=!isNaN(cg)&&!isNaN(minCg);
  const isLow=haveCg&&cg<minCg-1e-9;
  const fv=(...a)=>a.find(x=>x>0);
  const tLow=grtNum('grt-load-low'),tOk=grtNum('grt-load-ok'),sLow=grtNum('grt-sum-low'),sOk=grtNum('grt-sum-ok');
  const termCap=low=>low?fv(tLow,GP.warnLoad,tOk):fv(tOk,GP.load,tLow);
  const sumCap=low=>low?fv(sLow,GP.sumLoad,sOk):fv(sOk,GP.sumLoad,sLow);
  const eff=(cap,plan)=>cap>0?(plan>0?Math.min(plan,cap):cap):plan;
  const loadEff=eff(termCap(isLow),planned);
  const sumEff=useSummer?eff(sumCap(isLow),summerPlanned):NaN;
  if(isNaN(total)||total<=0||isNaN(passed)||passed<0||!(loadEff>0)||(useSummer&&!(sumEff>0))||isNaN(termsDone)||termsDone<0||isNaN(perYear)){
    res.style.display='block';
    res.innerHTML='<div class="gpw-scenario gpw-s-red"><div class="gpw-s-title">⚠️ دخّل الأرقام الأول</div><div class="gpw-s-body">لازم تكتب إجمالي ساعات البرنامج، والساعات اللي عديتها، وعدد الترمات الرئيسية في السنة، والساعات المسموحة في الترم (أو كام ساعة هتسجل)'+(useSummer?'، وساعات السمر':'')+'.</div></div>';
    return;
  }
  if(passed>total){
    res.style.display='block';
    res.innerHTML='<div class="gpw-scenario gpw-s-red"><div class="gpw-s-title">⚠️ في تضارب في الأرقام</div><div class="gpw-s-body">الساعات اللي عديتها ('+passed+') مينفعش تكون أكتر من إجمالي ساعات برنامجك ('+total+').</div></div>';
    return;
  }
  const remaining=Math.max(total-passed,0);
  if(remaining===0){
    res.style.display='block';
    res.innerHTML='<div class="gpw-scenario gpw-s-grn"><div class="gpw-s-title">🎉 خلصت كل ساعات برنامجك!</div><div class="gpw-s-body">مبروك مقدماً — راجع الإرشاد الأكاديمي للتأكد من استيفاء كل الشروط الأخرى للتخرج.</div></div>';
    return;
  }
  const wantLast=g('grt-lastterm').checked,wantLastS=useSummer&&g('grt-lastsummer').checked;
  const lastRegCap=(wantLast&&GP.lastLoad>0)?GP.lastLoad:0;
  const lastSumCap=(wantLastS&&GP.lastSum>0)?GP.lastSum:0;
  const noteHtml=((wantLast&&!(GP.lastLoad>0))||(wantLastS&&!(GP.lastSum>0)))?'<div class="gpw-scenario gpw-s-yel"><div class="gpw-s-body">ℹ️ علّمت على "آخر ترم/سمر بحمل أعلى" بس مكتبتش أقصى حمل ليه في "قواعد كليتك" — فاتحسب بالحمل العادي.</div></div>':'';
  const courses=grtParseCourses();
  const listSum=courses.reduce((a,c)=>a+c.h,0);
  const sim=courses.length?grtPack(courses,loadEff,useSummer,sumEff,lastRegCap,lastSumCap,perYear):simulateTerms(remaining,loadEff,useSummer,sumEff,lastRegCap,lastSumCap,perYear);
  const notes=[];
  if(!haveCg&&(tLow||tOk||sLow||sOk))notes.push('ℹ️ مكتبتش معدلك أو الحد الأدنى للمعدل، فافترضت إنك جايب الحد الأدنى أو أعلى.');
  else if(isLow&&!(tLow>0))notes.push('ℹ️ معدلك أقل من الحد الأدنى بس مكتبتش ساعات الترم المسموحة لحالتك، فاستخدمت '+loadEff+' ساعة.');
  if(courses.length&&Math.abs(listSum-remaining)>0.01)notes.push('⚠️ مجموع ساعات المواد اللي كتبتها <b>'+listSum+'</b> مختلف عن الباقي حسب أرقامك (<b>'+remaining+'</b>) — الخطة اتعملت على المواد اللي كتبتها.');
  if(courses.length&&sim.oversize&&sim.oversize.length)notes.push('⚠️ ساعات '+sim.oversize.map(gpEsc).join('، ')+' أكبر من الحد المسموح في الترم، فاتحطت لوحدها في ترم.');
  // مقارنة: لو المعدل اتغيّر عن الحالة الحالية
  let altHtml='';
  if(haveCg){
    const aLoad=eff(termCap(!isLow),planned),aSum=useSummer?eff(sumCap(!isLow),summerPlanned):NaN;
    if(aLoad>0&&(!useSummer||aSum>0)&&(aLoad!==loadEff||(useSummer&&aSum!==sumEff))){
      const alt=simulateTerms(courses.length?listSum:remaining,aLoad,useSummer,aSum,lastRegCap,lastSumCap,perYear);
      if(alt.totalTerms!==sim.totalTerms){
        altHtml=`<div class="gpw-scenario gpw-s-yel"><div class="gpw-s-body">${isLow?`💡 لو رفعت معدلك لحد الحد الأدنى (${minCg}) هيتسمحلك بـ <b>${aLoad}</b> ساعة في الترم${useSummer?` و<b>${aSum}</b> في السمر`:''} وتخلص في <b>${arTermWord(alt.totalTerms)}</b> بدل <b>${arTermWord(sim.totalTerms)}</b> (تقريباً).`:`⚠️ لو معدلك نزل تحت الحد الأدنى (${minCg}) الحد المسموح هيبقى <b>${aLoad}</b> ساعة في الترم${useSummer?` و<b>${aSum}</b> في السمر`:''} وهتحتاج <b>${arTermWord(alt.totalTerms)}</b> بدل <b>${arTermWord(sim.totalTerms)}</b> (تقريباً).`}</div></div>`;
      }
    }
  }
  const totalRegularTerms=termsDone+sim.regularCount; // إجمالي الترمات الرئيسية (اللي خلصتها + الباقيلك) بدون السمر
  const delayTerms=totalRegularTerms-standardTerms;
  const doneWord=arTermWord(termsDone);
  const leftRegWord=arTermWord(sim.regularCount);
  const summerTail=sim.summerCount?` + <b>${arTermWord(sim.summerCount)}</b> سمر`:'';
  let verdict;
  if(delayTerms>0){
    verdict=`<div class="gpw-scenario gpw-s-red"><div class="gpw-s-title">⛔ هتاخد ${arTermWord(delayTerms)} زيادة عن الخطة النظامية</div>
      <div class="gpw-s-body">خلصت لحد دلوقتي <b>${doneWord}</b> رئيسي، وباقيلك <b>${leftRegWord}</b> رئيسي تاني${summerTail} — يعني هتاخد <b>${totalRegularTerms} ترم رئيسي</b> إجمالاً بدل <b>${standardTerms} ترمات</b> النظامية.</div></div>`;
  } else if(delayTerms<0){
    verdict=`<div class="gpw-scenario gpw-s-grn"><div class="gpw-s-title">✅ ماشي قبل الخطة النظامية بـ ${arTermWord(Math.abs(delayTerms))}</div>
      <div class="gpw-s-body">خلصت لحد دلوقتي <b>${doneWord}</b> رئيسي، وباقيلك <b>${leftRegWord}</b> رئيسي تاني${summerTail} — يعني هتاخد <b>${totalRegularTerms} ترم رئيسي</b> بس بدل <b>${standardTerms} ترمات</b> النظامية.</div></div>`;
  } else {
    verdict=`<div class="gpw-scenario gpw-s-yel"><div class="gpw-s-title">➡️ بالظبط في حدود الخطة النظامية</div>
      <div class="gpw-s-body">خلصت لحد دلوقتي <b>${doneWord}</b> رئيسي، وباقيلك <b>${leftRegWord}</b> رئيسي تاني${summerTail} — بالظبط <b>${standardTerms} ترمات</b> النظامية.</div></div>`;
  }
  if(isNaN(standardTerms))verdict=`<div class="gpw-scenario gpw-s-yel"><div class="gpw-s-title">ℹ️ اكتب المدة النظامية لبرنامجك</div><div class="gpw-s-body">عشان أقارن بالخطة النظامية لازم تكتب عدد الترمات الرئيسية النظامية في خانة "المدة النظامية".</div></div>`;
  else if(termsDoneRaw==='')verdict=`<div class="gpw-scenario gpw-s-yel"><div class="gpw-s-title">ℹ️ دخّل عدد الترمات اللي خلصتها</div><div class="gpw-s-body">عشان أقارن بالخطة النظامية (<b>${standardTerms} ترمات</b>) لازم أعرف خلصت كام ترم رئيسي.</div></div>`;
  const statusHtml=`<div class="gpw-scenario ${haveCg?(isLow?'gpw-s-red':'gpw-s-grn'):'gpw-s-yel'}"><div class="gpw-s-title">${haveCg?`🎓 معدلك ${cg.toFixed(2)} ${isLow?'أقل من':'جايب'} الحد الأدنى (${minCg})`:'🎓 الحدود اللي اتحسب بيها'}</div><div class="gpw-s-body">الحد في الترم: <b>${loadEff}</b> ساعة${useSummer?` — وفي السمر: <b>${sumEff}</b> ساعة`:' — من غير سمر'}</div></div>`;
  const html=`${statusHtml}<div class="gpw-scenario gpw-s-yel"><div class="gpw-s-title">📈 باقيلك ${arTermWord(sim.totalTerms)} تقريباً</div>
    <div class="gpw-s-body">عديت <b>${passed}</b> من أصل <b>${total}</b> ساعة — يعني باقيلك <b>${courses.length?listSum:remaining} ساعة</b>${courses.length?` (${courses.length} ${courses.length===1||courses.length>10?'مادة':'مواد'})`:''}، هتتوزع كده:
    <div style="margin-top:8px">${grtStepsHtml(sim)}</div>${courses.length?'':'<div style="font-size:11px;color:var(--text-muted);margin-top:6px">💡 اكتب أسامي المواد المتبقية في الخانة اللي فوق وأنا أوزّعها عليك بالاسم.</div>'}</div></div>${verdict}${altHtml}${notes.map(n=>`<div class="gpw-scenario gpw-s-yel"><div class="gpw-s-body">${n}</div></div>`).join('')}${noteHtml}`;
  res.style.display='block';
  res.innerHTML=html;
}
function gpwTgtNorm(v){return String(v==null?'':v).trim().toLowerCase().replace(/\s+/g,'');}
function gpwTgtInfo(){
  const el=$g('gpw-tgt');if(!el)return null;
  const raw=el.value.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace('٫','.').replace(',','.').trim();
  if(!raw)return null;
  const hit=GP.grades.filter(g=>g.pts>0).find(g=>gpwTgtNorm(g.label)===gpwTgtNorm(raw));
  if(hit)return{pts:hit.pts,label:hit.label};
  const n=parseFloat(raw);
  if(!isNaN(n)&&n>0&&/^[0-9.]+$/.test(raw))return{pts:n,label:(+n.toFixed(2))+' نقطة'};
  return null;
}
function gpwTgtVal(){const t=gpwTgtInfo();return t?t.pts:NaN;}
function gpwTgtLabel(){const t=gpwTgtInfo();return t?t.label:'';}
function gpwTgtInput(){
  const el=$g('gpw-tgt'),er=$g('gpw-tgt-err');if(!el||!er)return;
  const raw=el.value.trim(),t=gpwTgtInfo(),max=GP.maxP>0?GP.maxP:4;
  if(!raw){er.textContent='';return;}
  if(t&&t.pts>max){el.value=String(max);er.textContent='أعلى نقاط ممكنة '+max;return;}
  er.textContent=t?'':'اكتب تقدير موجود في جدولك أو رقم نقاط';
}
function gpwCalc(){
  const wb=document.getElementById('gpw-box');const curGpa=parseFloat(wb.dataset.curGpa);
  const curHrs=parseFloat(wb.dataset.curHrs);
  const newHrs=parseFloat(document.getElementById('gpw-nhr').value);
  const tgt=gpwTgtVal();
  const res=document.getElementById('gpw-res');
  if(isNaN(curGpa)||isNaN(curHrs)||curHrs<=0){res.style.display='none';return;}
  const target=GP.pass;
  const curPts=curGpa*curHrs;
  // required points total for target CGPA=2.0 after adding newHrs
  // (curPts + newPts) / (curHrs + newHrs) >= 2.0
  // newPts >= 2*(curHrs+newHrs) - curPts
  let html='';
  if(!isNaN(newHrs)&&newHrs>0){
    const neededPts=target*(curHrs+newHrs)-curPts;
    const neededGpa=neededPts/newHrs;
    const projGpa=(curPts+tgt*newHrs)/(curHrs+newHrs);
    // Min hours needed with given tgt grade to exit warning
    // tgt*x >= 2*(curHrs+x)-curPts  =>  x(tgt-2) >= 2*curHrs-curPts  =>  x >= (2*curHrs-curPts)/(tgt-2)
    let minHrs=null;
    if(tgt>target){minHrs=Math.ceil((target*curHrs-curPts)/(tgt-target)-1e-9);}
    if(neededGpa>GP.maxP+1e-9){
      html+=`<div class="gpw-scenario gpw-s-red">
        <div class="gpw-s-title">⛔ مش كفاية بـ ${newHrs} ساعة</div>
        <div class="gpw-s-body">حتى لو أخدت ${(gpGL()[0]||{l:'أعلى تقدير'}).l} في كلهم، المعدل مش هيوصل ${GP.pass} بـ ${newHrs} ساعة بس.${minHrs?`<br><b>محتاج على الأقل ${minHrs} ساعة</b> بتقدير ${gpwTgtLabel()} في كل المواد.`:''}</div>
      </div>`;
    } else if(isNaN(tgt)){
      html+=`<div class="gpw-scenario gpw-s-yel"><div class="gpw-s-title">🎯 محتاج معدل ${neededGpa.toFixed(2)} في الساعات دي</div><div class="gpw-s-body">بـ <b>${newHrs} ساعة</b> لازم تحقق معدل <b>${neededGpa.toFixed(2)}</b> على الأقل عشان تطلع من الإنذار. اكتب التقدير المستهدف (حرف أو نقاط) عشان أحسبلك الباقي.</div></div>`;
    } else if(neededGpa>tgt){
      html+=`<div class="gpw-scenario gpw-s-yel">
        <div class="gpw-s-title">⚠️ ممكن بشروط</div>
        <div class="gpw-s-body">بـ ${newHrs} ساعة محتاج معدل <b>${neededGpa.toFixed(2)}</b> على الأقل في الساعات دي.<br>
        لو حققت التقدير المستهدف (${gpwTgtLabel()}) CGPA هيكون <b>${projGpa.toFixed(2)}</b> — ${projGpa>=GP.pass-1e-9?'✅ هتطلع من الإنذار':'❌ لسه تحت '+GP.pass}.<br>
        ${minHrs?`الحد الأدنى للساعات بهدفك: <b>${minHrs} ساعة</b>`:''}
        </div>
      </div>`;
    } else {
      html+=`<div class="gpw-scenario gpw-s-grn">
        <div class="gpw-s-title">✅ هتطلع من الإنذار</div>
        <div class="gpw-s-body">بـ <b>${newHrs} ساعة</b> وتقدير <b>${gpwTgtLabel()}</b>:<br>
        CGPA المتوقع: <b>${projGpa.toFixed(2)}</b> ✅<br>
        محتاج نقاط جديدة: <b>${neededPts.toFixed(1)}</b> (يعني ${neededGpa.toFixed(2)} معدل كحد أدنى في الساعات دي)<br>
        ${minHrs&&minHrs<newHrs?`📌 الحد الأدنى لو عايز تطلع: <b>${minHrs} ساعة</b> بنفس التقدير`:''}
        </div>
      </div>`;
    }
    if(minHrs&&GP.warnLoad>0&&minHrs>GP.warnLoad)html+=`<div class="gpw-scenario gpw-s-yel"><div class="gpw-s-body">⚠️ الحد الأدنى (${minHrs} ساعة) أكبر من أقصى حمل مسموح تحت الإنذار (<b>${GP.warnLoad}</b>) — يعني هتحتاج أكتر من ترم.</div></div>`;
    // scenarios table: show what CGPA each grade gives with entered hours
    const grades=gpGL();
    // describe entered hours as courses
    
    let tbl=`<div style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin:10px 0 6px">📊 لو سجّلت ${newHrs} ساعة — CGPA بكل تقدير:</div>`;
    tbl+=`<div style="display:flex;flex-direction:column;gap:5px;">`;
    grades.forEach(g=>{
      const pg=(curPts+g.p*newHrs)/(curHrs+newHrs);
      const ok=pg>=GP.pass-1e-9;
      tbl+=`<div class="gpw-pill ${ok?'gpw-safe':'gpw-warn'}" style="display:block;padding:6px 10px;font-size:12px">
        <b>${g.l}</b> في كل المواد → CGPA <b>${pg.toFixed(2)}</b> ${ok?'✅ هتطلع من الإنذار':'❌ لسه في الإنذار'}
      </div>`;
    });
    tbl+='</div>';
    html+=tbl;
  } else {
    // Show combos of real credit hours: 3, 4, 8
    const grades=gpGL();
    // Generate meaningful course combos from {3,4,8} up to ~18 hrs
    const getCombos=minHrs=>gpCombo(minHrs,GP.warnLoad);
    let tbl=`<div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:10px">📋 أقل عدد مواد محتاج تسجّلها عشان تطلع من الإنذار:</div>`;
    tbl+=`<div style="display:flex;flex-direction:column;gap:7px;">`;
    grades.forEach(g=>{
      if(g.p<=target){
        tbl+=`<div class="gpw-pill gpw-warn" style="display:block;padding:6px 10px">${g.l} (${g.p}) — مش هيكفي حتى لو سجّلت كل الساعات ❌</div>`;
        return;
      }
      const rawMin=(target*curHrs-curPts)/(g.p-target);
      if(rawMin<=0){
        tbl+=`<div class="gpw-pill gpw-safe" style="display:block;padding:6px 10px">${g.l} — معدلك هيتجاوز ${GP.pass} حتى بدون ما تسجّل ✅</div>`;
        return;
      }
      const minHrs=Math.ceil(rawMin-1e-9);
      const combo=getCombos(minHrs);
      const projGpa=combo?(curPts+g.p*combo.total)/(curHrs+combo.total):null;
      if(!combo){
        tbl+=`<div class="gpw-pill gpw-warn" style="display:block;padding:6px 10px">${g.l} — محتاج أكتر من ${GP.warnLoad} ساعة (مش ممكن للطلاب تحت الإنذار)❌</div>`;
      } else {
        tbl+=`<div class="gpw-pill gpw-safe" style="display:block;padding:7px 12px;font-size:12px">
          <b>${g.l}</b> في كل المواد ✅<br>
          <span style="font-weight:400">سجّل على الأقل <b>${combo.total} ساعة</b></span><br>
          <span style="font-weight:400;font-size:11px;opacity:.85">CGPA المتوقع: <b>${projGpa.toFixed(2)}</b></span>
        </div>`;
      }
    });
    tbl+='</div>';
    html=tbl;
  }
  res.innerHTML=html;
  res.style.display='block';
}
function gpReset2(){
  ['gp-ogpa','gp-oh','gp-oe'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
  const ml=document.getElementById('gp-ml');if(ml)ml.innerHTML='';
  gp2Mods=[];gp2Cnt=0;
  const rc=document.getElementById('gp-rc');if(rc)rc.style.display='none';
  const cp=document.getElementById('gp-cp');if(cp)cp.style.display='none';
  for(let i=0;i<5;i++)gpAdd2();
}
function gpInit2(){gpCfgInit();if(document.getElementById('gp-ml'))for(let i=0;i<5;i++)gpAdd2();
  const w=$g('gpaw');if(w){w.addEventListener('input',gpDeleg);w.addEventListener('change',gpDeleg);}
  const v=$g('gp-view-gradsim');
  if(v){const f=e=>{if(e.target.id==='grt-total')e.target.dataset.user='1';if($g('grt-res').style.display==='block')grtCalc();};v.addEventListener('input',f);v.addEventListener('change',f);}
}
setTimeout(gpInit2,150);

// ===== SPLASH SCREEN =====
function enterSite(){
  document.getElementById('splash-screen').classList.add('hidden');
}
// ===== STUDY WHEEL =====
let wheelSubjects=[];
let wheelRotation=0;
let wheelSpinning=false;
function wheelLoad(){
  try{
    const raw=safeLSGet('aou_wheel_subjects');
    wheelSubjects=raw?JSON.parse(raw):[];
  }catch(e){ wheelSubjects=[]; }
}
function wheelSave(){ safeLSSet('aou_wheel_subjects', JSON.stringify(wheelSubjects)); }
function wheelColor(i,n){
  const hue=Math.round((360/Math.max(n,1))*i);
  return `hsl(${hue},68%,55%)`;
}
function wheelAdd(name){
  const inp=document.getElementById('wheel-input');
  const val=(typeof name==='string'?name:inp.value).trim();
  if(!val) return;
  if(wheelSubjects.length>=10){
    alert('أقصى حاجة 10 مواد عشان العجلة تفضل واضحة 🙂');
    return;
  }
  if(wheelSubjects.includes(val)){
    inp.value='';
    return;
  }
  wheelSubjects.push(val);
  inp.value='';
  wheelSave();
  renderWheelChips();
  renderWheelDisc();
}
function wheelRemove(idx){
  wheelSubjects.splice(idx,1);
  wheelSave();
  renderWheelChips();
  renderWheelDisc();
  document.getElementById('wheel-result').style.display='none';
}
function renderWheelChips(){
  const box=document.getElementById('wheel-chips');
  const empty=document.getElementById('wheel-empty-msg');
  if(!box) return;
  if(wheelSubjects.length===0){
    box.innerHTML='';
    if(empty) empty.style.display='block';
    return;
  }
  if(empty) empty.style.display='none';
  box.innerHTML=wheelSubjects.map((s,i)=>
    `<span style="display:flex;align-items:center;gap:5px;background:${wheelColor(i,wheelSubjects.length)};color:#fff;padding:5px 10px;border-radius:20px;font-size:11.5px;font-weight:700">
      ${s.replace(/</g,'&lt;')}
      <button onclick="wheelRemove(${i})" aria-label="إزالة المادة" style="background:rgba(255,255,255,.3);border:none;color:#fff;border-radius:50%;width:16px;height:16px;line-height:16px;font-size:10px;cursor:pointer;padding:0">✕</button>
    </span>`
  ).join('');
}
function renderWheelDisc(){
  const disc=document.getElementById('wheel-disc');
  const resultEl=document.getElementById('wheel-result');
  if(!disc) return;
  const n=wheelSubjects.length;
  if(n===0){
    disc.style.background='#e5e7eb';
    disc.innerHTML='';
    if(resultEl) resultEl.style.display='none';
    return;
  }
  if(n===1){
    disc.style.background=wheelColor(0,1);
    disc.innerHTML=`<div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:80%;text-align:center;color:#fff;font-weight:800;font-size:13px;text-shadow:0 1px 3px rgba(0,0,0,.4)">${wheelSubjects[0].replace(/</g,'&lt;')}</div>`;
    return;
  }
  const slice=360/n;
  let stops=[];
  for(let i=0;i<n;i++){
    stops.push(`${wheelColor(i,n)} ${i*slice}deg ${(i+1)*slice}deg`);
  }
  disc.style.background=`conic-gradient(from 0deg, ${stops.join(',')})`;
  let labelsHtml='';
  const radius=95;
  for(let i=0;i<n;i++){
    const mid=i*slice+slice/2;
    labelsHtml+=`<div style="position:absolute;top:50%;left:50%;width:0;height:0;transform:rotate(${mid}deg)">
      <span style="position:absolute;left:-45px;top:-${radius}px;width:90px;text-align:center;display:inline-block;transform:rotate(${-mid}deg);font-size:10.5px;font-weight:800;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.45);line-height:1.15">${wheelSubjects[i].replace(/</g,'&lt;')}</span>
    </div>`;
  }
  disc.innerHTML=labelsHtml;
}
function wheelSpin(){
  if(wheelSpinning) return;
  const n=wheelSubjects.length;
  const resultEl=document.getElementById('wheel-result');
  if(n<2){
    resultEl.style.display='block';
    resultEl.style.color='#b91c1c';
    resultEl.textContent=n===0?'⚠️ ضيف مواد الأول عشان العجلة تلف':'⚠️ ضيف مادة تانية على الأقل عشان الاختيار يبقى له معنى';
    return;
  }
  wheelSpinning=true;
  resultEl.style.display='none';
  const spinBtn=document.getElementById('wheel-spin-btn');
  spinBtn.disabled=true; spinBtn.style.opacity='.6'; spinBtn.style.cursor='not-allowed';
  const idx=Math.floor(Math.random()*n);
  const slice=360/n;
  const mid=idx*slice+slice/2;
  const extraSpins=5+Math.floor(Math.random()*3); // 5-7 full turns for effect
  const targetOffset=((360-mid)%360+360)%360;
  const currentOffset=((wheelRotation%360)+360)%360;
  let delta=extraSpins*360+targetOffset-currentOffset;
  if(delta<=0) delta+=360;
  wheelRotation+=delta;
  const disc=document.getElementById('wheel-disc');
  disc.style.transform=`rotate(${wheelRotation}deg)`;
  setTimeout(()=>{
    wheelSpinning=false;
    spinBtn.disabled=false; spinBtn.style.opacity='1'; spinBtn.style.cursor='pointer';
    resultEl.style.display='block';
    resultEl.style.color='var(--text)';
    const phrases=['يلا بينا 💪','بالتوفيق 🎓','هتخلصها بسرعة ✨','مفيش هروب دلوقتي 😄'];
    const phrase=phrases[Math.floor(Math.random()*phrases.length)];
    resultEl.innerHTML=`📖 ذاكر: <span style="color:var(--primary-light)">${wheelSubjects[idx].replace(/</g,'&lt;')}</span> النهاردة!<br><span style="font-size:12px;font-weight:600">${phrase}</span>`;
  },4050);
}
function wheelInit(){
  wheelLoad();
  renderWheelChips();
  renderWheelDisc();
}

// ===== INIT =====
restoreNavCollapsed();
wheelInit();

// ---

// ===== MOBILE BOTTOM NAV =====
(function(){
  var pages=[
    {id:'home',icon:'🏠',label:'الرئيسية'},
    {id:'gpa',icon:'📊',label:'GPA'},
    {id:'menu',icon:'☰',label:'المزيد'}
  ];
  var bar=document.getElementById('mobile-nav-bar');
  pages.forEach(function(p){
    var b=document.createElement('button');
    b.className='mnb-btn';b.id='mnb-'+p.id;
    b.innerHTML='<span class="mnb-icon">'+p.icon+'</span><span class="mnb-label">'+p.label+'</span>';
    if(p.id==='menu'){b.onclick=function(){toggleSidebar();};}
    else{b.onclick=function(){show(p.id);};}
    bar.appendChild(b);
  });
  var origShow=window.show;
  window.show=function(id){
    origShow(id);
    document.querySelectorAll('.mnb-btn').forEach(function(b){b.classList.remove('active');});
    var ab=document.getElementById('mnb-'+id);
    if(ab)ab.classList.add('active');
  };
  document.getElementById('mnb-home').classList.add('active');
})();

// ---

/* ===== STUDY TRACKER (متابعة المذاكرة) — self-contained; uses its own localStorage key "aou_study_tracker_v1" ===== */
(function(){
  'use strict';
  var KEY='aou_study_tracker_v1';
  var PALETTE=['#2563eb','#16a34a','#f59e0b','#ef4444','#8b5cf6','#0ea5e9','#ec4899','#14b8a6'];
  var LAYOUTS=[['squares','⬛ مربعات'],['rows','☰ سطور'],['normal','🔘 عادي']];
  var DAY=86400000;
  var S={courses:[],log:[],notes:[],settings:{reviewDays:14,remind:true,snoozeUntil:0}};
  var UI={hist:'week',edit:null,newColor:PALETTE[0]};

  function $(id){return document.getElementById(id);}
  function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7);}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function pct(a,b){return b?Math.round(a/b*100):0;}
  function rgbOf(h){return parseInt(h.substr(1,2),16)+','+parseInt(h.substr(3,2),16)+','+parseInt(h.substr(5,2),16);}
  function ink(h){var r=parseInt(h.substr(1,2),16),g=parseInt(h.substr(3,2),16),b=parseInt(h.substr(5,2),16);return (r*299+g*587+b*114)/1000>150?'#111827':'#ffffff';}
  function find(id){for(var i=0;i<S.courses.length;i++){if(S.courses[i].id===id)return S.courses[i];}return null;}
  function fmtDay(t){try{return new Date(t).toLocaleDateString('ar-EG',{weekday:'long',day:'numeric',month:'long'});}catch(e){return new Date(t).toDateString();}}
  function fmtTime(t){try{return new Date(t).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'});}catch(e){return '';}}
  function fmtShort(t){try{return new Date(t).toLocaleDateString('ar-EG',{day:'numeric',month:'short'});}catch(e){return '';}}

  /* ---------- in-page dialogs (native confirm/alert are blocked in many in-app mobile browsers) ---------- */
  var toastT=null,askCb=null;
  function toast(m){
    var t=$('stk-toast');
    if(!t){t=document.createElement('div');t.id='stk-toast';t.className='stk-toast';document.body.appendChild(t);}
    t.textContent=m;t.classList.add('show');clearTimeout(toastT);
    toastT=setTimeout(function(){t.classList.remove('show');},2800);
  }
  function ensureModal(){
    if($('stk-modal'))return;
    var m=document.createElement('div');m.id='stk-modal';m.className='stk-modal';
    m.innerHTML='<div class="stk-md" role="dialog" aria-modal="true"><div class="stk-md-t" id="stk-md-t"></div><div class="stk-md-b">'+
      '<button type="button" class="stk-btn danger" id="stk-md-yes">تأكيد</button><button type="button" class="stk-btn ghost" id="stk-md-no">إلغاء</button></div></div>';
    document.body.appendChild(m);
    $('stk-md-yes').addEventListener('click',function(){var f=askCb;closeAsk();if(f)f();});
    $('stk-md-no').addEventListener('click',closeAsk);
    m.addEventListener('click',function(e){if(e.target===m)closeAsk();});
    document.addEventListener('keydown',function(e){if(e.key==='Escape')closeAsk();});
  }
  function closeAsk(){askCb=null;var m=$('stk-modal');if(m)m.classList.remove('show');}
  function ask(msg,yesLabel,cb){
    ensureModal();askCb=cb;
    $('stk-md-t').textContent=msg;$('stk-md-yes').textContent=yesLabel||'تأكيد';
    $('stk-modal').classList.add('show');
  }
  /* ---------- progress bar animation: keep old width, then move to the new one ---------- */
  function barsOf(el){return [].slice.call(el.querySelectorAll('.stk-pg-bar i,.stk-bar i'));}
  function widthsOf(el){return barsOf(el).map(function(i){return i.style.width;});}
  function animateTo(el,old){
    var bars=barsOf(el);
    if(!old||!old.length||old.length!==bars.length)return;
    var tgt=bars.map(function(i){return i.style.width;});
    bars.forEach(function(i,j){i.style.width=old[j];});
    void el.offsetWidth;
    bars.forEach(function(i,j){i.style.width=tgt[j];});
  }
  function withBarAnim(id,fn){var el=$(id);if(!el){fn();return;}var old=widthsOf(el);fn();animateTo(el,old);}

  /* ---------- storage ---------- */
  function lsGet(){try{return (typeof safeLSGet==='function')?safeLSGet(KEY):localStorage.getItem(KEY);}catch(e){return null;}}
  function lsSet(v){try{if(typeof safeLSSet==='function')safeLSSet(KEY,v);else localStorage.setItem(KEY,v);}catch(e){}}
  function commit(){
    lsSet(JSON.stringify({v:1,courses:S.courses,log:S.log,notes:S.notes,settings:S.settings}));
    if(typeof window.siteSearchInvalidate==='function'){try{window.siteSearchInvalidate();}catch(e){}}
  }
  function normCourse(c){
    if(!c||!c.id)return null;
    var n=Math.min(200,Math.max(1,parseInt(c.count,10)||1)),items=[],i;
    for(i=0;i<n;i++){
      var it=(c.items&&c.items[i])||{},s=(it.s===1||it.s===2)?it.s:0;
      items.push({s:s,t:s?(+it.t||Date.now()):0,n:String(it.n||'').slice(0,60),nt:String(it.nt||'').slice(0,300),d:(it.d===1||it.d===2||it.d===3)?it.d:0});
    }
    return {
      id:String(c.id).replace(/[^a-z0-9]/gi,''),
      name:String(c.name||'مادة').slice(0,60),
      unit:String(c.unit||'شابتر').slice(0,20),
      count:n,
      color:/^#[0-9a-f]{6}$/i.test(c.color||'')?c.color:PALETTE[0],
      layout:(['squares','rows','normal'].indexOf(c.layout)>-1)?c.layout:'squares',
      items:items,created:+c.created||Date.now(),lastReview:+c.lastReview||0,collapsed:!!c.collapsed,examId:String(c.examId||'').replace(/[^0-9]/g,'')
    };
  }
  function load(){
    var raw=lsGet();if(!raw)return;
    try{
      var d=JSON.parse(raw);
      if(Array.isArray(d.courses))S.courses=d.courses.map(normCourse).filter(Boolean);
      if(Array.isArray(d.log))S.log=d.log.filter(function(x){return x&&x.t;});
      if(Array.isArray(d.notes))S.notes=d.notes.filter(function(x){return x&&x.text;});
      if(d.settings&&+d.settings.reviewDays>0)S.settings.reviewDays=Math.min(90,Math.max(1,parseInt(d.settings.reviewDays,10)||14));
      if(d.settings&&typeof d.settings.remind==='boolean')S.settings.remind=d.settings.remind;
      if(d.settings&&+d.settings.snoozeUntil>0)S.settings.snoozeUntil=+d.settings.snoozeUntil;
    }catch(e){}
  }

  var DIFF=['','🟢 سهل','🟡 متوسط','🔴 صعب'];
  function partLabel(c,i){var it=c.items&&c.items[i];return c.unit+' '+(i+1)+((it&&it.n)?' — '+it.n:'');}

  /* ---------- history log ---------- */
  function addLog(type,c,idx,text){
    S.log.unshift({id:uid(),t:Date.now(),type:type,cid:c?c.id:'',cname:c?c.name:'',label:(c&&idx!=null)?partLabel(c,idx):'',text:text||''});
    if(S.log.length>3000)S.log.length=3000;
  }
  var VERB={study:'📖 ذاكرت',solve:'✅ حليت أسئلة',unsolve:'↩️ شلت علامة الحل من',reset:'↩️ شلت علامة المذاكرة من',add:'➕ ضفت مادة',edit:'✏️ عدّلت',del:'🗑️ مسحت مادة',review:'🔁 خلصت مراجعة'};
  function logText(e){
    var s=(VERB[e.type]||'•')+(e.label?' '+esc(e.label):'')+(e.cname?' — <b>'+esc(e.cname)+'</b>':'');
    if(e.text)s+=' <span style="color:var(--text-muted);font-size:11px">('+esc(e.text)+')</span>';
    return s;
  }

  /* ---------- stats & review ---------- */
  function stats(c){var st=0,so=0;c.items.forEach(function(i){if(i.s>=1)st++;if(i.s===2)so++;});return {n:c.count,st:st,so:so};}
  function reviewInfo(c){
    var pend=[],first=0;
    c.items.forEach(function(it,i){if(it.s>=1&&it.t>c.lastReview){pend.push(i);if(!first||it.t<first)first=it.t;}});
    if(!pend.length)return null;
    var el=(Date.now()-first)/DAY,d=S.settings.reviewDays;
    return {pend:pend,elapsed:Math.floor(el),due:el>=d,left:Math.max(0,Math.ceil(d-el))};
  }
  function pendLabel(c,pend){
    var nums=pend.slice(0,20).map(function(i){return i+1;}).join('، ');
    return esc(c.unit)+' '+nums+(pend.length>20?' … و'+(pend.length-20)+' كمان':'');
  }
  function barHTML(st,so,n,color){
    return '<div class="stk-bar" style="--c:'+color+'"><i class="a" style="width:'+pct(st,n)+'%;background:'+color+'"></i><i class="b" style="width:'+pct(so,n)+'%;background:'+color+'"></i></div>';
  }

  function msg(p){return p===0?'ابدأ دلوقتي 💪':(p<40?'كمّل، لسه في الأول':(p<70?'كمّل، قربت للنص 👌':(p<100?'قربت تخلّص 🔥':'خلّصت 🎉')));}
  function pgHTML(o){
    var p=pct(o.st,o.n);
    return '<div class="stk-pg'+(o.flat?' flat':'')+'" style="--c:'+o.color+'"><div class="stk-pg-top"><div>'+
      (o.title?'<div class="stk-pg-t"'+(o.tcolor?' style="color:'+o.tcolor+'"':'')+'>'+o.title+'</div>':'')+
      '<div class="stk-pg-s">'+o.sub+'</div></div><div class="stk-pg-p">'+p+'%</div></div>'+
      '<div class="stk-pg-bar"><i class="a" style="width:'+p+'%"></i><i class="b" style="width:'+pct(o.so,o.n)+'%"></i></div></div>';
  }

  /* ---------- render: summary ---------- */
  function renderSummary(){withBarAnim('stk-summary',renderSummaryRaw);}
  function renderSummaryRaw(){
    var el=$('stk-summary');if(!el)return;
    if(!S.courses.length){el.innerHTML='<div class="stk-empty">لسه مفيش مواد.. ضيف أول مادة من تحت 👇</div>';return;}
    var n=0,st=0,so=0;
    S.courses.forEach(function(c){var x=stats(c);n+=x.n;st+=x.st;so+=x.so;});
    var h='<div class="stk-grid3">'+
      '<div class="stk-stat"><b>'+n+'</b><span>إجمالي الأجزاء ('+S.courses.length+' مواد)</span></div>'+
      '<div class="stk-stat"><b>'+st+' <small style="font-size:11px">('+pct(st,n)+'%)</small></b><span>📖 ذاكرت</span></div>'+
      '<div class="stk-stat"><b>'+so+' <small style="font-size:11px">('+pct(so,n)+'%)</small></b><span>✅ حليت أسئلة</span></div></div>';
    h=pgHTML({title:'التقدم الكلي',color:'#2563eb',st:st,so:so,n:n,flat:true,sub:msg(pct(st,n))})+h;
    h+='<div class="stk-legend-bar"><span>▨ مخطط = ذاكرت</span><span>■ مصمت = حليت أسئلة</span></div>';
    S.courses.forEach(function(c){
      var x=stats(c);
      h+='<button type="button" class="stk-sumrow" onclick="stkGoto(\''+c.id+'\')" style="--c:'+c.color+'">'+
        '<span class="nm"><i class="stk-dot"></i><span>'+esc(c.name)+'</span></span>'+
        '<span class="bw">'+barHTML(x.st,x.so,x.n,c.color)+'</span>'+
        '<span class="tx">'+x.st+'/'+x.n+' • '+pct(x.st,x.n)+'%</span></button>';
    });
    el.innerHTML=h;
  }

  /* ---------- render: review alerts ---------- */
  function renderReview(){renderReviewRaw();renderSettingsStatus();updateGlobal();}
  function renderReviewRaw(){
    var el=$('stk-review');if(!el)return;
    var due=[];
    S.courses.forEach(function(c){var r=reviewInfo(c);if(r&&r.due)due.push({c:c,r:r});});
    if(!due.length){el.innerHTML='';return;}
    var h='';
    due.forEach(function(x){
      h+='<div class="stk-alert"><div class="t">⏰ وقت المراجعة — '+esc(x.c.name)+'</div>'+
        'عدّى <b>'+x.r.elapsed+'</b> يوم على مذاكرة أول جزء من غير مراجعة. راجع كل اللي خلصته (<b>'+pendLabel(x.c,x.r.pend)+'</b>) وامسك امتحانات سابقة وشوف أسئلتها عشان المذاكرة متتراكمش عليك.<br>'+
        '<button type="button" class="stk-btn ok sm" onclick="stkReviewDone(\''+x.c.id+'\')">✅ خلصت المراجعة</button></div>';
    });
    if(due.length>1)h+='<div style="margin-bottom:11px"><button type="button" class="stk-btn ok sm" onclick="stkReviewAll()">✅ راجعت كل المواد دي</button></div>';
    el.innerHTML=h;
  }

  /* ---------- render: courses ---------- */
  function diffTag(d){return d?'<span class="stk-df d'+d+'">'+DIFF[d]+'</span>':'';}
  function partTip(c,i){var it=c.items[i]||{};return partLabel(c,i)+(it.d?' — '+DIFF[it.d]:'')+(it.nt?' — '+it.nt:'');}
  function itemsHTML(c){
    var h='',i,it,lab,state;
    if(c.layout==='rows'){
      for(i=0;i<c.items.length;i++){
        it=c.items[i];lab=esc(c.unit)+' '+(i+1)+(it.n?' — '+esc(it.n):'');
        h+='<div class="stk-row s'+it.s+'"><span class="stk-rl">'+lab+'</span>'+diffTag(it.d)+(it.s?'<span class="stk-rt">'+fmtShort(it.t)+'</span>':'')+
          '<button type="button" class="stk-rb'+(it.s>=1?' on':'')+'" onclick="stkSet(\''+c.id+'\','+i+',\'st\')">📖 ذاكرت</button>'+
          '<button type="button" class="stk-rb'+(it.s===2?' on':'')+'" onclick="stkSet(\''+c.id+'\','+i+',\'so\')">✅ حليت</button>'+
          (it.nt?'<div class="stk-pn">📝 '+esc(it.nt)+'</div>':'')+'</div>';
      }
      return h;
    }
    if(c.layout==='normal'){
      h='<div class="stk-pills">';
      for(i=0;i<c.items.length;i++){
        it=c.items[i];state=it.s===2?'✅ ':(it.s===1?'📖 ':'');
        h+='<button type="button" class="stk-pill s'+it.s+'" title="'+esc(partTip(c,i))+'" onclick="stkToggle(\''+c.id+'\','+i+')">'+state+(esc(c.unit)+' '+(i+1)+(it.n?' — '+esc(it.n):''))+(it.d?'<span class="stk-dp d'+it.d+'"></span>':'')+'</button>';
      }
      return h+'</div>';
    }
    h='<div class="stk-sqs">';
    for(i=0;i<c.items.length;i++){
      it=c.items[i];
      h+='<button type="button" class="stk-sq s'+it.s+'" title="'+esc(partTip(c,i))+'" onclick="stkToggle(\''+c.id+'\','+i+')"><span class="stk-mk">'+(it.s===2?'✓':(it.s===1?'📖':''))+'</span>'+(i+1)+(it.d?'<span class="stk-dd d'+it.d+'"></span>':'')+'</button>';
    }
    return h+'</div>';
  }
  function partsListHTML(c){
    var h='',i,it;
    for(i=0;i<c.items.length;i++){
      it=c.items[i];
      if(!(it.n||it.nt||it.d))continue;
      h+='<div class="stk-pl"><span class="num">'+(i+1)+'</span><span class="nm">'+(esc(c.unit)+' '+(i+1)+(it.n?' — '+esc(it.n):''))+'</span>'+diffTag(it.d)+(it.nt?'<span class="nt">📝 '+esc(it.nt)+'</span>':'')+'</div>';
    }
    return h?'<div class="stk-pls"><div class="stk-pls-t">📋 تفاصيل الأجزاء</div>'+h+'</div>':'';
  }
  function itemsBlock(c){return '<div id="stk-it-'+c.id+'">'+itemsHTML(c)+(c.layout!=='rows'?partsListHTML(c):'')+'</div>';}
  function partsEditorHTML(c){
    var id=c.id,i,it,h='<details class="stk-pd"><summary>📝 أسماء وملاحظات وصعوبة الأجزاء</summary><div class="stk-pd-in"><div class="stk-pd-hint">'+esc(c.unit)+' بيفضل زي ما هو، واكتب جنبه اسم الجزء (مثلاً Sorting) فيظهر «'+esc(c.unit)+' 3 — Sorting». كمان اختار الصعوبة واكتب ملاحظة لو عايز. بيتحفظ أول ما تخرج من الخانة.</div>';
    for(i=0;i<c.items.length;i++){
      it=c.items[i];
      h+='<div class="stk-pe"><span class="n">'+esc(c.unit)+' '+(i+1)+'</span>'+
        '<input class="stk-in" type="text" maxlength="60" placeholder="اسم الجزء (مثال: Sorting)" value="'+esc(it.n||'')+'" onchange="stkPart(\''+id+'\','+i+',\'n\',this.value)">'+
        '<select class="stk-in" onchange="stkPart(\''+id+'\','+i+',\'d\',this.value)">'+
          [0,1,2,3].map(function(k){return '<option value="'+k+'"'+((it.d||0)===k?' selected':'')+'>'+(k?DIFF[k]:'الصعوبة')+'</option>';}).join('')+'</select>'+
        '<input class="stk-in nt-in" type="text" maxlength="300" placeholder="ملاحظة" value="'+esc(it.nt||'')+'" onchange="stkPart(\''+id+'\','+i+',\'nt\',this.value)"></div>';
    }
    return h+'</div></details>';
  }
  function editHTML(c){
    var id=c.id,h='<div class="stk-edit"><div class="stk-form" style="margin-bottom:0">'+
      '<label class="stk-f"><span>الاسم / الكود</span><input id="stk-en-'+id+'" class="stk-in" type="text" maxlength="60" value="'+esc(c.name)+'"></label>'+
      '<label class="stk-f"><span>نوع التقسيم</span><input id="stk-eu-'+id+'" class="stk-in" type="text" list="stk-units" maxlength="20" value="'+esc(c.unit)+'"></label>'+
      '<label class="stk-f sm"><span>العدد</span><input id="stk-ec-'+id+'" class="stk-in" type="number" min="1" max="200" value="'+c.count+'"></label></div>'+
      '<div class="row"><button type="button" class="stk-btn sm" onclick="stkSaveEdit(\''+id+'\')">💾 حفظ الاسم والعدد</button></div>'+
      partsEditorHTML(c)+examLinkHTML(c)+
      '<div class="row"><span>الشكل:</span>';
    LAYOUTS.forEach(function(l){h+='<button type="button" class="stk-lay'+(c.layout===l[0]?' on':'')+'" onclick="stkLayout(\''+id+'\',\''+l[0]+'\')">'+l[1]+'</button>';});
    h+='</div><div class="row"><span>اللون:</span><div class="stk-sws">';
    PALETTE.forEach(function(p){h+='<button type="button" class="stk-sw'+(c.color.toLowerCase()===p?' on':'')+'" style="background:'+p+'" aria-label="لون" onclick="stkColor(\''+id+'\',\''+p+'\')"></button>';});
    h+='<input type="color" class="stk-cp" value="'+c.color+'" onchange="stkColor(\''+id+'\',this.value)" aria-label="لون مخصص"></div></div>'+
      '<div class="row"><button type="button" class="stk-btn ghost sm" onclick="stkResetProgress(\''+id+'\')">↺ تصفير التقدم</button>'+
      '<button type="button" class="stk-btn danger sm" onclick="stkDelete(\''+id+'\')">🗑️ مسح المادة</button></div></div>';
    return h;
  }
  function courseHTML(c){
    var x=stats(c),r=reviewInfo(c),id=c.id;
    var style='--c:'+c.color+';--ink:'+ink(c.color)+';--t1:rgba('+rgbOf(c.color)+',.32);--t2:rgba('+rgbOf(c.color)+',.14)';
    var h='<div class="card stk-course" id="stk-c-'+id+'" style="'+style+'">'+
      '<div class="stk-ch"><div class="stk-ctitle"><i class="stk-dot"></i><b class="stk-cname">'+esc(c.name)+'</b><span class="stk-cmeta">'+c.count+' '+esc(c.unit)+'</span></div>'+
      '<div class="stk-cbtns"><button type="button" class="stk-tb" onclick="stkCollapse(\''+id+'\')" aria-expanded="'+(!c.collapsed)+'">'+(c.collapsed?'▸ توسيع':'▾ تصغير')+'</button>'+
      '<button type="button" class="stk-tb'+(UI.edit===id?' on':'')+'" onclick="stkGear(\''+id+'\')">⚙️ تعديل</button></div></div>'+
      pgHTML({color:c.color,st:x.st,so:x.so,n:x.n,flat:true,sub:'📖 ذاكرت '+x.st+'/'+x.n+' • ✅ حليت '+x.so+'/'+x.n+' — '+msg(pct(x.st,x.n))});
    if(r){
      h+=r.due?
        '<div class="stk-rv due">⏰ حان وقت المراجعة (عدّى '+r.elapsed+' يوم) <button type="button" class="stk-btn ok sm" onclick="stkReviewDone(\''+id+'\')">✅ خلصت المراجعة</button></div>':
        '<div class="stk-rv">🔁 المراجعة الجاية بعد '+r.left+' يوم</div>';
    }
    h+=planLineHTML(c);
    if(UI.edit===id)h+=editHTML(c);
    if(!c.collapsed){
      if(c.layout!=='rows')h+='<div class="stk-lg"><span><i class="sw0"></i>لسه</span><span><i class="sw1"></i>ذاكرت 📖</span><span><i class="sw2"></i>حليت ✅</span><em>اضغط على الجزء لتغيير حالته</em></div>';
      h+=itemsBlock(c);
    }
    return h+'</div>';
  }
  function renderCourses(){var el=$('stk-courses');if(el)el.innerHTML=S.courses.map(courseHTML).join('');}
  function renderCourse(id){
    var c=find(id),el=$('stk-c-'+id);
    if(!c){if(el)el.remove();return;}
    if(!el){renderCourses();return;}
    var old=widthsOf(el);
    el.outerHTML=courseHTML(c);
    var nel=$('stk-c-'+id);if(nel)animateTo(nel,old);
  }

  /* ---------- render: history ---------- */
  function histStart(f){
    var d=new Date();d.setHours(0,0,0,0);
    if(f==='today')return d.getTime();
    if(f==='week')return Date.now()-7*DAY;
    if(f==='month')return Date.now()-30*DAY;
    return 0;
  }
  function renderHistory(){
    try{renderStats();}catch(e){}
    var tabs=$('stk-hist-tabs'),sum=$('stk-hist-sum'),box=$('stk-history');
    if(!tabs||!box)return;
    var T=[['today','النهاردة'],['week','آخر أسبوع'],['month','آخر شهر'],['all','الكل']];
    tabs.innerHTML=T.map(function(t){return '<button type="button" class="stk-btn sm'+(UI.hist===t[0]?'':' ghost')+'" onclick="stkHist(\''+t[0]+'\')">'+t[1]+'</button>';}).join('')+
      (S.log.length?'<button type="button" class="stk-btn danger sm" onclick="stkLogClear()" style="margin-inline-start:auto">🗑️ مسح السجل</button>':'');
    var start=histStart(UI.hist);
    var list=S.log.filter(function(e){return e.t>=start;});
    var cs=0,cv=0,cr=0;
    list.forEach(function(e){if(e.type==='study')cs++;else if(e.type==='solve')cv++;else if(e.type==='review')cr++;});
    sum.innerHTML='<span>📖 ذاكرت '+cs+'</span><span>✅ حليت '+cv+'</span><span>🔁 مراجعات '+cr+'</span>';
    if(!list.length){box.innerHTML='<div class="stk-empty">مفيش نشاط في الفترة دي.</div>';return;}
    var shown=list.slice(0,200),h='',lastKey='',groups=[],g=null;
    shown.forEach(function(e){
      var k=new Date(e.t).toDateString();
      if(k!==lastKey){g={t:e.t,items:[]};groups.push(g);lastKey=k;}
      g.items.push(e);
    });
    groups.forEach(function(gr){
      var a=0,b=0;gr.items.forEach(function(e){if(e.type==='study')a++;else if(e.type==='solve')b++;});
      h+='<div class="stk-day"><span>'+fmtDay(gr.t)+'</span><small>ذاكرت '+a+' • حليت '+b+'</small></div>';
      gr.items.forEach(function(e){
        h+='<div class="stk-log"><span class="tm">'+fmtTime(e.t)+'</span><span class="tx">'+logText(e)+'</span>'+
          '<button type="button" class="stk-x" title="امسح السطر ده من السجل" aria-label="مسح" onclick="stkLogDel(\''+e.id+'\')">✕</button></div>';
      });
    });
    if(list.length>shown.length)h+='<div class="stk-empty">معروض أحدث 200 نشاط من '+list.length+'.</div>';
    box.innerHTML=h;
  }

  /* ---------- render: notes ---------- */
  function renderNoteCourses(){
    var sel=$('stk-note-course');if(!sel)return;
    var cur=sel.value;
    sel.innerHTML='<option value="">— عام —</option>'+S.courses.map(function(c){return '<option value="'+c.id+'">'+esc(c.name)+'</option>';}).join('');
    if(cur&&find(cur))sel.value=cur;
  }
  function noteRow(n,showTag){
    return '<div class="stk-note'+(n.done?' done':'')+'"><input type="checkbox" '+(n.done?'checked ':'')+'onchange="stkNoteToggle(\''+n.id+'\')" aria-label="تم">'+
      '<span class="tx">'+esc(n.text)+'</span>'+(showTag&&n.cname?'<span class="stk-tag">'+esc(n.cname)+'</span>':'')+
      '<button type="button" class="stk-x" aria-label="مسح" onclick="stkNoteDel(\''+n.id+'\')">✕</button></div>';
  }
  function sortNotes(list){return list.slice().sort(function(a,b){return (a.done===b.done)?(b.t-a.t):(a.done?1:-1);});}
  function renderNotes(){withBarAnim('stk-notes',renderNotesRaw);}
  function renderNotesRaw(){
    var box=$('stk-notes');if(!box)return;
    if(!S.notes.length){box.innerHTML='<div class="stk-empty" style="padding:0 4px 8px">مفيش ملاحظات لسه.</div>';return;}
    var groups=[],general=[];
    S.courses.forEach(function(c){
      var l=S.notes.filter(function(n){return n.cid===c.id;});
      if(l.length)groups.push({c:c,list:sortNotes(l),pending:l.some(function(n){return !n.done;})});
    });
    S.notes.forEach(function(n){if(!n.cid||!find(n.cid))general.push(n);});
    groups.sort(function(a,b){return (a.pending===b.pending)?0:(a.pending?-1:1);});
    var h='';
    groups.forEach(function(g){
      var x=stats(g.c),left=g.list.filter(function(n){return !n.done;}).length;
      h+='<div class="stk-ng" style="--c:'+g.c.color+'">'+
        pgHTML({title:esc(g.c.name),tcolor:g.c.color,color:g.c.color,st:x.st,so:x.so,n:x.n,sub:'📖 ذاكرت '+x.st+'/'+x.n+' • ✅ حليت '+x.so+'/'+x.n+' — '+(left?left+' ملاحظة لسه':'كل الملاحظات خلصت ✔')})+
        '<div class="card" style="margin-top:-4px">'+g.list.map(function(n){return noteRow(n,false);}).join('')+'</div></div>';
    });
    if(general.length){
      h+='<div class="stk-ng"><div class="stk-ng-t">📌 ملاحظات عامة</div><div class="card">'+sortNotes(general).map(function(n){return noteRow(n,true);}).join('')+'</div></div>';
    }
    if(S.notes.some(function(n){return n.done;}))h+='<div style="margin-bottom:8px"><button type="button" class="stk-btn ghost sm" onclick="stkNotesClear()">🧹 امسح المنجز</button></div>';
    box.innerHTML=h;
  }
  function renderNewColors(){
    var el=$('stk-new-colors');if(!el)return;
    el.innerHTML=PALETTE.map(function(p){return '<button type="button" class="stk-sw'+(UI.newColor.toLowerCase()===p?' on':'')+'" style="background:'+p+'" aria-label="لون" onclick="stkPickNew(\''+p+'\')"></button>';}).join('')+
      '<input type="color" class="stk-cp" value="'+UI.newColor+'" onchange="stkPickNew(this.value)" aria-label="لون مخصص">';
  }
  function renderAll(){
    renderNewColors();renderPlan();renderSummary();renderReview();renderCourses();renderHistory();renderNoteCourses();renderNotes();
    var d=$('stk-days');if(d)d.value=S.settings.reviewDays;
  }
  function refreshStats(){renderPlan();renderSummary();renderReview();renderHistory();renderNotes();}

  /* ---------- item state ---------- */
  function setItem(c,i,ns){
    var it=c.items[i];if(!it||it.s===ns)return;
    var old=it.s;it.s=ns;
    if(ns===0)it.t=0;else if(old===0)it.t=Date.now();
    addLog(ns===0?'reset':(ns===1?(old===2?'unsolve':'study'):'solve'),c,i,'');
  }
  window.stkToggle=function(id,i){
    var c=find(id);if(!c||!c.items[i])return;
    setItem(c,i,(c.items[i].s+1)%3);
    commit();renderCourse(id);refreshStats();
  };
  window.stkSet=function(id,i,kind){
    var c=find(id);if(!c||!c.items[i])return;
    var s=c.items[i].s;
    if(kind==='st')setItem(c,i,s>=1?0:1);
    else setItem(c,i,s===2?1:2);
    commit();renderCourse(id);refreshStats();
  };

  /* ---------- site-wide review reminder (banner on every page + badge on the sidebar button) ---------- */
  function dueList(){var out=[];S.courses.forEach(function(c){var r=reviewInfo(c);if(r&&r.due)out.push({c:c,r:r});});return out;}
  function trackerActive(){var s=$('sec-tracker');return !!(s&&s.classList.contains('active'));}
  function gbEl(){
    var g=$('stk-gb');if(g)return g;
    var anchor=$('site-search-bar')||$('topbar');
    if(!anchor||!anchor.parentNode)return null;
    g=document.createElement('div');g.id='stk-gb';g.className='stk-gb';g.style.display='none';
    anchor.parentNode.insertBefore(g,anchor.nextSibling);
    return g;
  }
  function updateGlobal(demo){
    var due=dueList(),on=S.settings.remind;
    var nb=document.querySelector('.nav-btn[onclick*="show(\'tracker\')"]');
    if(nb){
      var b=nb.querySelector('.stk-nb');
      if(on&&due.length){if(!b){b=document.createElement('span');b.className='stk-nb';nb.appendChild(b);}b.textContent=due.length;b.title='مواد محتاجة مراجعة';}
      else if(b)b.remove();
    }
    var g=gbEl();if(!g)return;
    var html='';
    if(demo===true){
      html='<span class="gb-t">🔔 ده تنبيه تجريبي — كده هيظهرلك في أي صفحة لما ييجي وقت مراجعة مادة.</span>';
    }else if(on&&due.length&&Date.now()>=(S.settings.snoozeUntil||0)&&!trackerActive()){
      var msgT=due.length===1?
        'حان وقت مراجعة «'+esc(due[0].c.name)+'» — عدّى '+due[0].r.elapsed+' يوم. راجع اللي ذاكرته وامسك امتحانات سابقة وشوف أسئلتها.':
        'عندك '+due.length+' مواد محتاجة مراجعة: '+due.slice(0,4).map(function(x){return esc(x.c.name);}).join('، ')+(due.length>4?' …':'')+'.';
      html='<span class="gb-t">⏰ '+msgT+'</span><span class="gb-b"><button type="button" class="gb-open" onclick="stkOpenTracker()">📚 افتح المتابعة</button><button type="button" class="gb-snz" onclick="stkSnooze()">ذكّرني بعد شوية</button></span>';
    }
    g.innerHTML=html;g.style.display=html?'flex':'none';
  }
  function renderSettingsStatus(){
    var el=$('stk-remind-status');if(!el)return;
    var rm=$('stk-remind');if(rm)rm.checked=!!S.settings.remind;
    if(!S.settings.remind){el.className='stk-rv';el.textContent='🔕 التنبيه متقفل — مش هيظهر شريط تنبيه ولا رقم على القائمة (الرسايل جوه السكشن هتفضل).';return;}
    var rows=[],anyDue=false;
    S.courses.forEach(function(c){
      var r=reviewInfo(c);if(!r)return;
      if(r.due){anyDue=true;rows.push('⏰ <b>'+esc(c.name)+'</b>: حان وقت المراجعة');}
      else rows.push('🔁 <b>'+esc(c.name)+'</b>: بعد '+r.left+' يوم');
    });
    el.className='stk-rv'+(anyDue?' due':'');
    el.innerHTML=rows.length?'✅ التنبيه شغال.<br>'+rows.join('<br>'):'✅ التنبيه شغال — مفيش مراجعات دلوقتي. علّم أجزاء ذاكرتها وهفكرك بعد '+S.settings.reviewDays+' يوم.';
  }
  window.stkSetRemind=function(v){S.settings.remind=!!v;if(v)S.settings.snoozeUntil=0;commit();renderReview();toast(v?'🔔 التنبيه اتفعّل':'🔕 التنبيه اتقفل');};
  window.stkSnooze=function(){S.settings.snoozeUntil=Date.now()+6*3600*1000;commit();updateGlobal();toast('تمام، هفكرك تاني بعد 6 ساعات');};
  window.stkOpenTracker=function(){if(typeof window.show==='function')window.show('tracker');};
  window.stkTestReminder=function(){
    updateGlobal(true);
    var nb=document.querySelector('.nav-btn[onclick*="show(\'tracker\')"]');
    toast('🔔 شوف الشريط البرتقالي فوق');
    setTimeout(function(){updateGlobal();},7000);
  };
  function storageWorks(){try{var k='__stk_probe';localStorage.setItem(k,'1');var ok=localStorage.getItem(k)==='1';localStorage.removeItem(k);return ok;}catch(e){return false;}}

  /* ---------- course actions ---------- */
  window.stkPickNew=function(hex){if(/^#[0-9a-f]{6}$/i.test(hex)){UI.newColor=hex;renderNewColors();}};
  window.stkAddCourse=function(){
    var nm=$('stk-name'),name=nm.value.trim();
    if(!name){toast('اكتب اسم أو كود المادة الأول');nm.focus();return;}
    var unit=($('stk-unit').value.trim()||'شابتر'),n=parseInt($('stk-count').value,10);
    if(!(n>=1&&n<=200)){toast('العدد لازم يكون من 1 لـ 200');return;}
    var c=normCourse({id:uid(),name:name,unit:unit,count:n,color:UI.newColor,layout:'squares',items:[],created:Date.now(),lastReview:0});
    S.courses.push(c);
    addLog('add',c,null,n+' '+c.unit);
    commit();nm.value='';
    renderSummary();renderCourses();renderHistory();renderNoteCourses();
  };
  window.stkCollapse=function(id){var c=find(id);if(!c)return;c.collapsed=!c.collapsed;commit();renderCourse(id);};
  window.stkGear=function(id){
    var prev=UI.edit;UI.edit=(UI.edit===id)?null:id;
    renderCourse(id);if(prev&&prev!==id)renderCourse(prev);
  };
  window.stkGoto=function(id){
    var c=find(id);if(!c)return;
    if(c.collapsed){c.collapsed=false;commit();renderCourse(id);}
    var el=$('stk-c-'+id);if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'start'});
  };
  window.stkSaveEdit=function(id){
    var c=find(id);if(!c)return;
    var name=$('stk-en-'+id).value.trim();
    if(!name){toast('اكتب اسم أو كود المادة');return;}
    var unit=$('stk-eu-'+id).value.trim()||'شابتر',n=parseInt($('stk-ec-'+id).value,10);
    if(!(n>=1&&n<=200)){toast('العدد لازم يكون من 1 لـ 200');return;}
    function doSave(){
      if(n<c.count)c.items=c.items.slice(0,n);
      else{while(c.items.length<n)c.items.push({s:0,t:0});}
      c.name=name.slice(0,60);c.unit=unit.slice(0,20);c.count=n;
      addLog('edit',c,null,'تعديل الاسم/العدد');
      UI.edit=null;commit();renderAll();toast('✔ اتحفظ التعديل');
    }
    if(n<c.count){
      var lost=c.items.slice(n).filter(function(x){return x.s>0;}).length;
      if(lost){ask('تصغير العدد هيمسح تقدم '+lost+' '+c.unit+' من الآخر. تكمّل؟','أيوه، صغّر',doSave);return;}
    }
    doSave();
  };
  window.stkLayout=function(id,l){var c=find(id);if(!c||['squares','rows','normal'].indexOf(l)<0)return;c.layout=l;commit();renderCourse(id);};
  window.stkColor=function(id,hex){
    var c=find(id);if(!c||!/^#[0-9a-f]{6}$/i.test(hex))return;
    c.color=hex.toLowerCase();commit();renderCourse(id);renderSummary();renderNotes();
  };
  window.stkDelete=function(id){
    var c=find(id);if(!c)return;
    ask('تمسح مادة «'+c.name+'» وكل تقدمها وملاحظاتها؟ مش هتقدر ترجعها.','🗑️ امسح المادة',function(){
      addLog('del',c,null,'');
      S.courses=S.courses.filter(function(x){return x.id!==id;});
      S.notes=S.notes.filter(function(n){return n.cid!==id;});
      if(UI.edit===id)UI.edit=null;
      commit();renderAll();toast('اتمسحت المادة');
    });
  };
  window.stkResetProgress=function(id){
    var c=find(id);if(!c)return;
    ask('تصفّر تقدم «'+c.name+'»؟','↺ صفّر',function(){
      c.items.forEach(function(it){it.s=0;it.t=0;});c.lastReview=0;
      addLog('edit',c,null,'تصفير التقدم');
      commit();renderCourse(id);refreshStats();
    });
  };
  window.stkReviewDone=function(id){
    var c=find(id);if(!c)return;
    var r=reviewInfo(c);
    c.lastReview=Date.now();
    addLog('review',c,null,(r?r.pend.length:0)+' '+c.unit);
    commit();renderCourse(id);refreshStats();
  };
  window.stkReviewAll=function(){
    S.courses.forEach(function(c){
      var r=reviewInfo(c);
      if(r&&r.due){c.lastReview=Date.now();addLog('review',c,null,r.pend.length+' '+c.unit);}
    });
    commit();renderCourses();refreshStats();
  };

  /* ---------- history actions ---------- */
  window.stkHist=function(f){UI.hist=f;renderHistory();};
  window.stkLogDel=function(id){S.log=S.log.filter(function(e){return e.id!==id;});commit();renderHistory();};
  window.stkLogClear=function(){
    ask('تمسح سجل المذاكرة كله؟ (تقدم المواد نفسه مش هيتأثر)','🗑️ امسح السجل',function(){S.log=[];commit();renderHistory();});
  };

  /* ---------- notes actions ---------- */
  window.stkAddNote=function(){
    var inp=$('stk-note-text'),text=inp.value.trim();
    if(!text){inp.focus();return;}
    var sel=$('stk-note-course'),c=sel.value?find(sel.value):null;
    S.notes.push({id:uid(),text:text.slice(0,500),done:false,cid:c?c.id:'',cname:c?c.name:'',t:Date.now()});
    inp.value='';commit();renderNotes();inp.focus();
  };
  window.stkNoteToggle=function(id){S.notes.forEach(function(n){if(n.id===id)n.done=!n.done;});commit();renderNotes();};
  window.stkNoteDel=function(id){S.notes=S.notes.filter(function(n){return n.id!==id;});commit();renderNotes();};
  window.stkNotesClear=function(){S.notes=S.notes.filter(function(n){return !n.done;});commit();renderNotes();};

  /* ---------- settings ---------- */
  window.stkSetDays=function(v){
    var d=parseInt(v,10);
    if(!(d>=1&&d<=90)){var el=$('stk-days');if(el)el.value=S.settings.reviewDays;return;}
    S.settings.reviewDays=d;commit();renderCourses();renderReview();
  };

  /* ---------- parts: name / difficulty / note ---------- */
  window.stkPart=function(id,i,f,v){
    var c=find(id);if(!c||!c.items[i])return;
    var it=c.items[i];
    if(f==='n')it.n=String(v||'').trim().slice(0,60);
    else if(f==='nt')it.nt=String(v||'').trim().slice(0,300);
    else if(f==='d'){var d=parseInt(v,10);it.d=(d>=1&&d<=3)?d:0;}
    else return;
    commit();
    var box=$('stk-it-'+id);
    if(box)box.innerHTML=itemsHTML(c)+(c.layout!=='rows'?partsListHTML(c):'');
  };

  /* ---------- add a course with one tap from the site's course list ---------- */
  function fillPicker(){
    var sel=$('stk-pick');if(!sel)return;
    var keys=[];
    try{if(typeof GROUPS==='object'&&GROUPS)keys=Object.keys(GROUPS);}catch(e){}
    if(!keys.length){var row=sel.closest?sel.closest('.stk-pick-row'):null;if(row)row.style.display='none';return;}
    sel.innerHTML='<option value="">— اختار مادة من قايمة الموقع —</option>'+keys.map(function(k){
      var g=GROUPS[k];return '<option value="'+esc(k)+'">'+esc((g&&g.label)||k)+'</option>';
    }).join('');
  }
  
  
  

  /* ---------- stats: streak / last-7-days chart / most-studied course (all computed from the history log) ---------- */
  var ACT={study:1,solve:1,review:1};
  function dIdx(t){var d=new Date(t);return Math.round(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/DAY);}
  function wdShort(idx){try{return new Date(idx*DAY).toLocaleDateString('ar-EG',{weekday:'short',timeZone:'UTC'});}catch(e){return '';}}
  function renderStats(){
    var el=$('stk-stats');if(!el)return;
    var acts=S.log.filter(function(e){return ACT[e.type];});
    var h='<div class="card"><div class="card-title"><span class="ci">📊</span> إحصائياتك</div>';
    if(!acts.length){
      el.innerHTML=h+'<div class="stk-empty">لسه مفيش نشاط.. علّم أول جزء ذاكرته وهتشوف هنا أيامك المتتالية ورسم الأسبوع وأكتر مادة بتذاكرها 💪</div></div>';
      return;
    }
    var set={},days=[],i;
    acts.forEach(function(e){var k=dIdx(e.t);if(!set[k]){set[k]=1;days.push(k);}});
    var today=dIdx(Date.now()),doneToday=!!set[today];
    var cur=0,k=doneToday?today:today-1;
    while(set[k]){cur++;k--;}
    days.sort(function(a,b){return a-b;});
    var best=0,run=0,prev=null;
    days.forEach(function(d){run=(prev!==null&&d===prev+1)?run+1:1;if(run>best)best=run;prev=d;});
    var weekDays=0;for(i=0;i<7;i++){if(set[today-i])weekDays++;}
    /* last 7 days */
    var wk=[],first=today-6,tot=0,mx=1;
    for(i=0;i<7;i++)wk.push({idx:first+i,st:0,so:0});
    S.log.forEach(function(e){
      if(e.type!=='study'&&e.type!=='solve')return;
      var di=dIdx(e.t);if(di<first||di>today)return;
      if(e.type==='study')wk[di-first].st++;else wk[di-first].so++;
    });
    wk.forEach(function(w){var t=w.st+w.so;tot+=t;if(t>mx)mx=t;});
    /* most-studied course */
    var cnt={},meta={};
    S.log.forEach(function(e){
      if(e.type!=='study'&&e.type!=='solve')return;
      if(!e.cid&&!e.cname)return;
      var key=e.cid||('n:'+e.cname);
      cnt[key]=(cnt[key]||0)+1;
      if(!meta[key]){var c=e.cid?find(e.cid):null;meta[key]={name:c?c.name:(e.cname||'—'),color:c?c.color:'#94a3b8'};}
    });
    var rank=Object.keys(cnt).map(function(x){return {k:x,n:cnt[x]};}).sort(function(a,b){return b.n-a.n;}).slice(0,3);

    h+='<div class="stk-grid3">'+
      '<div class="stk-stat"><b>🔥 '+cur+'</b><span>يوم متتالي</span></div>'+
      '<div class="stk-stat"><b>🏅 '+best+'</b><span>أطول سلسلة</span></div>'+
      '<div class="stk-stat"><b>'+weekDays+'<small style="font-size:11px">/7</small></b><span>أيام ذاكرت فيها الأسبوع ده</span></div></div>';
    h+='<div class="stk-st-hint">'+(cur===0?'💡 ابدأ سلسلة جديدة النهاردة بعلامة على أي جزء':(doneToday?'✅ ذاكرت النهاردة — كمّل بكرة عشان السلسلة تكبر':'⏳ ذاكر النهاردة عشان متقطعش سلسلة الـ'+cur+' يوم'))+'</div>';
    h+='<div class="stk-st-t">📅 نشاطك آخر 7 أيام <small>('+tot+' جزء)</small></div><div class="stk-wk">';
    wk.forEach(function(w,j){
      var t=w.st+w.so,isT=(j===6);
      h+='<div class="col"><span class="v">'+(t||'')+'</span><div class="bars" style="height:'+(t?Math.max(6,Math.round(t/mx*84)):3)+'px">'+
        (w.st?'<i class="s1" style="flex:'+w.st+'"></i>':'')+(w.so?'<i class="s2" style="flex:'+w.so+'"></i>':'')+'</div>'+
        '<span class="d'+(isT?' today':'')+'">'+(isT?'النهاردة':wdShort(w.idx))+'</span></div>';
    });
    h+='</div><div class="stk-legend-bar"><span><i class="stk-lgd" style="background:#2563eb"></i>ذاكرت</span><span><i class="stk-lgd" style="background:#16a34a"></i>حليت أسئلة</span></div>';
    if(rank.length){
      h+='<div class="stk-st-t">🏆 أكتر مادة بتذاكرها</div>';
      var top=rank[0].n,medals=['🥇 ','🥈 ','🥉 '];
      rank.forEach(function(r,j){
        var m=meta[r.k];
        h+='<div class="stk-top'+(j===0?' first':'')+'" style="--c:'+m.color+'"><span class="nm"><i class="stk-dot"></i><span>'+medals[j]+esc(m.name)+'</span></span>'+
          '<span class="bw"><div class="stk-bar"><i class="b" style="width:'+pct(r.n,top)+'%;background:'+m.color+'"></i></div></span><span class="tx">'+r.n+' مرة</span></div>';
      });
    }
    h+='<div class="stk-foot">الأرقام محسوبة من «السجل» تحت — لو مسحت السجل الإحصائيات هترجع للصفر.</div></div>';
    el.innerHTML=h;
  }

  /* ---------- link a course to an exam date  ->  daily study plan ---------- */
  var EX_KEY='aou_exam_countdowns_v1';
  var EXT={exam:'📝',tma:'📋',quiz:'❓',midterm:'🎯',final:'🏁',other:'📌'};
  function exList(){
    var raw=null;
    try{raw=(typeof safeLSGet==='function')?safeLSGet(EX_KEY):localStorage.getItem(EX_KEY);}catch(e){}
    try{var a=raw?JSON.parse(raw):[];return Array.isArray(a)?a.filter(function(x){return x&&x.date&&x.id!=null;}):[];}catch(e){return [];}
  }
  function autoExam(c){
    if(c.examId||typeof window.examNameMatch!=='function')return null;
    var now=Date.now(),best=null,bt=Infinity;
    exList().forEach(function(x){var t=new Date(x.date).getTime();if(isNaN(t)||t<=now)return;if(window.examNameMatch(c.name,x.name)&&t<bt){best=x;bt=t;}});
    return best;
  }
  window.stkCourseFor=function(ex){
    var c=null,i,cs=S.courses,m=window.examNameMatch;
    for(i=0;i<cs.length;i++){if(cs[i].examId&&String(cs[i].examId)===String(ex.id)){c=cs[i];break;}}
    if(!c&&typeof m==='function'){for(i=0;i<cs.length;i++){if(!cs[i].examId&&m(cs[i].name,ex.name)){c=cs[i];break;}}}
    if(!c)return null;
    if(!c.examId){var ae=autoExam(c);if(!ae||String(ae.id)!==String(ex.id))return null;}
    var x=stats(c);return {name:c.name,unit:c.unit,total:x.n,left:x.n-x.st};
  };
  function exFind(id){var l=exList();for(var i=0;i<l.length;i++){if(String(l[i].id)===String(id))return l[i];}return null;}
  function daysTxt(d){return d===1?'يوم واحد (بكرة)':(d===2?'يومين':(d<=10?d+' أيام':d+' يوم'));}
  function paceTxt(left,days,unit){
    var r=left/days;
    if(r<0.75){var ev=Math.ceil(days/left);return 'يعني '+unit+' كل '+(ev===2?'يومين':ev+' أيام')+' تقريباً';}
    var h=Math.round(r*2)/2,w=Math.floor(h),half=(h-w)>0;
    var t=w===0?('نص '+unit):((w===1?unit:(w+' '+unit))+(half?' ونص':''));
    return 'يعني حوالي '+t+' في اليوم';
  }
  function planInfo(c){
    var auto=false,ex=null;
    if(c.examId){ex=exFind(c.examId);}else{ex=autoExam(c);auto=!!ex;}
    if(!c.examId&&!ex)return null;
    if(!ex)return {cls:'gone',text:'🔗 الامتحان المربوط بالمادة دي اتمسح — اربطها بميعاد تاني من ⚙️ تعديل أو ضيفه من «قواعد الامتحانات».',t:Infinity};
    var t=new Date(ex.date).getTime();
    if(isNaN(t))return null;
    var nm='«'+esc(ex.name)+'»'+(auto?' <small style="font-weight:600">(مربوط تلقائي بالاسم)</small>':''),u=esc(c.unit);
    if(t<=Date.now())return {cls:'gone',text:'⏱️ ميعاد '+nm+' عدّى — اربط المادة بميعاد جديد من ⚙️ تعديل.',t:Infinity};
    var d0=new Date(t);d0.setHours(0,0,0,0);var t0=new Date();t0.setHours(0,0,0,0);
    var days=Math.round((d0-t0)/DAY),x=stats(c),ls=x.n-x.st,lv=x.n-x.so,txt,cls='';
    if(days<=0){
      txt='🍀 '+nm+' النهاردة! '+(ls?'لسه '+ls+' '+u+' ما اتذاكرتش — ركّز على المهم.':'خلّصت مذاكرة كل الأجزاء 💪');
      cls=ls?'hot':'done';
    }else if(ls===0){
      txt='🎉 خلّصت مذاكرة كل الأجزاء قبل '+nm+' بـ'+daysTxt(days)+'. '+(lv?'باقي '+lv+' '+u+' لحل الأسئلة — '+paceTxt(lv,days,u)+'.':'وحليت كل الأسئلة كمان ✅');
      cls='done';
    }else{
      txt='📅 '+nm+' بعد '+daysTxt(days)+' — باقي <b>'+ls+' '+u+'</b> للمذاكرة، '+paceTxt(ls,days,u)+'.';
      if(days<=3||ls/days>=3)cls='hot';
    }
    return {cls:cls,text:txt,t:t};
  }
  function planLineHTML(c){
    if(!c.examId&&!autoExam(c))return exList().length?'<div class="stk-plan-line gone">🔗 <button type="button" class="stk-btn ghost sm" onclick="stkGear(\''+c.id+'\')">اربط المادة بميعاد امتحانها</button> وهتعرف تذاكر كام في اليوم</div>':'';
    var p=planInfo(c);
    return p?'<div class="stk-plan-line '+p.cls+'">'+p.text+'</div>':'';
  }
  function renderPlan(){
    var el=$('stk-plan');if(!el)return;
    var rows=[];
    S.courses.forEach(function(c){var p=planInfo(c);if(p)rows.push({c:c,p:p});});
    var head='<div class="card"><div class="card-title"><span class="ci">🎯</span> خطة المذاكرة حسب مواعيد الامتحانات</div>';
    if(!rows.length){
      el.innerHTML=(S.courses.length&&exList().length)?head+'<div class="stk-empty">اربط أي مادة بميعاد امتحانها (⚙️ تعديل على المادة ← 📅 ميعاد الامتحان) وهتطلعلك هنا خطة: باقي كام يوم وكام جزء وتذاكر كام في اليوم.</div></div>':'';
      return;
    }
    rows.sort(function(a,b){return a.p.t-b.p.t;});
    el.innerHTML=head+rows.map(function(r){
      return '<div class="stk-plan-line '+r.p.cls+'" style="--c:'+r.c.color+'"><b><i class="stk-dot"></i> '+esc(r.c.name)+'</b><br>'+r.p.text+'</div>';
    }).join('')+'</div>';
  }
  function examLinkHTML(c){
    var id=c.examId,now=Date.now();
    var opts=exList().filter(function(x){var t=new Date(x.date).getTime();return String(x.id)===String(id)||(!isNaN(t)&&t>now-DAY);})
      .sort(function(a,b){return new Date(a.date)-new Date(b.date);});
    var h='<div class="row" style="flex-direction:column;align-items:stretch;gap:6px"><span>📅 ميعاد الامتحان (عشان تطلع خطة المذاكرة اليومية):</span>';
    if(!opts.length&&!id){
      h+='<span style="font-weight:600">مفيش امتحانات مضافة لسه — ضيف الامتحان من «قواعد الامتحانات» وارجع اربطه هنا.</span>'+
        '<span><button type="button" class="stk-btn ghost sm" onclick="show(\'exams\')">📋 افتح قواعد الامتحانات</button></span>';
    }else{
      h+='<select class="stk-in" onchange="stkLinkExam(\''+c.id+'\',this.value)"><option value="">'+(id?'— مش مربوطة —':(autoExam(c)?'— تلقائي بالاسم: '+esc(autoExam(c).name):'— مش مربوطة —'))+'</option>'+
        opts.map(function(x){return '<option value="'+esc(x.id)+'"'+(String(x.id)===String(id)?' selected':'')+'>'+(EXT[x.type]||'📝')+' '+esc(x.name)+' — '+fmtShort(new Date(x.date).getTime())+'</option>';}).join('')+'</select>';
    }
    return h+'</div>';
  }
  window.stkLinkExam=function(id,val){
    var c=find(id);if(!c)return;
    c.examId=String(val||'').replace(/[^0-9]/g,'');
    commit();renderCourse(id);renderPlan();
  };

  /* ---------- init ---------- */
  function init(){
    if(!$('sec-tracker'))return;
    try{if(typeof TITLES==='object')TITLES.tracker='متابعة المذاكرة';if(typeof TITLES_EN==='object')TITLES_EN.tracker='Study Tracker';}catch(e){}
    load();renderAll();fillPicker();
    if(!storageWorks()){var w=$('stk-storage-warn');if(w)w.innerHTML='<div class="stk-alert" style="border-color:#dc2626"><div class="t">⚠️ المتصفح ده مش بيحفظ البيانات</div>ممكن تكون في وضع خاص (Incognito) أو متصفح داخل تطبيق (واتساب/ماسنجر). اللي هتكتبه هيختفي لما تقفل الصفحة. افتح الموقع من Chrome أو Safari العادي عشان بياناتك تتحفظ.</div>';}
    var origShow=window.show;
    if(typeof origShow==='function'){window.show=function(){var r=origShow.apply(this,arguments);try{updateGlobal();}catch(e){}try{if(arguments[0]==='tracker'){renderPlan();renderCourses();}}catch(e){}return r;};}
    setInterval(function(){try{renderReview();renderStats();renderPlan();}catch(e){}},600000);
    var nm=$('stk-name');
    if(nm)nm.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();window.stkAddCourse();}});
    var nt=$('stk-note-text');
    if(nt)nt.addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();window.stkAddNote();}});
    document.addEventListener('visibilitychange',function(){
      if(!document.hidden){renderReview();renderStats();renderPlan();if(!UI.edit)renderCourses();}
    });
  }
  init();
})();

// ---

(function(){
  var KEY='aou_bookmarks';
  var list=[];
  function load(){ try{ var r=safeLSGet(KEY); list=r?JSON.parse(r):[]; if(!Array.isArray(list)) list=[]; }catch(e){ list=[]; } }
  function save(){ safeLSSet(KEY,JSON.stringify(list)); }
  function has(k){ return list.some(function(b){return b.k===k;}); }
  function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function secOf(el){ var s=el.closest('.section'); return s?s.id.replace(/^sec-/,''):''; }
  function secTitle(id){ return (typeof TITLES!=='undefined'&&TITLES[id])||id; }
  function cleanText(el){
    var c=el.cloneNode(true);
    c.querySelectorAll('.acc-arrow,.bm-star').forEach(function(x){x.remove();});
    return (c.textContent||'').replace(/\s+/g,' ').trim();
  }
  function headerOf(card){
    for(var i=0;i<card.children.length;i++){
      var c=card.children[i];
      if(c.classList.contains('card-title')||c.classList.contains('cc-btn')||c.classList.contains('acc-btn')) return c;
    }
    return null;
  }
  function norm(s){ return s.replace(/\s+/g,' ').toLowerCase(); }

  // ---- toggle ----
  function toggle(k,title,sec,kind){
    var i=list.findIndex(function(b){return b.k===k;});
    if(i>-1) list.splice(i,1); else list.push({k:k,t:title,s:sec,kind:kind});
    save(); refresh();
  }

  // ---- cards ----
  function decorate(){
    var seen={};
    document.querySelectorAll('.section .card').forEach(function(card){
      if(card.closest('#pdf-print-area')) return;
      var h=headerOf(card); if(!h) return;
      var title=cleanText(h); if(!title) return;
      var sec=secOf(card); if(!sec) return;
      var base=sec+'|'+norm(title); seen[base]=(seen[base]||0)+1;
      var k=base+'|'+seen[base];
      if(card.getAttribute('data-bm')===k) return;
      var old=card.querySelector(':scope > .bm-star,:scope > .card-title > .bm-star');
      if(old) old.remove();
      var b=document.createElement('button');
      b.type='button'; b.className='bm-star'; b.setAttribute('data-k',k);
      b.setAttribute('title','إضافة للمفضلة / Bookmark'); b.setAttribute('aria-label','المفضلة');
      b.addEventListener('click',function(e){ e.stopPropagation(); e.preventDefault(); toggle(k,title,sec,'card'); });
      if(h.classList.contains('card-title')){ b.classList.add('bm-inline'); h.appendChild(b); }
      else {
        b.classList.add('bm-abs'); card.classList.add('bm-rel'); card.insertBefore(b,card.firstChild);
        place(b,h);
        if(window.ResizeObserver){ new ResizeObserver(function(){ place(b,h); }).observe(h); }
      }
      card.setAttribute('data-bm',k);
      b.classList.toggle('on',has(k));
    });
  }
  function place(b,h){
    if(!h.offsetHeight) return;
    b.style.top=(h.offsetTop+Math.max(0,(h.offsetHeight-26)/2))+'px';
  }

  // ---- section star in topbar ----
  var secBtn=null;
  function curSec(){ var a=document.querySelector('.section.active'); return a?a.id.replace(/^sec-/,''):'home'; }
  function ensureSecBtn(){
    if(secBtn) return;
    var t=document.getElementById('page-title'); if(!t) return;
    secBtn=document.createElement('button'); secBtn.type='button'; secBtn.className='bm-star bm-top';
    secBtn.setAttribute('title','إضافة السكشن للمفضلة / Bookmark page'); secBtn.setAttribute('aria-label','مفضلة السكشن');
    secBtn.addEventListener('click',function(){
      var id=curSec(); if(id==='home') return;
      toggle('sec|'+id,secTitle(id),id,'sec');
    });
    t.insertAdjacentElement('afterend',secBtn);
  }
  function syncSecBtn(){
    ensureSecBtn(); if(!secBtn) return;
    var id=curSec();
    secBtn.style.display=(id==='home')?'none':'';
    secBtn.classList.toggle('on',has('sec|'+id));
  }

  // ---- home list ----
  var box=null;
  function ensureBox(){
    if(box&&box.isConnected) return;
    var home=document.getElementById('sec-home'); if(!home) return;
    box=document.createElement('div'); box.className='bm-box'; box.id='bm-box';
    var first=home.firstElementChild;
    if(first) home.insertBefore(box,first); else home.appendChild(box);
    box.addEventListener('click',function(e){
      var del=e.target.closest('.bm-del'); var go=e.target.closest('.bm-go');
      if(del){ var k=del.getAttribute('data-k'); var i=list.findIndex(function(b){return b.k===k;}); if(i>-1){ list.splice(i,1); save(); refresh(); } }
      else if(go){ jump(go.getAttribute('data-k')); }
    });
  }
  function renderBox(){
    ensureBox(); if(!box) return;
    var h='<h3>⭐ <span>المفضلة</span></h3>';
    if(!list.length){
      h+='<div class="bm-empty">دوس على ☆ جنب أي كارت (أو جنب اسم الصفحة فوق) عشان تضيفه هنا وترجعله بضغطة واحدة. بتتحفظ في المتصفح عندك بس.</div>';
    } else {
      h+='<div class="bm-list">'+list.map(function(b){
        var sub=b.kind==='card'?'<small>'+esc(secTitle(b.s))+'</small>':'';
        return '<span class="bm-item"><button type="button" class="bm-go" data-k="'+esc(b.k)+'" title="'+esc(b.t)+'">'+(b.kind==='sec'?'📄 ':'')+esc(b.t)+sub+'</button><button type="button" class="bm-del" data-k="'+esc(b.k)+'" title="حذف من المفضلة" aria-label="حذف">×</button></span>';
      }).join('')+'</div>';
    }
    box.innerHTML=h;
  }

  // ---- jump ----
  function reveal(el){
    var p=el.parentElement;
    while(p){
      if(p.classList&&p.classList.contains('cc-body')&&!p.classList.contains('open')&&p.previousElementSibling&&typeof toggleCardCollapse==='function') toggleCardCollapse(p.previousElementSibling);
      if(p.classList&&p.classList.contains('acc-body')&&!p.classList.contains('open')&&p.previousElementSibling&&typeof toggleAcc==='function') toggleAcc(p.previousElementSibling);
      p=p.parentElement;
    }
  }
  function jump(k){
    var b=list.find(function(x){return x.k===k;}); if(!b) return;
    if(typeof show==='function') show(b.s);
    if(b.kind==='sec') return;
    setTimeout(function(){
      var card=null;
      document.querySelectorAll('#sec-'+b.s+' .card[data-bm]').forEach(function(c){ if(c.getAttribute('data-bm')===k) card=c; });
      if(!card) return;
      reveal(card);
      var cc=card.querySelector(':scope > .cc-btn');
      if(cc&&cc.nextElementSibling&&cc.nextElementSibling.classList.contains('cc-body')&&!cc.nextElementSibling.classList.contains('open')) toggleCardCollapse(cc);
      setTimeout(function(){
        card.scrollIntoView({behavior:'smooth',block:'center'});
        card.classList.add('site-search-flash');
        setTimeout(function(){ card.classList.remove('site-search-flash'); },1800);
      },60);
    },90);
  }

  function refresh(){
    document.querySelectorAll('.bm-star[data-k]').forEach(function(b){ b.classList.toggle('on',has(b.getAttribute('data-k'))); });
    syncSecBtn(); renderBox();
  }

  // ---- hook show() so the topbar star follows the active page ----
  if(typeof window.show==='function'){
    var _show=window.show;
    window.show=function(id){ var r=_show.apply(this,arguments); try{ syncSecBtn(); }catch(e){} return r; };
  }

  // ---- watch for cards rendered later by other scripts ----
  var t=null;
  function schedule(){ clearTimeout(t); t=setTimeout(function(){ decorate(); },300); }
  function init(){
    load(); decorate(); refresh();
    if(window.MutationObserver){
      new MutationObserver(function(muts){
        for(var i=0;i<muts.length;i++){
          var m=muts[i]; if(m.target&&m.target.closest&&m.target.closest('#bm-box')) continue;
          for(var j=0;j<m.addedNodes.length;j++){ var n=m.addedNodes[j]; if(n.nodeType===1&&!n.classList.contains('bm-star')&&(n.matches('.card')||n.querySelector('.card'))){ schedule(); return; } }
        }
      }).observe(document.body,{childList:true,subtree:true});
    }
    window.addEventListener('load',function(){ decorate(); refresh(); });
    window.addEventListener('storage',function(e){ if(e.key===KEY){ load(); refresh(); } });
  }
  init();
})();

// ---

(function(){
  var KEY='aou_sidebar_hidden_v1', MQ=window.matchMedia('(min-width:901px)');
  var body=document.body;
  var gearPath='M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z';

  function sb(){return document.getElementById('sidebar');}
  function ov(){return document.getElementById('sidebar-overlay');}
  function btn(){return document.getElementById('menu-toggle');}
  function lsGet(){try{return localStorage.getItem(KEY)==='1';}catch(e){return false;}}
  function lsSet(v){try{localStorage.setItem(KEY,v?'1':'0');}catch(e){}}

  /* حالة القائمة الحالية (مفتوحة/مخفية) حسب نوع الشاشة */
  function isShown(){
    return MQ.matches ? !body.classList.contains('sb-hidden') : sb().classList.contains('open');
  }
  function sync(){
    var shown=isShown(), b=btn();
    if(b){
      b.setAttribute('aria-expanded',shown?'true':'false');
      b.setAttribute('title',shown?'إخفاء القائمة':'إظهار القائمة');
      b.setAttribute('aria-label',shown?'إخفاء القائمة الجانبية':'إظهار القائمة الجانبية');
    }
    body.classList.toggle('sb-open',!MQ.matches && sb().classList.contains('open'));
  }
  function setOpenMobile(open){
    sb().classList.toggle('open',open);
    ov().classList.toggle('show',open);
    sync();
  }

  /* بنستبدل toggleSidebar الأصلية — كل الأزرار القديمة (المزيد / الـ overlay) هتشتغل بيها */
  window.toggleSidebar=function(){
    if(MQ.matches){
      var hide=!body.classList.contains('sb-hidden');
      body.classList.toggle('sb-hidden',hide);
      lsSet(hide);
      sync();
    } else {
      setOpenMobile(!sb().classList.contains('open'));
    }
  };

  /* أيقونة السيتينج بدل الهامبرجر */
  function init(){
    var b=btn();
    if(b) b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="'+gearPath+'"/></svg>';
    if(MQ.matches && lsGet()) body.classList.add('sb-hidden');
    sync();
  }

  /* لما يتغير مقاس الشاشة (لف الموبايل مثلاً) */
  function onChange(){
    if(MQ.matches){
      setOpenMobile(false);
      body.classList.toggle('sb-hidden',lsGet());
    } else {
      body.classList.remove('sb-hidden');
    }
    sync();
  }
  if(MQ.addEventListener) MQ.addEventListener('change',onChange); else if(MQ.addListener) MQ.addListener(onChange);

  /* قفل الـ drawer بزرار Esc، وبعد ما تختار صفحة (الأصلي بيقفلها لوحده) */
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape' && !MQ.matches && sb().classList.contains('open')) setOpenMobile(false);
  });
  /* بعد أي تنقل، حدّث حالة الزرار (show() الأصلية بتقفل الـ drawer) */
  var _show=window.show;
  if(typeof _show==='function'){
    window.show=function(){ var r=_show.apply(this,arguments); try{sync();}catch(e){} return r; };
  }
  /* سحب الـ drawer لليمين لقفله (موبايل) */
  var sx=null;
  document.addEventListener('touchstart',function(e){
    if(!MQ.matches && sb().classList.contains('open') && sb().contains(e.target)) sx=e.touches[0].clientX; else sx=null;
  },{passive:true});
  document.addEventListener('touchend',function(e){
    if(sx===null) return;
    var dx=e.changedTouches[0].clientX-sx; sx=null;
    if(dx>70) setOpenMobile(false);
  },{passive:true});

  init();
})();

// ---

/* ===== CV: Canva-like text editing (font, size, colour, italic, underline, align, add/move line) ===== */
(function(){
  var saved=null;
  function inPrev(r){var p=cvPrev();return p&&r&&p.contains(r.commonAncestorContainer);}
  document.addEventListener('selectionchange',function(){
    var s=window.getSelection();if(!s||!s.rangeCount)return;var r=s.getRangeAt(0);
    if(inPrev(r)){saved=r.cloneRange();cvSyncFmtUI();}
  });
  window.cvSyncFmtUI=function(){
    try{
      var s=window.getSelection();if(!s||!s.rangeCount||!inPrev(s.getRangeAt(0)))return;
      var n=s.anchorNode;n=n&&n.nodeType===1?n:n&&n.parentElement;
      var sz=document.getElementById('cv-fe-size');
      if(n&&sz&&document.activeElement!==sz){sz.value=(Math.round(parseFloat(getComputedStyle(n).fontSize)*2)/2)||'';}
      [['cv-fe-b','bold'],['cv-fe-i','italic'],['cv-fe-u','underline'],['cv-fe-s','strikeThrough']].forEach(function(a){
        var b=document.getElementById(a[0]);if(b)b.classList.toggle('ceb-act',!!document.queryCommandState(a[1]));});
    }catch(e){}
  };
  function restore(){
    var p=cvPrev();if(!p)return false;
    if(p.getAttribute('contenteditable')!=='true'){cvEditHint('التعديل مقفول — دوس "التعديل: شغّال" الأول.');return false;}
    var s=window.getSelection();
    if(!(s.rangeCount&&inPrev(s.getRangeAt(0)))){
      if(!saved){cvEditHint('حدّد الكلمة أو الجملة جوّا السيرة الأول.');return false;}
      p.focus({preventScroll:true});s.removeAllRanges();s.addRange(saved);
    }
    return true;
  }
  function needSel(){
    if(!restore())return false;
    var s=window.getSelection();
    if(!s.rangeCount||s.isCollapsed){cvEditHint('حدّد الكلمة أو الجملة الأول (بالماوس أو بإصبعك).');return false;}
    return true;
  }
  window.cvFmt=function(cmd){
    if(!needSel())return;
    document.execCommand('styleWithCSS',false,false);document.execCommand(cmd);
    var s=window.getSelection();if(s.rangeCount)saved=s.getRangeAt(0).cloneRange();
    cvEditSync();cvSyncFmtUI();
  };
  window.cvSetFont=function(f){
    if(!f||!needSel())return;
    document.execCommand('styleWithCSS',false,true);document.execCommand('fontName',false,f);
    cvEditSync();
  };
  window.cvSetSize=function(v){
    v=parseFloat(v);if(!(v>=6&&v<=48)){cvEditHint('الحجم لازم يكون بين 6 و 48.');return;}
    if(!needSel())return;
    document.execCommand('styleWithCSS',false,false);document.execCommand('fontSize',false,'7');
    var made=[];
    cvPrev().querySelectorAll('font[size="7"]').forEach(function(f){
      var sp=document.createElement('span');sp.style.fontSize=v+'px';
      while(f.firstChild)sp.appendChild(f.firstChild);
      sp.querySelectorAll('[style*="font-size"]').forEach(function(x){x.style.removeProperty('font-size');});
      f.replaceWith(sp);
      made.push(sp);
    });
    if(made.length){var r=document.createRange();r.setStartBefore(made[0]);r.setEndAfter(made[made.length-1]);var sl=window.getSelection();sl.removeAllRanges();sl.addRange(r);saved=r.cloneRange();}
    cvEditSync();
  };
  window.cvSizeStep=function(d){
    var sz=document.getElementById('cv-fe-size');var cur=parseFloat(sz&&sz.value);
    if(!cur){var s=window.getSelection();var n=s&&s.anchorNode;n=n&&n.nodeType===1?n:n&&n.parentElement;cur=n?parseFloat(getComputedStyle(n).fontSize):11;}
    var nv=Math.max(6,Math.min(48,(cur||11)+d));if(sz)sz.value=nv;cvSetSize(nv);
  };
  window.cvSetColor=function(c){if(!needSel())return;document.execCommand('styleWithCSS',false,true);document.execCommand('foreColor',false,c);cvEditSync();};
  window.cvSetHilite=function(c){if(!needSel())return;document.execCommand('styleWithCSS',false,true);document.execCommand('hiliteColor',false,c);cvEditSync();};
  window.cvTxtAlign=function(cmd){if(!restore())return;document.execCommand('styleWithCSS',false,true);document.execCommand(cmd);cvEditSync();};
  window.cvBullets=function(){if(!restore())return;document.execCommand('insertUnorderedList');cvEditSync();};
  window.cvClearFmt=function(){if(!needSel())return;document.execCommand('removeFormat');cvEditSync();};
  var LINE='li,.cv-c-text,.cv-c-sub,.cv-summary-text,.cv-c-row,.cv-edu-row,.cv-proj-title-row,p';
  function curLine(){
    var s=window.getSelection();var n=s&&s.rangeCount&&inPrev(s.getRangeAt(0))?s.anchorNode:(saved?saved.commonAncestorContainer:null);
    n=n&&n.nodeType===1?n:n&&n.parentElement;var el=n&&n.closest(LINE);
    return el&&cvPrev().contains(el)&&!el.classList.contains('cv-page')?el:null;
  }
  window.cvAddLine=function(){
    if(!restore())return;var el=curLine();
    if(!el){cvEditHint('دوس جوّا السطر اللي عايز تضيف بعده سطر جديد.');return;}
    var nu=el.cloneNode(false);nu.textContent='نص جديد';
    el.parentNode.insertBefore(nu,el.nextSibling);
    var r=document.createRange();r.selectNodeContents(nu);var s=window.getSelection();s.removeAllRanges();s.addRange(r);
    cvEditSync();
  };
  window.cvMoveLine=function(d){
    if(!restore())return;var el=curLine();
    if(!el){cvEditHint('دوس جوّا السطر اللي عايز تحرّكه الأول.');return;}
    var sib=d<0?el.previousElementSibling:el.nextElementSibling;
    if(!sib){cvEditHint('السطر ده في '+(d<0?'أول':'آخر')+' القسم.');return;}
    if(d<0)el.parentNode.insertBefore(el,sib);else el.parentNode.insertBefore(sib,el);
    cvEditSync();
  };
})();

// ---

/* ===== CV fixes: font box stays in sync + remove divider lines without losing hand edits ===== */
(function(){
  var _old=window.cvSyncFmtUI;
  function fam(v){return String(v||'').split(',')[0].replace(/["']/g,'').trim().toLowerCase();}
  window.cvSyncFmtUI=function(){
    try{_old&&_old();}catch(e){}
    try{
      var sel=document.getElementById('cv-fe-font'),s=window.getSelection();
      if(!sel||document.activeElement===sel||!s||!s.rangeCount)return;
      var n=s.anchorNode;n=n&&n.nodeType===1?n:n&&n.parentElement;if(!n||!cvPrev().contains(n))return;
      var f=fam(getComputedStyle(n).fontFamily),idx=0;
      for(var i=1;i<sel.options.length;i++){if(fam(sel.options[i].value)===f){idx=i;break;}}
      sel.selectedIndex=idx;
    }catch(e){}
  };
  window.cvToggleLine=function(){
    var s=window.getSelection(),p=cvPrev();
    if(!s||!s.rangeCount||!p.contains(s.anchorNode)){cvEditHint('دوس جوّا السيرة عند العنوان أو القسم اللي عايز تشيل الخط بتاعه.');return;}
    var n=s.anchorNode;n=n.nodeType===1?n:n.parentElement;
    var H='.cv-c-h,.cv-section-title,.cv-c-head,.cv-header,.cv-t2-banner';
    var el=n.closest('hr')||n.closest(H);
    if(!el||el.classList.contains('cv-page')){var sec=n.closest('.cv-c-sec,.cv-section');el=sec&&sec.querySelector('.cv-c-h,.cv-section-title');}
    if(!el||!p.contains(el)){cvEditHint('مقدرتش ألاقي خط هنا — دوس على عنوان القسم.');return;}
    if(el.tagName==='HR'){el.remove();cvEditSync();return;}
    if(el.dataset.noLine){delete el.dataset.noLine;['border-bottom','border-top'].forEach(function(k){el.style.removeProperty(k);});if(!el.getAttribute('style'))el.removeAttribute('style');}
    else{el.dataset.noLine='1';el.style.setProperty('border-bottom','none','important');el.style.setProperty('border-top','none','important');}
    cvEditSync();
  };
  window.cvToggleAllLines=function(){
    cvSetOpt('Div',cvDiv==='off'?'auto':'off');
    try{cvSyncCtlUI();}catch(e){}
  };
})();
