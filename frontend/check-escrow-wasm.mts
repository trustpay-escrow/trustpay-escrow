import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contract, xdr } from "@stellar/stellar-sdk";

const [wasmPath] = process.argv.slice(2);
assert(wasmPath, "Pass the release escrow WASM path");
const wasm = readFileSync(wasmPath);

const wasmModule = new WebAssembly.Module(wasm);
const sections = WebAssembly.Module.customSections(wasmModule, "contractspecv0");
assert.equal(sections.length, 1, "Expected one contractspecv0 section");
const spec = new contract.Spec(Buffer.from(sections[0]));
const exports = new Set(
  WebAssembly.Module.exports(wasmModule).filter(({ kind }) => kind === "function").map(({ name }) => name),
);

function typeName(type: xdr.ScSpecTypeDef): string {
  switch (type.switch()) {
    case xdr.ScSpecType.scSpecTypeOption():
      return `option<${typeName(type.option().valueType())}>`;
    case xdr.ScSpecType.scSpecTypeVec():
      return `vec<${typeName(type.vec().elementType())}>`;
    case xdr.ScSpecType.scSpecTypeResult():
      return `result<${typeName(type.result().okType())},${typeName(type.result().errorType())}>`;
    case xdr.ScSpecType.scSpecTypeTuple():
      return `tuple<${type.tuple().valueTypes().map(typeName).join(",")}>`;
    case xdr.ScSpecType.scSpecTypeUdt():
      return type.udt().name().toString();
    default:
      return type.switch().name.replace("scSpecType", "").toLowerCase();
  }
}

const expected = {
  get_project_count: [[], ["u64"]],
  get_project_opt: [["u64"], ["option<Project>"]],
  get_projects_batch: [["vec<u64>"], ["result<vec<option<Project>>,ProjectQueryError>"]],
  can_auto_release: [["u64", "u32"], ["bool"]],
  set_payout_address: [["u64", "option<address>"], ["result<tuple<>,EscrowError>"]],
};

for (const [name, [inputs, outputs]] of Object.entries(expected)) {
  assert(exports.has(name), `Missing WASM export ${name}`);
  const fn = spec.getFunc(name);
  assert.deepEqual(fn.inputs().map((input) => typeName(input.type())), inputs, `${name} inputs`);
  assert.deepEqual(fn.outputs().map(typeName), outputs, `${name} outputs`);
}

console.log("Escrow WASM ABI matches the expected signatures.");
