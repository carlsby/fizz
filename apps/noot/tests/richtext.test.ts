import { test } from "vitest";
import assert from "node:assert/strict";
import { htmlToMarkdown, remarkUnderline } from "../src/richtext";
import { plainText } from "../src/data";
import { first } from "./helpers";

/** The Markdown tree remarkUnderline works on. */
type MarkdownTree = Parameters<ReturnType<typeof remarkUnderline>>[0];

test("editor HTML becomes clean Markdown", () => {
  assert.equal(
    htmlToMarkdown(
      "<p>Hej <b>fet</b> och <i>kursiv</i> och <s>bort</s></p><p><br></p><p>Ny rad</p>",
    ),
    "Hej **fet** och *kursiv* och ~~bort~~\n\nNy rad",
  );
  assert.equal(
    htmlToMarkdown(
      '<ul class="checklist"><li data-checked="true">Klar</li><li data-checked="false">Kvar</li></ul><ol><li>a</li><li>b</li></ol>',
    ),
    "- [x] Klar\n- [ ] Kvar\n\n1. a\n2. b",
  );
  assert.equal(
    htmlToMarkdown("<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>x|y</td></tr></table>"),
    "| A | B |\n| --- | --- |\n| 1 | x\\|y |",
  );
});

test("text that looks like HTML stays text", () => {
  const md = htmlToMarkdown("<p>&lt;img src=x onerror=alert(1)&gt; &lt;script&gt;</p>");
  assert.equal(md, "\\<img src=x onerror=alert(1)\\> \\<script\\>");
});

test("external images keep their address, unsafe ones are dropped", () => {
  assert.equal(
    htmlToMarkdown(
      '<p><span class="external-image" data-src="https://x.se/a.png" data-alt="A">[Bild: A]</span></p>',
    ),
    "![A](https://x.se/a.png)",
  );
  assert.equal(htmlToMarkdown('<p><img src="https://x.se/a b.png)"></p>'), "");
});

test("previews do not show Markdown escapes", () => {
  assert.equal(plainText("\\-855 / 69 och \\<b\\>"), "-855 / 69 och <b>");
});

test("underline is stored as <u> and literal tags stay escaped", () => {
  assert.equal(htmlToMarkdown("<p>a <u>under</u> b</p>"), "a <u>under</u> b");
  assert.equal(htmlToMarkdown("<p>&lt;u&gt;text&lt;/u&gt;</p>"), "\\<u\\>text\\</u\\>");
  assert.equal(plainText("a <u>under</u> b"), "a under b");
});

test("remarkUnderline only converts matching <u> pairs", () => {
  const tree: MarkdownTree = {
    type: "root",
    children: [
      {
        type: "paragraph",
        children: [
          { type: "html", value: "<u>" },
          { type: "text", value: "x" },
          { type: "html", value: "</u>" },
          { type: "html", value: "<u onclick=alert(1)>" },
          { type: "text", value: "y" },
          { type: "html", value: "</u>" },
        ],
      },
    ],
  };
  remarkUnderline()(tree);
  const [underline, next] = first(tree.children ?? []).children ?? [];
  assert.equal(underline?.type, "underline");
  assert.equal(underline?.data?.hName, "u");
  assert.equal(next?.type, "html"); // with attributes: ignored like all other HTML
});

test("empty list items are not saved as literal markers", () => {
  assert.equal(
    htmlToMarkdown(
      '<ul class="checklist"><li data-checked="false">a</li><li data-checked="false"><br></li></ul>',
    ),
    "- [ ] a",
  );
});

test("URLs are not escaped, surrounding text is", () => {
  assert.equal(
    htmlToMarkdown("<p>se https://x.se/a_b*c och *ingen* länk</p>"),
    "se https://x.se/a_b*c och \\*ingen\\* länk",
  );
});
