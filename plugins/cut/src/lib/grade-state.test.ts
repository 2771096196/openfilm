import {test} from 'node:test';import assert from 'node:assert/strict';
import {gradeFilter,gradeOf}from'@openfilm/film/page';import{declared,withDeclarations}from'@openfilm/film/page';
import{GRADE_BYPASS_PROP,bypassedGrade,gradeBypassValue,gradeStateOf,readGradeState,withGradeState,withoutGradeState}from'./grade-state.ts';
const grade={sat:.8,all:[.04,.5,.97]},read=(style:string)=>(key:string)=>declared(style,key);
test('filter bypass keeps ID/amount while removing only its rendered grade, and reopening restores the exact filter',()=>{
 const filter=gradeFilter('filters/warm-film',grade,.26),tail='brightness(1.1) url("#source-curves") drop-shadow(1px 2px 3px #000)',style=withDeclarations('clip-path: inset(2%)',{filter:`${filter} ${tail}`});
 const off=withDeclarations(style,withGradeState(read(style),{id:'filters/warm-film',amount:.26,enabled:false},grade));
 assert.equal(declared(off,'filter'),tail);assert.deepEqual(gradeStateOf(read(off)),{id:'filters/warm-film',amount:.26,enabled:false});assert.equal(declared(off,'clip-path'),'inset(2%)');
 const on=withDeclarations(off,withGradeState(read(off),{...gradeStateOf(read(off))!,enabled:true},grade));assert.equal(declared(on,'filter'),`${filter} ${tail}`);assert.equal(declared(on,GRADE_BYPASS_PROP),undefined);assert.deepEqual(gradeOf(declared(on,'filter')),{id:'filters/warm-film',amount:.26});
 const removed=withDeclarations(off,withoutGradeState(read(off)));assert.equal(declared(removed,GRADE_BYPASS_PROP),undefined);assert.equal(declared(removed,'filter'),tail);
});
test('non-rendering bypass and copied parameter payloads strictly reject CSS, URLs and invalid ranges',()=>{
 for(const value of ['filters/warm-film 1.1','filters/warm-film -1','filters/warm-film NaN','url(https://x) 0.2','a; color:red 0.2','../../x 0.3','filters/warm-film 0.2;opacity:0','x'.repeat(200)])assert.equal(bypassedGrade(value),null);
 for(const value of [null,{},[],{id:'a',amount:NaN,enabled:false},{id:'a',amount:.2,enabled:'false'},{id:'a;z',amount:.2,enabled:false}])assert.equal(readGradeState(value),null);
 assert.equal(gradeBypassValue({id:'filters/warm-film',amount:.26,enabled:false}),'filters/warm-film 0.26');assert.equal(gradeBypassValue({id:'filters/warm-film',amount:.26,enabled:true}),null);
 assert.equal(gradeStateOf(key=>key==='filter'?gradeFilter('filters/new',grade,.7):'filters/old 0.2')?.id,'filters/new','active grade wins over stale metadata');
});
