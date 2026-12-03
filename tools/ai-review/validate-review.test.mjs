import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateReview } from './validate-review.mjs';
const valid=()=>({verdict:'PASS',summary:'Static review only',findings:[],unverified:[]});
test('accepts a valid advisory result',()=>assert.equal(validateReview(valid()).verdict,'PASS'));
test('rejects PASS with required findings',()=>assert.throws(()=>validateReview({...valid(),findings:[{severity:'required',path:'src/a.ts',line:1,description:'defect',recommendation:'fix'}]})));
test('rejects PASS with missing evidence',()=>assert.throws(()=>validateReview({...valid(),unverified:['runtime']})));
test('rejects unexpected keys and invalid severity',()=>{assert.throws(()=>validateReview({...valid(),merge:true}));assert.throws(()=>validateReview({...valid(),findings:[{severity:'merge',path:'a',line:0,description:'a',recommendation:'b'}]}));});
test('accepts blocked result without implying acceptance',()=>assert.equal(validateReview({...valid(),verdict:'BLOCKED',unverified:['missing spec evidence']}).verdict,'BLOCKED'));
// Each rejection below changes one thing in an otherwise valid FAIL result.
const finding=(v={})=>({severity:'required',path:'src/a.ts',line:1,description:'defect',recommendation:'fix',...v});
const failed=(v={})=>({...valid(),verdict:'FAIL',findings:[finding()],...v});
test('accepts a valid FAIL result with a required finding',()=>assert.equal(validateReview(failed()).verdict,'FAIL'));
test('rejects a negative line number',()=>assert.throws(()=>validateReview(failed({findings:[finding({line:-1})]})),assert.AssertionError));
test('rejects a traversal path containing a .. segment',()=>assert.throws(()=>validateReview(failed({findings:[finding({path:'src/../a.ts'})]})),assert.AssertionError));
test('rejects more than 40 findings',()=>{validateReview(failed({findings:Array.from({length:40},()=>finding())}));assert.throws(()=>validateReview(failed({findings:Array.from({length:41},()=>finding())})),assert.AssertionError);});
test('rejects a summary containing a NUL control character',()=>assert.throws(()=>validateReview(failed({summary:'Static\u0000review'})),assert.AssertionError));
