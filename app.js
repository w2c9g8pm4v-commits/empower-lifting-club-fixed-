/* Kev’s Jacked Tracker — v1 (Option B flow)
   - Home: pick split
   - Split detail: manage exercise list + Start workout
   - Workout: log sets (lbs + reps), shows last session + next target suggestion
   - Local-first storage using localStorage
*/

const SPLITS = ["Chest","Back","Legs","Shoulders","Arms"];

const DEFAULT_SETTINGS = {
  units: "lbs",
  repDefaults: { compounds: {min:8,max:10}, accessories:{min:12,max:15}},
  restSeconds: 90,
  weightJumps: { compound: 5, accessory: 5 }, // can be edited later
  showWeekCounter: true,
};

const STORAGE_KEY = "kjt_v1_state";

function nowISO(){ return new Date().toISOString(); }
function uid(prefix="id"){ return prefix + "_" + Math.random().toString(16).slice(2) + "_" + Date.now().toString(16); }

function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) throw new Error("empty");
    const s = JSON.parse(raw);
    // minimal migrations
    s.settings ||= DEFAULT_SETTINGS;
    s.exercises ||= {}; // {split:[exercise]}
    s.workouts ||= []; // list of sessions
    s.bodyweight ||= []; // {dateISO, value}
    s.lastSplit ||= "Chest";
    return s;
  }catch(e){
    return {
      settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
      exercises: Object.fromEntries(SPLITS.map(s=>[s,[]])),
      workouts: [],
      bodyweight: [],
      lastSplit: "Chest",
    };
  }
}
function saveState(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

let state = loadState();

function el(tag, attrs={}, ...children){
  const n = document.createElement(tag);
  for(const [k,v] of Object.entries(attrs||{})){
    if(k==="class") n.className = v;
    else if(k==="html") n.innerHTML = v;
    else if(k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
    else if(v!==undefined && v!==null) n.setAttribute(k, v);
  }
  for(const c of children){
    if(c===null || c===undefined) continue;
    if(typeof c === "string") n.appendChild(document.createTextNode(c));
    else n.appendChild(c);
  }
  return n;
}

function toast(msg){
  const t = el("div",{class:"toast"}, msg);
  document.body.appendChild(t);
  setTimeout(()=>t.remove(), 2000);
}

function setActiveNav(name){
  document.querySelectorAll(".navbtn").forEach(b=>{
    b.classList.toggle("active", b.dataset.nav===name);
  });
}

function getLastSessionForExercise(exId){
  // find most recent workout that includes this exercise
  for(let i=state.workouts.length-1;i>=0;i--){
    const w = state.workouts[i];
    const ex = w.exercises.find(x=>x.exerciseId===exId);
    if(ex) return { workout: w, entry: ex };
  }
  return null;
}

function computeTarget(exercise, todaySets){
  // exercise.repRange {min,max}, exercise.type "compound"/"accessory"
  const rr = exercise.repRange;
  const setsValid = todaySets.filter(s => s && isFinite(s.weight) && isFinite(s.reps) && s.reps>0);
  if(setsValid.length===0) return { kind:"none", text:"Log a set to generate a target." };

  const allAtTop = setsValid.length > 0 && setsValid.every(s => s.reps >= rr.max);
  if(allAtTop){
    const jump = (exercise.type==="compound") ? state.settings.weightJumps.compound : state.settings.weightJumps.accessory;
    return { kind:"weight", text:`Next target: add +${jump} ${state.settings.units} next time.` };
  }else{
    const total = setsValid.reduce((a,s)=>a+s.reps,0);
    return { kind:"reps", text:`Next target: keep weight, beat total reps (${total}) by +1 next time.` };
  }
}

function renderHome(){
  setActiveNav("home");
  const app = document.getElementById("app");
  app.innerHTML = "";

  app.appendChild(el("div",{class:"h1"}, "SELECT YOUR WORKOUT"));

  const grid = el("div",{class:"splitgrid"});
  for(const s of SPLITS){
    const btn = el("button",{class:"splitbtn card btnblock", onClick:()=>navSplit(s)},
      el("div",{},
        el("div",{class:"title"}, s.toUpperCase()),
        el("div",{class:"small"}, `Exercises: ${state.exercises[s].length}`),
      ),
      el("div",{class:"chev"}, "›")
    );
    grid.appendChild(btn);
  }
  app.appendChild(grid);

  const actions = el("div",{class:"card pad", style:"margin-top:14px"});
  actions.appendChild(el("div",{class:"spread"},
    el("div",{},
      el("div",{class:"h2", style:"margin:0"}, "QUICK ACTIONS"),
      el("div",{class:"small"}, "Fast starts. No distractions.")
    ),
    el("span",{class:"pill"}, `Units: ${state.settings.units}`)
  ));

  actions.appendChild(el("div",{class:"divider"}));

  const startBtn = el("button",{class:"primary btnblock", onClick:()=>{
    const split = state.lastSplit || "Chest";
    navSplit(split);
  }}, "▶ START TODAY’S WORKOUT");

  const repeatBtn = el("button",{class:"btnblock", onClick:()=>{
    const last = state.workouts[state.workouts.length-1];
    if(!last){ toast("No workout yet to repeat."); return; }
    navWorkoutFromTemplate(last.split, last.exercises.map(e=>e.exerciseId), true);
  }}, "⟳ REPEAT LAST WORKOUT");

  actions.appendChild(el("div",{class:"btngroup"}, startBtn, repeatBtn));
  app.appendChild(actions);

  // optional bodyweight
  const bwCard = el("div",{class:"card pad", style:"margin-top:14px"});
  bwCard.appendChild(el("div",{class:"spread"},
    el("div",{class:"h2", style:"margin:0"}, "BODYWEIGHT (OPTIONAL)"),
    el("div",{class:"small"}, state.bodyweight.length ? `Last: ${state.bodyweight[state.bodyweight.length-1].value} ${state.settings.units}` : "No entries yet")
  ));
  bwCard.appendChild(el("label",{}, "Bodyweight today"));
  const bw = el("input",{inputmode:"decimal", placeholder:`e.g., 239.0`, class:"smallin"});
  const save = el("button",{class:"good", onClick:()=>{
    const v = parseFloat(bw.value);
    if(!isFinite(v)){ toast("Enter a number."); return; }
    state.bodyweight.push({dateISO: nowISO(), value: +v.toFixed(1)});
    saveState();
    toast("Bodyweight saved.");
    renderHome();
  }}, "Save");
  bwCard.appendChild(el("div",{class:"row"}, bw, save));
  app.appendChild(bwCard);
}

function navSplit(split){
  state.lastSplit = split;
  saveState();
  renderSplit(split);
}

function renderSplit(split){
  setActiveNav("home");
  const app = document.getElementById("app");
  app.innerHTML = "";

  app.appendChild(el("div",{class:"spread"},
    el("div",{},
      el("div",{class:"h1"}, split.toUpperCase()),
      el("div",{class:"small"}, "Manage your exercise list, then start the workout.")
    ),
    el("button",{class:"ghost", onClick:()=>renderHome()}, "← Home")
  ));

  const listCard = el("div",{class:"card pad"});
  listCard.appendChild(el("div",{class:"spread"},
    el("div",{class:"h2", style:"margin:0"}, "EXERCISES"),
    el("span",{class:"pill"}, `${state.exercises[split].length} total`)
  ));

  const exList = el("div",{});
  const exercises = state.exercises[split];

  if(exercises.length===0){
    exList.appendChild(el("div",{class:"small", style:"margin-top:10px"}, "No exercises yet. Add your first one below."));
  } else {
    exercises.forEach((ex, idx)=>{
      const row = el("div",{class:"card pad card2", style:"margin-top:10px"});
      row.appendChild(el("div",{class:"spread"},
        el("div",{},
          el("div",{class:"exTitle"}, ex.name.toUpperCase()),
          el("div",{class:"small"}, `${ex.type} • ${ex.sets} sets • ${ex.repRange.min}-${ex.repRange.max} reps`)
        ),
        el("div",{class:"btngroup"},
          el("button",{onClick:()=>moveExercise(split, idx, -1)}, "↑"),
          el("button",{onClick:()=>moveExercise(split, idx, +1)}, "↓"),
          el("button",{class:"danger", onClick:()=>deleteExercise(split, ex.id)}, "Delete")
        )
      ));
      exList.appendChild(row);
    });
  }

  listCard.appendChild(exList);

  listCard.appendChild(el("div",{class:"divider"}));

  const start = el("button",{class:"primary btnblock", onClick:()=>{
    const ids = state.exercises[split].map(e=>e.id);
    if(ids.length===0){ toast("Add at least 1 exercise first."); return; }
    navWorkoutFromTemplate(split, ids, false);
  }}, "▶ START WORKOUT");
  listCard.appendChild(start);

  app.appendChild(listCard);

  // Add exercise
  const addCard = el("div",{class:"card pad", style:"margin-top:14px"});
  addCard.appendChild(el("div",{class:"h2", style:"margin:0"}, "ADD EXERCISE"));

  const name = el("input",{placeholder:"Exercise name (e.g., Incline DB Press)", class:"smallin"});
  const type = el("select",{});
  type.appendChild(el("option",{value:"compound"},"Compound (8–10)"));
  type.appendChild(el("option",{value:"accessory"},"Accessory (12–15)"));

  const sets = el("input",{inputmode:"numeric", placeholder:"Working sets (e.g., 3)", class:"smallin", value:"3"});

  const rrMin = el("input",{inputmode:"numeric", class:"smallin"});
  const rrMax = el("input",{inputmode:"numeric", class:"smallin"});

  function syncRepDefaults(){
    const t = type.value;
    const rr = (t==="compound") ? state.settings.repDefaults.compounds : state.settings.repDefaults.accessories;
    rrMin.value = rr.min;
    rrMax.value = rr.max;
  }
  type.addEventListener("change", syncRepDefaults);
  syncRepDefaults();

  addCard.appendChild(el("label",{},"Name"));
  addCard.appendChild(name);
  addCard.appendChild(el("label",{},"Type"));
  addCard.appendChild(type);
  addCard.appendChild(el("label",{},"Working sets"));
  addCard.appendChild(sets);

  addCard.appendChild(el("div",{class:"row"},
    el("div",{style:"flex:1"},
      el("label",{},"Rep min"),
      rrMin
    ),
    el("div",{style:"flex:1"},
      el("label",{},"Rep max"),
      rrMax
    )
  ));

  const addBtn = el("button",{class:"good btnblock", onClick:()=>{
    const nm = (name.value||"").trim();
    if(!nm){ toast("Enter a name."); return; }
    const st = parseInt(sets.value,10);
    const mn = parseInt(rrMin.value,10);
    const mx = parseInt(rrMax.value,10);
    if(!isFinite(st) || st<1 || st>10){ toast("Sets must be 1–10."); return; }
    if(!isFinite(mn) || !isFinite(mx) || mn<1 || mx<mn){ toast("Rep range invalid."); return; }

    const ex = { id: uid("ex"), name: nm, type: type.value, sets: st, repRange:{min:mn,max:mx}, notes:"" };
    state.exercises[split].push(ex);
    saveState();
    toast("Exercise added.");
    renderSplit(split);
  }}, "Add Exercise");

  addCard.appendChild(el("div",{style:"margin-top:10px"}, addBtn));
  app.appendChild(addCard);
}

function moveExercise(split, idx, dir){
  const arr = state.exercises[split];
  const j = idx + dir;
  if(j<0 || j>=arr.length) return;
  [arr[idx], arr[j]] = [arr[j], arr[idx]];
  saveState();
  renderSplit(split);
}
function deleteExercise(split, id){
  if(!confirm("Delete this exercise?")) return;
  state.exercises[split] = state.exercises[split].filter(e=>e.id!==id);
  saveState();
  renderSplit(split);
}

function navWorkoutFromTemplate(split, exerciseIds, isRepeat){
  renderWorkout(split, exerciseIds, isRepeat);
}

function renderWorkout(split, exerciseIds, isRepeat){
  setActiveNav("home");
  const app = document.getElementById("app");
  app.innerHTML = "";

  const week = computeWeekNumber();
  app.appendChild(el("div",{class:"spread"},
    el("div",{},
      el("div",{class:"h1"}, `${split.toUpperCase()}${state.settings.showWeekCounter ? ` — WEEK ${week}` : ""}`),
      el("div",{class:"small"}, isRepeat ? "Repeating your last session template." : "Beat last time, even by 1 rep.")
    ),
    el("button",{class:"ghost", onClick:()=>renderSplit(split)}, "← Exercises")
  ));

  // build exercise entries for workout
  const exMap = new Map(state.exercises[split].map(e=>[e.id,e]));
  let workoutEntries = exerciseIds
    .map(id=>exMap.get(id))
    .filter(Boolean)
    .map(ex=>({
      exerciseId: ex.id,
      name: ex.name,
      type: ex.type,
      repRange: ex.repRange,
      sets: Array.from({length: ex.sets}, ()=>({weight: NaN, reps: NaN, done:false})),
      notes: ex.notes || ""
    }));

  // prefill from last session per exercise (weights)
  workoutEntries.forEach(entry=>{
    const last = getLastSessionForExercise(entry.exerciseId);
    if(last){
      const lastSets = last.entry.sets || [];
      for(let i=0;i<entry.sets.length;i++){
        if(lastSets[i]){
          entry.sets[i].weight = lastSets[i].weight;
        }
      }
    }
  });

  const cards = el("div",{});
  workoutEntries.forEach((entry, idx)=>{
    cards.appendChild(renderExerciseCard(entry, split));
  });

  // Bonus exercises area
  const bonusCard = el("div",{class:"card pad", style:"margin-top:14px"});
  bonusCard.appendChild(el("div",{class:"h2", style:"margin:0"}, "BONUS EXERCISE (OPTIONAL)"));
  const bonusBtn = el("button",{class:"btnblock", onClick:()=>{
    const nm = prompt("Bonus exercise name (e.g., Lateral Raise)");
    if(!nm) return;
    const isComp = confirm("Is this a COMPOUND lift?\nOK = compound (8–10) • Cancel = accessory (12–15)");
    const rr = isComp ? state.settings.repDefaults.compounds : state.settings.repDefaults.accessories;
    const st = parseInt(prompt("How many working sets? (e.g., 2 or 3)", "2") || "0", 10);
    if(!isFinite(st) || st<1 || st>10){ toast("Sets must be 1–10."); return; }
    const fakeId = uid("bonus");
    const ex = { id: fakeId, name: nm.trim(), type: isComp ? "compound" : "accessory", sets: st, repRange: rr, notes:"" };
    // Add to this workout only:
    const newEntry = {
      exerciseId: ex.id,
      name: ex.name,
      type: ex.type,
      repRange: ex.repRange,
      sets: Array.from({length: ex.sets}, ()=>({weight: NaN, reps: NaN, done:false})),
      notes: ""
    };
    workoutEntries.push(newEntry);
    // Re-render workout
    renderWorkoutFromCurrent(split, workoutEntries, pumpNotes.value);
  }}, "➕ Add Bonus Exercise");
  bonusCard.appendChild(bonusBtn);

  const pumpNotes = el("textarea",{rows:"3", placeholder:"Pump notes (optional)… e.g., Added 3 sets laterals + rear delts", style:"margin-top:10px"});
  bonusCard.appendChild(pumpNotes);

  const finishBtn = el("button",{class:"primary btnblock", style:"margin-top:10px", onClick:()=>{
    // validate + save session
    const session = {
      id: uid("w"),
      dateISO: nowISO(),
      split,
      exercises: workoutEntries.map(e=>({
        exerciseId: e.exerciseId,
        name: e.name,
        type: e.type,
        repRange: e.repRange,
        sets: e.sets.map(s=>({weight: isFinite(s.weight)? +s.weight : NaN, reps: isFinite(s.reps)? +s.reps : NaN}))
      })),
      pumpNotes: pumpNotes.value || ""
    };
    state.workouts.push(session);
    saveState();
    toast("Workout saved.");
    renderFinish(session);
  }}, "✔ FINISH WORKOUT");

  app.appendChild(cards);
  app.appendChild(bonusCard);
  app.appendChild(el("div",{style:"margin-top:14px"}, finishBtn));

  // store temp current workout in window for rerender
  window.__kjt_current = { split, workoutEntries, pumpNotes };
}

function renderWorkoutFromCurrent(split, workoutEntries, pumpNotesText){
  // re-render preserving current inputs (used after adding bonus)
  setActiveNav("home");
  const app = document.getElementById("app");
  app.innerHTML = "";

  const week = computeWeekNumber();
  app.appendChild(el("div",{class:"spread"},
    el("div",{},
      el("div",{class:"h1"}, `${split.toUpperCase()}${state.settings.showWeekCounter ? ` — WEEK ${week}` : ""}`),
      el("div",{class:"small"}, "Beat last time, even by 1 rep.")
    ),
    el("button",{class:"ghost", onClick:()=>renderSplit(split)}, "← Exercises")
  ));

  const cards = el("div",{});
  workoutEntries.forEach(entry=>{
    cards.appendChild(renderExerciseCard(entry, split));
  });

  const bonusCard = el("div",{class:"card pad", style:"margin-top:14px"});
  bonusCard.appendChild(el("div",{class:"h2", style:"margin:0"}, "BONUS EXERCISE (OPTIONAL)"));
  const bonusBtn = el("button",{class:"btnblock", onClick:()=>{
    const nm = prompt("Bonus exercise name (e.g., Lateral Raise)");
    if(!nm) return;
    const isComp = confirm("Is this a COMPOUND lift?\nOK = compound (8–10) • Cancel = accessory (12–15)");
    const rr = isComp ? state.settings.repDefaults.compounds : state.settings.repDefaults.accessories;
    const st = parseInt(prompt("How many working sets? (e.g., 2 or 3)", "2") || "0", 10);
    if(!isFinite(st) || st<1 || st>10){ toast("Sets must be 1–10."); return; }
    const fakeId = uid("bonus");
    const ex = { id: fakeId, name: nm.trim(), type: isComp ? "compound" : "accessory", sets: st, repRange: rr, notes:"" };
    const newEntry = {
      exerciseId: ex.id,
      name: ex.name,
      type: ex.type,
      repRange: ex.repRange,
      sets: Array.from({length: ex.sets}, ()=>({weight: NaN, reps: NaN, done:false})),
      notes: ""
    };
    workoutEntries.push(newEntry);
    renderWorkoutFromCurrent(split, workoutEntries, pumpNotes.value);
  }}, "➕ Add Bonus Exercise");
  bonusCard.appendChild(bonusBtn);

  const pumpNotes = el("textarea",{rows:"3", placeholder:"Pump notes (optional)…", style:"margin-top:10px"});
  pumpNotes.value = pumpNotesText || "";
  bonusCard.appendChild(pumpNotes);

  const finishBtn = el("button",{class:"primary btnblock", style:"margin-top:10px", onClick:()=>{
    const session = {
      id: uid("w"),
      dateISO: nowISO(),
      split,
      exercises: workoutEntries.map(e=>({
        exerciseId: e.exerciseId,
        name: e.name,
        type: e.type,
        repRange: e.repRange,
        sets: e.sets.map(s=>({weight: isFinite(s.weight)? +s.weight : NaN, reps: isFinite(s.reps)? +s.reps : NaN}))
      })),
      pumpNotes: pumpNotes.value || ""
    };
    state.workouts.push(session);
    saveState();
    toast("Workout saved.");
    renderFinish(session);
  }}, "✔ FINISH WORKOUT");

  app.appendChild(cards);
  app.appendChild(bonusCard);
  app.appendChild(el("div",{style:"margin-top:14px"}, finishBtn));

  window.__kjt_current = { split, workoutEntries, pumpNotes };
}

function renderExerciseCard(entry, split){
  const exCard = el("div",{class:"card exerciseCard", style:"margin-top:12px"});
  const exTitle = el("div",{class:"exTitle"}, entry.name.toUpperCase());
  const pill = el("span",{class:"pill"}, `${entry.repRange.min}-${entry.repRange.max} reps`);
  const pill2 = el("span",{class:"pill"}, entry.type);
  exCard.appendChild(exTitle);
  exCard.appendChild(el("div",{class:"exMeta"}, pill, pill2));

  const last = getLastSessionForExercise(entry.exerciseId);
  if(last){
    const sets = (last.entry.sets||[]).map(s=>{
      if(!isFinite(s.weight) || !isFinite(s.reps)) return null;
      return `${s.weight}×${s.reps}`;
    }).filter(Boolean);
    if(sets.length){
      exCard.appendChild(el("div",{class:"lastLine"}, `Last: ${sets.join(" / ")}`));
    }
  } else {
    exCard.appendChild(el("div",{class:"lastLine"}, "Last: —"));
  }

  // set rows
  entry.sets.forEach((s, i)=>{
    const row = el("div",{class:"setRow"});
    row.appendChild(el("div",{class:"setLbl"}, `SET ${i+1}`));

    const w = el("input",{class:"smallin", inputmode:"decimal", placeholder:"lbs"});
    if(isFinite(s.weight)) w.value = s.weight;
    w.addEventListener("input", ()=>{ s.weight = parseFloat(w.value); updateTargets(exCard, entry); });

    const r = el("input",{class:"smallin", inputmode:"numeric", placeholder:"reps"});
    if(isFinite(s.reps)) r.value = s.reps;
    r.addEventListener("input", ()=>{ s.reps = parseInt(r.value,10); updateTargets(exCard, entry); });

    const ck = el("div",{class:"check"+(s.done?" done":""), onClick:()=>{
      s.done = !s.done;
      ck.classList.toggle("done", s.done);
      ck.textContent = s.done ? "✓" : "";
      // rest timer hint
      if(s.done) maybeStartRestTimer();
    }}, s.done ? "✓" : "");

    row.appendChild(w); row.appendChild(r); row.appendChild(ck);
    exCard.appendChild(row);
  });

  // target line
  const tgt = el("div",{class:"targetLine"}, "");
  exCard.appendChild(tgt);
  updateTargets(exCard, entry);

  // notes button
  const notesRow = el("div",{class:"btngroup", style:"margin-top:12px"});
  const notesBtn = el("button",{onClick:()=>{
    const current = entry.notes || "";
    const next = prompt("Exercise notes (saved with your split exercise for next time):", current);
    if(next===null) return;
    entry.notes = next;
    // persist note to exercise definition if not a bonus exercise
    const base = (state.exercises[split]||[]).find(e=>e.id===entry.exerciseId);
    if(base){
      base.notes = next;
      saveState();
      toast("Notes saved.");
    } else {
      toast("Notes saved for this workout.");
    }
  }}, "📝 Notes");
  const addSetBtn = el("button",{onClick:()=>{
    entry.sets.push({weight: isFinite((entry.sets[entry.sets.length-1] && entry.sets[entry.sets.length-1].weight))? entry.sets[entry.sets.length-1].weight : NaN, reps: NaN, done:false});
    // re-render current workout preserving everything
    const cur = window.__kjt_current;
    if(cur){
      renderWorkoutFromCurrent(cur.split, cur.workoutEntries, cur.pumpNotes.value);
    } else {
      toast("Added set.");
    }
  }}, "➕ Set");
  notesRow.appendChild(notesBtn);
  notesRow.appendChild(addSetBtn);
  exCard.appendChild(notesRow);

  return exCard;
}

let restTimer = null;
function maybeStartRestTimer(){
  // tiny, non-intrusive timer: just a toast countdown
  const secs = state.settings.restSeconds;
  if(!secs || secs<10) return;
  if(restTimer) clearInterval(restTimer);
  let t = secs;
  toast(`Rest: ${t}s`);
  restTimer = setInterval(()=>{
    t -= 1;
    if(t<=0){
      clearInterval(restTimer);
      restTimer = null;
      toast("Rest done.");
    }
  }, 1000);
}

function computeWeekNumber(){
  // simple: week number since first saved workout, starting at 1
  if(state.workouts.length===0) return 1;
  const first = new Date(state.workouts[0].dateISO);
  const now = new Date();
  const diffDays = Math.floor((now-first)/(1000*60*60*24));
  return Math.max(1, Math.floor(diffDays/7)+1);
}

function updateTargets(card, entry){
  const tgt = card.querySelector(".targetLine");
  const exercise = { type: entry.type, repRange: entry.repRange };
  const target = computeTarget(exercise, entry.sets);
  tgt.textContent = target.text;
}

function renderFinish(session){
  setActiveNav("history");
  const app = document.getElementById("app");
  app.innerHTML = "";

  app.appendChild(el("div",{class:"h1"}, "WORKOUT SAVED"));
  app.appendChild(el("div",{class:"card pad"},
    el("div",{class:"spread"},
      el("div",{},
        el("div",{class:"h2", style:"margin:0"}, session.split.toUpperCase()),
        el("div",{class:"small"}, new Date(session.dateISO).toLocaleString())
      ),
      el("span",{class:"pill good"}, "Progress logged")
    ),
    el("div",{class:"divider"}),
    el("div",{class:"small"}, `Exercises: ${session.exercises.length}`),
    session.pumpNotes ? el("div",{class:"small", style:"margin-top:8px"}, `Pump notes: ${session.pumpNotes}`) : el("div",{})
  ));

  const btns = el("div",{class:"btngroup", style:"margin-top:14px"},
    el("button",{class:"primary", onClick:()=>renderHome()}, "Back to Home"),
    el("button",{onClick:()=>renderHistory()}, "View History")
  );
  app.appendChild(btns);

  toast("Nice work. Logged.");
}

function renderHistory(){
  setActiveNav("history");
  const app = document.getElementById("app");
  app.innerHTML = "";

  app.appendChild(el("div",{class:"h1"}, "HISTORY"));

  if(state.workouts.length===0){
    app.appendChild(el("div",{class:"card pad"}, el("div",{class:"small"}, "No workouts saved yet.")));
    return;
  }

  const wrap = el("div",{});
  const recent = [...state.workouts].slice(-20).reverse();
  recent.forEach(w=>{
    const c = el("div",{class:"card pad", style:"margin-top:12px"});
    c.appendChild(el("div",{class:"spread"},
      el("div",{},
        el("div",{class:"exTitle"}, w.split.toUpperCase()),
        el("div",{class:"small"}, new Date(w.dateISO).toLocaleString())
      ),
      el("button",{onClick:()=>renderWorkoutView(w.id)}, "Open")
    ));
    c.appendChild(el("div",{class:"small", style:"margin-top:8px"}, `Exercises: ${w.exercises.length}`));
    wrap.appendChild(c);
  });
  app.appendChild(wrap);
}

function renderWorkoutView(workoutId){
  setActiveNav("history");
  const w = state.workouts.find(x=>x.id===workoutId);
  if(!w){ toast("Not found."); return; }
  const app = document.getElementById("app");
  app.innerHTML = "";

  app.appendChild(el("div",{class:"spread"},
    el("div",{},
      el("div",{class:"h1"}, w.split.toUpperCase()),
      el("div",{class:"small"}, new Date(w.dateISO).toLocaleString())
    ),
    el("button",{class:"ghost", onClick:()=>renderHistory()}, "← Back")
  ));

  w.exercises.forEach(ex=>{
    const c = el("div",{class:"card pad", style:"margin-top:12px"});
    c.appendChild(el("div",{class:"exTitle"}, ex.name.toUpperCase()));
    c.appendChild(el("div",{class:"small"}, `${ex.type} • ${ex.repRange.min}-${ex.repRange.max}`));
    const sets = (ex.sets||[]).map(s=>{
      if(!isFinite(s.weight) || !isFinite(s.reps)) return "—";
      return `${s.weight}×${s.reps}`;
    });
    c.appendChild(el("div",{class:"lastLine", style:"margin-top:8px"}, `Sets: ${sets.join(" / ")}`));
    app.appendChild(c);
  });

  if(w.pumpNotes){
    app.appendChild(el("div",{class:"card pad", style:"margin-top:12px"},
      el("div",{class:"h2", style:"margin:0"}, "PUMP NOTES"),
      el("div",{class:"small", style:"margin-top:8px"}, w.pumpNotes)
    ));
  }
}

function renderSettings(){
  setActiveNav("settings");
  const app = document.getElementById("app");
  app.innerHTML = "";

  app.appendChild(el("div",{class:"h1"}, "SETTINGS"));

  const c = el("div",{class:"card pad"});
  c.appendChild(el("div",{class:"h2", style:"margin:0"}, "DEFAULTS"));

  // rest seconds
  c.appendChild(el("label",{},"Rest timer (seconds)"));
  const rs = el("input",{inputmode:"numeric", class:"smallin", value:String(state.settings.restSeconds)});
  c.appendChild(rs);

  // show week
  const wkWrap = el("div",{class:"row", style:"margin-top:10px"});
  const wk = el("input",{type:"checkbox"});
  wk.checked = !!state.settings.showWeekCounter;
  wkWrap.appendChild(wk);
  wkWrap.appendChild(el("div",{class:"small"},"Show week counter on workout screen"));
  c.appendChild(wkWrap);

  const saveBtn = el("button",{class:"good btnblock", style:"margin-top:12px", onClick:()=>{
    const v = parseInt(rs.value,10);
    if(!isFinite(v) || v<0 || v>600){ toast("Rest seconds must be 0–600."); return; }
    state.settings.restSeconds = v;
    state.settings.showWeekCounter = wk.checked;
    saveState();
    toast("Settings saved.");
  }}, "Save Settings");

  c.appendChild(saveBtn);

  c.appendChild(el("div",{class:"divider"}));
  c.appendChild(el("div",{class:"h2", style:"margin:0"}, "DATA"));

  const exportBtn = el("button",{class:"primary btnblock", onClick:()=>{
    const blob = new Blob([JSON.stringify(state,null,2)], {type:"application/json"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "kevs-jacked-tracker-backup.json";
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Backup exported.");
  }}, "Export Backup");

  const importBtn = el("button",{class:"btnblock", onClick:()=>{
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = "application/json";
    inp.onchange = () => {
      const file = inp.files && inp.files[0];
      if(!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try{
          const next = JSON.parse(reader.result);
          if(!next || typeof next !== "object") throw new Error("bad");
          state = next;
          saveState();
          toast("Backup restored.");
          renderHome();
        }catch(e){
          toast("Could not restore backup.");
        }
      };
      reader.readAsText(file);
    };
    inp.click();
  }}, "Restore Backup");

  const wipeBtn = el("button",{class:"danger btnblock", onClick:()=>{
    if(!confirm("Wipe ALL data on this device? This cannot be undone.")) return;
    localStorage.removeItem(STORAGE_KEY);
    state = loadState();
    saveState();
    toast("Wiped.");
    renderHome();
  }}, "Wipe Local Data");

  c.appendChild(el("div",{class:"btngroup", style:"margin-top:10px"}, exportBtn, importBtn));
  c.appendChild(el("div",{style:"margin-top:10px"}, wipeBtn));
  app.appendChild(c);
}

function route(nav){
  if(nav==="home") renderHome();
  else if(nav==="history") renderHistory();
  else if(nav==="settings") renderSettings();
}

window.addEventListener("DOMContentLoaded", ()=>{
  document.querySelectorAll(".navbtn").forEach(b=>{
    b.addEventListener("click", ()=>route(b.dataset.nav));
  });
  renderHome();
});
