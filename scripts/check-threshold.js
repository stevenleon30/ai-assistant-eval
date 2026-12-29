// CI gate for the eval suite. Reads promptfoo's results.json and fails the
// build (exit 1) unless BOTH numbers reach the threshold:
//
//   1. Test pass rate:     passed tests / all tests
//   2. Weighted pass rate: weight of passed assertions / weight of all assertions
//
// Tests that errored (API failure, timeout) count as failures in both, so a
// broken run can't slip through as a pass.
//
// Usage: node scripts/check-threshold.js results.json 0.85

const fs = require("fs");

// promptfoo treats an assertion with no weight as weight 1.
const weightOf = (assertion) => assertion?.weight ?? 1;

function score(raw) {
  const results = raw.results?.results;
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error("No test results found in results.json.");
  }

  let passedTests = 0;
  let passedWeight = 0;
  let totalWeight = 0;

  for (const result of results) {
    if (result.success) passedTests++;

    const graded = result.gradingResult?.componentResults ?? [];
    if (graded.length > 0) {
      for (const check of graded) {
        const weight = weightOf(check.assertion);
        totalWeight += weight;
        if (check.pass) passedWeight += weight;
      }
    } else {
      // Nothing was graded, usually because the API call errored.
      // Count the test's full weight, and give no credit unless it passed.
      const weight = (result.testCase?.assert ?? []).reduce(
        (sum, assertion) => sum + weightOf(assertion),
        0
      );
      totalWeight += weight;
      if (result.success) passedWeight += weight;
    }
  }

  return {
    passedTests,
    totalTests: results.length,
    testRate: passedTests / results.length,
    passedWeight,
    totalWeight,
    weightedRate: totalWeight > 0 ? passedWeight / totalWeight : 0,
  };
}

function main() {
  const [, , resultsPath, thresholdArg = "0.85"] = process.argv;
  const threshold = Number(thresholdArg);

  if (!resultsPath || !(threshold > 0 && threshold <= 1)) {
    console.error("Usage: node check-threshold.js <results.json> <threshold between 0 and 1>");
    process.exit(1);
  }

  let s;
  try {
    s = score(JSON.parse(fs.readFileSync(resultsPath, "utf8")));
  } catch (err) {
    console.error(`FAILED: could not score ${resultsPath}: ${err.message}`);
    process.exit(1);
  }

  const pct = (n) => `${(n * 100).toFixed(1)}%`;
  console.log(`Test pass rate:     ${pct(s.testRate)} (${s.passedTests}/${s.totalTests} tests)`);
  console.log(`Weighted pass rate: ${pct(s.weightedRate)} (${s.passedWeight}/${s.totalWeight} weight)`);
  console.log(`Required threshold: ${pct(threshold)} for both`);

  if (s.testRate < threshold || s.weightedRate < threshold) {
    console.error("FAILED: below the required threshold.");
    process.exit(1);
  }
  console.log("PASSED: eval suite meets the quality threshold.");
}

if (require.main === module) main();

module.exports = { score };
