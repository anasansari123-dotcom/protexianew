// Loads js/data.js (written for the browser) into Node, for the site build scripts.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

exports.ROOT = path.join(__dirname, "../..");
exports.loadData = function () {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(exports.ROOT, "js/data.js"), "utf8"), { window });
  return window;
};
