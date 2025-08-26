// Hand evaluator: 7 cards -> strength tuple for comparison
// Category: 8 SF,7 Quads,6 FH,5 Flush,4 Straight,3 Trips,2 TwoPair,1 Pair,0 High
export function evaluate7(cards) {
  // cards: array of ints 0..51 (0=2♣ ... 51=A♠). We'll map rank 2..A -> 2..14
  const ranks = cards.map(r => 2 + (r % 13));
  const suits = cards.map(s => Math.floor(s / 13)); // 0=♣,1=♦,2=♥,3=♠

  // Count by rank
  const rc = new Map();
  for (let r of ranks) rc.set(r, (rc.get(r)||0)+1);
  // Buckets by count
  const byCount = {4:[],3:[],2:[],1:[]};
  for (let [r,c] of rc) byCount[c].push(r);
  for (let k of [4,3,2,1]) byCount[k].sort((a,b)=>b-a);

  // Flush?
  const sc = [0,0,0,0];
  for (let s of suits) sc[s]++;
  let flushSuit = sc.findIndex(n => n>=5);

  // Straight helper with Ace-low
  function bestStraight(vals){
    const uniq = Array.from(new Set(vals)).sort((a,b)=>b-a);
    // Ace-low: treat Ace as 1
    if (uniq.includes(14)) uniq.push(1);
    let run=1, best=-1;
    for (let i=1;i<uniq.length;i++){
      if (uniq[i-1]-1===uniq[i]) { run++; if (run>=5) best = Math.max(best, uniq[i-4]+4); }
      else if (uniq[i-1]!==uniq[i]) run=1;
    }
    return best; // high card of straight, or -1
  }

  // Straight Flush?
  if (flushSuit!==-1){
    const vals = cards.filter(c=>Math.floor(c/13)===flushSuit).map(c=>2+(c%13));
    let hi = bestStraight(vals);
    if (hi!==-1) return [8, hi]; // Straight flush
  }

  // Quads
  if (byCount[4].length){
    const four = byCount[4][0];
    const kickers = [...byCount[1], ...byCount[2], ...byCount[3]].sort((a,b)=>b-a);
    return [7, four, kickers[0]];
  }

  // Full House
  if (byCount[3].length){
    const trips = byCount[3][0];
    const remainingTrip = byCount[3].slice(1);
    const pairs = byCount[2];
    const pairish = remainingTrip.length? remainingTrip : pairs;
    if (pairish.length){
      return [6, trips, pairish[0]];
    }
  }

  // Flush
  if (flushSuit!==-1){
    const vals = cards.filter(c=>Math.floor(c/13)===flushSuit).map(c=>2+(c%13)).sort((a,b)=>b-a).slice(0,5);
    return [5, ...vals];
  }

  // Straight
  {
    let hi = bestStraight(ranks);
    if (hi!==-1) return [4, hi];
  }

  // Trips
  if (byCount[3].length){
    const t = byCount[3][0];
    const kickers = [...byCount[1], ...byCount[2]].sort((a,b)=>b-a).slice(0,2);
    return [3, t, ...kickers];
  }

  // Two pair
  if (byCount[2].length>=2){
    const [p1,p2] = byCount[2].slice(0,2);
    const kicker = Math.max(...byCount[1], ...(byCount[2].slice(2).length?[byCount[2].slice(2)[0]]:[0]));
    return [2, p1, p2, kicker];
  }

  // One pair
  if (byCount[2].length===1){
    const p = byCount[2][0];
    const ks = byCount[1].slice(0,3);
    return [1, p, ...ks];
  }

  // High card
  const highs = Array.from(new Set(ranks)).sort((a,b)=>b-a).slice(0,5);
  return [0, ...highs];
}

export function compareScores(a,b){
  for (let i=0;i<Math.max(a.length,b.length);i++){
    const av = a[i]??-1, bv = b[i]??-1;
    if (av>bv) return 1;
    if (av<bv) return -1;
  }
  return 0;
}

export function cardToStr(c){
  const r = "23456789TJQKA"[c%13];
  const s = ["♣","♦","♥","♠"][Math.floor(c/13)];
  return r+s;
}
