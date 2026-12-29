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

test("MarkdownText renders assistant media as a captioned inline image", () => {
  const html = renderToStaticMarkup(createElement(MarkdownText, { text: "![Architecture diagram](/api/media/asset-1)" }));
  assert.match(html, /<img[^>]+src="\/api\/media\/asset-1"/);
  assert.match(html, /alt="Portfolio media"/);
  assert.match(html, /<figcaption[^>]*>Architecture diagram<\/figcaption>/);
  assert.match(html, /<details[^>]*>[\s\S]*<summary[^>]*>[\s\S]*src="\/api\/media\/asset-1"[\s\S]*<\/summary>[\s\S]*<\/details>/);
});

test("MarkdownText resolves relative media paths and trims URL whitespace", () => {
  const html = renderToStaticMarkup(createElement(MarkdownText, { text: "![Architecture]( api/media/asset-2 )" }));
  assert.match(html, /src="\/api\/media\/asset-2"/);
  assert.doesNotMatch(html, /api\/media\/asset-2\s/);
});

test("MarkdownText does not render unsafe assistant image URLs", () => {
  const html = renderToStaticMarkup(createElement(MarkdownText, { text: "![bad](javascript:alert(1))\n\n![mail](mailto:test@example.com)\n\n![http](http://example.com/image.png)" }));
  assert.doesNotMatch(html, /<img/);
});
