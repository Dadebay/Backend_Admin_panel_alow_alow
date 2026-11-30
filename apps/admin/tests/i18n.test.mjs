import assert from "node:assert/strict";
import test from "node:test";
import { readdir, readFile } from "node:fs/promises";
import ts from "typescript";
import { z } from "zod";
import { setLocale } from "../src/shared/i18n/locale-store.ts";
import { configureValidationMessages } from "../src/shared/i18n/validation.ts";
import { ru } from "../src/shared/i18n/messages/ru.ts";
import { tk } from "../src/shared/i18n/messages/tk.ts";
import { tr } from "../src/shared/i18n/messages/tr.ts";
import { sourceTk } from "../src/shared/i18n/messages/source-tk.ts";
import { sourceTr } from "../src/shared/i18n/messages/source-tr.ts";
import { ensureLocaleMessages, translateSourceText } from "../src/shared/i18n/source-text.ts";

const slots = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test("every selectable language covers the complete UI catalog and preserves parameters", () => {
  for (const catalog of [tk, tr]) {
    assert.deepEqual(Object.keys(catalog).sort(), Object.keys(ru).sort());
    for (const key of Object.keys(ru)) {
      assert.ok(catalog[key].trim(), key);
      assert.deepEqual(slots(catalog[key]), slots(ru[key]), key);
      assert.doesNotMatch(catalog[key], /[А-Яа-яЁё]/u, key);
    }
  }
  assert.ok(Object.keys(sourceTk).length > 1600);
  assert.deepEqual(Object.keys(sourceTk).sort(), Object.keys(sourceTr).sort());
  for (const catalog of [sourceTk, sourceTr]) {
    for (const [source, target] of Object.entries(catalog)) {
      assert.ok(target.trim(), source);
      assert.deepEqual(slots(target), slots(source), source);
      assert.doesNotMatch(target, /[А-Яа-яЁё]|ZXQ\d|⟦\d/u, source);
    }
  }
});

test("orders, validation, and API errors use the selected language while business data is preserved", async () => {
  await ensureLocaleMessages("tk");
  await ensureLocaleMessages("tr");
  assert.equal(translateSourceText("tk", "Заказы"), "Sargytlar");
  assert.equal(translateSourceText("tr", "Заказы"), "Siparişler");
  assert.equal(translateSourceText("tk", "Склад и рецептуры"), "Ammar we reseptler");
  assert.equal(translateSourceText("tk", "Курьер: {name}", { name: "Aman" }), "Kurýer: Aman");
  assert.equal(translateSourceText("tk", "Курьер: Aman"), "Kurýer: Aman");
  assert.equal(translateSourceText("tr", "Kurýer: Aman"), "Kurye: Aman");
  assert.notEqual(translateSourceText("tk", "Укажите название"), "Укажите название");
  assert.notEqual(translateSourceText("tr", "Authentication service is temporarily unavailable"), "Authentication service is temporarily unavailable");
  for (const locale of ["ru", "tk", "tr"]) {
    assert.equal(translateSourceText(locale, "Кафе 123 · Aşgabat"), "Кафе 123 · Aşgabat");
    assert.equal(translateSourceText(locale, "+99365123456"), "+99365123456");
    assert.equal(translateSourceText(locale, "constructor"), "constructor");
    assert.equal(translateSourceText(locale, undefined), undefined);
    assert.equal(translateSourceText(locale, 123), 123);
  }
});


test("rendered UI text and accessible labels cannot bypass localization", async () => {
  const root = new URL("../src/", import.meta.url);
  const files = await readdir(root, { recursive: true });
  const raw = [];
  for (const file of files.filter((file) => file.endsWith(".tsx") && !file.includes("i18n/"))) {
    const source = ts.createSourceFile(file, await readFile(new URL(file, root), "utf8"), ts.ScriptTarget.Latest, true);
    function visit(node) {
      if (ts.isJsxText(node) && /[А-Яа-яЁё]/u.test(node.text)) raw.push(`${file}: ${node.text.trim()}`);
      if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer) && /[А-Яа-яЁё]/u.test(node.initializer.text)) raw.push(`${file}: ${node.getText(source)}`);
      if (ts.isCallExpression(node) && /^(i18nText|translateUiText)$/.test(node.expression.getText(source)) && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
        const message = node.arguments[0].text.replace(/\s+/g, " ").trim();
        if (/[А-Яа-яЁё]/u.test(message) && !(message in sourceTk)) raw.push(`${file}: missing translation for ${message}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(raw, []);
});


test("default validation errors follow the active language", async () => {
  configureValidationMessages();
  await ensureLocaleMessages("tk");
  setLocale("tk");
  const result = z.string().max(3).safeParse("long text");
  assert.equal(result.success, false);
  assert.doesNotMatch(result.error.issues[0].message, /[А-Яа-яЁё]|Too big|Invalid/u);
  assert.match(result.error.issues[0].message, /3/u);
  setLocale("ru");
});


test("Turkmen staff labels contain natural wording and no English/Turkmen hybrid words", async () => {
  await ensureLocaleMessages("tk");
  assert.equal(translateSourceText("tk", "Все сотрудники"), "Ähli işgärler");
  assert.equal(translateSourceText("tk", "Показать всех сотрудников"), "Ähli işgärleri görkezmek");
  assert.equal(translateSourceText("tk", "Все заказы"), "Ähli sargytlar");
  for (const catalog of [tk, sourceTk]) {
    for (const [key, value] of Object.entries(catalog)) assert.doesNotMatch(value, /\b[A-Za-z]+hli\b/u, key);
  }
});

test("Turkmen operational terms preserve the meaning of money, stock, printing and limits", async () => {
  await ensureLocaleMessages("tk");
  const meanings = {
    "Свободен": "Boş",
    "Нет активных заказов. Курьер свободен.": "Işjeň sargyt ýok. Kurýer boş.",
    "Деньги возвращены": "Nagt pul tabşyryldy",
    "Сдача денег": "Pul tabşyrmak",
    "Чековый аппарат": "Çek printeri",
    "Принтер удалён": "Printer öçürildi",
    "Списание со склада": "Ammardan hasapdan aýyrmak",
    "Порча или бой": "Zaýalanma ýa-da döwülme",
    "Choose at most ten different gifts": "Iň köp 10 dürli sowgat saýlap bolýar",
  };
  for (const [source, target] of Object.entries(meanings)) {
    assert.equal(translateSourceText("tk", source), target, source);
  }

  // The same source is used by legacy labels and the keyed navigation/board.
  for (const [key, source] of Object.entries(ru)) {
    if (/^(lang|nav|role|status|shell|login|kanban|lane|act|d|v)\./.test(key) && Object.hasOwn(sourceTk, source)) {
      assert.equal(tk[key], sourceTk[source], key);
    }
  }
});

test("Turkmen map sentences interpolate complete messages without Russian word order", async () => {
  await ensureLocaleMessages("tk");
  assert.equal(
    translateSourceText("tk", "GPS есть у {located} из {total} курьеров", { located: 2, total: 3 }),
    "GPS maglumatlary bar: 2 / 3 kurýer",
  );
  assert.equal(
    translateSourceText("tk", "У курьера {name} нет GPS. Показаны адреса заказов; положение курьера неизвестно.", { name: "Aman" }),
    "Kurýeriň GPS maglumatlary ýok: Aman. Sargytlaryň salgylary görkezilýär; kurýeriň ýerleşýän ýeri näbelli.",
  );
});
