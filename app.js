import { evaluate7, compareScores, cardToStr } from './evaluator.js';

const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));

// --- Game Config ---
const CFG = {
  players: 4, // 1 humano + 3 bots
  startingStack: 1000,
  sb: 5, bb: 10,
  betFlop: 10, betTurn: 20,
  maxRaises: 3
};

// --- State ---
const state = {
  dealer: 0,
  players: [],
  deck: [],
  board: [],
  pot: 0,
  street: 'idle',
  turn: 0, // index jugador al que le toca
  highestBet: 0,
  raises: 0,
  lastAggressor: -1,
  handOver: false
};

function initPlayers(){
  state.players = [];
  for(let i=0;i<CFG.players;i++){
    state.players.push({
      name: i===0 ? 'MOIRA (YOU)' : `BOT ${i}`,
      stack: CFG.startingStack,
      bet: 0,
      folded: false,
      allin: false,
      cards: [],
      isHuman: i===0
    });
  }
}

// Deck utilities
function freshDeck(){
  state.deck = Array.from({length:52}, (_,i)=>i);
}
function shuffle(a){
  for (let i=a.length-1;i>0;i--){
    const j = (Math.random()* (i+1))|0;
    [a[i],a[j]] = [a[j],a[i]];
  }
  return a;
}
function draw(){ return state.deck.pop(); }

function resetHand(){
  state.board = [];
  state.pot = 0;
  state.street = 'preflop';
  state.highestBet = 0;
  state.raises = 0;
  state.handOver = false;
  state.players.forEach(p=>{
    p.cards=[]; p.bet=0; p.folded=false; p.allin=false;
  });
  freshDeck(); shuffle(state.deck);
  // Deal hole cards
  for (let r=0;r<2;r++){
    for (let i=0;i<state.players.length;i++){
      const idx = (state.dealer+1+i) % state.players.length;
      const p = state.players[idx];
      if (p.stack>0) p.cards.push(draw());
    }
  }
  // Blinds
  const sbIdx = (state.dealer+1)%state.players.length;
  const bbIdx = (state.dealer+2)%state.players.length;
  postBlind(sbIdx, CFG.sb);
  postBlind(bbIdx, CFG.bb);
  state.turn = (bbIdx+1) % state.players.length;
  state.highestBet = CFG.bb;
  state.lastAggressor = bbIdx;
  uiMessage(`Nueva mano. Blinds ${CFG.sb}/${CFG.bb}. Acción a ${state.players[state.turn].name}`);
  render();
  maybeAutoAct();
}

function postBlind(i,amt){
  const p = state.players[i];
  const put = Math.min(amt, p.stack);
  p.stack -= put; p.bet += put; state.pot += put;
  if (p.stack===0){ p.allin = true; }
}

function nextStreet(){
  state.players.forEach(p=>p.bet=0);
  state.highestBet = 0;
  state.raises = 0;
  state.lastAggressor = -1;

  if (state.street==='preflop'){
    // Burn + Flop
    draw(); state.board.push(draw(),draw(),draw());
    state.street='flop';
    uiMessage('FLOP.');
  } else if (state.street==='flop'){
    draw(); state.board.push(draw());
    state.street='turn';
    uiMessage('TURN.');
  } else if (state.street==='turn'){
    draw(); state.board.push(draw());
    state.street='river';
    uiMessage('RIVER.');
  } else if (state.street==='river'){
    state.street='showdown';
    showdown();
    return;
  }
  // Set turn to first active after dealer
  state.turn = (state.dealer+1)%state.players.length;
  advanceToNextActive();
  render();
  maybeAutoAct();
}

function advanceToNextActive(){
  for (let i=0;i<state.players.length;i++){
    const p = state.players[state.turn];
    if (!p.folded && !p.allin && p.stack>=0) return;
    state.turn = (state.turn+1)%state.players.length;
  }
}

function everyoneMatched(){
  return state.players.every(p=> p.folded || p.allin || p.bet===state.highestBet);
}

function livingPlayers(){
  return state.players.filter(p=>!p.folded);
}

function bettingOver(){
  const active = livingPlayers().filter(p=>!p.allin);
  if (active.length<=1) return true;
  return everyoneMatched();
}

function takeAction(idx, action, raiseTo=0){
  if (state.handOver) return;
  const p = state.players[idx];
  if (p.folded || p.allin) return;

  if (action==='fold'){
    p.folded=true;
    uiStatus(`${p.name} foldea.`);
  } else if (action==='check'){
    if (p.bet===state.highestBet){
      uiStatus(`${p.name} check.`);
    } else {
      // treat as call
      const toCall = state.highestBet - p.bet;
      const put = Math.min(toCall, p.stack);
      p.stack -= put; p.bet += put; state.pot += put;
      if (p.stack===0) p.allin=true;
      uiStatus(`${p.name} call ${toCall}.`);
    }
  } else if (action==='raise'){
    const minRaise = streetBetSize();
    if (state.raises>=CFG.maxRaises){
      // cap reached, convert to call
      const toCall = state.highestBet - p.bet;
      const put = Math.min(toCall, p.stack);
      p.stack -= put; p.bet += put; state.pot += put;
      if (p.stack===0) p.allin=true;
      uiStatus(`${p.name} call ${toCall} (cap de subidas alcanzado).`);
    } else {
      const toCall = Math.max(0, state.highestBet - p.bet);
      const add = Math.max(minRaise, raiseTo - state.highestBet);
      let total = toCall + add;
      total = Math.max(total, minRaise); // ensure at least min raise
      const put = Math.min(total, p.stack);
      p.stack -= put; p.bet += put; state.pot += put;
      state.highestBet = Math.max(state.highestBet, p.bet);
      if (p.stack===0) p.allin=true;
      state.raises++;
      state.lastAggressor = idx;
      uiStatus(`${p.name} raise a ${p.bet}.`);
    }
  }

  // Next turn
  state.turn = (state.turn+1)%state.players.length;
  advanceToNextActive();

  if (bettingOver()){
    if (state.street==='river' || livingPlayers().length===1){
      state.street='showdown';
      showdown();
    } else {
      nextStreet();
    }
  }
  render();
  maybeAutoAct();
}

function streetBetSize(){
  return (state.street==='turn' || state.street==='river') ? CFG.betTurn : CFG.betFlop;
}

// --- AI ---
function botAct(idx){
  const p = state.players[idx];
  const needed = state.highestBet - p.bet;
  const myCards = [...p.cards, ...state.board];
  const score = evaluate7(myCards);
  const category = score[0];

  // Simple strength heuristic
  let strength = category; // 0..8
  // small tweak for kickers
  if (category<=1) strength += (score[1]||0)/20;

  // Randomness
  const spice = (Math.random()-0.5)*0.7;
  const willing = strength + spice;

  if (needed>0){
    // facing bet
    if (willing>=2.2 || (state.street==='preflop' && willing>=1.2)){
      // raise sometimes if not capped
      if (state.raises<CFG.maxRaises && Math.random()<0.4){
        takeAction(idx,'raise', state.highestBet + streetBetSize());
      } else {
        takeAction(idx,'check'); // call
      }
    } else if (willing>=0.8){
      takeAction(idx,'check'); // call
    } else {
      takeAction(idx,'fold');
    }
  } else {
    // no bet, consider bet/raise
    if (willing>=2.5 && state.raises<CFG.maxRaises){
      takeAction(idx,'raise', state.highestBet + streetBetSize());
    } else {
      takeAction(idx,'check');
    }
  }
}

function maybeAutoAct(){
  if (state.handOver) return;
  const p = state.players[state.turn];
  if (!p) return;
  if (!p.isHuman){
    setTimeout(()=>botAct(state.turn), 450);
  } else {
    enableControls(true);
    uiStatus('Tu turno.');
  }
}

// --- Showdown & payouts ---
function showdown(){
  // If only one left
  const alive = livingPlayers();
  if (alive.length===1){
    alive[0].stack += state.pot;
    uiMessage(`${alive[0].name} gana el bote sin mostrar (${state.pot}).`);
    state.handOver = true;
    render(true);
    return;
  }

  // Compute best hands
  const results = state.players.map((p,idx)=>{
    if (p.folded) return null;
    const score = evaluate7([...p.cards, ...state.board]);
    return {idx, score};
  }).filter(Boolean);

  // Find max
  results.sort((a,b)=>compareScores(b.score,a.score));
  const best = results[0].score;
  const winners = results.filter(r=>compareScores(r.score,best)===0).map(r=>r.idx);

  const share = Math.floor(state.pot / winners.length);
  winners.forEach(i=> state.players[i].stack += share);

  const names = winners.map(i=>state.players[i].name).join(', ');
  uiMessage(`SHOWDOWN → Ganan: ${names} · +${share} cada uno.`);
  state.handOver = true;
  render(true);
}

// --- UI ---
function render(reveal=false){
  // Board
  const b = $('#board'); b.innerHTML='';
  state.board.forEach((c,i)=> b.appendChild(cardEl(c)));

  // Pot
  $('#pot').textContent = `POT: ${state.pot}`;

  // Dealer
  $('#dealer-btn').style.display = 'block';
  // Players
  const cont = $('#players'); cont.innerHTML='';
  state.players.forEach((p,i)=>{
    const el = document.createElement('div');
    el.className = 'player'+(p.folded?' folded':'');
    const dealerHere = (i===state.dealer) ? ' <span class="badge">D</span>' : '';
    el.innerHTML = `
      <div class="name">${p.name}${dealerHere}</div>
      <div class="hand" id="hand-${i}"></div>
      <div class="stack">Stack: ${p.stack} · Apuesta: ${p.bet}</div>
      <div class="actions">${i===state.turn && !state.handOver ? '<span class="badge">TURNO</span>' : ''}</div>
    `;
    cont.appendChild(el);
    const h = el.querySelector(`#hand-${i}`);
    if (p.cards.length){
      p.cards.forEach((c)=>{
        const faceUp = p.isHuman || reveal || state.handOver;
        h.appendChild(cardEl(c, !faceUp));
      });
    }
  });

  // Controls
  const human = state.players[0];
  const canAct = (!state.handOver && state.turn===0 && !human.folded && !human.allin);
  enableControls(canAct);
}

function cardEl(c, hide=false){
  const el = document.createElement('div');
  el.className = 'card'+(hide?' dim':'');
  el.textContent = hide ? '░░' : cardToStr(c);
  return el;
}

function enableControls(on){
  $('#btn-fold').disabled = !on;
  $('#btn-check').disabled = !on;
  $('#btn-raise').disabled = !on;
  $('#betInput').disabled = !on;
  if (!on) return;
  // check/call label
  const need = Math.max(0, state.highestBet - state.players[0].bet);
  $('#btn-check').textContent = need>0 ? `CALL ${need}` : 'CHECK';
}

function uiMessage(t){
  $('#msg').innerHTML = t;
}
function uiStatus(t){
  $('#status').textContent = t;
}

// --- Buttons ---
$('#btn-new').addEventListener('click', ()=>{
  if (state.players.length===0) initPlayers();
  // Move dealer
  state.dealer = (state.dealer+1) % state.players.length;
  resetHand();
});
$('#btn-fold').addEventListener('click', ()=> takeAction(0,'fold'));
$('#btn-check').addEventListener('click', ()=> takeAction(0,'check'));
$('#btn-raise').addEventListener('click', ()=>{
  const raiseTo = state.highestBet + Math.max(streetBetSize(), parseInt($('#betInput').value||streetBetSize(),10));
  takeAction(0,'raise', raiseTo);
});

// First paint
initPlayers();
render();
