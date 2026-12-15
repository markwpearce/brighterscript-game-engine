import { test } from 'node:test';
import assert from 'node:assert/strict';
import plugin from '../jsdoc-example-lang.js';

const { addExampleLang, handlers } = plugin;

test('plain example gets brightscript', () => {
    assert.equal(addExampleLang('for each x in xs\nend for'), '{@lang brightscript}\nfor each x in xs\nend for');
});

test('lang goes after a caption', () => {
    assert.equal(addExampleLang('<caption>Pick one</caption>\nx = 1'), '<caption>Pick one</caption>\n{@lang brightscript}\nx = 1');
});

test('existing {@lang} is kept', () => {
    assert.equal(addExampleLang('{@lang json}\n{"a": 1}'), '{@lang json}\n{"a": 1}');
    assert.equal(addExampleLang('<caption>c</caption>{@lang xml}<a/>'), '<caption>c</caption>{@lang xml}<a/>');
});

test('fenced block with a language is kept', () => {
    const src = '```json\n{"a": 1}\n```';
    assert.equal(addExampleLang(src), src);
});

test('fenced block without a language gets brightscript', () => {
    assert.equal(addExampleLang('```\nx = 1\n```'), '{@lang brightscript}\n```\nx = 1\n```');
});

test('newDoclet rewrites doclet.examples', () => {
    const e = { doclet: { examples: ['x = 1'] } };
    handlers.newDoclet(e);
    assert.deepEqual(e.doclet.examples, ['{@lang brightscript}\nx = 1']);
    const none = { doclet: {} };
    handlers.newDoclet(none);
    assert.equal(none.doclet.examples, undefined);
});
