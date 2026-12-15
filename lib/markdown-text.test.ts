import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MarkdownText } from "../components/markdown-text";

test("MarkdownText renders common assistant markdown as semantic HTML", () => {
  const html = renderToStaticMarkup(createElement(MarkdownText, { text: "### Evidence\n\n**Strong fit** and [project](/project/demo).\n\n- First\n- Second" }));
  assert.match(html, /<h5[^>]*>Evidence<\/h5>/);
  assert.match(html, /<strong[^>]*>Strong fit<\/strong>/);
  assert.match(html, /<a[^>]*href="\/project\/demo"[^>]*>project<\/a>/);
  assert.match(html, /<ul[^>]*>[\s\S]*<li[^>]*>First<\/li>[\s\S]*<li[^>]*>Second<\/li>[\s\S]*<\/ul>/);
});

test("MarkdownText does not turn unsafe or protocol-relative links into anchors", () => {
  const html = renderToStaticMarkup(createElement(MarkdownText, { text: "[unsafe](javascript:alert(1)) [external](https://example.com)" }));
  assert.doesNotMatch(html, /href="javascript:/);
  assert.doesNotMatch(html, /href="\/\/example\.com/);
  assert.match(html, /href="https:\/\/example\.com"[^>]*rel="noopener noreferrer"/);
});
