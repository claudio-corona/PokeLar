import assert from 'node:assert/strict';
import {PUZZLE_TYPES,evaluatePuzzleAnswer} from './battle-puzzle-evaluator.ts';

assert.equal(PUZZLE_TYPES.length,12);

// Cipher decode
assert.equal(
  evaluatePuzzleAnswer({
    type:'cipher_decode',
    params:{},
    secret:{phrase:'ARCHIVIO LOCALE'},
    submission:{decodedText:'  archivio locale '},
    round:1,
    stock:null,
    quantity:0,
  }).solved,
  true
);

// Mastermind exact + partial feedback
const mm=evaluatePuzzleAnswer({
  type:'mastermind',
  params:{mastermindSymbols:['A','B','C','D']},
  secret:{solution:['A','B','C','D']},
  submission:{guess:['A','C','B','A']},
  round:1,
  stock:null,
  quantity:0,
});
assert.equal(mm.solved,false);
assert.deepEqual(mm.feedback,{exact:1,partial:2,guess:['A','C','B','A']});

// Flow balancing
assert.equal(
  evaluatePuzzleAnswer({
    type:'flow_balancing',
    params:{
      flowTotalPower:120,
      flowCircuits:[
        {id:'c1',minPower:40,maxPower:55},
        {id:'c2',minPower:25,maxPower:40},
        {id:'c3',minPower:30,maxPower:45},
      ],
    },
    secret:{},
    submission:{allocations:{c1:50,c2:30,c3:40}},
    round:1,
    stock:null,
    quantity:0,
  }).solved,
  true
);

// Timing precision goes to Master review
const timing=evaluatePuzzleAnswer({
  type:'timing_precision',
  params:{timingRequiredHits:3},
  secret:{},
  submission:{hits:3},
  round:1,
  stock:null,
  quantity:0,
});
assert.equal(timing.solved,false);
assert.equal(timing.review,true);

// System repair requires 2 matching stock units
assert.equal(
  evaluatePuzzleAnswer({
    type:'system_repair',
    params:{},
    secret:{},
    submission:{installed:{'slot-fusibile':'12','slot-scheda':'12'}},
    round:1,
    stock:12,
    quantity:2,
  }).solved,
  true
);
