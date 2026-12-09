import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import { compileScript, parse } from "@vue/compiler-sfc";
import { renderToString } from "@vue/server-renderer";
import ts from "typescript";
import * as vue from "vue";

const require = createRequire(import.meta.url);

function loadComponent(name) {
  const source = readFileSync(
    new URL(`../app/components/inputs/${name}.vue`, import.meta.url),
    "utf8",
  );
  const compiled = compileScript(parse(source).descriptor, {
    id: `${name}-length-test`,
    inlineTemplate: true,
  });
  const code = ts.transpileModule(compiled.content, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    require,
    computed: vue.computed,
    useId: vue.useId,
  });
  return exports.default;
}

for (const name of ["Input", "Textarea"]) {
  const component = loadComponent(name);
  const render = (props) => {
    const app = vue.createSSRApp({ render: () => vue.h(component, props) });
    app.component("Icon", { render: () => null });
    return renderToString(app);
  };

  test(`${name} shows the warning threshold and enforces the higher maximum`, async () => {
    const html = await render({
      modelValue: "a".repeat(76),
      maxlength: 175,
      warningMaxLength: 75,
    });
    assert.match(html, /maxlength="175"/);
    assert.match(html, /76\/75/);
    assert.match(html, /text-amber-500/);

    const atMaximum = await render({
      modelValue: "a".repeat(175),
      maxlength: 175,
      warningMaxLength: 75,
    });
    assert.match(atMaximum, /175\/75/);
    assert.match(atMaximum, /text-red-500/);
  });

  test(`${name} retains its counter when only one limit is provided`, async () => {
    const hardLimit = await render({ modelValue: "abc", maxlength: 175 });
    assert.match(hardLimit, /maxlength="175"/);
    assert.match(hardLimit, /3\/175/);

    const warning = await render({ modelValue: "abc", warningMaxLength: 75 });
    assert.doesNotMatch(warning, /maxlength=/);
    assert.match(warning, /3\/75/);
  });

  if (name === "Textarea") {
    test("Textarea supports the article description limits", async () => {
      const html = await render({
        modelValue: "a".repeat(501),
        maxlength: 700,
        warningMaxLength: 500,
      });
      assert.match(html, /maxlength="700"/);
      assert.match(html, /501\/500/);
    });
  }
}
