/**
 * Languages. The English text is the key, so the game reads normally in the
 * source, and anything without a translation still says something.
 */
import { TR } from '../lang/tr.js';

const TABLES = { en: {}, tr: TR };
let table = TABLES.en;

/** What the browser would like, if we speak it. */
export const preferred = () => (/^tr\b/i.test(navigator.language || '') ? 'tr' : 'en');

export function setLanguage(id) {
  table = TABLES[id] || TABLES.en;
  document.documentElement.lang = TABLES[id] ? id : 'en';
  for (const [node, text] of fixed) node.nodeValue = text.replace(/\S[\s\S]*\S|\S/, (s) => t(s));
  for (const [el, text] of named) el.setAttribute('aria-label', t(text));
}

/** @param {string} text English @param {object} [vars] values for its {braces} */
export function t(text, vars) {
  const s = table[text] ?? text;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s;
}

// The words written into the page itself, as they were before anyone touched them.
const fixed = [], named = [];
{
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeValue.trim() && !n.parentElement.closest('script, noscript, [translate="no"]') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  while (walk.nextNode()) fixed.push([walk.currentNode, walk.currentNode.nodeValue]);
  for (const el of document.querySelectorAll('[aria-label]')) named.push([el, el.getAttribute('aria-label')]);
}
