import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {saveFeedback} from '../src/app/components/save-feedback.ts';

const render=props=>renderToStaticMarkup(saveFeedback({dirty:false,pending:false,...props}));

test('save feedback stops claiming success when a confirmed form is edited again',()=>{
  assert.equal(render({}), '');
  assert.match(render({confirmed:true}),/>Saved</);
  const edited=render({confirmed:true,dirty:true,successDetail:'Published. Current prices are searchable.'});
  assert.match(edited,/Unsaved changes/);
  assert.doesNotMatch(edited,/>Saved<|Published/);
});

test('pending and uncertain saves never claim confirmation; retry details remain accessible',()=>{
  const pending=render({pending:true,dirty:true,confirmed:true});
  assert.match(pending,/Saving…/);
  assert.doesNotMatch(pending,/>Saved<|Unsaved changes/);
  const uncertain=render({uncertain:true,dirty:true,message:'Keep the same draft and retry.'});
  assert.match(uncertain,/role="alert"/);
  assert.match(uncertain,/Couldn’t confirm save — Retry/);
  assert.match(uncertain,/Keep the same draft and retry/);
  assert.doesNotMatch(uncertain,/>Saved</);
});

test('validation details survive and publication details require a clean confirmed save',()=>{
  const invalid=render({dirty:true,message:'Choose an eligible lead.'});
  assert.match(invalid,/role="alert"/);
  assert.match(invalid,/Choose an eligible lead/);
  const success=render({confirmed:true,successDetail:'Draft saved. Not visible in price search.'});
  assert.match(success,/>Saved</);
  assert.match(success,/Draft saved. Not visible in price search/);
});
