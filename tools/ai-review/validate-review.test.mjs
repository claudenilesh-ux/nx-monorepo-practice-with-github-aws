import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateReview } from './validate-review.mjs';
const valid=()=>({verdict:'PASS',summary:'Static review only',findings:[],unverified:[]});
test('accepts a valid advisory result',()=>assert.equal(validateReview(valid()).verdict,'PASS'));
test('rejects PASS with required findings',()=>assert.throws(()=>validateReview({...valid(),findings:[{severity:'required',path:'src/a.ts',line:1,description:'defect',recommendation:'fix'}]})));
test('rejects PASS with missing evidence',()=>assert.throws(()=>validateReview({...valid(),unverified:['runtime']})));
test('rejects unexpected keys and invalid severity',()=>{assert.throws(()=>validateReview({...valid(),merge:true}));assert.throws(()=>validateReview({...valid(),findings:[{severity:'merge',path:'a',line:0,description:'a',recommendation:'b'}]}));});
test('accepts blocked result without implying acceptance',()=>assert.equal(validateReview({...valid(),verdict:'BLOCKED',unverified:['missing spec evidence']}).verdict,'BLOCKED'));
