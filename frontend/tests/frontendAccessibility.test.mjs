import test from "node:test";
import assert from "node:assert/strict";
import { getModalTabTarget } from "../src/utils/modalKeyboardFocus.js";

const elements = ["first", "middle", "last"];

test("Tab wraps from last to first", () => {
  assert.equal(
    getModalTabTarget(elements, "last", false, "dialog"),
    "first"
  );
});

test("Shift+Tab wraps from first to last", () => {
  assert.equal(
    getModalTabTarget(elements, "first", true, "dialog"),
    "last"
  );
});

test("normal forward navigation remains native", () => {
  assert.equal(
    getModalTabTarget(elements, "middle", false, "dialog"),
    null
  );
});

test("normal backward navigation remains native", () => {
  assert.equal(
    getModalTabTarget(elements, "middle", true, "dialog"),
    null
  );
});

test("forward navigation recovers focus from outside", () => {
  assert.equal(
    getModalTabTarget(elements, "outside", false, "dialog"),
    "first"
  );
});

test("backward navigation recovers focus from outside", () => {
  assert.equal(
    getModalTabTarget(elements, "outside", true, "dialog"),
    "last"
  );
});

test("empty dialog receives focus", () => {
  assert.equal(
    getModalTabTarget([], "outside", false, "dialog"),
    "dialog"
  );
});

test("single control retains focus in both directions", () => {
  assert.equal(
    getModalTabTarget(["only"], "only", false, "dialog"),
    "only"
  );

  assert.equal(
    getModalTabTarget(["only"], "only", true, "dialog"),
    "only"
  );
});
