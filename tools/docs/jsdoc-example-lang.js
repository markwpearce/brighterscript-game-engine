'use strict';

// JSDoc plugin: highlight @example blocks as BrightScript.
// clean-jsdoc-theme's examplesBlocks() defaults every example to `js` and its
// publish step ignores an example-language option, but it honours a `{@lang x}`
// directive (anywhere after an optional leading <caption>) or an example that is
// a single fenced block with an info string. Examples with neither get
// `{@lang brightscript}`, the id the vendored grammar registers via opts.shiki.

const LANG = 'brightscript';

// Same patterns as @clean-jsdoc-theme/setu 5.5.0 (src/mdast/doclet.ts).
const CAPTION_RE = /^\s*<caption>[\s\S]*?<\/caption>\s*/i;
const LANG_RE = /\{@lang\s+[^}\s]+\s*\}/i;
const FENCE_RE = /^(`{3,}|~{3,})([^\n]*)\n[\s\S]*?\n?\1[ \t]*$/;

/**
 * Returns the example with `{@lang brightscript}` added after its caption, or
 * unchanged when it already names a language.
 * @param {string} example raw `@example` text
 * @returns {string}
 */
function addExampleLang(example) {
    const src = String(example);
    const caption = CAPTION_RE.exec(src);
    const captionText = caption ? caption[0] : '';
    const body = src.slice(captionText.length);
    if (LANG_RE.test(body)) {
        return src;
    }
    const fence = FENCE_RE.exec(body.replace(/^\n+|\s+$/g, ''));
    if (fence && fence[2].trim() !== '') {
        return src;
    }
    return `${captionText}{@lang ${LANG}}\n${body}`;
}

exports.addExampleLang = addExampleLang;

exports.handlers = {
    newDoclet(e) {
        const examples = e.doclet.examples;
        if (Array.isArray(examples)) {
            e.doclet.examples = examples.map(addExampleLang);
        }
    }
};
